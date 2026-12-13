import type { App, CachedMetadata, TFile } from "obsidian";
import type { KnowledgeFolderBindings } from "./folder-bindings";
import {
  isGeneralKnowledgeWiki,
  isKnowledgeMap,
  knowledgeWikiPropertiesFromMetadata,
} from "./knowledge-wiki-policy";
import { boundWikiMarkdownFiles } from "./wiki-files";

export const isSourceHeading = (title: string): boolean =>
  /^(?:来源|资料来源|参考资料|sources?|references?)$/iu.test(title.trim());
export const isRelatedHeading = (title: string): boolean =>
  /^(?:相关条目|相关页面|相关笔记|related(?: entries| pages| notes)?)$/iu.test(title.trim());
export function sectionAt(cache: CachedMetadata, offset: number): string {
  const headings = cache.headings ?? [];
  for (let i = headings.length - 1; i >= 0; i--) {
    const heading = headings[i];
    if (heading.level <= 2 && heading.position.start.offset <= offset) {
      return heading.level === 2 ? heading.heading : "";
    }
  }
  return "";
}

function sectionLookup(cache: CachedMetadata): (offset: number) => string {
  const headings = (cache.headings ?? []).filter((heading) => heading.level <= 2);
  // Keep the same last-in-metadata semantics if the host supplies unordered positions.
  if (headings.some((heading, i) => i > 0 && heading.position.start.offset < headings[i - 1].position.start.offset)) {
    return (offset) => sectionAt(cache, offset);
  }
  return (offset) => {
    let low = 0;
    let high = headings.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (headings[middle].position.start.offset <= offset) low = middle + 1;
      else high = middle;
    }
    const heading = headings[low - 1];
    return heading?.level === 2 ? heading.heading : "";
  };
}

/** Native section positions identify generated map blocks without reading their bodies. */
export function isKnowledgeMapMetadata(path: string, cache: CachedMetadata | null): boolean {
  return (
    isKnowledgeMap(path) ||
    (!!cache &&
      (cache.sections ?? []).some((section) => section.type === "html") &&
      (cache.headings ?? []).some((heading) => heading.level === 2) &&
      !Object.hasOwn(cache.frontmatter ?? {}, "类型"))
  );
}

interface KnowledgeStructureEntry {
  file: TFile;
  cache: CachedMetadata | null;
}

export function readKnowledgeStructureEntries(app: App, bindings: KnowledgeFolderBindings): KnowledgeStructureEntry[] {
  const entries: KnowledgeStructureEntry[] = [];
  for (const file of boundWikiMarkdownFiles(app.vault, bindings)) {
    if (file.path.split("/").some((part) => part.startsWith("."))) continue;
    const cache = app.metadataCache.getFileCache(file);
    if (isKnowledgeMapMetadata(file.path, cache)) continue;
    if (!isGeneralKnowledgeWiki(knowledgeWikiPropertiesFromMetadata(cache?.frontmatter))) continue;
    entries.push({ file, cache });
  }
  return entries;
}

export interface StructureFinding {
  kind: "broken" | "oneWay" | "isolated";
  path: string;
  ignoreKey: string;
  original?: string;
  target?: string;
}
export interface KnowledgeStructureScan {
  files: TFile[];
  findings: StructureFinding[];
  loading: boolean;
}

/** Shared by quick check, desktop and mobile scoring. No note body reads or stored findings. */
export function scanKnowledgeStructure(
  app: App,
  bindings: KnowledgeFolderBindings,
): KnowledgeStructureScan {
  const entries = readKnowledgeStructureEntries(app, bindings);
  return {
    files: entries.map(({ file }) => file),
    findings: scanKnowledgeLinks(app, entries, true),
    loading: !app.workspace.layoutReady || entries.some(({ cache }) => !cache),
  };
}

export function isolatedKnowledgePaths(app: App, entries: KnowledgeStructureEntry[]): string[] {
  return scanKnowledgeLinks(app, entries, false).map(({ path }) => path);
}

function scanKnowledgeLinks(
  app: App,
  entries: KnowledgeStructureEntry[],
  includeDetails: boolean,
): StructureFinding[] {
  const paths = new Set(entries.map(({ file }) => file.path));
  const connected = new Set<string>();
  const related = includeDetails ? new Map<string, Set<string>>() : undefined;
  const findings: StructureFinding[] = [];
  const add = ({ file, cache }: KnowledgeStructureEntry, finding: Omit<StructureFinding, "path">) => {
    const ignored: unknown = cache?.frontmatter?.["体检忽略"];
    if (Array.isArray(ignored) && ignored.includes(finding.ignoreKey)) return;
    findings.push({ ...finding, path: file.path });
  };
  for (const entry of entries) {
    if (!includeDetails && connected.size === paths.size) break;
    const { file, cache } = entry;
    if (!cache) continue;
    let relations: Set<string> | undefined;
    let broken: Set<string> | undefined;
    let headingAt: ((offset: number) => string) | undefined;
    const refs = [
      ...(cache.links ?? []),
      ...(cache.embeds ?? []),
      ...(cache.frontmatterLinks ?? []),
    ];
    for (const ref of refs) {
      if (!includeDetails && !("position" in ref)) continue;
      const anchor = ref.link.indexOf("#");
      const link = anchor < 0 ? ref.link : ref.link.slice(0, anchor);
      if (!link || /^(?:[a-z][a-z\d+.-]*:|\/\/)/iu.test(link)) continue;
      const target = app.metadataCache.getFirstLinkpathDest(link, file.path)?.path;
      if (!target) {
        if (!includeDetails) continue;
        broken ??= new Set();
        if (broken.has(ref.original)) continue;
        broken.add(ref.original);
        add(entry, {
          kind: "broken",
          original: ref.original,
          target: link,
          ignoreKey: `死链：${link}`,
        });
        continue;
      }
      if (target === file.path || !paths.has(target)) continue;
      if (!includeDetails && connected.has(file.path) && connected.has(target)) continue;
      if (!("position" in ref)) continue;
      headingAt ??= sectionLookup(cache);
      const heading = headingAt(ref.position.start.offset);
      if (isSourceHeading(heading)) continue;
      connected.add(file.path);
      connected.add(target);
      if (related && isRelatedHeading(heading)) (relations ??= new Set()).add(target);
    }
    if (relations) related?.set(file.path, relations);
  }
  for (const entry of entries) {
    const path = entry.file.path;
    if (!connected.has(path)) add(entry, { kind: "isolated", ignoreKey: "孤立页" });
    for (const target of related?.get(path) ?? []) {
      if (!related?.get(target)?.has(path))
        add(entry, { kind: "oneWay", target, ignoreKey: `单向相关条目：${target}` });
    }
  }
  return findings;
}
