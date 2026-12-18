import { getDesktopUtil } from "../../platform/desktop-runtime";

export const ECHOINK_LOCAL_SECRETS_V1 =
  "echoink-local-secrets-v1" as const;
import { redactExternalText, redactEchoInkLocalSecretsV1, replaceKnownSecrets } from "../../security/local-secrets";

const { TextDecoder } = getDesktopUtil();
export { REDACTED_SECRET, redactEchoInkLocalSecretsV1 } from "../../security/local-secrets";
export const VAULT_READ_TOOL_RESULT_LIMIT_BYTES = 32_000;
export const VAULT_WRITE_TOOL_RESULT_LIMIT_BYTES = 8_000;

const UTF8_DECODER = new TextDecoder("utf-8", { fatal: true });
const TRUNCATION_MARKER = "\n[TRUNCATED]";

export interface VaultToolResultEgressContext {
  readonly toolId: string;
  readonly effectType: "read" | "user_write";
  readonly egressPolicy: string;
  readonly redactionPolicy: typeof ECHOINK_LOCAL_SECRETS_V1;
  readonly byteLength: number;
  readonly text: string;
}

export interface VaultToolResultEgressPort {
  assertAllowed(
    context: Readonly<VaultToolResultEgressContext>
  ): Promise<void> | void;
}

export interface SecureVaultToolResultInput {
  readonly toolId: string;
  readonly effectType: "read" | "user_write";
  readonly egressPolicy: string;
  readonly value: unknown;
  readonly mcpToken?: string;
  readonly sizeLimitBytes: number;
  readonly egress: VaultToolResultEgressPort;
}

export interface SecureVaultToolResult {
  readonly text: string;
  readonly byteLength: number;
  readonly truncated: boolean;
  readonly redactionPolicy: typeof ECHOINK_LOCAL_SECRETS_V1;
}

/**
 * Fixed result order: serialize the complete bounded domain result, redact the
 * complete candidate, apply the final byte cap, and only then admit Egress.
 */
export async function secureVaultToolResult(
  input: Readonly<SecureVaultToolResultInput>
): Promise<Readonly<SecureVaultToolResult>> {
  // Redact unescaped strings rather than editing JSON quotes. Keep vault-relative
  // references resolvable even when a subdirectory contains non-Latin characters.
  const mcp = input.egressPolicy === "echoink-external-mcp-v1";
  // Chat materials are already JSON. Applying credential patterns to escaped quotes corrupts the envelope.
  const chatJson = input.toolId === "knowledge_chat_resource" && typeof input.value === "string" && input.value.startsWith("{");
  const structured = mcp || chatJson;
  let serialized = structured ? JSON.stringify(chatJson ? JSON.parse(input.value) : input.value, (key, value: unknown) => {
    if (typeof value !== "string") return value;
    if (["vaultRelativePath", "path", "file", "referenceId"].includes(key) && !/^(?:[a-z]:|[/\\]|~\/)/iu.test(value))
      return redactEchoInkLocalSecretsV1(replaceKnownSecrets(value, [input.mcpToken ?? ""]));
    return redactExternalText(value, input.mcpToken);
  }) : serializeToolResult(input.value);
  const failure = !structured && failureEnvelope(input.value);
  if (failure) {
    serialized = serializeToolResult({ ...failure, ...(input.value as Record<string, unknown>) });
    // Keep a valid, actionable failure when a readback body exhausts the budget.
    if (Buffer.byteLength(serialized, "utf8") > input.sizeLimitBytes) serialized = serializeToolResult({ ...failure, readbackOmitted: true });
  }
  const redacted = structured ? serialized : redactEchoInkLocalSecretsV1(serialized);
  const limited = truncateUtf8(redacted, input.sizeLimitBytes);
  const byteLength = Buffer.byteLength(limited.text, "utf8");
  await input.egress.assertAllowed(Object.freeze({
    toolId: input.toolId,
    effectType: input.effectType,
    egressPolicy: input.egressPolicy,
    redactionPolicy: ECHOINK_LOCAL_SECRETS_V1,
    byteLength,
    text: limited.text
  }));
  return Object.freeze({
    text: limited.text,
    byteLength,
    truncated: limited.truncated,
    redactionPolicy: ECHOINK_LOCAL_SECRETS_V1
  });
}

function failureEnvelope(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object") return;
  const record = value as Record<string, unknown>;
  const error = record.error;
  if (!error || typeof error !== "object" || typeof (error as Record<string, unknown>).code !== "string") return;
  const code = (error as Record<string, unknown>).code as string;
  return { error, recovery: code === "version_conflict"
    ? "Read the current complete note, reconcile the changes, then submit with its new version. Do not replay the old content."
    : "Check the failure and read the current target before trying again; do not replay a write that may already have succeeded.",
  status: record.status, operationIdentity: record.operationIdentity, operation: record.operation,
  sourcePath: record.sourcePath, targetPath: record.targetPath, sideEffectStarted: record.sideEffectStarted, readbackVerified: record.readbackVerified };
}

/** Default local-to-configured-provider policy used by the seven Vault Tools. */
export class EchoInkVaultToolEgressPolicy
implements VaultToolResultEgressPort {
  constructor(
    private readonly allowedPolicy = "echoink-configured-provider-v1"
  ) {}

  assertAllowed(context: Readonly<VaultToolResultEgressContext>): void {
    if (
      context.egressPolicy !== this.allowedPolicy
      || context.redactionPolicy !== ECHOINK_LOCAL_SECRETS_V1
      || !Number.isSafeInteger(context.byteLength)
      || context.byteLength < 0
    ) {
      throw new Error("vault_tool_egress_denied");
    }
  }
}

function serializeToolResult(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    const serialized = JSON.stringify(value);
    return serialized === undefined ? String(value) : serialized;
  } catch {
    return "vault_tool_result_unserializable";
  }
}

function truncateUtf8(
  value: string,
  maxBytes: number
): Readonly<{ text: string; truncated: boolean }> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new TypeError("Vault Tool result size limit must be positive");
  }
  const bytes = Buffer.from(value, "utf8");
  if (bytes.length <= maxBytes) {
    return Object.freeze({ text: value, truncated: false });
  }
  const marker = Buffer.from(TRUNCATION_MARKER, "utf8");
  const prefixLimit = Math.max(0, maxBytes - marker.length);
  const prefix = decodeUtf8Prefix(bytes.subarray(0, prefixLimit));
  return Object.freeze({
    text: `${prefix}${TRUNCATION_MARKER}`,
    truncated: true
  });
}

function decodeUtf8Prefix(bytes: Buffer): string {
  for (let trim = 0; trim <= Math.min(3, bytes.length); trim += 1) {
    try {
      return UTF8_DECODER.decode(
        trim === 0 ? bytes : bytes.subarray(0, bytes.length - trim)
      );
    } catch {
      // The byte boundary may split only the last UTF-8 scalar.
    }
  }
  return "";
}
