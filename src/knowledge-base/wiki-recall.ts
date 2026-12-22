import { clipDecisionText, KNOWLEDGE_EXCERPT_LIMIT } from "../membership/decision-client";
import { redactDecisionText } from "../security/local-secrets";
import { sha256Hex } from "../utils/sha256";
import type { ChatKnowledgeCandidate } from "./chat-knowledge-candidates";
import type { KnowledgeAgentReadResult, KnowledgeAgentSearchHit } from "./knowledge-agent-index";
import type { KnowledgeBodySearchPort } from "./vault-body-search";
import { rawBodyFingerprints, rawMarkdownBody } from "./raw-digest-core";
import { wikiBodyHit, type WikiPageInfo, type WikiRelation } from "./wiki-recall-page";
import { constraintSources, withDeliveredSources } from "./knowledge-selection";

export type RecallVersion = Pick<KnowledgeAgentSearchHit, "vaultRelativePath" | "contentRevision" | "kind">;
export interface WikiRecallLabels {
  via?: { source: string; type: WikiRelation["type"]; reason: string };
  warnings?: string[];
  redacted?: boolean;
}
type Wiki = { snapshot: KnowledgeAgentReadResult; info: WikiPageInfo };
type Reader = Pick<KnowledgeBodySearchPort, "read" | "allowsPath" | "scopeKey" | "wikiPages">;
const version = (file: RecallVersion): RecallVersion => ({ vaultRelativePath: file.vaultRelativePath, contentRevision: file.contentRevision, kind: file.kind });

function clip(value: string, limit: number): string {
  const clipped = value.slice(0, limit);
  return /[\uD800-\uDBFF]$/u.test(clipped) ? clipped.slice(0, -1) : clipped;
}

// Only compact, redacted metadata enters the remote DTO. Paths and evidence versions stay local.
function safeField(text: string, limit: number): string {
  return clipDecisionText(redactDecisionText(text)
    .replace(/\[\[([^\]|]*)(?:\|([^\]]+))?\]\]/gu, (_, target: string, label?: string) => label || target.split("/").at(-1) || "")
    .replace(/[^\s，。；、【】]*[/\\][^\s，。；、【】]*\.(?:md|markdown)\b/giu, "[笔记]")
    .replace(/[\r\n]+/gu, " "), limit);
}

// The owning WikiPageCache invalidates the key on a revision or permission change.
const headers = new WeakMap<WikiPageInfo, { prefix: string; title: string; truncated: boolean }>();
function safeHeader(info: WikiPageInfo, title: string) {
  const prior = headers.get(info);
  if (prior) return prior;
  const header = [
    info.domain && "领域：" + safeField(info.domain, 24),
    info.fields.何时需要 && "何时需要：" + safeField(info.fields.何时需要, 80),
    info.fields.何时不需要 && "何时不需要：" + safeField(info.fields.何时不需要, 80),
  ].filter(Boolean).join("\n");
  const value = { prefix: header ? clip(header, 199) + "\n" : "", title: safeField(title, 120),
    truncated: header.length > 199 || (info.domain?.length ?? 0) > 24 ||
      Object.values(info.fields).some(field => field.length > 80) };
  headers.set(info, value);
  return value;
}

/** Mask before cutting. Equal-width masking preserves the original match coordinates. */
export function decisionWindow(text: string, match?: KnowledgeAgentSearchHit["match"], limit = KNOWLEDGE_EXCERPT_LIMIT,
  keepColumns = !!match) {
  const safe = redactDecisionText(text, keepColumns);
  if (!match || safe.length <= limit) return clip(safe, limit);
  const center = Math.floor((match.start + match.end) / 2);
  let start = Math.max(0, Math.min(safe.length - limit, center - Math.floor(limit / 2)));
  if (/[\uDC00-\uDFFF]/u.test(safe[start])) start++;
  return clip(safe.slice(start), limit);
}

// Search evidence is section-local. Rebase its UTF-16 match onto the permitted
// body, keeping the original evidence and the short delivery lead unchanged.
function decisionNote(candidate: ChatKnowledgeCandidate, snapshot: KnowledgeAgentReadResult, info?: WikiPageInfo,
  searchHit = candidate.hit) {
  const { hit, wiki } = candidate;
  const { prefix, title, truncated } = info ? safeHeader(info, hit.title)
    : { prefix: "", title: candidate.note.title, truncated: false };
  const relation = wiki?.via ? `${wiki.via.type}：${wiki.via.reason}` : "";
  const extra = [relation, wiki?.warnings?.join(" ")].filter(Boolean).join("\n");
  const suffix = extra ? "\n" + extra : "";
  const limit = KNOWLEDGE_EXCERPT_LIMIT - prefix.length - suffix.length;
  const lines = snapshot.content.split(/\r\n|\r|\n/u);
  let first = 1;
  if (!info && lines[0].trim() === "---") {
    const end = lines.findIndex((line, i) => i > 0 && /^(?:---|\.\.\.)\s*$/u.test(line));
    first = end < 0 ? lines.length + 1 : end + 2;
  }
  // A search span may start in frontmatter even though the match is in the
  // first paragraph. wikiBodyHit then substitutes a short lead for delivery.
  const before = searchHit.excerpt?.slice(0, searchHit.match?.start ?? 0).split("\n") ?? [""];
  const line = (searchHit.lineStart ?? 1) + before.length - 1;
  const column = before.at(-1)!.length + (before.length === 1 ? searchHit.columnStart ?? 0 : 0);
  const body: string[] = [];
  let length = 0, match: KnowledgeAgentSearchHit["match"];
  for (const range of info?.ranges ?? [{ start: first, end: lines.length }]) {
    for (let n = range.start; n <= range.end; n++) {
      if (n === line && searchHit.match) {
        const start = length + column;
        match = { start, end: start + searchHit.match.end - searchHit.match.start };
      }
      body.push(lines[n - 1]);
      length += lines[n - 1].length + 1;
    }
  }
  const text = body.join("\n");
  // Keep the same width through final delivery, including on a lead without a match.
  const passage = decisionWindow(text, match, limit, true);
  return { ...candidate, decisionTruncated: !!candidate.decisionTruncated || truncated || text.length > limit,
    note: { id: candidate.note.id, title, excerpt: prefix + passage + suffix } };
}

function rawRequested(question: string, path: string): boolean {
  const name = path.split("/").at(-1)!;
  const title = name.replace(/\.(?:md|markdown)$/iu, "");
  return question.toLowerCase().includes(name.toLowerCase()) || question.includes("[[" + title)
    || question.includes("《" + title + "》") || question.includes("「" + title + "」")
    || /原文|原始|原句|源文件|逐字|原笔记|\b(?:raw|original|verbatim|source notes?)\b/iu.test(question);
}

/** A matching marker alone cannot prove that a split Wiki retained the other point. */
function samePoint(raw: KnowledgeAgentReadResult, wiki: Wiki): boolean {
  const marker = wiki.info.sources.get(raw.vaultRelativePath);
  if (!marker || (marker !== raw.contentRevision &&
    !rawBodyFingerprints(raw.content, body => "sha256:" + sha256Hex(body)).includes(marker))) return false;
  const normalize = (text: string) => text.normalize("NFKC").replace(/\s+/gu, " ").trim();
  const body = normalize(rawMarkdownBody(raw.content).replace(/^\s*# [^\r\n]*(?:\r\n|\n|\r)/u, ""));
  if (!body) return false;
  const lines = wiki.snapshot.content.split(/\r\n|\n|\r/u);
  return wiki.info.ranges.some(({ start, end }) => lines.slice(start - 1, end).join("\n")
    .split(/\n\s*\n/u).some(paragraph => normalize(paragraph) === body));
}

const priority = { 约束: 0, 方法: 1, 应用: 1, 上位: 2, 下位: 3, 对比: 4, 原因: 5, 结果: 5, 受约束: 6 };

/** A single bounded pass shared by get_context, selected chat and unjudged chat. */
export async function prepareWikiRecall(input: {
  candidates: ChatKnowledgeCandidate[];
  body?: KnowledgeBodySearchPort;
  question: string;
  allowed: (path: string) => boolean;
  signal?: AbortSignal;
  expand?: boolean;
  explicitPaths?: readonly string[];
}) {
  const { body, allowed, signal, question } = input;
  const direct = input.candidates;
  if (!body?.wikiPages || !direct.some(c => c.hit.kind === "wiki")) {
    // Use the live snapshot for cross-section excerpts, without re-reading
    // every ordinary note during speculative candidate collection.
    return { candidates: body ? direct.map(item => ({ ...item, checks: [version(item.hit)] })) : direct, incomplete: false };
  }
  const scope = body.scopeKey();
  const pages = new Map<string, Wiki>();
  let incomplete = false;
  const permitted = (path: string) => allowed(path) && scope === body.scopeKey();
  async function load(path: string, expectedContentRevision?: string): Promise<Wiki | undefined> {
    signal?.throwIfAborted();
    if (!permitted(path) || !body!.allowsWiki?.(path)) return;
    const known = pages.get(path);
    if (known) return known;
    try {
      const snapshot = await body!.read({ vaultRelativePath: path, expectedContentRevision });
      signal?.throwIfAborted();
      if (snapshot.kind !== "wiki" || snapshot.vaultRelativePath !== path || !permitted(path)
        || expectedContentRevision && snapshot.contentRevision !== expectedContentRevision) { incomplete = true; return; }
      const info = body!.wikiPages!.read(snapshot, scope);
      incomplete ||= info.incomplete;
      const wiki = { snapshot, info };
      pages.set(path, wiki);
      return wiki;
    } catch { signal?.throwIfAborted(); incomplete = true; return; }
  }

  await Promise.all(direct.filter(c => c.hit.kind === "wiki").map(c => load(c.hit.vaultRelativePath, c.hit.contentRevision)));
  const candidates: ChatKnowledgeCandidate[] = [];
  const paths = new Set(direct.map(c => c.hit.vaultRelativePath));
  const links: { from: Wiki; relation: WikiRelation; round: number }[] = [];
  function add(wiki: Wiki, original?: ChatKnowledgeCandidate, edge?: { from: Wiki; relation: WikiRelation }) {
    const { info, snapshot } = wiki;
    const evidence = wikiBodyHit(snapshot, info, original?.hit);
    if (!evidence) return false;
    const labels: WikiRecallLabels = {};
    const checks = [version(snapshot)];
    if (info.pending) labels.warnings = ["类型待确认"];
    if (edge) {
      const { from, relation } = edge;
      labels.via = { source: from.snapshot.vaultRelativePath, type: relation.type, reason: safeField(relation.reason, 160) };
      if (relation.type === "对比") (labels.warnings ??= []).push("仅供对照，不作依据");
      // A constraint can have several sources. Validate those as direct pages
      // and bind the reason to a surviving source on each delivery.
      if (relation.type !== "约束") checks.push(version(from.snapshot));
    }
    const { lead, redacted, ...span } = evidence;
    if (redacted) labels.redacted = true;
    candidates.push({ ...span, checks, wiki: labels, safeLead: lead,
      decisionTruncated: (edge?.relation.reason.length ?? 0) > 160,
      note: original?.note ?? { id: "", title: "", excerpt: "" } });
    return true;
  }
  for (const candidate of direct) {
    const { hit } = candidate;
    if (!permitted(hit.vaultRelativePath)) continue;
    if (hit.kind !== "wiki") { candidates.push({ ...candidate, checks: [version(hit)] }); continue; }
    const wiki = pages.get(hit.vaultRelativePath);
    if (!wiki || !add(wiki, candidate) || input.expand === false) continue;
    const source = candidates[candidates.length - 1];
    let round = 0;
    for (const relation of wiki.info.relations) {
      const { targetPath, type, reason } = relation;
      if (type === "受约束") continue;
      if (type === "约束" && permitted(targetPath) && body.allowsWiki?.(targetPath)) {
        (source.constraints ??= []).push({ targetPath, reason: safeField(reason, 160) });
      }
      if (!paths.has(targetPath)) links.push({ from: wiki, relation, round: type === "约束" ? round++ : 0 });
    }
  }
  // The graph is fixed before any neighbour is read. A reverse constraint does not govern the rule.
  links.sort((a, b) => priority[a.relation.type] - priority[b.relation.type] || a.round - b.round);
  let remaining = Math.min(5, 30 - candidates.length);
  for (let cursor = 0; remaining > 0 && cursor < links.length;) {
    const batch: typeof links = [];
    while (batch.length < remaining && cursor < links.length) {
      const edge = links[cursor++];
      const target = edge.relation.targetPath;
      if (paths.has(target) || !permitted(edge.from.snapshot.vaultRelativePath)) continue;
      paths.add(target);
      batch.push(edge);
    }
    const files = await Promise.all(batch.map(edge => load(edge.relation.targetPath)));
    files.forEach((wiki, i) => { if (wiki?.info.ordinary && add(wiki, undefined, batch[i])) remaining--; });
  }

  const byPath = new Map(candidates.map(c => [c.hit.vaultRelativePath, c]));
  const wikiPaths = [...byPath.keys()].filter(path => pages.has(path));
  const conflicts = await body.contradictionsFor?.(wikiPaths).catch(() => { incomplete = true; return []; }) ?? [];
  for (const conflict of conflicts) {
    const [a, b] = conflict.paths;
    if (!permitted(a) || !permitted(b)) continue;
    const left = await load(a), right = await load(b);
    if (!left || !right || left.info.coexisting.includes(b) || right.info.coexisting.includes(a)) continue;
    const current = [left, right].every(({ snapshot }) =>
      snapshot.contentRevision === "sha256:" + conflict.revisions[snapshot.vaultRelativePath]);
    for (const [path, peer] of [[a, right], [b, left]] as const) {
      const item = byPath.get(path);
      if (!item?.wiki) continue;
      const warnings = item.wiki.warnings ??= [];
      const message = current ? "内容矛盾，尚未处理" : "原矛盾记录需要重新核对";
      if (!warnings.includes(message)) warnings.push(message);
      item.checks!.push(version(peer.snapshot));
    }
  }

  const keep: ChatKnowledgeCandidate[] = [];
  for (const candidate of candidates) {
    signal?.throwIfAborted();
    const { hit, checks } = candidate, path = hit.vaultRelativePath;
    if (!permitted(path) || checks?.some(check => !permitted(check.vaultRelativePath))) { incomplete = true; continue; }
    if (hit.kind === "raw" && !input.explicitPaths?.includes(path) && !rawRequested(question, path)) {
      const sources = wikiPaths.filter(p => pages.get(p)!.info.sources.has(path));
      if (sources.length) {
        try {
          const raw = await body.read({ vaultRelativePath: path, expectedContentRevision: hit.contentRevision });
          if (raw.kind === "raw" && raw.contentRevision === hit.contentRevision && sources.some(p =>
            permitted(p) && samePoint(raw, pages.get(p)!))) continue;
        } catch { signal?.throwIfAborted(); incomplete = true; }
      }
    }
    const page = pages.get(path);
    const item = candidate.wiki && page
      ? decisionNote(candidate, page.snapshot, page.info, direct.find(source => source.hit.vaultRelativePath === path)?.hit)
      : candidate;
    item.note.id = `n${keep.length}`;
    keep.push(item);
  }
  return { candidates: keep, incomplete };
}

/** Revalidate paths *and* versions, including any page that supplied a reason or conflict marker. */
export async function verifiedRecallPages(checks: readonly RecallVersion[], reader: Reader, allowed: (path: string) => boolean, signal?: AbortSignal) {
  const verified = new Map<string, KnowledgeAgentReadResult>();
  const unique = new Map(checks.map(check => [check.vaultRelativePath, check]));
  await Promise.all([...unique].map(async ([path, { contentRevision: revision, kind }]) => {
    signal?.throwIfAborted();
    if (!allowed(path) || !reader.allowsPath(path)) return;
    try {
      const file = await reader.read({ vaultRelativePath: path, expectedContentRevision: revision });
      if (file.vaultRelativePath === path && file.contentRevision === revision && file.kind === kind) verified.set(path, file);
    } catch { signal?.throwIfAborted(); }
  }));
  signal?.throwIfAborted();
  for (const path of verified.keys()) if (!allowed(path) || !reader.allowsPath(path)) verified.delete(path);
  return verified;
}

export async function currentCandidates(candidates: ChatKnowledgeCandidate[], reader: Reader | undefined,
  allowed: (path: string) => boolean, signal?: AbortSignal) {
  const checks = candidates.flatMap(candidate => candidate.checks ?? []);
  const files = reader && checks.length ? await verifiedRecallPages(checks, reader, allowed, signal) : undefined;
  const valid = candidates.filter(({ hit, checks }) => checks?.length
    ? checks.every(check => files?.get(check.vaultRelativePath)?.contentRevision === check.contentRevision)
    : allowed(hit.vaultRelativePath)).map(item => {
    // Reuse the pre-send version check. Ordinary notes need no extra reads during ranking.
    const file = files?.get(item.hit.vaultRelativePath);
    return file && file.kind !== "wiki" ? decisionNote(item, file) : item;
  });
  if (!valid.some(item => item.wiki?.via?.type === "约束")) return { current: valid, files };
  const linked = withDeliveredSources(valid.map(item => ({
    item, vaultRelativePath: item.hit.vaultRelativePath, wiki: item.wiki
  })), constraintSources(valid));
  const current = linked.flatMap(({ item, wiki }) => {
    if (!wiki?.via || item.wiki?.via?.source === wiki.via.source) return [item];
    // The original source is no longer available. Never submit its old reason.
    const file = files?.get(item.hit.vaultRelativePath);
    if (!file || !reader?.wikiPages) return [];
    return [decisionNote({ ...item, wiki }, file, reader.wikiPages.read(file, reader.scopeKey()))];
  });
  return { current, files };
}
