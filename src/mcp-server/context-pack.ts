import { redactDecisionText, redactExternalText } from "../security/local-secrets";
import { KNOWLEDGE_EXCERPT_LIMIT } from "../membership/decision-client";
import { currentCandidates, verifiedRecallPages, type RecallVersion } from "../knowledge-base/wiki-recall";
import { constraintSources, missingLocalConstraints, selectJudgedKnowledge, withDeliveredSources, type WikiItem } from "../knowledge-base/knowledge-selection";
import type { ChatKnowledgeCandidate } from "../knowledge-base/chat-knowledge-candidates";
import type { PersonalMemoryPreparedTurnContext } from "../harness/memory/personal-memory-recall-harness";
import type { KnowledgeAgentReadResult } from "../knowledge-base/knowledge-agent-index";
import { sliceKnowledgeSourceSpan, sourceSpanHasMore } from "../knowledge-base/source-span";
import type { McpDecisionPort, McpReadPorts } from "./tools";

export const CONTEXT_BUDGET_BYTES = 24_000;
export const jsonBytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value) ?? "").length;
type NoteCheck = { path: string; checks: RecallVersion[]; constraints?: ChatKnowledgeCandidate["constraints"] };
type PackedNotes = { items: WikiItem[]; total: number; remaining: number; status: string; reasons: string[] };
export interface ContextPack {
  /** Local dependencies only. They are never serialized into the MCP response. */
  noteChecks?: NoteCheck[];
  data: Record<string, unknown>;
  sourceVersions: unknown[];
  deliveredRanges: unknown[];
  truncated: boolean;
}
type Failure = "timeout" | "read_failed" | "source_changed";
type Outcome<T> = { value: T; failure?: never } | { failure: Failure; value?: never };

/** A slow disk or rejected read on one side must not discard the other side. */
export async function boundedRead<T>(signal: AbortSignal, read: (signal: AbortSignal) => Promise<T>, ms = 10_000): Promise<Outcome<T>> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal.addEventListener("abort", cancel, { once: true });
  const timer = window.setTimeout(cancel, ms);
  try {
    if (signal.aborted) return { failure: "read_failed" };
    return await Promise.race([
      new Promise<Outcome<T>>(resolve => controller.signal.addEventListener("abort", () => resolve({ failure: "timeout" }), { once: true })),
      read(controller.signal).then(value => ({ value }))
    ]);
  } catch (error) {
    return { failure: (error as { code?: string })?.code === "source_changed" ? "source_changed" : "read_failed" };
  } finally {
    signal.removeEventListener("abort", cancel);
    window.clearTimeout(timer);
  }
}

// Verify the exact span against the same revision. Keep whole nearby lines unless the hit line itself is long.
function passage(candidate: ChatKnowledgeCandidate, snapshot: KnowledgeAgentReadResult, limit: number, token?: string) {
  const { hit, bounds, safeLead, note } = candidate;
  const lines = snapshot.content.split(/\r\n|\n|\r/u);
  const original = { lineStart: hit.lineStart ?? 1, lineEnd: hit.lineEnd ?? hit.lineStart ?? 1,
    columnStart: hit.columnStart, columnEnd: hit.columnEnd };
  const raw = sliceKnowledgeSourceSpan(lines, original);
  if (snapshot.contentRevision !== hit.contentRevision || hit.excerpt !== undefined && raw !== hit.excerpt)
    throw Object.assign(new Error("Source changed"), { code: "source_changed" });
  const source = { vaultRelativePath: hit.vaultRelativePath, title: hit.title, contentRevision: hit.contentRevision,
    sectionTitle: hit.sectionTitle, matchSources: hit.matchSources };
  if (safeLead !== undefined) return { ...source, ...original, title: note.title, excerpt: safeLead,
    hasMore: sourceSpanHasMore(lines, original) };
  const before = raw.slice(0, hit.match?.start ?? 0).split("\n");
  const line = original.lineStart + before.length - 1;
  const column = before.at(-1)!.length + (before.length === 1 ? original.columnStart ?? 0 : 0);
  let lineStart = line, lineEnd = line;
  const text = lines[line - 1];
  let length = text.length;
  let columns: { columnStart?: number; columnEnd?: number } = {};
  if (length > limit) {
    let start = Math.max(0, Math.min(length - limit, column - Math.floor(limit / 3)));
    let end = start + limit;
    if (/[\uDC00-\uDFFF]/u.test(text[start])) start++;
    if (/[\uD800-\uDBFF]/u.test(text[end-1])) end--;
    columns = { columnStart: start, columnEnd: end };
  } else {
    for (let distance = 1; distance < 20 && lineEnd - lineStart < 19; distance++) {
      if (line + distance <= (bounds?.end ?? lines.length) && lineEnd === line + distance - 1 && length + lines[lineEnd].length + 1 <= limit)
        length += lines[lineEnd++].length + 1;
      if (lineEnd - lineStart < 19 && line - distance >= (bounds?.start ?? 1) && lineStart === line - distance + 1 && length + lines[lineStart - 2].length + 1 <= limit)
        length += lines[--lineStart - 1].length + 1;
    }
  }
  const span = { lineStart, lineEnd, ...columns };
  return { ...source, ...span, excerpt: sliceKnowledgeSourceSpan(lines, span, line => redactExternalText(line, token, true)), hasMore: sourceSpanHasMore(lines, span) };
}

// Apply MCP's count and byte limits only after grouping each rule with its
// first selected source. A rule may also have qualified as a direct hit.
function withAdjacentConstraints<T extends Pick<WikiItem, "wiki">>(
  selected: T[], pathOf: (item: T) => string, sources: readonly Pick<NoteCheck, "path" | "constraints">[]
) {
  const pending = new Map(selected.map(item => [pathOf(item), item]));
  const links = new Map(sources.map(source => [source.path, source.constraints]));
  const ordered: T[] = [];
  function append(item: T) {
    const path = pathOf(item);
    if (!pending.delete(path)) return;
    ordered.push(item);
    // Only direct hits bring their own constraints, even when placed early.
    if (item.wiki?.via) return;
    for (const { targetPath } of links.get(path) ?? []) {
      const rule = pending.get(targetPath);
      if (rule) append(rule);
    }
  }
  for (const item of selected) if (item.wiki?.via?.type !== "约束") append(item);
  return ordered;
}

export async function readNotes(ports: McpReadPorts, task: string, recent: string[] | undefined,
  requestId: string, client: McpDecisionPort | null, signal: AbortSignal, check: () => void) {
  const search = await ports.context!.noteCandidates(task, recent, signal);
  check();
  signal.throwIfAborted();
  const reader = ports.context?.body ?? ports.knowledge;
  const allowed = (path: string) => ports.knowledge.allowsPath(path);
  const { current: candidates, files } = search.candidates.some(item => item.checks)
    ? await currentCandidates(search.candidates, reader, allowed, signal)
    : { current: search.candidates.filter(item => allowed(item.hit.vaultRelativePath)), files: undefined };
  check();
  const timeout = search.stopReason === "time_budget";
  let judgmentTimeout = false;
  const judgment = !timeout && candidates.length && client?.ready(requestId)
    ? await client.judgeKnowledge({ turnId: requestId, text: task, recent, notes: candidates.map(item => item.note), signal },
      { timeoutMs: 5_000, onTimeout: () => { judgmentTimeout = true; } }).catch(() => null) : null;
  check();
  const { selected, incomplete } = judgment ? selectJudgedKnowledge(candidates, judgment)
    : { selected: judgmentTimeout ? [] : candidates, incomplete: !judgmentTimeout && missingLocalConstraints(candidates) };
  const reasons = new Set<string>();
  if (search.incompleteWiki || incomplete) reasons.add("incomplete_wiki");
  if (candidates.length !== search.candidates.length && search.candidates.some(item => item.checks)) reasons.add("skipped");
  if (search.stopReason !== "exhausted") reasons.add(search.stopReason);
  if (search.coverage?.failedFiles) reasons.add("read_failed");
  else if (search.coverage?.complete === false) reasons.add("incomplete_scan");
  if (judgmentTimeout) reasons.add("knowledge_judgment_timeout");
  else if (!judgment && candidates.length && client) reasons.add("judgment_unavailable");
  if (judgment && !selected.length && candidates.some(({ hit, decisionTruncated }) =>
    decisionTruncated || hit.title.length > 120 || (hit.excerpt?.length ?? 0) > KNOWLEDGE_EXCERPT_LIMIT)) reasons.add("excerpt_truncated");
  // Reserve room for the first direct match and every unjudged neighbour before longer direct passages.
  const neighbors = selected.filter(item => item.wiki?.via);
  const ordinary = selected.filter(item => !item.wiki?.via);
  const picked = judgment
    ? withAdjacentConstraints(selected, item => item.hit.vaultRelativePath, constraintSources(selected)).slice(0, 20)
    : [...ordinary.slice(0, 1), ...neighbors, ...ordinary.slice(1)];
  if (picked.length < selected.length) reasons.add("selection_limit");
  const items: (ReturnType<typeof passage> & { wiki?: ChatKnowledgeCandidate["wiki"] })[] = [];
  const checks = new Map<string, NoteCheck>();
  for (const candidate of picked) {
    const { hit, wiki, checks: dependencies } = candidate;
    check();
    signal.throwIfAborted();
    if (!ports.knowledge.allowsPath(hit.vaultRelativePath)) { reasons.add("skipped"); continue; }
    try {
      // Reuse the pre-judgment snapshot here. finish() checks the live version again on delivery.
      const snapshot = files?.get(hit.vaultRelativePath)
        ?? await reader.read({ vaultRelativePath: hit.vaultRelativePath, expectedContentRevision: hit.contentRevision });
      if (!ports.knowledge.allowsPath(hit.vaultRelativePath)) { reasons.add("skipped"); continue; }
      const value = passage(candidate, snapshot, judgment ? 1200 : 240, ports.token?.());
      items.push({ ...value, ...(wiki && Object.keys(wiki).length ? { wiki } : {}) });
      if (dependencies) checks.set(hit.vaultRelativePath, { path: hit.vaultRelativePath, checks: dependencies,
        constraints: candidate.constraints });
    } catch (error) {
      reasons.add((error as { code?: string })?.code === "source_changed" ? "source_changed" : "read_failed");
    }
  }
  check();
  let delivered = withDeliveredSources(items, constraintSources(picked));
  if (judgment && items.length < picked.length) {
    delivered = withAdjacentConstraints(delivered, item => item.vaultRelativePath, [...checks.values()]);
  }
  if (delivered.length < items.length) reasons.add("skipped");
  return { items: delivered, checks, reasons, judged: !!judgment, unjudged: !judgment && candidates.length > 0, total: selected.length,
    coverage: search.coverage, stopReason: search.stopReason };
}

function status(reasons: Set<string>, count: number) {
  const failure = ["read_failed", "source_changed", "timeout"].some(reason => reasons.has(reason));
  return { status: !count && failure ? "failed" : reasons.size ? "partial" : "complete", reasons: [...reasons] };
}

/** Both reads have finished. Spend the byte budget in a deterministic order, independent of which won the race. */
export function assembleContext(memory: Outcome<PersonalMemoryPreparedTurnContext> | undefined,
  knowledge: Outcome<Awaited<ReturnType<typeof readNotes>>> | undefined, decisions: McpDecisionPort | null, judging: boolean,
  recentTruncated = false) {
  const pack: ContextPack = { data: {}, sourceVersions: [], deliveredRanges: [], truncated: false };
  const { data, sourceVersions, deliveredRanges } = pack;
  let budget = CONTEXT_BUDGET_BYTES;
  const take = (value: unknown) => { const size = jsonBytes(value); if (size > budget) return false; budget -= size; return true; };
  const reserve = knowledge?.value?.items.some(item => item.wiki?.via) ? 12_000 : 0;
  let fallback = !judging;
  if (memory) {
    const prepared = memory.value;
    const judged = prepared?.selectionReceipt?.route === "decisions";
    const reasons = new Set<string>();
    if (memory.failure) reasons.add(memory.failure);
    if (prepared?.selectionReceipt?.attempts.some(attempt => attempt.prefilterReason)) reasons.add("catalog_limit");
    if (prepared && !judged && (prepared.selectionReceipt?.candidateCount || !judging)) {
      reasons.add(judging ? "judgment_unavailable" : "lexical_only");
      fallback = true;
    }
    const items: unknown[] = [];
    for (const candidate of prepared?.recall?.candidates ?? []) {
      const { file: _file, score: _score, sourceSummary: _sourceSummary, basis: _basis, contentOrigin: _origin, ...item } = candidate;
      if (budget - jsonBytes(item) < reserve || !take(item)) { reasons.add("byte_limit"); break; }
      items.push(item);
      deliveredRanges.push({ id: item.id, excerpt: true });
    }
    if (prepared?.recall?.remaining) reasons.add("selection_limit");
    if (recentTruncated && judged && !items.length && prepared?.selectionReceipt?.candidateCount) reasons.add("recent_truncated");
    const total = prepared?.recall?.total ?? 0;
    data.memories = { selection: judged ? "judged" : "unjudged", items, total, remaining: Math.max(0, total-items.length), ...status(reasons, items.length) };
    if (prepared) sourceVersions.push({ source: "personal-memory", version: prepared.revision });
    pack.truncated ||= !!reasons.size;
  }
  const notes = knowledge?.value;
  if (knowledge) {
    const reasons = notes?.reasons ?? new Set<string>();
    if (knowledge.failure) reasons.add(knowledge.failure);
    if (recentTruncated && notes?.judged && !notes.items.length) reasons.add("recent_truncated");
    const items: WikiItem[] = [];
    for (const note of notes?.items ?? []) {
      const { vaultRelativePath: path, contentRevision: version, lineStart, lineEnd } = note;
      const range = { path, lineStart, lineEnd, ...("columnStart" in note ? { columnStart: note.columnStart, columnEnd: note.columnEnd } : {}) };
      if (!take([note, range, { path, version }])) { reasons.add("byte_limit"); break; }
      items.push(note);
      const checks = notes?.checks.get(path);
      if (checks) (pack.noteChecks ??= []).push(checks);
      sourceVersions.push({ path, version });
      deliveredRanges.push(range);
    }
    if (reasons.has("byte_limit")) retainSources(pack, items);
    const total = notes?.total ?? 0;
    data.notes = { selection: notes?.judged ? "judged" : "unjudged", items, total, remaining: total-items.length,
      coverage: notes?.coverage, stopReason: notes?.stopReason, ...status(reasons, items.length) };
    fallback ||= !!notes?.unjudged;
    pack.truncated ||= !!reasons.size;
  }
  const navigation = memory?.value?.memory && redactDecisionText(memory.value.memory);
  if (memory?.value && memory.value.selectionReceipt?.route !== "decisions" && navigation && take(navigation.slice(0,1500)))
    data.memoryNavigation = navigation.slice(0,1500);
  const timedOut = notes?.stopReason === "time_budget" || knowledge?.failure === "timeout";
  const failed = !!(memory?.failure || knowledge?.failure || notes?.reasons.has("source_changed") || notes?.reasons.has("read_failed")
    || notes?.reasons.has("incomplete_wiki") || notes?.reasons.has("skipped") || notes?.reasons.has("incomplete_scan"));
  fallback ||= timedOut || failed;
  data.mode = fallback ? "self_serve" : "judged";
  if (fallback) {
    const resetAt = decisions?.exhausted();
    data.reason = !decisions ? "unavailable" : !decisions.enabled() ? "smart_judgment_off" : resetAt ? "quota_exhausted"
      : notes?.reasons.has("knowledge_judgment_timeout") ? "knowledge_judgment_timeout"
      : timedOut ? "knowledge_search_timeout" : failed ? "read_incomplete" : "temporarily_unavailable";
    if (resetAt) data.quotaResetAt = resetAt;
  }
  data.guidance = "Check each section's status and selection. Only complete, empty results mean no match in this scope. Read unjudged candidates with read_memory / read_note. For partial or failed searches, check reasons and search again if needed. Refresh changed sources.";
  return pack;
}

/** Keep receipts aligned with surviving pages. A replacement reason must still fit the original allocation. */
function retainSources(pack: ContextPack, items: WikiItem[], stale = new Set<string>()) {
  let kept = withDeliveredSources(items.filter(item => !stale.has(item.vaultRelativePath)), pack.noteChecks ?? []);
  if (stale.size && (pack.data.notes as { selection: string }).selection === "judged") {
    kept = withAdjacentConstraints(kept, item => item.vaultRelativePath, pack.noteChecks ?? []);
  }
  const available = jsonBytes(items);
  while (kept.length && jsonBytes(kept) > available) {
    kept = withDeliveredSources(kept.slice(0, -1), pack.noteChecks ?? []);
  }
  const order = new Map(kept.map((item, i) => [item.vaultRelativePath, i]));
  // A shared rule can move to a later source. Keep the corresponding receipts
  // in delivery order, after any pathless memory receipts.
  const rank = (entry: unknown) => entry && typeof entry === "object" && "path" in entry ? order.get(String(entry.path)) : -1;
  const align = <T>(entries: T[]) => entries.filter(entry => rank(entry) !== undefined).sort((a, b) => rank(a)! - rank(b)!);
  pack.sourceVersions = align(pack.sourceVersions);
  pack.deliveredRanges = align(pack.deliveredRanges);
  if (pack.noteChecks) pack.noteChecks = align(pack.noteChecks);
  items.splice(0, items.length, ...kept);
}

/** The final envelope also includes the request id, status, guidance and any standing data. */
export function trimLastContextNote(pack: ContextPack): boolean {
  const notes = pack.data.notes as PackedNotes | undefined;
  if (!notes?.items.length) return false;
  notes.items.pop();
  retainSources(pack, notes.items);
  notes.remaining = notes.total - notes.items.length;
  if (notes.status === "complete") notes.status = "partial";
  if (!notes.reasons.includes("byte_limit")) notes.reasons.push("byte_limit");
  pack.truncated = true;
  return true;
}

/** Runs after both branches settle and on cache hits. Never keep a stale edge, path or receipt. */
export async function recheckContext(pack: ContextPack, ports: McpReadPorts, signal: AbortSignal) {
  const dependencies = pack.noteChecks ?? [];
  const valid = await verifiedRecallPages(dependencies.flatMap(item => item.checks),
    ports.context?.body ?? ports.knowledge, path => ports.knowledge.allowsPath(path), signal);
  const stale = new Set(dependencies.filter(item => item.checks.some(check => !valid.has(check.vaultRelativePath))).map(item => item.path));
  if (!stale.size) return true;
  const notes = pack.data.notes as PackedNotes;
  retainSources(pack, notes.items, stale);
  notes.remaining = Math.max(0, notes.total - notes.items.length);
  notes.status = "partial";
  notes.reasons.push("source_changed");
  pack.truncated = true;
  pack.data.mode = "self_serve";
  pack.data.reason = "read_incomplete";
  return false;
}
