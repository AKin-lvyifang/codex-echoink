import { redactDecisionText } from "../../security/local-secrets";
import { countTextTokensAsync } from "../usage/token-estimator";
import type { MemoryDirectoryEntry } from "./memory-directory-selector";

/** A semantic catalog never applies activity or lexical eligibility as a filter. */
export function memoryDirectoryAllows(record: { status: string; pinned?: boolean; scope?: string; date: string }, boundary: { scope?: string; from?: string; to?: string } = {}): boolean {
  const scope = boundary.scope?.trim().toLowerCase(), actual = record.scope?.trim().toLowerCase();
  return record.status === "current" && !record.pinned
    && (!scope || !actual || actual === "global" || actual.replace(/^project:/u, "") === scope.replace(/^project:/u, ""))
    && (!boundary.from || record.date >= boundary.from) && (!boundary.to || record.date <= boundary.to);
}

export function directoryData(entry: MemoryDirectoryEntry): Record<string, unknown> {
  return { id: entry.id, title: redactDecisionText(entry.title),
    ...(entry.recallWhen.trim().normalize("NFKC").toLowerCase() === entry.title.trim().normalize("NFKC").toLowerCase() ? {} : { recallWhen: redactDecisionText(entry.recallWhen) }),
    ...(entry.recallUnless ? { recallUnless: redactDecisionText(entry.recallUnless) } : {}),
    ...(entry.summary === undefined ? {} : { summary: redactDecisionText(entry.summary) }), ...(entry.kind ? { kind: entry.kind } : {}), ...(entry.date ? { date: entry.date } : {}) };
}

const byId = (a: MemoryDirectoryEntry, b: MemoryDirectoryEntry) => a.id.localeCompare(b.id);

/** The decision service receives structured records and handles its own
 * token budget. Only an actual protocol limit requires ranking the rows. */
export function selectDecisionCatalog(entries: readonly MemoryDirectoryEntry[], limit = Infinity): readonly MemoryDirectoryEntry[] {
  return entries.length <= limit ? entries : rankMemoryCatalog(entries).slice(0, limit);
}

function rankMemoryCatalog(entries: readonly MemoryDirectoryEntry[]): MemoryDirectoryEntry[] {
  const hits = entries.filter(entry => (entry.score ?? 0) > 0).sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || byId(a, b));
  const secondary = entries.filter(entry => entry.secondaryMatch).sort(byId);
  const matched = new Set([...hits, ...secondary].map(entry => entry.id));
  const neighborIds = new Set([...hits, ...secondary].flatMap(entry => entry.related ?? []));
  const neighbors = entries.filter(entry => neighborIds.has(entry.id) || entry.related?.some(id => matched.has(id))).sort(byId);
  const recent = [...entries].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || byId(a, b));
  const frequent = [...entries].sort((a, b) => b.activity - a.activity || byId(a, b));
  const channels = [hits, secondary, neighbors, recent, frequent];
  const seen = new Set<string>(), ranked: MemoryDirectoryEntry[] = [];
  for (let i = 0; i < entries.length; i++) for (const channel of channels) {
    const entry = channel[i]; if (entry && !seen.has(entry.id)) { seen.add(entry.id); ranked.push(entry); }
  }
  return ranked;
}

/** Find the largest prefix of whole records that fits a budget. The
 * estimate only sets the first probe. Return an exactly measured payload. */
export async function fitMemoryPrefix<T>(count: number, estimate: number, measure: (size: number) => Promise<T | null>): Promise<T | null> {
  let lower = 0, upper = count + 1, size = Math.min(count, Math.max(1, Math.floor(estimate)));
  let best: T | null = null;
  while (upper - lower > 1) {
    const result = await measure(size);
    if (result === null) upper = size;
    else { best = result; lower = size; }
    size = upper === count + 1 ? Math.min(count, lower * 2) : Math.floor((lower + upper) / 2);
  }
  return best;
}

/** All entries first. Only an actual token/protocol overflow enables broad, interleaved screening. */
export interface PreparedMemoryCatalog { entries: readonly MemoryDirectoryEntry[]; text: string; tokens: number; originalCount: number; prefiltered: boolean; reason?: string }
export async function prepareMemoryCatalog(entries: readonly MemoryDirectoryEntry[], options: { tokenBudget: number; maxEntries?: number; renderEntry?: (entry: MemoryDirectoryEntry) => unknown; signal?: AbortSignal }): Promise<PreparedMemoryCatalog> {
  options.signal?.throwIfAborted();
  const cap = Math.max(0, Math.floor(options.tokenBudget)), limit = options.maxEntries ?? Number.MAX_SAFE_INTEGER;
  const renderEntry = options.renderEntry ?? directoryData;
  const render = (values: readonly MemoryDirectoryEntry[]) => {
    const ids = new Set(values.map(entry => entry.id));
    return `[\n${[...values].sort(byId).map(entry => JSON.stringify(renderEntry({ ...entry, related: entry.related?.filter(id => ids.has(id)) })).replace(/[<>&]/gu, c => c === "<" ? "\\u003c" : c === ">" ? "\\u003e" : "\\u0026")).join(",\n")}\n]`;
  };
  if (entries.length <= limit) {
    const allText = render(entries), allTokens = await countTextTokensAsync(allText, options.signal);
    if (allTokens <= cap) return { entries, text: allText, tokens: allTokens, originalCount: entries.length, prefiltered: false };
  }
  const ranked = rankMemoryCatalog(entries);
  const included: MemoryDirectoryEntry[] = []; let estimated = await countTextTokensAsync("[\n\n]", options.signal);
  for (const entry of ranked) {
    if (included.length >= limit || estimated + 2 >= cap) break;
    const cost = await countTextTokensAsync(JSON.stringify(renderEntry(entry)), options.signal) + 2;
    if (estimated + cost > cap) continue;
    included.push(entry); estimated += cost;
  }
  const measure = async (size: number) => {
    const selected = included.slice(0, size);
    const text = render(selected);
    return { entries: selected, text, tokens: await countTextTokensAsync(text, options.signal) };
  };
  // Escaping special characters can make the final catalog longer than
  // the row estimates. Trim whole rows, keeping the same ranked order.
  let fitting = await measure(included.length);
  if (included.length && fitting.tokens > cap) {
    fitting = await fitMemoryPrefix(included.length - 1, included.length * cap / fitting.tokens, async size => {
      const trial = await measure(size);
      return trial.tokens <= cap ? trial : null;
    }) ?? await measure(0);
  }
  return { ...fitting, originalCount: entries.length, prefiltered: true,
    reason: entries.length > limit ? "protocol_limit" : "request_budget" };
}

/** Normalize only names actually present in the directory, preserving code/URLs/paths and unknown words. */
export function normalizeMemoryDirectoryNames(query: string, entries: readonly MemoryDirectoryEntry[]): string {
  if (!/[A-Z]/u.test(query)) return query;
  const known = new Set<string>();
  for (const entry of entries) for (const match of `${entry.title} ${entry.summary ?? ""}`.matchAll(/\b[A-Za-z][A-Za-z0-9_]{2,}\b/gu)) {
    // Internal capitals identify directory names conservatively; ordinary Title Case and acronyms stay untouched.
    if (/[a-z][A-Z]/u.test(match[0])) known.add(match[0].toLowerCase());
  }
  const protectedText = /(```[\s\S]*?```|`[^`\n]*`|https?:\/\/\S+|(?:^|\s)(?:\.{1,2}\/|~\/|\/)\S+)/gu;
  return query.split(protectedText).map((part, index) => index % 2 ? part : part.replace(/\b[A-Za-z][A-Za-z0-9_]*\b/gu,
    word => known.has(word.toLowerCase()) ? word.toLowerCase() : word)).join("");
}
