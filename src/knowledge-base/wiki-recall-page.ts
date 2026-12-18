import { redactDecisionText } from "../security/local-secrets";
import type { KnowledgeAgentReadResult, KnowledgeAgentSearchHit } from "./knowledge-agent-index";
import type { DeepCheckupFinding } from "./knowledge-deep-checkup";
import { extractMachineSourceMarkers } from "./knowledge-maintenance-sources-core";
import { isGeneralKnowledgeWiki, isKnowledgeMap, knowledgeWikiProperties } from "./knowledge-wiki-policy";
import { readMaintenanceRelatedBlock, maintenanceVisibleClassification } from "./maintenance-p2-planning";
import type { MaintenanceRelationType } from "./maintenance-p2-contract";
import { createMaintenanceSectionSnapshot } from "./maintenance-section-patch";
import { isMaintenanceSourceTargetPath, readMaintenanceFrontmatter } from "./maintenance-source-frontmatter";
import { readWikiUsage } from "./maintenance-wiki-usage";
import { boundKnowledgeSourceSpan, sliceKnowledgeSourceSpan, type KnowledgeSourceSpan } from "./source-span";

export interface WikiRelation {
  targetPath: string;
  type: MaintenanceRelationType;
  reason: string;
}
export interface WikiPageInfo {
  fields: ReturnType<typeof readWikiUsage>;
  domain?: string;
  pending: boolean;
  coexisting: string[];
  relations: WikiRelation[];
  sources: Map<string, string>;
  incomplete: boolean;
  ordinary: boolean;
  /** Inclusive line ranges excluding frontmatter and managed sections. */
  ranges: { start: number; end: number }[];
}
export type ContradictionsFor = (paths: readonly string[]) => Promise<DeepCheckupFinding[]>;

function pageInfo({ content, vaultRelativePath }: KnowledgeAgentReadResult, resolve: (name: string) => string | undefined): WikiPageInfo {
  const { read, malformed } = readMaintenanceFrontmatter(content);
  const ordinary = !isKnowledgeMap(vaultRelativePath, content) && isGeneralKnowledgeWiki(knowledgeWikiProperties(content, read));
  const result: WikiPageInfo = {
    fields: readWikiUsage(read), domain: maintenanceVisibleClassification(content, read).domain,
    pending: read("类型待确认").value === true, coexisting: [], ordinary,
    incomplete: malformed, sources: new Map(), relations: [], ranges: [],
  };
  const decisions = read("并列保留").value;
  if (Array.isArray(decisions)) for (const link of decisions) {
    const name = typeof link === "string" && /^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/u.exec(link)?.[1];
    if (name) result.coexisting.push(resolve(name) ?? (/\.(md|markdown)$/iu.test(name) ? name : name + ".md"));
  }
  const lines = content.split(/\r\n|\r|\n/u);
  const blocked = new Set<number>();
  const { regions } = createMaintenanceSectionSnapshot(content);
  if (ordinary) {
    try {
      const block = readMaintenanceRelatedBlock(content);
      if (!block && /<!--\s*echoink-related\b/iu.test(content)) throw new Error("Broken related block");
      if (block) {
        const section = regions.find(region => region.kind === "related")!;
        const text = content.slice(section.contentStart, section.end);
        if (/^ {0,3}(?:`{3}|~{3})/mu.test(text)
          || !/^<!-- echoink-related:BEGIN -->[ \t]*$/mu.test(text)
          || !/^<!-- echoink-related:END -->[ \t]*$/mu.test(text)) throw new Error("Ambiguous related block");
      }
      for (const { type, targetPath, reason } of block?.entries ?? []) {
        if (!type) continue;
        if (!isMaintenanceSourceTargetPath(targetPath) || targetPath === vaultRelativePath)
          throw new Error("Invalid related page");
        result.relations.push({ type, targetPath, reason });
      }
    } catch { result.incomplete = true; result.relations.length = 0; }
  }
  for (const region of regions) {
    if (region.kind !== "sources" && region.kind !== "related") continue;
    const section = content.slice(region.start, region.end);
    const start = content.slice(0, region.start).split(/\r\n|\r|\n/u).length;
    const count = section.replace(/(?:\r\n|\r|\n)$/u, "").split(/\r\n|\r|\n/u).length;
    for (let i = 0; i < count; i++) blocked.add(start + i);
    if (!ordinary || region.kind !== "sources" || !section.includes("echoink-source")) continue;
    try {
      if (/^ {0,3}(?:`{3}|~{3})/mu.test(section)) throw new Error("Ambiguous source section");
      const markers = extractMachineSourceMarkers(section, { normalizePath(path) {
        if (!isMaintenanceSourceTargetPath(path)) throw new Error("Invalid source");
        return path;
      } });
      for (const [path, revision] of markers) {
        if (result.sources.has(path)) throw new Error("Duplicate source");
        result.sources.set(path, revision);
      }
    } catch { result.incomplete = true; result.sources.clear(); }
  }
  if (result.incomplete) result.sources.clear();
  const first = content.slice(0, regions[0].start).split(/\r\n|\r|\n/u).length;
  let inBlock = false;
  for (let n = first; n <= lines.length; n++) {
    const line = lines[n - 1];
    if (line.includes("echoink-related:BEGIN")) inBlock = true;
    const omit = blocked.has(n) || inBlock || /echoink-(?:related|source)\s*:/iu.test(line);
    if (line.includes("echoink-related:END")) inBlock = false;
    if (omit) continue;
    const last = result.ranges.at(-1);
    if (last?.end === n - 1) last.end = n;
    else result.ranges.push({ start: n, end: n });
  }
  return result;
}

/** Bounded to this Vault instance. A new authorization scope cannot reuse an old page. */
export class WikiPageCache {
  private scope = "";
  private readonly pages = new Map<string, { revision: string; info: WikiPageInfo }>();
  constructor(private readonly resolve: (name: string, from: string) => string | undefined) {}
  read(file: KnowledgeAgentReadResult, scope: string): WikiPageInfo {
    if (this.scope !== scope) { this.pages.clear(); this.scope = scope; }
    const { vaultRelativePath: path, contentRevision: revision } = file;
    const prior = this.pages.get(path);
    if (prior?.revision === revision) return prior.info;
    const info = pageInfo(file, name => this.resolve(name, path));
    if (this.pages.size >= 512) {
      const oldest = this.pages.keys().next();
      if (!oldest.done) this.pages.delete(oldest.value);
    }
    this.pages.set(path, { revision, info });
    return info;
  }
  clear(): void { this.pages.clear(); }
}

/** Mask full source lines before applying columns. Both chat delivery and verification use this projection. */
export function safeWikiSpan(lines: readonly string[], span: KnowledgeSourceSpan) {
  return sliceKnowledgeSourceSpan(lines, span, line => redactDecisionText(line, true));
}

/** Use the exact hit if it is in the body. For a neighbour or a metadata hit, quote the lead. */
export function wikiBodyHit(snapshot: KnowledgeAgentReadResult, info: WikiPageInfo, prior?: KnowledgeAgentSearchHit) {
  const lines = snapshot.content.split(/\r\n|\n|\r/u);
  const matched = prior && info.ranges.find(range => range.start <= prior.lineStart! && prior.lineEnd! <= range.end);
  if (matched && prior.excerpt?.trim()) {
    const { related, linkCues, ...hit } = prior;
    const safe = safeWikiSpan(lines, { ...hit, lineStart: hit.lineStart!, lineEnd: hit.lineEnd! });
    const redacted = safe !== hit.excerpt;
    if (redacted) hit.maskedExcerpt = safe;
    return { hit, bounds: matched, lead: undefined, redacted };
  }
  const { content, ...file } = snapshot;
  for (const bounds of info.ranges) {
    let lineStart = bounds.start;
    while (lineStart <= bounds.end && (!lines[lineStart - 1].trim() || /^#{1,6}\s/u.test(lines[lineStart - 1]))) lineStart++;
    if (lineStart > bounds.end) continue;
    let lineEnd = Math.min(lineStart + 7, bounds.end);
    while (lineEnd > lineStart && !lines[lineEnd - 1].trim()) lineEnd--;
    const span: KnowledgeSourceSpan = boundKnowledgeSourceSpan(lines, { lineStart, lineEnd }, 240);
    const lead = safeWikiSpan(lines, span), excerpt = sliceKnowledgeSourceSpan(lines, span);
    return { lead, redacted: lead !== excerpt, hit: { ...file, ...span, totalLines: lines.length, excerpt }, bounds };
  }
  return undefined;
}
