import { getDesktopUtil } from "../../platform/desktop-runtime";
import { Type } from "@earendil-works/pi-ai";
import { defineTool, type ToolCallEvent, type ToolResultEvent, type ToolDefinition } from "@earendil-works/pi-coding-agent";
import type { PiVaultAdditionalToolSecurityPort } from "./pi-vault-tool-security-extension";
import { secureVaultToolResult, EchoInkVaultToolEgressPolicy } from "./vault-tool-result-safety";
import { normalizeJsonValue, canonicalJsonStringify, confirmAndConsumeApprovalTicket, type JsonValue, type ApprovalOperationContract, type FileApprovalTicketStore, type WriteToolAuthorizationContext } from "./tool-authorization";
import type { FileDomainReceiptStore } from "./domain-receipt-store";
import type { PiWorkspaceAccess } from "./pi-workspace-access";
import { OBSIDIAN_CLI_COMMANDS, normalizeObsidianCliRequest, obsidianCliEffect, type ObsidianCliRequest, type ObsidianCliEffect } from "./obsidian-cli-policy";
import { PI_FINANCE_TOOL_IDS, isFinanceTool, normalizeFinanceToolRequest, financeToolEffect, financeIntentWithJudgment, type PiFinanceToolId } from "./finance-tool-policy";
import { getDecisionClient } from "../../membership/decision-client";
import { createPiFinanceToolDefinitions } from "./pi-finance-tool-definitions";
import { FinanceLocationConflict, financeValueVersion } from "../../lifestyle/finance-operation-types";
import { PiObsidianReadDeadline } from "./pi-obsidian-read-deadline";

const { isDeepStrictEqual } = getDesktopUtil();
export { OBSIDIAN_CLI_COMMANDS, normalizeObsidianCliRequest, type ObsidianCliRequest } from "./obsidian-cli-policy";

export const PI_OBSIDIAN_TOOL_IDS = ["obsidian_context", "obsidian_cli", "obsidian_plugin_search", ...PI_FINANCE_TOOL_IDS] as const;
export type PiObsidianToolId = typeof PI_OBSIDIAN_TOOL_IDS[number];
export interface ObsidianCliResult {
  available: boolean;
  engine: "obsidian-official-cli" | "echoink-finance-service";
  command: string;
  status: "completed" | "empty" | "unsupported" | "unavailable" | "failed" | "cancelled" | "truncated" | "uncertain";
  output?: string; reason?: string; readbackVerified?: boolean; observedTargetVersion?: JsonValue;
  target?: JsonValue; backend?: string;
  data?: JsonValue; noEffectVerified?: boolean;
}
export interface PreparedObsidianOperation {
  effect: ObsidianCliEffect;
  target: JsonValue;
  targetVersion: JsonValue;
  preview: JsonValue;
  effectArgumentsSha256?: string;
  unavailable?: ObsidianCliResult;
  execute(signal?: AbortSignal, onEffectStarted?: () => Promise<void>): Promise<ObsidianCliResult>;
}
export interface ObsidianNativePort {
  context(): Promise<unknown>;
  prepare(request: ObsidianCliRequest, signal?: AbortSignal): Promise<PreparedObsidianOperation>;
  cli(request: ObsidianCliRequest, signal?: AbortSignal): Promise<ObsidianCliResult>;
  pluginSearch(query: string, limit: number, signal?: AbortSignal): Promise<unknown>;
  prepareFinance?(tool: PiFinanceToolId, args: unknown, operationSeed: string, signal?: AbortSignal): Promise<PreparedObsidianOperation>;
}
interface RunIdentity { vaultId: string; conversationId: string; piSessionId: string; productRunId: string }
export interface ObsidianApprovalInput extends RunIdentity {
  requestId: string; toolCallId: string; toolId: "obsidian_cli" | "finance_record" | "finance_budget" | "finance_bill"; target: JsonValue; preview: JsonValue; signal: AbortSignal | undefined;
  /** Live presentation only; never part of the authorization Ticket. */
  deleteAction?: boolean;
}
export interface PiObsidianSecurityOptions {
  assertToolAllowed?(toolName: string, args: Readonly<Record<string, unknown>>, resolvedTarget?: unknown): Promise<void>;
  currentAccess?: () => PiWorkspaceAccess | null | undefined;
  currentRunIdentity?: () => RunIdentity;
  currentUserEntry?: () => { entryId: string; text: string; financeWrite?: number };
  approvals?: FileApprovalTicketStore;
  receipts?: FileDomainReceiptStore;
  confirmation?: { confirm(input: ObsidianApprovalInput): Promise<boolean> };
  onApprovalExpired?(): void;
  readTimeoutMs?: number;
  userId?: string; deviceId?: string;
}
interface NativeCall {
  toolName: PiObsidianToolId;
  input: Record<string, unknown>;
  effect: ObsidianCliEffect;
  state: "authorized" | "consumed" | "result_ready";
  prepared?: PreparedObsidianOperation;
  authorization?: Readonly<WriteToolAuthorizationContext>;
  identity?: RunIdentity;
  result?: unknown;
  isError?: boolean;
}
function argumentsFor(tool: string, input: unknown): Record<string, unknown> {
  if (!PI_OBSIDIAN_TOOL_IDS.some(name => name === tool) || !input || typeof input !== "object" || Array.isArray(input)) throw new Error("obsidian_invalid_request");
  const args = input as Record<string, unknown>;
  if (tool === "obsidian_context") { if (Object.keys(args).length) throw new Error("obsidian_invalid_request"); return {}; }
  if (isFinanceTool(tool)) return { ...normalizeFinanceToolRequest(tool, args) };
  if (tool === "obsidian_plugin_search") {
    if (Object.keys(args).some(key => !["query", "limit"].includes(key)) || typeof args.query !== "string" || !args.query.trim() || args.query.length > 200 || /[\0\r\n]/u.test(args.query)
      || args.limit !== undefined && (!Number.isSafeInteger(args.limit) || Number(args.limit) < 1 || Number(args.limit) > 20)) throw new Error("obsidian_invalid_request");
    return { query: args.query, limit: args.limit ?? 10 };
  }
  return { ...normalizeObsidianCliRequest(args) };
}
/** Native operations share exact single-consume Tickets, confirmation UI and durable Receipts. */
export class PiObsidianToolSecurity implements PiVaultAdditionalToolSecurityPort {
  readonly toolName = PI_OBSIDIAN_TOOL_IDS[0];
  readonly toolNames = PI_OBSIDIAN_TOOL_IDS;
  private readonly calls = new Map<string, NativeCall>();
  private readonly seen = new Set<string>();
  private port?: ObsidianNativePort;
  readonly readDeadline: PiObsidianReadDeadline;
  constructor(private readonly options: PiObsidianSecurityOptions = {}) {
    this.readDeadline = new PiObsidianReadDeadline(id => this.calls.delete(id), options.readTimeoutMs);
  }
  bindPort(port: ObsidianNativePort): void {
    if (this.port && this.port !== port) throw new Error("obsidian_port_already_bound");
    this.port = port;
  }
  async handleToolCall(event: ToolCallEvent, signal?: AbortSignal) {
    if (this.seen.has(event.toolCallId)) return { block: true as const, reason: "authorization_failed" };
    this.seen.add(event.toolCallId);
    try {
      if (signal?.aborted) throw new Error("approval_cancelled");
      const input = argumentsFor(event.toolName, event.input);
      await this.options.assertToolAllowed?.(event.toolName, input);
      const request = event.toolName === "obsidian_cli" ? normalizeObsidianCliRequest(input) : undefined;
      const financeTool = isFinanceTool(event.toolName) ? event.toolName : undefined;
      const financeRequest = financeTool ? normalizeFinanceToolRequest(financeTool, input) : undefined;
      const effect = request ? obsidianCliEffect(request) : financeTool ? financeToolEffect(financeTool, financeRequest!) : "read";
      if (request && effect === "read") signal?.throwIfAborted();
      const access = this.options.currentAccess?.();
      if (effect !== "read" && (!access || access.mode === "plan" || access.permission === "read-only")) throw new Error("tool_policy_blocked");
      const call: NativeCall = { toolName: event.toolName as PiObsidianToolId, input, effect, state: "authorized" };
      if (request || financeTool) {
        if (!this.port) throw new Error("authorization_failed");
        const entry = this.options.currentUserEntry?.();
        const identityForSeed = this.options.currentRunIdentity?.();
        call.prepared = request ? await this.port.prepare(request, signal) : financeTool === "finance_query" && financeRequest!.action === "operations"
          ? { effect: "read", target: null, targetVersion: null, preview: null, execute: async () => {
            if (!this.options.receipts || !identityForSeed) throw new Error("authorization_failed");
            const check = await this.port!.prepareFinance!("finance_query", { action: "catalog" }, "read-only-receipt-check", signal);
            await check.execute(signal);
            const rows = (await this.options.receipts.listUiViews({ conversationId: identityForSeed.conversationId })).filter(r => isFinanceTool(r.toolId));
            const operations = await Promise.all(rows.map(async r => ({ operationIdentity: r.operationIdentity, status: r.receipt?.status ?? "uncertain", operation: await this.options.receipts!.readOperation(r.operationIdentity),
              ...(r.receipt ? { readback: r.receipt.readback, safeSummary: r.receipt.safeSummary, recoveryState: r.receipt.recoveryState } : {}) })));
            return { available: true, engine: "echoink-finance-service", command: "finance_query.operations", status: "completed", data: normalizeJsonValue({ operations }) };
          } }
          : await this.port.prepareFinance!(financeTool!, input, `${identityForSeed?.conversationId}:${entry?.entryId}:${event.toolCallId}`, signal);
        if (effect !== call.prepared.effect) throw new Error("authorization_failed");
        await this.options.assertToolAllowed?.(event.toolName, input, call.prepared.target);
        if (!call.prepared.unavailable && (effect === "note_write" || effect === "plugin_write")) {
          const { approvals, receipts, confirmation, currentRunIdentity, userId, deviceId } = this.options;
          if (!approvals || !receipts || !confirmation || !currentRunIdentity || !userId || !deviceId) throw new Error("authorization_failed");
          const identity = currentRunIdentity();
          if (identity.vaultId !== approvals.vaultId) throw new Error("authorization_failed");
          call.identity = { ...identity };
          const prior = await receipts.listUiViews({ conversationId: identity.conversationId });
          for (const row of prior.filter(row => row.toolId === event.toolName && (financeTool || !row.receipt || row.receipt.status === "uncertain"))) {
            const operation = await receipts.readOperation(row.operationIdentity);
            if (financeTool) {
              const savedVersion = operation?.targetVersion as Record<string, JsonValue> | null;
              const sameInput = savedVersion?.argumentsSha256 === call.prepared.effectArgumentsSha256;
              const sameIntent = savedVersion?.intentEntryId === entry?.entryId || operation?.productRunId === identity.productRunId || /重试|再执行|继续刚才|retry|try again/iu.test(entry?.text ?? "");
              if (operation && sameInput && sameIntent && operation.effectState !== "authorized") throw new Error(row.receipt?.status === "completed" ? "finance_operation_already_completed_query" : "finance_previous_result_uncertain_do_not_retry");
              continue;
            }
            const fingerprint = (version: JsonValue) => version && typeof version === "object" && !Array.isArray(version) ? (version as Record<string, JsonValue>).effectArgumentsSha256 : undefined;
            if (operation && operation.effectState !== "authorized" && canonicalJsonStringify(operation.resolvedTarget) === canonicalJsonStringify(call.prepared.target)
              && (!fingerprint(operation.targetVersion) || fingerprint(operation.targetVersion) === fingerprint(call.prepared.targetVersion))) throw new Error("obsidian_cli_previous_result_uncertain_do_not_retry");
          }
          const contract: ApprovalOperationContract = {
            ...identity, toolCallId: event.toolCallId, toolId: event.toolName as "obsidian_cli" | "finance_record" | "finance_budget" | "finance_bill", userId, deviceId,
            toolVersion: financeTool ? "finance-operations-v1" : "obsidian-public-cli-v1", policyVersion: financeTool ? "finance-intent-policy-v1" : "obsidian-cli-policy-v1",
            normalizedArguments: normalizeJsonValue(input), resolvedTarget: call.prepared.target,
            targetVersion: financeTool ? normalizeJsonValue({ domainVersion: call.prepared.targetVersion, intentEntryId: entry?.entryId ?? null, argumentsSha256: call.prepared.effectArgumentsSha256 ?? financeValueVersion(input) }) : call.prepared.targetVersion,
            preview: call.prepared.preview
          };
          let renewed = false;
          call.authorization = await confirmAndConsumeApprovalTicket({
            approvals, contract, signal,
            onExpired: () => { renewed = true; this.options.onApprovalExpired?.(); },
            // 智能判断是第二道把关：正则漏掉但很有把握是记账时放行；正则说是但很有把握不是时先问用户。
            confirm: async ticket => !renewed && !!(financeTool && entry?.entryId
              && financeIntentWithJudgment(financeTool, financeRequest!, entry.text, entry.financeWrite, getDecisionClient()?.thresholds()))
              || await confirmation.confirm({ ...identity, toolId: contract.toolId as ObsidianApprovalInput["toolId"], requestId: ticket.ticketId, toolCallId: event.toolCallId, target: ticket.resolvedTarget, preview: ticket.preview,
                ...(request?.command === "plugin:uninstall" || financeTool === "finance_record" && financeRequest?.action === "delete" ? { deleteAction: true } : {}), signal })
          });
          await receipts.beginAuthorizedOperation(call.authorization);
        }
      }
      if (request && effect === "read") signal?.throwIfAborted();
      this.calls.set(event.toolCallId, call);
    } catch (error) {
      if (isFinanceTool(event.toolName) && error instanceof FinanceLocationConflict) return { block: true as const, reason: error.message };
      const code = error instanceof Error ? error.message : "tool_policy_blocked";
      return { block: true as const, reason: ["approval_denied", "approval_cancelled", "authorization_failed"].includes(code) || /^obsidian_[a-z_]+$/u.test(code) || /^finance_/u.test(code) ? code : "tool_policy_blocked" };
    }
  }
  consume(id: string, tool: PiObsidianToolId, input: unknown): NativeCall {
    const call = this.calls.get(id);
    if (!call || call.state !== "authorized" || call.toolName !== tool || !isDeepStrictEqual(call.input, argumentsFor(tool, input))) throw new Error("obsidian_authorization_failed");
    if (call.identity && !isDeepStrictEqual(call.identity, this.options.currentRunIdentity?.())) throw new Error("obsidian_authorization_failed");
    const access = this.options.currentAccess?.();
    if (call.effect !== "read" && (!access || access.mode === "plan" || access.permission === "read-only")) throw new Error("tool_policy_blocked");
    call.state = "consumed";
    return call;
  }
  async execute(id: string, tool: PiObsidianToolId, input: unknown, signal?: AbortSignal): Promise<void> {
    const pending = this.calls.get(id);
    await this.options.assertToolAllowed?.(tool, argumentsFor(tool, input), pending?.prepared?.target);
    const call = this.consume(id, tool, input);
    let started = false;
    let result: unknown;
    try {
      if (signal?.aborted) throw new Error("obsidian_cli_cancelled");
      if (tool === "obsidian_context") result = await this.port!.context();
      else if (tool === "obsidian_plugin_search") result = await this.port!.pluginSearch(String(call.input.query), Number(call.input.limit), signal);
      else result = await call.prepared!.execute(signal, async () => {
        if (signal?.aborted) throw new Error("obsidian_cli_cancelled");
        await this.options.assertToolAllowed?.(tool, call.input, call.prepared?.target);
        if (call.authorization) await this.options.receipts!.markEffectStarted(call.authorization.operationIdentity);
        started = true;
      });
    } catch (error) {
      result = { status: started ? "uncertain" : signal?.aborted ? "cancelled" : "failed", reason: started ? "obsidian_cli_result_uncertain_do_not_retry" : error instanceof Error ? error.message : "obsidian_cli_failed" };
    }
    if (call.authorization) {
      const value = result as Partial<ObsidianCliResult>;
      const verified = value.readbackVerified === true;
      const status = started ? value.status === "completed" && verified ? "completed" : value.noEffectVerified ? "failed" : "uncertain" : value.status === "cancelled" ? "cancelled" : "failed";
      try {
        if (started) await this.options.receipts!.markEffectCompleted(call.authorization.operationIdentity);
        await this.options.receipts!.persistReceipt({
          operationIdentity: call.authorization.operationIdentity, status,
          safeSummary: normalizeJsonValue({ source: "echoink-obsidian", command: value.command ?? (typeof call.input.command === "string" ? call.input.command : call.toolName), status, readbackVerified: verified }),
          readback: { checkedAt: Date.now(), readbackVerified: verified, observedTargetVersion: value.observedTargetVersion ?? null, safeSummary: verified ? "Target readback verified" : "Result not verified; do not retry automatically" }
        });
        result = { ...value, status, ...(status === "uncertain" ? { reason: isFinanceTool(tool) ? "finance_result_uncertain_query_original_operation" : "obsidian_cli_result_uncertain_do_not_retry" } : {}) };
      } catch { result = { ...value, status: "uncertain", reason: isFinanceTool(tool) ? "finance_receipt_uncertain_query_original_operation" : "obsidian_cli_receipt_uncertain_do_not_retry" }; }
    }
    call.result = result;
    const status = (result as { status?: string })?.status;
    call.isError = !!status && !["completed", "empty"].includes(status);
    call.state = "result_ready";
  }
  async handleToolResult(event: ToolResultEvent) {
    const call = this.calls.get(event.toolCallId);
    this.calls.delete(event.toolCallId);
    const valid = call?.toolName === event.toolName && call?.state === "result_ready";
    const result = await secureVaultToolResult({ toolId: event.toolName, effectType: call?.effect === "note_write" || call?.effect === "plugin_write" ? "user_write" : "read", egressPolicy: "echoink-configured-provider-v1", value: valid ? call.result : { error: "obsidian_authorization_failed" }, sizeLimitBytes: 32_000, egress: new EchoInkVaultToolEgressPolicy() });
    return { content: [{ type: "text" as const, text: result.text }], details: { source: "echoink-obsidian", toolCallId: event.toolCallId, effect: call?.effect, status: (call?.result as { status?: string })?.status, readbackVerified: (call?.result as ObsidianCliResult)?.readbackVerified, truncated: result.truncated }, isError: !valid || call?.isError === true || result.truncated };
  }
}
export function createPiObsidianToolDefinitions(port: ObsidianNativePort, security: PiObsidianToolSecurity): ToolDefinition[] {
  security.bindPort(port);
  const text = () => ({ content: [{ type: "text" as const, text: "obsidian_result_pending_safety" }], details: {} });
  const strings = Object.fromEntries(["path", "file", "folder", "query", "ext", "name", "title", "view", "content", "id", "ref", "info", "format", "sort", "filter", "status", "paneType"].map(key => [key, Type.Optional(Type.String({ minLength: 1, maxLength: key === "content" ? 24_000 : 1_000 }))]));
  const flags = Object.fromEntries("total counts verbose active daily done todo case words characters resolve newtab open inline versions enable".split(" ").map(key => [key, Type.Optional(Type.Boolean())]));
  const numbers = Object.fromEntries(["limit", "line", "version", "from", "to"].map(key => [key, Type.Optional(Type.Integer({ minimum: 1, maximum: key === "limit" ? 20 : 1_000_000 }))]));
  return [defineTool({ name: "obsidian_context", label: "读取原生日记设置", description: "用户明确要保存日记时读取原生目录、日期格式、模板和当天精确路径。只读。", parameters: Type.Object({}, { additionalProperties: false }), execute: async (id, args, signal) => { await security.execute(id, "obsidian_context", args, signal); return text(); } }),
    defineTool({ name: "obsidian_cli", label: "Obsidian 官方命令", description: `调用官方公开 CLI，固定当前 Vault，支持 ${OBSIDIAN_CLI_COMMANDS.join("/")}。参数严格按对应命令校验，task 只查询。查询无需确认；笔记和插件副作用沿用确认与回执，Plan/只读禁止副作用。文件命令需精确 path 或唯一 file；base:views 需 path 且活动 Base 匹配；base:create 新增记录，财务账本须带 finance 对象并由现有财务服务写入。自身停用/卸载/重载拒绝。结果不确定时不要重试，先查询核对。CLI read 不提供 expectedVersion；原生 note_create/note_update/metadata_update 保留。CLI 不可用时说明原因。插件公开目录搜索另用 obsidian_plugin_search。`,
      parameters: Type.Object({ command: Type.Union(OBSIDIAN_CLI_COMMANDS.map(name => Type.Literal(name))), ...strings, ...flags, ...numbers,
        finance: Type.Optional(Type.Object({ date: Type.String(), merchant: Type.Optional(Type.String()), amountCents: Type.Integer({ minimum: 1 }), kind: Type.Union([Type.Literal("expense"), Type.Literal("income"), Type.Literal("refund"), Type.Literal("transfer")]), ...Object.fromEntries(["category", "account", "description", "currency", "note", "billPlanId"].map(key => [key, Type.Optional(Type.String())])) }, { additionalProperties: false }))
      }, { additionalProperties: false }), execute: async (id, args, signal) => { await security.execute(id, "obsidian_cli", args, signal); return text(); } }),
    defineTool({ name: "obsidian_plugin_search", label: "搜索 Obsidian 社区插件", description: "只读搜索 Obsidian 官方社区插件目录，返回已核实插件 ID、名称、作者、说明和仓库。已安装 plugins 清单不等于目录搜索；搜索不安装，后续安装用 obsidian_cli plugin:install 并确认。", parameters: Type.Object({ query: Type.String({ minLength: 1, maxLength: 200 }), limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 20 })) }, { additionalProperties: false }), execute: async (id, args, signal) => { await security.execute(id, "obsidian_plugin_search", args, signal); return text(); } }), ...createPiFinanceToolDefinitions(security)];
}
