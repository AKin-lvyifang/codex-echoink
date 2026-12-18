import { WikiPageCache, type ContradictionsFor } from "./wiki-recall-page";
import { isActiveKnowledgeWiki, knowledgeWikiPropertiesFromMetadata } from "./knowledge-wiki-policy";
import { readNativeJournalSettings } from "../home/native-journal";
import { parseJournalDate } from "../home/journal-format";
import { TFile, type App } from "obsidian";
import { sha256Hex } from "../utils/sha256";
import { KNOWLEDGE_ROOT_ROLES, knowledgeRootRole } from "./root-paths-core";
import type { KnowledgeFolderBindings } from "./folder-bindings";
import { BodySearchMemoryIndex, explicitNoteReferenceScope } from "./search/body-search";
import { extractMarkdownAnchorLinks, fitKnowledgeNavigation, locateKnowledgeAnchor } from "./search/markdown-navigation";
import type { BodySearchDocument, KnowledgeLinkCue, KnowledgeSearchKind } from "./search/contracts";
import type { KnowledgeLink, KnowledgeRelation, KnowledgeRelationPage } from "./knowledge-relations";
import type { KnowledgeAgentReadResult, KnowledgeAgentSearchRequest, KnowledgeAgentSearchResult } from "./knowledge-agent-index";
import { isPrivateNoteSourcePath } from "./note-source-policy";
import { subscribeVaultFileChanges, subscribeVaultMetadataChanges } from "../platform/vault-events";

const MARKDOWN_SOURCE = /\.(?:md|markdown)$/iu;
type JournalSearchSettings = { folder: string; format: string; formatHistory: readonly string[] };
export type VaultSearchEventEntry = Readonly<{ path: string; children?: readonly VaultSearchEventEntry[] }>;

export interface KnowledgeBodySearchPort {
  readonly wikiPages?: WikiPageCache;
  readonly contradictionsFor?: ContradictionsFor;
  allowsWiki?(path: string): boolean;
  allowsPath(path: string): boolean;
  scopeKey(): string;
  invalidate(path?: string, entry?: VaultSearchEventEntry): boolean | void;
  dispose(): void;
  search(request: Readonly<KnowledgeAgentSearchRequest>): Promise<KnowledgeAgentSearchResult>;
  read(input: Readonly<{ vaultRelativePath: string; expectedContentRevision?: string }>): Promise<KnowledgeAgentReadResult>;
}

export function knowledgeSearchPathKind(relativePath: string, bindings?: KnowledgeFolderBindings | null, excludedRoots: readonly string[] = [], journalSettings?: JournalSearchSettings | (() => JournalSearchSettings)): KnowledgeSearchKind | null {
  const parts = relativePath.split("/");
  if (!relativePath || relativePath.startsWith("/") || /[\\:]/u.test(relativePath) || Array.from(relativePath).some(character => character.charCodeAt(0) <= 31)
    || parts.some(part => !part || part.startsWith(".")) || !MARKDOWN_SOURCE.test(relativePath)
    || isPrivateNoteSourcePath(relativePath, excludedRoots)) return null;
  // Disabled bindings still own their paths. Never reclassify them as notes.
  // This check runs for every document and on every Wiki dependency recheck. Allocate only actual matches.
  const matches: { role: typeof KNOWLEDGE_ROOT_ROLES[number]; root: string }[] = [];
  if (bindings) for (const role of KNOWLEDGE_ROOT_ROLES) {
    for (const root of bindings.roles[role].readPaths) {
      if (relativePath === root || relativePath.startsWith(`${root}/`)) matches.push({ role, root });
    }
  }
  if (matches.length > 1) matches.sort((a, b) => b.root.length - a.root.length || (a.role === "raw" ? -1 : b.role === "raw" ? 1 : a.role.localeCompare(b.role)));
  let role = matches[0]?.role ?? (!bindings ? knowledgeRootRole(relativePath) : null);
  if (role === "inbox" && bindings && (!bindings.roles.inbox.enabled || bindings.roles.inbox.searchEnabled === false)) {
    const shared = matches.find(match => match.root === matches[0].root && match.role !== "inbox" && match.role !== "templates" && match.role !== "assets"
      && bindings.roles[match.role].enabled && bindings.roles[match.role].searchEnabled !== false);
    if (shared) role = shared.role;
  }
  if (!role) {
    const journal = typeof journalSettings === "function" ? journalSettings() : journalSettings;
    if (journal?.folder && relativePath.startsWith(`${journal.folder}/`)) role = "journal";
    if (journal?.folder === "" && parseJournalDate(relativePath, "", journal.format, journal.formatHistory)) role = "journal";
    if (!role && bindings && (parts.length === 1 || journal?.folder === "")) {
      if (bindings.roles.journal.native && !bindings.roles.journal.readPaths.length && (journal ? parseJournalDate(relativePath, "", journal.format, journal.formatHistory) : /^\d{4}-\d{2}-\d{2}\.(?:md|markdown)$/u.test(relativePath))) role = "journal";
      else if (bindings.roles.templates.native && !bindings.roles.templates.readPaths.length) role = "templates";
    }
  }
  if (role === "templates" || role === "assets") return null;
  if (role && bindings && (!bindings.roles[role].enabled || bindings.roles[role].searchEnabled === false)) return null;
  return role ?? "notes";
}

/** Bind public host events once per owning runtime; release is idempotent. */
export function bindVaultBodySearchEvents(app: App, target: Pick<KnowledgeBodySearchPort, "invalidate">,
  options: Readonly<{ vaultEvents?: boolean; onInvalidated?: () => void }> = {}): () => void {
  const releaseVault = options.vaultEvents === false ? undefined : subscribeVaultFileChanges(app.vault, event => {
    const changed = target.invalidate(event.path, event.file);
    const previous = event.kind === "rename" && target.invalidate(event.oldPath, event.file);
    if (changed || previous) options.onInvalidated?.();
  });
  const releaseMetadata = subscribeVaultMetadataChanges(app, ({ file, path }) => {
    if (file && path !== undefined && target.invalidate(path, file)) options.onInvalidated?.();
  });
  return () => { releaseVault?.(); releaseMetadata(); };
}

/** Public Vault API adapter with a bounded, ephemeral search index. */
export class VaultBodySearch implements KnowledgeBodySearchPort {
  readonly wikiPages = new WikiPageCache((name, from) => this.app.metadataCache?.getFirstLinkpathDest?.(name, from)?.path);
  get contradictionsFor() { return this.options.contradictionsFor; }
  allowsWiki(path: string): boolean {
    return path !== this.bindings()?.onboardingGuidePath && knowledgeSearchPathKind(path, this.bindings(), this.excludedRoots(), () => this.journal()) === "wiki";
  }
  private generation = 1;
  private disposed = false;
  private indexedScope?: string;
  private observedPaths = new Set<string>();
  private readonly activeReads = new Map<string, Set<{ invalidated: boolean }>>();
  private readonly memory = new BodySearchMemoryIndex();
  constructor(private readonly app: App, private readonly bindings: () => KnowledgeFolderBindings | null | undefined,
    private readonly options: Readonly<{ contradictionsFor?: ContradictionsFor; excludedRoots?: () => readonly string[]; resolveSourcePath?: (path: string) => Promise<string>; onJournalSearch?: () => void | Promise<void>; journalSettings?: () => ReturnType<typeof readNativeJournalSettings> }> = {}) {}
  invalidate(path?: string, entry?: VaultSearchEventEntry): boolean {
    if (this.disposed) return false;
    const normalized = path?.replace(/\\/gu, "/").replace(/\/+$/u, "");
    if (normalized !== undefined && !this.relevantEvent(normalized, entry)) return false;
    this.generation += 1;
    if (normalized === undefined) this.observedPaths.clear();
    if (normalized !== undefined && entry instanceof TFile) {
      for (const reading of this.activeReads.get(normalized) ?? []) reading.invalidated = true;
      this.memory.invalidateFile(normalized);
      return true;
    }
    for (const [path, readers] of this.activeReads) {
      if (normalized === undefined || this.containsPath(normalized, path)) for (const reading of readers) reading.invalidated = true;
    }
    this.memory.invalidate(normalized);
    return true;
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true; this.generation += 1; this.memory.dispose(); this.wikiPages.clear();
    this.observedPaths.clear(); this.activeReads.clear();
  }
  private assertOpen(): void { if (this.disposed) throw Object.assign(new Error("Knowledge search disposed"), { code: "disposed" }); }
  private ensureScope(): string {
    this.assertOpen();
    const signature = this.scopeKey();
    if (signature !== this.indexedScope) { this.indexedScope = signature; this.generation += 1; this.memory.clear(); this.wikiPages.clear(); }
    return signature;
  }
  private excludedRoots(): readonly string[] {
    const config = this.app.vault.configDir;
    return [...(this.options.excludedRoots?.() ?? []), ...(config ? [`${config}/plugins`] : [])];
  }
  private journalDate(path: string) {
    const settings = this.journal();
    const folders = [...new Set([settings.folder, ...(this.bindings()?.roles.journal.readPaths ?? []), ...(!this.bindings() && knowledgeRootRole(path) === "journal" ? [path.split("/")[0]] : [])])];
    for (const folder of folders) { const date = parseJournalDate(path, folder, settings.format, settings.formatHistory); if (date) return date; }
    return null;
  }
  private journal() { return this.options.journalSettings?.() ?? readNativeJournalSettings(this.app, undefined, this.bindings()); }
  allowsPath(path: string): boolean { return knowledgeSearchPathKind(path, this.bindings(), this.excludedRoots(), () => this.journal()) !== null; }
  scopeKey(): string { return JSON.stringify([this.bindings(), this.excludedRoots() ?? [], this.journal()]); }
  private containsPath(directory: string, path: string): boolean { return !directory || directory === path || path.startsWith(`${directory}/`); }
  private relevantEvent(path: string, entry?: VaultSearchEventEntry): boolean {
    if (MARKDOWN_SOURCE.test(path) && this.allowsPath(path)) return true;
    if (entry instanceof TFile) return false;
    if (path.split("/").some(part => part.startsWith(".")) || isPrivateNoteSourcePath(path, this.excludedRoots())) return false;

    // Obsidian supplies the entry even after it leaves its old path. Path-only
    // callers can still use the live tree or the paths already seen by a search.
    if (!entry?.children) {
      try { entry = this.app.vault.getAbstractFileByPath(path) ?? entry; }
      catch { /* A scoped host may refuse a lookup outside its readable paths. */ }
      if (entry && !entry.children) return false;
    }
    if (entry?.children && this.folderHasSearchSource(path, entry)) return true;
    const affected = (source: string) => this.containsPath(path, source) && this.allowsPath(source);
    for (const source of this.observedPaths) if (affected(source)) return true;
    for (const source of this.activeReads.keys()) if (affected(source)) return true;
    return false;
  }
  private folderHasSearchSource(path: string, entry: VaultSearchEventEntry): boolean {
    const folders = [entry.children!];
    const currentPrefix = entry.path && `${entry.path}/`;
    const eventPrefix = path && `${path}/`;
    while (folders.length) {
      for (const child of folders.pop()!) {
        if (child.children) { folders.push(child.children); continue; }
        const source = child.path.startsWith(currentPrefix) ? eventPrefix + child.path.slice(currentPrefix.length) : child.path;
        if (this.containsPath(path, source) && MARKDOWN_SOURCE.test(source) && this.allowsPath(source)) return true;
      }
    }
    return false;
  }
  private allowed(filePath: string): KnowledgeSearchKind {
    this.assertOpen();
    const kind = knowledgeSearchPathKind(filePath, this.bindings(), this.excludedRoots(), this.journal());
    if (!kind) throw Object.assign(new Error("Knowledge path is outside the search scope"), { code: "invalid_path" });
    return kind;
  }
  private file(filePath: string): TFile {
    this.allowed(filePath);
    const file = this.app.vault.getAbstractFileByPath(filePath);
    if (!(file instanceof TFile)) throw Object.assign(new Error("Source not found"), { code: "not_found" });
    if (file.path !== filePath) this.allowed(file.path);
    return file;
  }
  private async sourcePath(filePath: string): Promise<string> {
    this.allowed(filePath);
    const canonicalPath = await this.options.resolveSourcePath!(filePath);
    this.allowed(canonicalPath);
    return canonicalPath;
  }
  async read(input: Readonly<{ vaultRelativePath: string; expectedContentRevision?: string; check?: () => void }>): Promise<KnowledgeAgentReadResult> {
    input.check?.();
    const scope = this.scopeKey();
    const file = this.file(input.vaultRelativePath);
    const canonicalPath = this.options.resolveSourcePath ? await this.sourcePath(file.path) : file.path;
    input.check?.();
    if (canonicalPath !== file.path && this.allowsWiki(file.path) && !this.allowsWiki(canonicalPath))
      throw Object.assign(new Error("Wiki target outside binding"), { code: "invalid_path" });
    const version = JSON.stringify([file.stat.mtime, file.stat.size, file.basename]);
    const reading = { invalidated: false };
    const readers = this.activeReads.get(input.vaultRelativePath) ?? new Set();
    readers.add(reading);
    this.activeReads.set(input.vaultRelativePath, readers);
    try {
      const content = await this.app.vault.read(file);
      input.check?.();
      this.assertOpen();
      if (this.options.resolveSourcePath && await this.sourcePath(file.path) !== canonicalPath) throw Object.assign(new Error("Source changed"), { code: "source_changed" });
      input.check?.();
      if (scope !== this.scopeKey() || reading.invalidated || file.path !== input.vaultRelativePath) throw Object.assign(new Error("Source changed"), { code: "source_changed" });
      const current = this.file(input.vaultRelativePath);
      if (version !== JSON.stringify([current.stat.mtime, current.stat.size, current.basename])) throw Object.assign(new Error("Source changed"), { code: "source_changed" });
      const kind = this.allowed(file.path);
      const contentRevision = `sha256:${sha256Hex(content)}`;
      if (input.expectedContentRevision && input.expectedContentRevision !== contentRevision) throw Object.assign(new Error("Source changed"), { code: "source_changed" });
      return { entryId: `body:${file.path}`, vaultRelativePath: file.path, kind, title: file.basename,
        contentRevision, content, recordedAt: Math.trunc(file.stat.mtime), verificationStatus: "local_revision_verified", rawSources: [] };
    } finally {
      readers.delete(reading);
      if (!readers.size) this.activeReads.delete(input.vaultRelativePath);
    }
  }
  async search(request: Readonly<KnowledgeAgentSearchRequest>): Promise<KnowledgeAgentSearchResult> {
    if (!request.candidateSearch) return this.searchPage(request);
    const scope = this.ensureScope();
    const generation = this.generation;
    try {
      if (request.mode && request.mode !== "search" || request.cursor) throw Object.assign(new Error("Candidate collection requires one keyword ranking"), { code: "invalid_query" });
      request.candidateSearch.check();
      return await this.searchPage(request);
    } catch (error) {
      if ((error as { name?: string })?.name !== "AbortError" || !request.candidateSearch.timedOut()) throw error;
      this.assertCurrent(scope, generation, false);
      return { generation, total: 0, returned: 0, remaining: 0, hasMore: false, exhausted: false, hits: [],
        candidateSearch: { scannedHits: 0, stopReason: "time_budget" } };
    }
  }
  private async searchPage(request: Readonly<KnowledgeAgentSearchRequest>): Promise<KnowledgeAgentSearchResult> {
    const scope = this.ensureScope();
    request.candidateSearch?.check();
    if (request.signal?.aborted) throw Object.assign(new Error("Knowledge search aborted"), { name: "AbortError" });
    const generation = this.generation;
    const bindingSignature = JSON.stringify([this.bindings(), this.journal()]);
    const excludedRoots = [...(this.excludedRoots() ?? [])];
    const files = this.app.vault.getMarkdownFiles().filter(file => file.path !== this.bindings()?.onboardingGuidePath);
    const canonicalPaths = new Map<string, string>();
    const failedSourcePaths = new Set<string>();
    if (this.options.resolveSourcePath) {
      const eligible = files.filter(file => this.allowsPath(file.path));
      // Check filesystem identity before metadata/cache reuse, without reading
      // bodies. Bound concurrent metadata operations for large Vaults.
      for (let offset = 0; offset < eligible.length; offset += 32) {
        request.candidateSearch?.check();
        if (request.signal?.aborted) throw Object.assign(new Error("Knowledge search aborted"), { name: "AbortError" });
        const batch = eligible.slice(offset, offset + 32).map(async file => {
          try {
            request.candidateSearch?.check();
            const canonical = await this.sourcePath(file.path);
            request.candidateSearch?.check();
            canonicalPaths.set(file.path, canonical);
          }
          catch (error) {
            const code = String((error as { code?: string })?.code);
            if (request.signal?.aborted) throw Object.assign(new Error("Knowledge search aborted"), { name: "AbortError" });
            if ((error as { name?: string })?.name === "AbortError" || ["disposed", "source_changed", "search_index_stale", "search_index_disposed", "cursor_stale"].includes(code)) throw error;
            if (!["invalid_path", "not_found", "ENOENT", "ENOTDIR", "path_traversal", "absolute_path"].includes(code)
              && (!request.kinds?.length || request.kinds.includes(this.allowed(file.path))) && !request.excludePaths?.includes(file.path)) failedSourcePaths.add(file.path);
          }
        });
        if (request.candidateSearch) {
          // Drain the bounded I/O batch before returning; no abandoned metadata
          // continuations should run after a deadline result has been delivered.
          const settled = await Promise.allSettled(batch);
          const failed = settled.find((item): item is PromiseRejectedResult => item.status === "rejected");
          if (failed) throw failed.reason;
          request.candidateSearch.check();
        } else await Promise.all(batch);
      }
    }
    const documents: BodySearchDocument[] = files.flatMap(file => {
      request.candidateSearch?.check();
      const kind = knowledgeSearchPathKind(file.path, this.bindings(), excludedRoots, this.journal());
      if (!kind || this.options.resolveSourcePath && !canonicalPaths.has(file.path)) return [];
      let cache: ReturnType<App["metadataCache"]["getFileCache"]> = null;
      try { cache = this.app.metadataCache?.getFileCache(file) ?? null; } catch { /* Missing metadata must not hide readable Markdown. */ }
      if (kind === "wiki" && !isActiveKnowledgeWiki(knowledgeWikiPropertiesFromMetadata(cache?.frontmatter))) return [];
      const array = (value: unknown): string[] => typeof value === "string" ? [value] : Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
      const aliases = array(cache?.frontmatter?.aliases ?? cache?.frontmatter?.alias);
      const tags = [...array(cache?.frontmatter?.tags), ...(cache?.tags?.map(tag => tag.tag) ?? [])];
      const headings = cache?.headings?.map(h => ({ heading: h.heading, level: h.level, line: h.position.start.line + 1 }));
      return [{ vaultRelativePath: file.path, title: file.basename, kind, recordedAt: Math.trunc(file.stat.mtime),
        revisionKey: JSON.stringify([file.stat.mtime, file.stat.size, file.basename, kind, aliases, tags, headings,
          ...(canonicalPaths.has(file.path) ? [canonicalPaths.get(file.path)] : [])]),
        aliases, tags, headings,
        journalDate: kind === "journal" ? this.journalDate(file.path) : undefined,
        read: () => this.read({ vaultRelativePath: file.path, ...(request.candidateSearch ? { check: request.candidateSearch.check } : {}) }) }];
    });
    const sourceFailures = failedSourcePaths.size;
    this.observedPaths = new Set(documents.map(document => document.vaultRelativePath));
    if (documents.some(document => document.kind === "journal")) await this.options.onJournalSearch?.();
    request.candidateSearch?.check();
    const activePath = this.app.workspace?.getActiveFile()?.path;
    const recentPaths = [...(this.app.workspace?.getLastOpenFiles?.() ?? [])];
    const queryKey = request.candidateSearch ? "" : request.mode === "related" ? this.relatedKey(request.vaultRelativePath ?? "", documents) : sha256Hex(JSON.stringify({ mode: request.mode, query: request.query, queries: request.queries, kinds: request.kinds,
      dateFrom: request.dateFrom, dateTo: request.dateTo, excludePaths: request.excludePaths, bindingSignature,
      ...(explicitNoteReferenceScope(request, documents) ? { referenceContext: [activePath ?? null, recentPaths] } : {}),
      excludedRoots, files: documents.map(d => [d.vaultRelativePath, d.revisionKey]) }));
    let offset = 0;
    let cursorSourceRevision: unknown;
    if (request.cursor) {
      try {
        const parsed: unknown = JSON.parse(request.cursor);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("cursor");
        const cursor = parsed as Record<string, unknown>;
        if (cursor.key !== queryKey || cursor.generation !== generation) throw Object.assign(new Error("Search cursor is stale"), { code: "cursor_stale" });
        if (typeof cursor.offset !== "number" || !Number.isSafeInteger(cursor.offset) || cursor.offset < 0) throw new Error("offset");
        offset = cursor.offset;
        cursorSourceRevision = cursor.sourceRevision;
      } catch (error) {
        if ((error as { code?: string }).code === "cursor_stale") throw error;
        throw Object.assign(new Error("Invalid search cursor"), { code: "cursor_invalid" });
      }
    }
    const limit = Math.max(0, Math.min(50, request.limit ?? 20));
    if (request.mode === "related") {
      if (!request.vaultRelativePath || !documents.some(document => document.vaultRelativePath === request.vaultRelativePath)) throw Object.assign(new Error("Knowledge relation source is outside the search scope"), { code: "invalid_path" });
      const source = await this.read({ vaultRelativePath: request.vaultRelativePath });
      if (request.cursor && cursorSourceRevision !== source.contentRevision) throw this.changedSearch(true);
      const links = extractMarkdownAnchorLinks(source.content, Number.POSITIVE_INFINITY);
      if (offset > links.total) throw Object.assign(new Error("Relation cursor is out of range"), { code: "cursor_invalid" });
      const snapshots = new Map([[source.vaultRelativePath, Promise.resolve(source)]]);
      let pageLimit = Math.min(8, limit);
      let related = await this.anchorPage(source, links, documents, offset, pageLimit, snapshots, request.signal);
      while (pageLimit > 1 && new TextEncoder().encode(JSON.stringify(related)).length > 9000) related = await this.anchorPage(source, links, documents, offset, --pageLimit, snapshots, request.signal);
      if (new TextEncoder().encode(JSON.stringify(related)).length > 9000) throw Object.assign(new Error("Knowledge navigation exceeds its result budget"), { code: "read_failed" });
      if (request.signal?.aborted) throw Object.assign(new Error("Knowledge navigation aborted"), { name: "AbortError" });
      this.assertCurrent(scope, generation, Boolean(request.cursor));
      return { generation, total: related.total, returned: related.returned, remaining: related.remaining, hasMore: related.hasMore, exhausted: related.exhausted,
        ...(related.continuationCursor ? { continuationCursor: related.continuationCursor } : {}), hits: [], related };
    }
    if (request.mode === "recent") {
      if (request.query !== undefined || request.queries !== undefined) throw Object.assign(new Error("Recent browsing does not accept a query"), { code: "invalid_query" });
      const eligible = documents.filter(document => (!request.kinds?.length || request.kinds.includes(document.kind)) && !request.excludePaths?.includes(document.vaultRelativePath))
        .sort((a, b) => b.recordedAt - a.recordedAt || a.vaultRelativePath.localeCompare(b.vaultRelativePath));
      const page = eligible.slice(offset, offset + limit);
      const hits: KnowledgeAgentReadResult[] = [];
      let failedFiles = sourceFailures;
      for (const document of page) {
        if (request.signal?.aborted) throw Object.assign(new Error("Knowledge search aborted"), { name: "AbortError" });
        try { hits.push(await this.read({ vaultRelativePath: document.vaultRelativePath })); } catch (error) { if (error instanceof Error && error.name === "AbortError") throw error; failedFiles++; }
      }
      if (request.signal?.aborted) throw Object.assign(new Error("Knowledge search aborted"), { name: "AbortError" });
      this.assertCurrent(scope, generation, Boolean(request.cursor));
      const remaining = Math.max(0, eligible.length - offset - page.length);
      return { generation, total: eligible.length + sourceFailures, returned: hits.length, remaining, hasMore: remaining > 0, exhausted: remaining === 0 && failedFiles === 0,
        coverage: { totalFiles: eligible.length + sourceFailures, scannedFiles: hits.length, readFiles: page.length, cachedFiles: 0, indexedFiles: hits.length, failedFiles, complete: hits.length === eligible.length && failedFiles === 0, unknownJournalDates: 0 },
        hits: hits.map(({ content: _content, ...hit }) => hit),
        ...(remaining ? { continuationCursor: JSON.stringify({ key: queryKey, generation, offset: offset + page.length }) } : {}) };
    }
    let result: Awaited<ReturnType<BodySearchMemoryIndex["search"]>>;
    try {
      result = await this.memory.search({ documents, request: { ...request, offset, limit },
        activePath, recentPaths });
    } catch (error) {
      if ((error as { code?: string })?.code !== "search_index_stale") throw error;
      // A real change rejects the snapshot; it is a cursor error only for pagination.
      this.assertCurrent(scope, generation, Boolean(request.cursor));
      throw this.changedSearch(Boolean(request.cursor));
    }
    if (sourceFailures) result = { ...result, coverage: { ...result.coverage,
      totalFiles: result.coverage.totalFiles + sourceFailures, failedFiles: result.coverage.failedFiles + sourceFailures, complete: false } };
    // Scope changes during a scan cannot leak material from an earlier setting.
    this.assertCurrent(scope, generation, Boolean(request.cursor));
    let hits = result.hits.map(hit => ({ ...hit, entryId: `body:${hit.vaultRelativePath}:${hit.lineStart}`,
      verificationStatus: "local_revision_verified" as const, rawSources: [] }));
    if (result.candidateSearch) {
      // Internal candidates already came from one complete ordering; no source
      // rereads, navigation expansion, JSON fitting, or pagination is needed.
      return { generation, total: result.total, returned: hits.length,
        remaining: Math.max(0, result.total - result.candidateSearch.scannedHits), hasMore: false,
        exhausted: result.candidateSearch.stopReason === "exhausted" && result.coverage.complete,
        coverage: result.coverage, hits, candidateSearch: result.candidateSearch };
    }
    const snapshots = new Map<string, Promise<KnowledgeAgentReadResult>>();
    for (let index = 0; index < hits.length; index++) {
      const hit = hits[index];
      if (!hit.linkCues) continue;
      const cues: KnowledgeLinkCue[] = [];
      for (const cue of hit.linkCues) {
        const target = this.app.vault.getAbstractFileByPath(cue.vaultRelativePath);
        if (!this.allowsPath(cue.vaultRelativePath) || !target || !("extension" in target)) continue;
        for (const source of cue.via) {
          if (!snapshots.has(source.vaultRelativePath)) snapshots.set(source.vaultRelativePath, this.read({ vaultRelativePath: source.vaultRelativePath, expectedContentRevision: source.contentRevision }));
          if ((await snapshots.get(source.vaultRelativePath)!).contentRevision !== source.contentRevision) throw this.changedSearch(Boolean(request.cursor));
        }
        const currentTarget = this.app.vault.getAbstractFileByPath(cue.vaultRelativePath);
        if (this.allowsPath(cue.vaultRelativePath) && currentTarget && "extension" in currentTarget) cues.push(cue);
      }
      if (cues.length) hits[index] = { ...hit, linkCues: Object.freeze(cues) };
      else { const { linkCues: _cues, ...body } = hit; hits[index] = body; }
    }
    const visited = new Set<string>();
    let navigationSources = 0;
    for (let index = 0; index < hits.length && navigationSources < 3; index++) {
      const hit = hits[index];
      if (visited.has(hit.vaultRelativePath)) continue;
      visited.add(hit.vaultRelativePath);
      const cached = this.memory.navigationLinks(hit.vaultRelativePath, hit.contentRevision);
      if (cached?.total === 0) continue;
      navigationSources++;
      const source = snapshots.has(hit.vaultRelativePath) ? await snapshots.get(hit.vaultRelativePath)! : await this.read({ vaultRelativePath: hit.vaultRelativePath, expectedContentRevision: hit.contentRevision });
      if (source.contentRevision !== hit.contentRevision) throw this.changedSearch(Boolean(request.cursor));
      snapshots.set(source.vaultRelativePath, Promise.resolve(source));
      const links = cached ?? extractMarkdownAnchorLinks(source.content);
      if (links.total) hits[index] = { ...hit, related: await this.anchorPage(source, links, documents, 0, 4, snapshots, request.signal) };
    }
    if (request.signal?.aborted) throw Object.assign(new Error("Knowledge navigation aborted"), { name: "AbortError" });
    this.assertCurrent(scope, generation, Boolean(request.cursor));
    hits = fitKnowledgeNavigation(hits, values => new TextEncoder().encode(JSON.stringify(values)).length <= 10_000);
    while (hits.length > 1 && new TextEncoder().encode(JSON.stringify(hits)).length > 10_000) hits.pop();
    const remaining = Math.max(0, result.total - offset - hits.length);
    return { generation, total: result.total, returned: hits.length, remaining, hasMore: remaining > 0,
      exhausted: remaining === 0 && result.coverage.complete, coverage: result.coverage, hits,
      ...(remaining ? { continuationCursor: JSON.stringify({ key: queryKey, generation, offset: offset + hits.length }) } : {}) };
  }
  private changedSearch(cursor: boolean, scopeChanged = false): Error {
    return Object.assign(new Error(cursor ? "Search cursor is stale" : scopeChanged ? "Search scope changed" : "Search source changed"), { code: cursor ? "cursor_stale" : "source_changed" });
  }
  private assertCurrent(scope: string, generation: number, cursor: boolean): void {
    this.assertOpen();
    if (scope !== this.scopeKey() || generation !== this.generation) {
      // A setting change can arrive without a Vault event while a scan yields.
      if (scope !== this.scopeKey()) this.ensureScope();
      throw this.changedSearch(cursor, scope !== this.scopeKey());
    }
  }

  private relatedKey(sourcePath: string, documents: readonly BodySearchDocument[]): string {
    return sha256Hex(JSON.stringify(["related", sourcePath, this.scopeKey(), documents.map(document => [document.vaultRelativePath, document.revisionKey])]));
  }

  private linkTargets(link: KnowledgeLink, sourcePath: string, documents: readonly BodySearchDocument[]): BodySearchDocument[] {
    if (!link.target) return documents.filter(document => document.vaultRelativePath === sourcePath);
    const normalize = (value: string): string | undefined => {
      const parts: string[] = [];
      for (const part of value.replace(/^\//u, "").split("/")) {
        if (!part || part === ".") continue;
        if (part === "..") { if (!parts.length) return undefined; parts.pop(); } else parts.push(part);
      }
      return parts.join("/");
    };
    const target = link.target;
    const directory = sourcePath.slice(0, Math.max(0, sourcePath.lastIndexOf("/")));
    const candidates = target.startsWith(".") ? [`${directory}/${target}`] : target.includes("/") ? [target, `${directory}/${target}`] : [];
    for (const candidate of candidates) {
      const path = normalize(candidate);
      if (!path) continue;
      const exact = documents.filter(document => [path, `${path}.md`, `${path}.markdown`].includes(document.vaultRelativePath));
      if (exact.length) return exact;
    }
    if (!target.includes("/")) {
      const name = target.replace(/\.(?:md|markdown)$/iu, "").normalize("NFKC").toLowerCase();
      const named = documents.filter(document => [document.title, ...(document.aliases ?? [])].some(title => title.normalize("NFKC").toLowerCase() === name));
      if (named.length) return named;
    }
    let host: TFile | null | undefined;
    try { host = this.app.metadataCache?.getFirstLinkpathDest?.(target, sourcePath); } catch { /* A host hint cannot widen the allowed document list. */ }
    return host ? documents.filter(document => document.vaultRelativePath === host.path) : [];
  }

  private async anchorPage(source: KnowledgeAgentReadResult, links: ReturnType<typeof extractMarkdownAnchorLinks>, documents: readonly BodySearchDocument[], offset: number, limit: number,
    snapshots: Map<string, Promise<KnowledgeAgentReadResult>>, signal?: AbortSignal): Promise<KnowledgeRelationPage> {
    const selected = links.links.slice(offset, offset + Math.min(8, limit));
    const items: KnowledgeRelation[] = [];
    for (const link of selected) {
      if (signal?.aborted) throw Object.assign(new Error("Knowledge navigation aborted"), { name: "AbortError" });
      const candidates = this.linkTargets(link, source.vaultRelativePath, documents);
      const relation: KnowledgeRelation = { direction: "outgoing", relation: "link", original: link.original, anchor: link.anchor, anchorStatus: "not_located",
        source: { vaultRelativePath: source.vaultRelativePath, title: source.title, contentRevision: source.contentRevision, line: link.line, context: link.context },
        status: candidates.length === 1 ? "available" : candidates.length > 1 ? "ambiguous" : "unresolved" };
      if (candidates.length === 1) {
        const targetPath = candidates[0].vaultRelativePath;
        try {
          if (!snapshots.has(targetPath)) snapshots.set(targetPath, this.read({ vaultRelativePath: targetPath }));
          const target = await snapshots.get(targetPath)!;
          relation.target = { vaultRelativePath: targetPath, title: target.title, contentRevision: target.contentRevision };
          relation.anchorLocation = locateKnowledgeAnchor(targetPath, target.contentRevision, target.content.split(/\r\n|\n|\r/u), link.anchor!);
          relation.anchorStatus = relation.anchorLocation.status;
        } catch (error) {
          if (error instanceof Error && error.name === "AbortError") throw error;
          relation.status = "unresolved";
          relation.anchorLocation = { schemaVersion: 1, readStatus: "unread", status: "not_located", vaultRelativePath: targetPath,
            anchor: link.anchor!, kind: link.anchor!.startsWith("^") ? "block" : "heading", reason: "unavailable" };
        }
      }
      items.push(Object.freeze(relation));
    }
    const remaining = Math.max(0, links.total - offset - items.length);
    return Object.freeze({ vaultRelativePath: source.vaultRelativePath, contentRevision: source.contentRevision, total: links.total, returned: items.length, remaining,
      hasMore: remaining > 0, exhausted: remaining === 0, items,
      ...(remaining ? { continuationCursor: JSON.stringify({ key: this.relatedKey(source.vaultRelativePath, documents), generation: this.generation, offset: offset + items.length, sourceRevision: source.contentRevision }) } : {}) });
  }
}
