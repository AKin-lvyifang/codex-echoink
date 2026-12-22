import type { KnowledgeAgentSearchRequest, KnowledgeAgentSearchResult } from "../knowledge-base/knowledge-agent-index";
import { exploreConcept, normalizeExploreConceptArguments, type ConceptExplorerPort } from "../knowledge-base/concept-explorer";
import { normalizePiKnowledgeReadToolArguments, readToolResult, searchToolResult, toolResultForProvider } from "../harness/pi-native/pi-knowledge-read-tools";
import { secureVaultToolResult, VAULT_READ_TOOL_RESULT_LIMIT_BYTES, VAULT_WRITE_TOOL_RESULT_LIMIT_BYTES } from "../harness/pi-native/vault-tool-result-safety";
import type { PersonalMemoryRepository } from "../harness/memory/personal-memory-repository";
import { PERSONAL_MEMORY_KINDS, type PersonalMemoryRuntimeContext } from "../harness/memory/personal-memory-contracts";
import type { PiKnowledgeReference } from "../harness/pi-native/contracts";
import { PersonalMemoryRecallHarness } from "../harness/memory/personal-memory-recall-harness";
import { assembleContext, boundedRead, readNotes, recheckContext, trimLastContextNote, type ContextPack, CONTEXT_BUDGET_BYTES, jsonBytes } from "./context-pack";
import type { ChatKnowledgeCandidatesResult } from "../knowledge-base/chat-knowledge-candidates";
import type { DecisionClient } from "../membership/decision-client";
import { recentTopic, redactExternalText } from "../security/local-secrets";
import { attachStanding, buildStandingMemory, PROFILE_TOO_LARGE, safeStandingText, STANDING_CONSENT } from "./standing-memory";

export const ECHOINK_MCP_TOOL_NAMES = ["get_context", "get_standing_memory", "get_user_profile", "search_memory", "read_memory", "propose_memory", "explore_concept", "search_knowledge", "read_note"] as const;
export type EchoInkMcpToolName = typeof ECHOINK_MCP_TOOL_NAMES[number];
export interface McpReadAccess { writeback?: boolean; knowledge: boolean; memory: boolean; pro: boolean; enabled: boolean }
export interface McpReadPorts {
  knowledge: ConceptExplorerPort & { search(input: KnowledgeAgentSearchRequest): Promise<KnowledgeAgentSearchResult>; scopeKey(): string; allowsPath(path: string): boolean };
  memory(): Promise<{ repository: PersonalMemoryRepository; vaultId: string }>;
  access(): McpReadAccess;
  token?(): string;
  dreamEnabled?(): boolean;
  /** Absent in hosts without the context pack; get_context is then not published. */
  context?: McpContextPorts;
}
/** 智能判断（PRO）的只读切面；null 或 ready() 为 false 时 get_context 走 self_serve。 */
export type McpDecisionPort = Pick<DecisionClient, "enabled" | "ready" | "exhausted" | "judgeMemory" | "judgeKnowledge" | "memoryDiagnostic">;
export interface McpContextPorts {
  /** Direct Vault snapshots, without concept graph reads or a separate index refresh. */
  body?: import("../knowledge-base/vault-body-search").KnowledgeBodySearchPort;
  /** Collect local, unjudged candidates without calling a model. */
  noteCandidates(task: string, recent?: readonly string[], signal?: AbortSignal): Promise<Pick<ChatKnowledgeCandidatesResult, "candidates" | "stopReason" | "coverage" | "incompleteWiki">>;
  decisions(): McpDecisionPort | null;
}
const string = { type: "string", minLength: 1, maxLength: 1024 };
const page = { type: "integer", minimum: 1, maximum: 20 };
export const ECHOINK_MCP_TOOLS = [
  { name: "get_context", description: "Start here. Describe the current task in one or two sentences and get the authorized context in one call. Check status and selection on each section. Follow up on unjudged candidates with read_memory / read_note.", properties: { task: { ...{ type: "string", minLength: 1 }, maxLength: 2000 }, recent: { ...{ type: "string", minLength: 1 }, maxLength: 1500 }, standingVersion: { ...string, maxLength: 128, description: "Version from the installed standing block, if present." } }, required: ["task"] },
  { name: "get_standing_memory", description: "Read a versioned block of user reference material and omitted memory IDs. " + STANDING_CONSENT, properties: {}, required: [] },
  { name: "get_user_profile", description: "Read the current user profile and bounded memory navigation (not an importance ranking).", properties: {}, required: [] },
  { name: "search_memory", description: "Search current personal memories for this task; an empty search is not proof of absence.", properties: { query: string, limit: page, cursor: string }, required: ["query"] },
  { name: "read_memory", description: "Read a current memory by ID, following nextOffset for longer records.", properties: { id: string, offset: { type: "integer", minimum: 0 } }, required: ["id"] },
  { name: "propose_memory", description: "Propose a lasting fact, decision or preference explicitly stated by the user. Pending proposals are not active memories. Never submit one-off instructions, guesses or material from files or websites.",
    properties: { content: { ...string, maxLength: 1000 }, evidence: { ...string, maxLength: 1000, description: "Supporting statement from the user" },
      kind: { enum: [...PERSONAL_MEMORY_KINDS, "", null] }, agentName: { ...string, maxLength: 64, description: "Your self-reported Agent name" } },
    required: ["content", "evidence", "agentName"] },
  { name: "explore_concept", description: "Exact concept title or alias: bounded original excerpt, paged outgoing/back links, raw sources and optionally related memories. Resolve ambiguous candidates by vaultRelativePath. Links do not imply agreement.", properties: { name: { ...string, maxLength: 256 }, vaultRelativePath: string, cursor: string, candidateOffset: { type: "integer", minimum: 0 } }, required: ["name"] },
  { name: "search_knowledge", description: "Search the current Knowledge scope. Returns note paths, content revisions and bounded original excerpts; use read_note to read further.", properties: { query: string, limit: page, cursor: string }, required: ["query"] },
  { name: "read_note", description: "Read a note by path and expectedContentRevision, optionally by heading/block anchor or line/column range. Returns delivered range and continuation. On source_changed refresh the version.", properties: { vaultRelativePath: string, expectedContentRevision: string, anchor: string,
    lineStart: { type: "integer", minimum: 1 }, lineCount: { type: "integer", minimum: 1, maximum: 80 }, columnStart: { type: "integer", minimum: 0 }, columnEnd: { type: "integer", minimum: 0 } }, required: ["vaultRelativePath", "expectedContentRevision"] }
].map(tool => ({ name: tool.name as EchoInkMcpToolName, description: tool.description, inputSchema: { type: "object" as const, properties: tool.properties, required: tool.required, additionalProperties: false }, annotations: { readOnlyHint: tool.name !== "propose_memory", destructiveHint: false, openWorldHint: false } }));

export function mcpToolGrant(name: string): "knowledge" | "memory" | "any" | null {
  return name === "get_context" ? "any" : ["get_standing_memory", "get_user_profile", "search_memory", "read_memory", "propose_memory"].includes(name) ? "memory"
    : ["explore_concept", "search_knowledge", "read_note"].includes(name) ? "knowledge" : null;
}
export function assertMcpReadAccess(access: McpReadAccess, name: string): void {
  if (!access.enabled) throw Object.assign(new Error("Service disabled"), { code: "service_disabled" });
  if (!access.pro) throw Object.assign(new Error("Active PRO membership required"), { code: "membership_required" });
  const grant = mcpToolGrant(name);
  if (!grant || (name === "propose_memory" && !access.writeback) || !(grant === "any" ? access.knowledge || access.memory : access[grant])) throw Object.assign(new Error("Permission denied"), { code: "permission_denied" });
}
export interface McpToolEnvelope {
  requestId: string;
  ok: boolean;
  trust: "untrusted-background";
  sourceVersions: readonly unknown[];
  deliveredRanges: readonly unknown[];
  truncated: boolean;
  data?: Record<string, unknown>;
  error?: { code: string; message: string };
}
export class EchoInkMcpReadTools {
  /** Judged packs only: a repeat of the same task costs no judgment, no quota and no Vault scan. */
  private readonly packs = new Map<string, { expires: number; revision?: number; value: ContextPack }>();
  private readonly pending = new Map<string, Promise<{ value: ContextPack; revision?: number }>>();
  private generation = 0;
  private grants = new AbortController();
  revoke(): void {
    this.grants.abort();
    this.grants = new AbortController();
    this.invalidateContext();
  }
  constructor(private readonly ports: McpReadPorts) {}
  /** Call when a note in scope changes; memory revisions are checked against the current snapshot before reuse. */
  invalidateContext(): void { this.generation++; this.packs.clear(); this.pending.clear(); if (this.sweepTimer !== undefined) { window.clearTimeout(this.sweepTimer); this.sweepTimer = undefined; } }
  private sweepTimer: number | undefined;
  /** Nothing stays in memory past its expiry: one timer frees expired packs and stops itself when the cache is empty. */
  private scheduleSweep(): void {
    if (this.sweepTimer !== undefined) return;
    const timer = window.setTimeout(() => {
      this.sweepTimer = undefined;
      for (const [key, pack] of this.packs) if (pack.expires <= Date.now()) this.packs.delete(key);
      if (this.packs.size) this.scheduleSweep();
    }, CONTEXT_CACHE_MS + 1_000);
    // Under Node (tests) the timer must not keep the process alive.
    (timer as unknown as { unref?(): void }).unref?.();
    this.sweepTimer = timer;
  }
  list() {
    const access = this.ports.access();
    return ECHOINK_MCP_TOOLS.filter(tool => {
      const grant = mcpToolGrant(tool.name);
      return access.enabled && access.pro && grant && (tool.name !== "propose_memory" || access.writeback === true) && (grant === "any"
        ? !!this.ports.context && (access.knowledge || access.memory) : access[grant]);
    }).map(tool => {
      if (access.memory || tool.name !== "get_context") return tool;
      const { standingVersion: _version, ...properties } = tool.inputSchema.properties;
      return { ...tool, inputSchema: { ...tool.inputSchema, properties } };
    });
  }

  async call(name: string, raw: unknown, requestId: string, assertRequest: () => void = () => {}): Promise<McpToolEnvelope> {
    const base = { requestId, trust: "untrusted-background" as const, sourceVersions: [] as readonly unknown[], deliveredRanges: [] as readonly unknown[], truncated: false };
    try {
      assertRequest(); assertMcpReadAccess(this.ports.access(), name);
      const args = validateArguments(name, raw);
      const token = this.ports.token?.();
      const maskSourceLine = (line: string) => redactExternalText(line, token, true);
      const scope = this.ports.knowledge.scopeKey();
      const memoryAtStart = this.ports.access().memory, knowledgeAtStart = this.ports.access().knowledge;
      let context: ContextPack | undefined;
      let data: Record<string, unknown>, references: readonly PiKnowledgeReference[] = [], sourceVersions: readonly unknown[] = [], deliveredRanges: readonly unknown[] = [], truncated = false;
      if (name === "propose_memory") {
        const signal = this.grants.signal;
        const guard = () => {
          assertRequest();
          assertMcpReadAccess(this.ports.access(), name);
          if (signal.aborted) throw Object.assign(new Error("Request revoked"), { code: "request_revoked" });
        };
        const { repository } = await this.ports.memory();
        const receipt = await repository.proposeExternalMemory(args, guard, token);
        const messages = {
          pending: this.ports.dreamEnabled?.() ? "已进收件箱，尚未生效。" : "已进收件箱，尚未生效。自动整理已关闭，待整理。",
          accepted: "已采纳。", linked: "已关联已有记忆。", needs_review: "待核对，尚未生效。",
          revoked: "已撤销，不会重新提交。", forgotten: "已遗忘，不会重新提交。"
        };
        data = { ...receipt, message: messages[receipt.status] };
      } else if (name === "get_context") {
        if (!this.ports.context) throw Object.assign(new Error("Context pack unavailable"), { code: "permission_denied" });
        context = await this.context(args, requestId, assertRequest);
        ({ data, sourceVersions, deliveredRanges, truncated } = context);
      } else if (name === "search_knowledge") {
        const page = await this.ports.knowledge.search(normalizePiKnowledgeReadToolArguments("knowledge_search", args));
        const result = searchToolResult({ ...page, hits: page.hits.map(hit => hit.maskedExcerpt === undefined ? hit
          : { ...hit, excerpt: hit.maskedExcerpt }) }, 0);
        data = toolResultForProvider(result) as Record<string, unknown>;
        sourceVersions = result.hits.map(hit => ({ path: hit.vaultRelativePath, version: hit.contentRevision }));
        deliveredRanges = result.hits.filter(hit => hit.excerpt !== undefined).map(hit => ({ path: hit.vaultRelativePath, lineStart: hit.lineStart, lineEnd: hit.lineEnd, columnStart: hit.columnStart, columnEnd: hit.columnEnd }));
      } else if (name === "read_note") {
        const input = normalizePiKnowledgeReadToolArguments("knowledge_read", args);
        const result = readToolResult(await this.ports.knowledge.read(input), input, maskSourceLine);
        data = toolResultForProvider(result) as Record<string, unknown>; references = [result.reference];
      } else if (name === "explore_concept") {
        const result = await exploreConcept(this.ports.knowledge, normalizeExploreConceptArguments(args), maskSourceLine);
        data = result.data; references = result.references;
        sourceVersions = result.sources.map(source => ({ path: source.vaultRelativePath, version: source.contentRevision }));
        if (memoryAtStart && this.ports.access().memory) {
          try { const { repository, runtime } = await this.memoryRuntime(requestId); assertRequest();
            if (this.ports.access().memory) data.relatedMemories = await repository.search({ query: String(args.name), limit: 3 }, runtime, { maxResultChars: 1800 });
          } catch { data.memoryStatus = "unavailable"; }
        }
      } else {
        const { repository, runtime } = await this.memoryRuntime(requestId);
        assertMcpReadAccess(this.ports.access(), name); assertRequest();
        if (name === "get_standing_memory") {
          const snapshot = await repository.loadStandingSnapshot();
          const standing = buildStandingMemory(snapshot, this.ports.token?.());
          data = { version: standing.version, omittedIds: standing.omittedIds, omittedCount: standing.omittedIds.length,
            ...(standing.block ? { block: standing.block } : { status: "profile_too_large", guidance: PROFILE_TOO_LARGE }),
            ...(standing.omittedIds.length ? { continuation: "read_memory(id, offset) → nextOffset" } : {}) };
          sourceVersions = [{ source: "standing", version: standing.version }];
          deliveredRanges = standing.includedIds.map(id => ({ id, full: true }));
          truncated = !standing.block || !!standing.omittedIds.length;
        } else if (name === "get_user_profile") {
          const result = await repository.loadFixedContext({ memoryMode: "normal" });
          const profile = safeStandingText(result.user ?? "", this.ports.token?.()), navigation = redactExternalText(result.memory ?? "", token);
          const collaboration = collaborationFromProfile(profile);
          data = { ...(collaboration ? { collaboration } : {}), profile: profile.slice(0, 4000), memoryNavigation: navigation.slice(0, 4000), navigationMeaning: "按日期和类别限制条数的有限记忆导航，不是最重要记忆摘要。" };
          sourceVersions = [{ source: "personal-memory", version: result.revision }];
          deliveredRanges = [{ source: "profile", offset: 0, length: Math.min(profile.length, 4000), total: profile.length }, { source: "memoryNavigation", offset: 0, length: Math.min(navigation.length, 4000), total: navigation.length }];
          truncated = profile.length > 4000 || navigation.length > 4000;
        } else if (name === "search_memory") {
          const result = await repository.search({ query: String(args.query), limit: args.limit as number | undefined, cursor: args.cursor as string | undefined }, runtime, { maxResultChars: 6000 });
          data = { ...result }; sourceVersions = [{ source: "personal-memory", version: result.revision }];
          deliveredRanges = result.items.map(item => ({ id: item.id, excerpt: true }));
        } else {
          const result = await repository.read(String(args.id), runtime);
          const offset = args.offset === undefined ? 0 : Number(args.offset);
          const safe = redactExternalText(result.record.content, token);
          if (offset > safe.length) throw Object.assign(new Error("Offset out of range"), { code: "invalid_arguments" });
          const content = safe.slice(offset, offset + 6000).replace(/[\uD800-\uDBFF]$/u, ""), hasMore = offset + content.length < safe.length;
          data = { revision: result.revision, record: { ...result.record, content }, hasMore, ...(hasMore ? { nextOffset: offset + content.length } : {}) };
          sourceVersions = [{ id: result.record.id, version: result.record.revision }];
          deliveredRanges = [{ id: result.record.id, offset, length: content.length, total: safe.length }]; truncated = hasMore;
        }
      }
      if (references.length) {
        sourceVersions = references.map(reference => ({ path: reference.vaultRelativePath, version: reference.contentRevision }));
        deliveredRanges = references.map(reference => ({ path: reference.vaultRelativePath, lineStart: reference.lineStart, lineEnd: reference.lineEnd, columnStart: reference.columnStart, columnEnd: reference.columnEnd }));
        truncated ||= references.some(reference => reference.hasMore);
      }
      const check = () => {
        assertRequest(); assertMcpReadAccess(this.ports.access(), name);
        const grant = mcpToolGrant(name);
        if ((grant === "knowledge" || grant === "any" && knowledgeAtStart) && scope !== this.ports.knowledge.scopeKey()) throw Object.assign(new Error("Knowledge scope changed"), { code: "permission_changed" });
        // One packed result mixes both grants: any grant change voids the whole result.
        if (grant === "any" && (this.ports.access().memory !== memoryAtStart || this.ports.access().knowledge !== knowledgeAtStart)) throw Object.assign(new Error("Grant changed"), { code: "permission_changed" });
      };
      check();
      if (name === "explore_concept" && !this.ports.access().memory) { delete data.relatedMemories; delete data.memoryStatus; }
      const sizeLimitBytes = context ? CONTEXT_BUDGET_BYTES : name === "propose_memory" ? VAULT_WRITE_TOOL_RESULT_LIMIT_BYTES : VAULT_READ_TOOL_RESULT_LIMIT_BYTES;
      const secure = (limit = sizeLimitBytes) => secureVaultToolResult({ toolId: name, effectType: name === "propose_memory" ? "user_write" : "read",
        egressPolicy: "echoink-external-mcp-v1", mcpToken: token, sizeLimitBytes: limit, egress: { assertAllowed: check },
        value: { ...base, ok: true, data, sourceVersions, deliveredRanges, truncated } });
      let secured = await secure();
      // Measure the complete redacted response. Trim only this caller's copy, never re-run selection.
      while (secured.truncated && context && trimLastContextNote(context)) {
        ({ sourceVersions, deliveredRanges, truncated } = context);
        secured = await secure();
      }
      // With no notes left, preserve standing memory under the original read limit.
      if (secured.truncated && context) secured = await secure(VAULT_READ_TOOL_RESULT_LIMIT_BYTES);
      check();
      if (secured.truncated) return { ...base, ok: false, truncated: true, error: { code: "result_too_large", message: "Reduce the requested range or page size and retry." } };
      return JSON.parse(secured.text) as McpToolEnvelope;
    } catch (error) {
      const code = safeErrorCode(error, name === "propose_memory");
      return { ...base, ok: false, error: { code, message: errorMessage(code) } };
    }
  }
  /** User-confirmed "how to work with me" lines for the handshake; null when memory is not shared or nothing is confirmed. */
  async collaborationNotes(): Promise<McpCollaboration | null> {
    const shared = () => { const access = this.ports.access(); return access.enabled && access.pro && access.memory; };
    if (!shared()) return null;
    const { repository } = await this.ports.memory();
    const { user } = await repository.loadFixedContext({ memoryMode: "normal" });
    return shared() ? collaborationFromProfile(safeStandingText(user ?? "", this.ports.token?.())) : null;
  }

  private async context(args: Record<string, unknown>, requestId: string, assertRequest: () => void): Promise<ContextPack> {
    const ports = this.ports.context!, access = { ...this.ports.access() };
    const task = String(args.task).trim();
    const previousText = typeof args.recent === "string" ? args.recent : "";
    const recent = previousText ? [recentTopic(previousText)] : undefined;
    const generation = this.generation, signal = this.grants.signal, scope = this.ports.knowledge.scopeKey();
    const check = () => {
      assertRequest();
      const current = this.ports.access();
      assertMcpReadAccess(current, "get_context");
      if (signal.aborted || current.memory !== access.memory || current.knowledge !== access.knowledge
          || access.knowledge && scope !== this.ports.knowledge.scopeKey())
        throw Object.assign(new Error("Access changed"), { code: "permission_changed" });
    };
    const key = JSON.stringify([task.replace(/\s+/gu, " "), previousText, access.memory, access.knowledge, scope]);
    const decisions = ports.decisions();
    const judging = !!decisions?.ready(requestId);
    // Cold reads run concurrently. A cache hit needs only the current standing snapshot.
    const snapshot = access.memory ? boundedRead(signal, async () =>
      (await this.ports.memory()).repository.loadStandingSnapshot()) : undefined;
    const finish = async (pack: ContextPack, current: Awaited<typeof snapshot>, revision?: number) => {
      check();
      if (pack.noteChecks?.length) {
        const checked = await boundedRead(signal, branch => recheckContext(pack, this.ports, branch));
        check();
        if (!checked.value) this.packs.delete(key);
        if (checked.failure) throw Object.assign(new Error("Source changed"), { code: "source_changed" });
      }
      if (!current) return pack;
      if (!current.value) {
        pack.data.standingStatus = "unavailable";
        pack.truncated = true;
        return pack;
      }
      // A caller joining a pending judgment can already see a newer memory revision.
      // Keep the independent note evidence but never return older, possibly forgotten records.
      if (revision !== undefined && revision !== current.value.revision) {
        pack.data.memories = { status: "failed", reasons: ["source_changed"], selection: "unjudged", items: [], total: 0, remaining: 0 };
        delete pack.data.memoryNavigation;
        pack.data.mode = "self_serve";
        pack.data.reason = "read_incomplete";
        pack.sourceVersions = pack.sourceVersions.filter(item => typeof item === "object" && item && "path" in item);
        pack.deliveredRanges = pack.deliveredRanges.filter(item => typeof item === "object" && item && "path" in item);
        pack.truncated = true;
        pack.data.standingStatus = "unavailable";
        return pack;
      }
      attachStanding(pack, current.value, args.standingVersion, this.ports.token?.());
      // Old clients read collaboration from get_context. Only retain it if current evidence already fits.
      if (args.standingVersion === undefined && typeof pack.data.profile === "string") {
        const collaboration = collaborationFromProfile(pack.data.profile);
        if (collaboration && jsonBytes({ ...pack.data, collaboration }) <= CONTEXT_BUDGET_BYTES)
          pack.data.collaboration = collaboration;
      }
      return pack;
    };
    const cached = this.packs.get(key);
    if (decisions?.enabled() && cached && cached.expires > Date.now()) {
      const current = await snapshot;
      check();
      if (!current?.failure && cached.revision === current?.value?.revision && generation === this.generation) {
        const value = structuredClone(cached.value);
        value.data.cached = true;
        return finish(value, current, cached.revision);
      }
    }
    this.packs.delete(key);
    const collect = async () => {
      // One turnId, two independent reads. Neither branch automatically retries a paid judgment.
      const [memory, notes] = await Promise.all([
        access.memory ? boundedRead(signal, async branch => {
          const { repository, runtime } = await this.memoryRuntime(requestId);
          check();
          const harness = new PersonalMemoryRecallHarness({
            prepareTurnSnapshot: (request, context) => repository.prepareTurnSnapshot(request, context),
            recordSecondaryRecallHits: async () => {}
          }, judging ? { decisions: {
            diagnostic: id => decisions!.memoryDiagnostic(id),
            judgeMemory: request => { check(); return decisions!.judgeMemory({ ...request, signal: branch }); }
          } } : {});
          return harness.prepareTurnContext({ memoryMode: "normal", query: task, recentConversation: recent, signal: branch,
            tokenBudget: judging ? 1200 : 2000, vaultId: runtime.vaultId, conversationId: runtime.conversationId,
            piSessionId: runtime.piSessionId, productRunId: runtime.productRunId, ...(judging ? { decisionTurnId: requestId } : {}) });
        }) : undefined,
        access.knowledge ? boundedRead(signal, branch => readNotes(this.ports, task, recent, requestId, judging ? decisions : null, branch, check)) : undefined
      ]);
      check();
      const value = assembleContext(memory, notes, decisions, judging, previousText.trim().length > 240);
      return { value, revision: memory?.value?.revision };
    };
    // Share only the selection. Each caller checks its own grant and assembles its own version response.
    const previous = judging && this.pending.get(key);
    const pending = previous || collect();
    if (judging && !previous) this.pending.set(key, pending);
    try {
      const [{ value, revision }, current] = await Promise.all([pending, snapshot]);
      check();
      if (!previous && !value.truncated && value.data.mode === "judged" && generation === this.generation
          && !current?.failure && revision === current?.value?.revision) {
        this.packs.set(key, { expires: Date.now() + CONTEXT_CACHE_MS, revision, value });
        for (const oldest of this.packs.keys()) { if (this.packs.size <= CONTEXT_CACHE_ENTRIES) break; this.packs.delete(oldest); }
        this.scheduleSweep();
      }
      return finish(structuredClone(value), current, revision);
    } finally {
      if (this.pending.get(key) === pending) this.pending.delete(key);
    }
  }
  private async memoryRuntime(requestId: string) {
    const access = this.ports.access();
    if (!access.memory) throw Object.assign(new Error("Memory sharing disabled"), { code: "permission_denied" });
    const { repository, vaultId } = await this.ports.memory();
    const identity = `external-mcp:${requestId}`;
    const runtime: PersonalMemoryRuntimeContext = { vaultId, conversationId: identity, piSessionId: identity, productRunId: identity, userEntryId: identity, toolCallId: identity, memoryMode: "normal" };
    return { repository, runtime };
  }
}
const COLLABORATION_NOTES_LIMIT = 800;
/** Worst case 20 packs x 24 KB: about half a megabyte, released on expiry, on any note change and when the service stops. */
const CONTEXT_CACHE_MS = 10 * 60_000, CONTEXT_CACHE_ENTRIES = 20;
export interface McpCollaboration { version: string; marker: string; text: string; saving: string }
/**
 * Legacy display only. Installation always uses the complete, paired standing block.
 */
export function collaborationFromProfile(user: string): McpCollaboration | null {
  const lines = redactExternalText(user).split(/\r?\n/u).filter(line => line.startsWith("- ") && !line.includes("尚无已确认内容") && !line.endsWith("（系统观察，供参考）"));
  let text = "";
  for (const line of lines) { if (text.length + line.length + 1 > COLLABORATION_NOTES_LIMIT) break; text += `${line}\n`; }
  text = text.trim();
  if (!text) return null;
  // FNV-1a: a short, stable content version so a saved copy can be recognised as outdated.
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) { hash ^= text.charCodeAt(index); hash = Math.imul(hash, 0x01000193); }
  const version = (hash >>> 0).toString(16).padStart(8, "0");
  return { version, marker: `<!-- echoink-collaboration ${version} -->`, text, saving: COLLABORATION_SAVING };
}
export const COLLABORATION_SAVING = STANDING_CONSENT;
function validateArguments(name: string, raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new TypeError("invalid_arguments");
  const args = raw as Record<string, unknown>;
  const descriptor = ECHOINK_MCP_TOOLS.find(tool => tool.name === name);
  if (!descriptor || Object.keys(args).some(key => !Object.prototype.hasOwnProperty.call(descriptor.inputSchema.properties, key))) throw new TypeError("invalid_arguments");
  for (const key of descriptor.inputSchema.required) if (!(key in args)) throw new TypeError("invalid_arguments");
  for (const [key, value] of Object.entries(args)) {
    const rule = (descriptor.inputSchema.properties as Record<string, { type?: string; enum?: readonly unknown[]; maxLength?: number; minimum?: number; maximum?: number }>)[key];
    if (rule.enum) {
      if (!rule.enum.includes(value)) throw new TypeError("invalid_arguments");
      continue;
    }
    if (rule.type === "string" ? typeof value !== "string" || !value.trim() || (name === "propose_memory" ? Array.from(value).length : value.length) > (rule.maxLength ?? 1024)
      : !Number.isSafeInteger(value) || Number(value) < (rule.minimum ?? 0) || Number(value) > (rule.maximum ?? Number.MAX_SAFE_INTEGER)) throw new TypeError("invalid_arguments");
  }
  return args;
}
function safeErrorCode(error: unknown, writing: boolean): string {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : error instanceof TypeError ? "invalid_arguments" : "read_failed";
  return ["proposal_minute_limit", "proposal_day_limit", "proposal_inbox_full", "service_disabled", "membership_required", "permission_denied", "permission_changed", "request_revoked", "invalid_arguments", "invalid_path", "source_changed", "not_found", "cursor_stale", "invalid_cursor", "unavailable", "no_memory", "revision_conflict"].includes(code) ? code : writing ? "write_failed" : "read_failed";
}
function errorMessage(code: string): string {
  return code === "proposal_minute_limit" ? "本库每分钟最多接收 5 条提议，请稍后再试。"
    : code === "proposal_day_limit" ? "本库 24 小时内最多接收 30 条提议，请稍后再试。"
    : code === "proposal_inbox_full" ? "已有 32 条提议待整理，请先整理或撤销。"
    : code === "write_failed" ? "无法确认提议是否已收取，请用相同内容和自报名重试。"
    : code === "source_changed" ? "Source changed; search again for the current contentRevision."
    : code === "not_found" ? "本次读取未找到该条目。"
    : code === "membership_required" ? "Active EchoInk PRO membership required."
    : code === "invalid_arguments" ? "Invalid tool arguments; use the published schema."
    : `EchoInk tool unavailable (${code}).`;
}
