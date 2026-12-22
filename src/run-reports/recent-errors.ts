import { redactReportText, type RedactionContext } from "./report";

export interface RecentRunError {
  at: string; source: string; conversationId?: string; runId?: string;
  code: string; message: string; stack?: string; cause?: string;
  errors?: { code: string; message: string }[];
}

// Credentials can be masked, but arbitrary SDK text can also echo the prompt.
// Session diagnostics put paths/entry IDs after ": ", system errors put the
// operation and its arguments after the first comma.
function innerDiagnosticMessage(inner: unknown, code: string): string {
  if (!(inner instanceof Error) || typeof inner.message !== "string") return "unknown";
  if (inner.name === "PiSessionDurabilityError" || code.startsWith("pi_session_")) {
    return inner.message.split(/: |[\r\n]/u, 1)[0];
  }
  if (/^E[A-Z0-9]+$/u.test(code) && inner.message.startsWith(`${code}: `)) {
    return inner.message.split(/[,\r\n]/u, 1)[0];
  }
  return "unknown";
}

/** Per-plugin-load memory only. Never patches console, Notice, or persistent storage. */
export class RunErrorRecorder {
  private readonly records: RecentRunError[] = [];
  constructor(private context: () => RedactionContext = () => ({})) {}
  reset(context: () => RedactionContext = () => ({})): void { this.records.length = 0; this.context = context; }
  record(source: string, error: unknown, ids: { conversationId?: string; runId?: string; code?: string } = {}): void {
    // Logging must never hide the original failure if configuration is unavailable.
    let context: RedactionContext = {}; try { context = this.context(); } catch { /* Early startup. */ }
    const clean = (text: string) => redactReportText(text, context);
    const bounded = (text: string, limit = 2048): string => { let result = clean(text); while (new TextEncoder().encode(result).byteLength > limit) result = result.slice(0, Math.floor(result.length * .8)); return result; };
    const text = (value: unknown): string => { if (value instanceof Error) return value.message; if (typeof value === "string") return value; try { return JSON.stringify(value) ?? "unknown"; } catch { return "unserializable_error"; } };
    const value = error instanceof Error ? error : new Error(text(error));
    const rawCode = (error as { code?: unknown } | null)?.code;
    const record: RecentRunError = { at: new Date().toISOString(), source: clean(source), ...ids,
      code: clean(ids.code ?? (typeof rawCode === "string" ? rawCode : "unknown")), message: clean(value.message),
      ...(value.stack ? { stack: bounded(value.stack, value.cause === undefined ? 2048 : 1536) } : {}), ...(value.cause !== undefined ? { cause: bounded(value.cause instanceof Error ? value.cause.message : text(value.cause), 512) } : {}) };
    const aggregate = value instanceof AggregateError ? value : value.cause;
    if (aggregate instanceof AggregateError) {
      // Keep the primary failure first, then cleanup failures. Never serialize
      // thrown objects, request data, nested causes or stacks from members.
      record.errors = aggregate.errors.slice(0, 8).map((inner: unknown) => {
        const raw = inner instanceof Error && "code" in inner ? inner.code : undefined;
        const code = typeof raw === "string" && /^[\w.-]{1,80}$/u.test(raw) ? clean(raw) : "unknown";
        return { code, message: bounded(innerDiagnosticMessage(inner, code), 512) };
      });
    }
    this.records.push(record); if (this.records.length > 200) this.records.shift();
  }
  snapshot(): RecentRunError[] { return structuredClone(this.records); }
}
// Each device build is loaded once for the lifetime of its plugin module.
export const runErrors = new RunErrorRecorder();
