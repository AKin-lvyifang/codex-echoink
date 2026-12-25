import { Type } from "@earendil-works/pi-ai";
import { defineTool, type ToolCallEvent, type ToolDefinition, type ToolResultEvent } from "@earendil-works/pi-coding-agent";
import { getDesktopUtil } from "../../platform/desktop-runtime";
import { SETTINGS_READ, SETTINGS_UPDATE, SETTINGS_TOOL_GUIDE, parseChanges, SettingsIssue,
  type AgentSettingsService, type SettingsCard, type SettingChange } from "../../plugin/agent-settings";
import type { PiAgentApprovalBroker, PiAgentApprovalIdentity } from "../../plugin/pi-agent-approval-broker";
import type { PiVaultAdditionalToolSecurityPort } from "./pi-vault-tool-security-extension";
import type { FileDomainReceiptStore } from "./domain-receipt-store";
import { canonicalJsonStringify, normalizeJsonValue, type ApprovalOperationContract, type FileApprovalTicketStore } from "./tool-authorization";

const { isDeepStrictEqual } = getDesktopUtil();
type Identity = Omit<PiAgentApprovalIdentity, "toolCallId"> & { vaultId: string };
type Args = Readonly<Record<string, unknown>>;
interface Options {
  service: AgentSettingsService;
  approvals: FileApprovalTicketStore;
  receipts: FileDomainReceiptStore;
  broker: PiAgentApprovalBroker;
  userId: string;
  deviceId: string;
  identity(): Identity;
  assertAllowed(name: string, args: Args, target?: unknown, current?: { productRunId: string; toolCallId: string }): Promise<void>;
}
interface Call { name: string; identity: Identity; input: unknown; consumed: boolean; result?: SettingsCard | { settings: unknown } }

/** Native call/result hooks share a one-shot binding. Only typed, public values enter previews or receipts. */
export class PiSettingsToolSecurity implements PiVaultAdditionalToolSecurityPort {
  readonly toolName = SETTINGS_READ;
  readonly toolNames = [SETTINGS_READ, SETTINGS_UPDATE];
  private readonly calls = new Map<string, Call>();
  private readonly seen = new Set<string>();
  constructor(private readonly options: Options) {}

  async handleToolCall(event: ToolCallEvent, signal?: AbortSignal) {
    if (signal?.aborted || this.seen.has(event.toolCallId) || !this.toolNames.includes(event.toolName)) return { block: true as const, reason: "authorization_failed" };
    this.seen.add(event.toolCallId);
    this.calls.set(event.toolCallId, { name: event.toolName, identity: this.options.identity(), input: structuredClone(event.input), consumed: false });
  }

  async execute(id: string, name: string, args: Args, signal?: AbortSignal): Promise<void> {
    const call = this.calls.get(id);
    if (!call || call.consumed || call.name !== name || !isDeepStrictEqual(call.input, args)) throw new Error("authorization_failed");
    call.consumed = true;
    try {
      if (!isDeepStrictEqual(call.identity, this.options.identity())) throw new Error("authorization_failed");
      signal?.throwIfAborted();
      await this.options.assertAllowed(name, args);
      if (Object.keys(args).some(key => key !== (name === SETTINGS_READ ? "keys" : "changes"))) throw new SettingsIssue("设置参数格式有误。");
      call.result = name === SETTINGS_READ ? { settings: this.options.service.read(args.keys) }
        : await this.update(id, call.identity, parseChanges(args.changes), signal);
    } catch (error) { call.result = this.options.service.card("denied", [], error); }
    if ("state" in call.result) this.options.service.publish({ ...call.identity, toolCallId: id }, call.result);
  }

  private async update(id: string, identity: Identity, changes: SettingChange[], signal?: AbortSignal): Promise<SettingsCard> {
    const { service, approvals, receipts, broker, userId, deviceId } = this.options;
    const target = normalizeJsonValue("EchoInk");
    const binding = { ...identity, toolCallId: id };
    const check = () => {
      signal?.throwIfAborted();
      if (!isDeepStrictEqual(identity, this.options.identity())) throw new Error("authorization_failed");
      service.assertWritable(identity.conversationId);
    };
    let retry = 0, stage: "review" | "not_saved" | "changed" = "review";
    for (;;) {
      check();
      const rows = service.plan(changes);
      if (rows.every(row => row.before === row.after)) return service.card("unchanged", rows);
      const card = service.card(stage, rows);
      const preview = normalizeJsonValue({ operation: card.message,
        ...Object.fromEntries(rows.map(row => [row.name, `${row.beforeText} → ${row.afterText}`])) });
      // Each confirmed attempt owns its own immutable ticket and journal. The live UI stays on the original Pi call.
      const toolCallId = retry ? `${id}-retry-${retry}` : id;
      const contract: ApprovalOperationContract = { ...identity, toolCallId, toolId: SETTINGS_UPDATE, userId, deviceId,
        toolVersion: "settings-v1", policyVersion: "settings-v1", normalizedArguments: normalizeJsonValue({ changes }),
        resolvedTarget: target, targetVersion: normalizeJsonValue({ changes, rows, originalCallId: id, attempt: retry }), preview };
      const issuedAt = Date.now();
      const ticket = await approvals.issue({ ...contract, issuedAt, expiresAt: issuedAt + 300000 });
      const scope = { productRunId: identity.productRunId, toolCallId, ticketId: ticket.ticketId };
      let accepted = false, permission: Promise<void> | undefined;
      try {
        service.publish(binding, card);
        accepted = await broker.waitForDecision({ ...binding, requestId: ticket.ticketId, target: "EchoInk", preview: canonicalJsonStringify(preview),
          humanOnly: true, settingsCard: card, signal, onApprove: () => { permission = service.requestNotificationPermission(rows); } });
        if (!accepted) return service.card("cancelled", rows);
        await permission;
        check();
        await this.options.assertAllowed(SETTINGS_UPDATE, { changes }, target);
        check();
        if (!isDeepStrictEqual(rows, service.plan(changes)) || Date.now() >= ticket.expiresAt) {
          // Only a fresh approval may authorize an updated preview.
          await approvals.resolve({ ...scope, resolution: "cancelled" });
          retry++; stage = "changed";
          continue;
        }
      } catch (error) {
        if (accepted) await approvals.resolve({ ...scope, resolution: "cancelled" });
        throw error;
      } finally {
        if (!accepted) await approvals.resolve({ ...scope, resolution: signal?.aborted ? "cancelled" : "denied" });
      }
      const authorization = await approvals.consume({ ticketId: scope.ticketId, operationIdentity: ticket.operationIdentity, contract });
      const op = authorization.operationIdentity;
      await receipts.beginAuthorizedOperation(authorization);
      service.publish(binding, service.card("saving", rows));
      let result: SettingsCard;
      try {
        check();
        await receipts.markEffectStarted(op);
        await this.options.assertAllowed(SETTINGS_UPDATE, { changes }, target, scope);
        result = await service.save(rows, check);
      } catch (error) {
        const unchanged = (error as { persistenceStatus?: string })?.persistenceStatus === "not_committed";
        if (unchanged || error instanceof SettingsIssue || signal?.aborted) {
          await receipts.persistReceipt({ operationIdentity: op, status: "failed", safeSummary: "settings_not_committed",
            readback: { checkedAt: Date.now(), readbackVerified: false, observedTargetVersion: null, safeSummary: "settings_not_committed" } });
          if (unchanged && !signal?.aborted) { retry++; stage = "not_saved"; continue; }
        }
        if (error instanceof SettingsIssue || signal?.aborted) throw error;
        return service.card("unverified", rows);
      }
      await receipts.markEffectCompleted(op);
      await receipts.persistReceipt({ operationIdentity: op, status: result.saved ? "completed" : "uncertain",
        safeSummary: normalizeJsonValue(result), readback: { checkedAt: Date.now(), readbackVerified: !!result.saved,
          observedTargetVersion: result.saved ? normalizeJsonValue(changes) : null, safeSummary: result.message } });
      return result;
    }
  }

  async handleToolResult(event: ToolResultEvent) {
    const call = this.calls.get(event.toolCallId);
    this.calls.delete(event.toolCallId);
    const result = call?.name === event.toolName && call.consumed && call.result ? call.result : this.options.service.card("denied", []);
    return { content: [{ type: "text" as const, text: JSON.stringify(result) }],
      details: { source: "echoink-settings", ...result }, isError: "state" in result && result.state === "fail" };
  }
}

export function createPiSettingsTools(security: PiSettingsToolSecurity): ToolDefinition[] {
  const execute = (name: string) => async (id: string, args: Args, signal?: AbortSignal) => {
    await security.execute(id, name, args, signal);
    return { content: [{ type: "text" as const, text: "settings_result_pending" }], details: {} };
  };
  const key = Type.String({ minLength: 1, maxLength: 80 });
  return [
    defineTool({ name: SETTINGS_READ, label: "查看设置", executionMode: "sequential",
      description: "查看桌面日常设置，省略 keys 返回可用清单。清单外只说明去哪里手动操作，不能查询密钥。可用项：" + SETTINGS_TOOL_GUIDE,
      parameters: Type.Object({ keys: Type.Optional(Type.Array(key, { maxItems: 32 })) }, { additionalProperties: false }), execute: execute(SETTINGS_READ) }),
    defineTool({ name: SETTINGS_UPDATE, label: "修改设置", executionMode: "sequential",
      description: "日常设置是小活，直接提交整批 changes，由用户本人确认。开关用布尔值，show: 只改导航显示。明暗跟随 Obsidian。清单外用 settings_read 查询去向，禁止传入密钥。查询受保护或清单外的设置时只传设置项名称，不传用户给的值，即使用户在对话中贴出 API Key，也不得复制到工具参数中。只有回执证实才报告生效。可用项：" + SETTINGS_TOOL_GUIDE,
      parameters: Type.Object({ changes: Type.Array(Type.Object({ key, value: Type.Union([Type.Boolean(), Type.Integer(), Type.String({ maxLength: 48 })]) },
        { additionalProperties: false }), { minItems: 1, maxItems: 32 }) }, { additionalProperties: false }), execute: execute(SETTINGS_UPDATE) })
  ];
}
