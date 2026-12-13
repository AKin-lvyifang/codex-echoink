import { isImeKeyEvent } from "../ime-composition";
import { notePinyin, type NotePinyin } from "./note-pinyin";
import { TFile, TFolder, type App, type TAbstractFile } from "obsidian";
import { subscribeVaultFileChanges, subscribeVaultMetadataChanges } from "../../platform/vault-events";

export interface NoteMentionSelection {
  readonly vaultRelativePath: string;
  readonly fileName: string;
}

export interface NoteMentionSnapshot extends NoteMentionSelection {
  readonly content: string;
}

export interface NoteMentionCatalogInput extends NoteMentionSelection {
  readonly aliases?: unknown;
}

export interface NoteMentionCatalogEntry extends NoteMentionSelection {
  readonly aliases: readonly string[];
  readonly normalizedPath: string;
  readonly directKeys: Readonly<{
    fileName: string;
    aliases: readonly string[];
    path: string;
  }>;
}

export interface NoteMentionQuery {
  readonly start: number;
  readonly end: number;
  readonly query: string;
}

interface RankedNoteMention {
  readonly entry: NoteMentionCatalogEntry;
  readonly tier: number;
  readonly score: number;
}

export interface NoteMentionLeadingAction { label: string; select(): void }

interface ComposerNoteMentionState {
  leadingAction?: Readonly<NoteMentionLeadingAction>;
  selections: NoteMentionSelection[];
  catalog: readonly Readonly<NoteMentionCatalogEntry>[] | null;
  results: readonly Readonly<NoteMentionCatalogEntry>[];
  activeIndex: number;
  open: boolean;
  composing: boolean;
  query: NoteMentionQuery | null;
  cancelSearch?: () => void;
  refreshingCatalog: boolean;
  selectWhenReady: boolean;
  disposeWatch?: () => void;
  onSelect?: (entry: Readonly<NoteMentionCatalogEntry>) => void;
  onRender?: () => void;
  onClose?: () => void;
}

const NOTE_MENTION_LIMIT = 20;
const composerState = new WeakMap<HTMLTextAreaElement, ComposerNoteMentionState>();
const catalogPinyinKeys = new WeakMap<readonly Readonly<NoteMentionCatalogEntry>[], Map<string, readonly string[]>>();
const catalogDirectMatches = new WeakMap<NoteMentionResults, { query: string; entries: NoteMentionResults }>();
const catalogCompletedMatches = new WeakMap<NoteMentionResults, { query: string; entries: ReadonlySet<NoteMentionCatalogEntry> }>();
interface CatalogPinyinCache {
  readonly searchKeys: Map<string, readonly string[]>;
  readonly readings: Map<string, NotePinyin>;
}

type NoteMentionResults = readonly Readonly<NoteMentionCatalogEntry>[];
type NoteSearchWindow = Pick<Window, "setTimeout" | "clearTimeout" | "performance"> & {
  scheduler?: {
    postTask(callback: () => void, options: { priority: "background"; signal: AbortSignal }): Promise<unknown>;
  };
};

export interface NoteMentionSearch {
  readonly results: NoteMentionResults;
  readonly cancel?: () => void;
}

interface NoteMentionSearchPlan {
  readonly results: NoteMentionResults;
  readonly pinyin: Generator<void, NoteMentionResults> | null;
}

/** Publish the direct matches now, and complete the same ranking in small tasks. */
export function startNoteMentionSearch(
  catalog: readonly Readonly<NoteMentionCatalogEntry>[],
  query: string,
  win: NoteSearchWindow,
  isCurrent: () => boolean,
  onComplete: (results: NoteMentionResults) => void
): NoteMentionSearch {
  const { results, pinyin } = prepareNoteMentionSearch(catalog, query, NOTE_MENTION_LIMIT);
  if (!pinyin) return { results };
  const controller = new AbortController();
  let timer: number | undefined;
  let finished = false;
  const cancel = () => {
    controller.abort();
    if (timer !== undefined) win.clearTimeout(timer);
    timer = undefined;
  };
  const run = () => {
    timer = undefined;
    if (controller.signal.aborted || !isCurrent()) return;
    const deadline = win.performance.now() + 4;
    let completed: NoteMentionResults | undefined;
    try {
      for (let count = 0; count < 512; count++) {
        const step = pinyin.next();
        if (step.done) {
          completed = step.value;
          break;
        }
        if (win.performance.now() >= deadline) break;
      }
    } catch (error) {
      console.error("EchoInk note search could not finish", error);
      completed = results;
    }
    if (completed) {
      finished = true;
      onComplete(completed);
    } else schedule();
  };
  const schedule = () => {
    // Chromium runs these below input and rendering. The owning window's
    // timer provides the same bounded work on other hosts.
    if (win.scheduler) {
      void win.scheduler.postTask(run, { priority: "background", signal: controller.signal })
        .catch((error: unknown) => {
          if (!finished && !controller.signal.aborted && isCurrent()) {
            console.error("EchoInk note search could not be scheduled", error);
            onComplete(results);
          }
        });
    } else {
      timer = win.setTimeout(run, 0);
    }
  };
  schedule();
  return { results, cancel };
}

export function buildVaultNoteMentionCatalog(
  app: Pick<App, "vault" | "metadataCache">,
  canInclude: (path: string) => boolean = () => true
): readonly Readonly<NoteMentionCatalogEntry>[] {
  return buildNoteMentionCatalog(app.vault.getMarkdownFiles().filter(file => canInclude(file.path)).map((file) => ({
    vaultRelativePath: file.path,
    fileName: file.name,
    aliases: noteAliasesFromFrontmatter(
      app.metadataCache.getFileCache(file)?.frontmatter
    )
  })));
}

/** Changes to paths and aliases invalidate the temporary search catalog. */
export function watchNoteMentionCatalog(
  app: App,
  readCatalog: () => NoteMentionResults | null,
  invalidate: (entries: NoteMentionResults | null) => void,
  canInclude: (path: string) => boolean = () => true
): () => void {
  type Entry = Readonly<NoteMentionCatalogEntry>;
  let indexed: NoteMentionResults | null = null;
  let byPath = new Map<string, Entry>();
  let pending = new Map<string, Entry | null>();
  let queued = false;
  let disposed = false;
  const currentCatalog = () => {
    if (queued) return indexed;
    const catalog = readCatalog();
    if (catalog && catalog !== indexed) {
      indexed = catalog;
      byPath = new Map(catalog.map(entry => [entry.vaultRelativePath, entry]));
    }
    return catalog;
  };
  const entryAt = (path: string) => pending.has(path) ? pending.get(path) : byPath.get(path);
  const flush = () => {
    queued = false;
    if (disposed || !indexed) return;
    const catalog = indexed;
    const updates = pending;
    pending = new Map();
    const next = catalog.flatMap(entry => {
      const updated = updates.get(entry.vaultRelativePath);
      return updated === undefined ? [entry] : updated ? [updated] : [];
    });
    const added = new Set<string>();
    for (const [path, entry] of updates) {
      if (!entry) byPath.delete(path);
      else {
        if (!byPath.has(path)) { next.push(entry); added.add(path); }
        byPath.set(path, entry);
      }
    }
    if (added.size) {
      next.sort(compareCatalogEntries);
      // The Vault enumeration supplies tie order for paths that normalize
      // identically. Rebuild only if this batch introduced such a tie.
      if (next.some((entry, index) => index > 0 && (added.has(entry.vaultRelativePath) || added.has(next[index - 1].vaultRelativePath))
        && compareCatalogEntries(next[index - 1], entry) === 0)) {
        indexed = null;
        return;
      }
    }
    const result = Object.freeze(next);
    const keys = catalogPinyinKeys.get(catalog);
    if (keys && keys.size <= result.length * 4 + 256) catalogPinyinKeys.set(result, keys);
    indexed = result;
    invalidate(result);
  };
  const stage = (path: string, entry: Entry | null) => {
    if (!entry && !entryAt(path)) return;
    pending.set(path, entry);
  };
  const publish = () => {
    if (queued || !pending.size) return;
    queued = true;
    // Remove stale choices immediately. One catalog update is enough for
    // the synchronous burst of events from folder moves and imports.
    invalidate(null);
    queueMicrotask(flush);
  };
  const addFile = (file: TAbstractFile, path: string) => {
    if (!(file instanceof TFile) || !/\.md$/iu.test(path) || !canInclude(path)) return;
    const entry = buildNoteMentionEntry({ vaultRelativePath: path, fileName: file.name,
      aliases: noteAliasesFromFrontmatter(app.metadataCache.getFileCache(file)?.frontmatter) });
    if (entry) stage(entry.vaultRelativePath, entry);
  };
  const paths = subscribeVaultFileChanges(app.vault, change => {
    if (change.kind === "modify" || !currentCatalog()) return;
    const oldPath = change.kind === "rename" ? change.oldPath : change.kind === "delete" ? change.path : undefined;
    if (change.isFile) {
      if (oldPath) stage(oldPath, null);
      if (change.kind !== "delete") addFile(change.file, change.path);
    } else {
      if (oldPath) {
        const prefix = `${oldPath}/`;
        for (const path of byPath.keys()) if (path.startsWith(prefix)) stage(path, null);
        for (const path of pending.keys()) if (path.startsWith(prefix)) stage(path, null);
      }
      if (change.kind !== "delete") {
        const descendants = [{ file: change.file, path: change.path }];
        while (descendants.length) {
          const { file, path } = descendants.pop()!;
          if (file instanceof TFile) addFile(file, path);
          else if (file instanceof TFolder) for (const child of file.children) {
            descendants.push({ file: child, path: `${path}/${child.name}` });
          }
        }
      }
    }
    publish();
  });
  const aliases = subscribeVaultMetadataChanges(app, ({ file, path }) => {
    if (!file || !path || !currentCatalog()) return;
    const entry = entryAt(path);
    if (!entry) return;
    const next = normalizeNoteAliases(noteAliasesFromFrontmatter(app.metadataCache.getFileCache(file)?.frontmatter));
    if (next.length !== entry.aliases.length || next.some((value, i) => value !== entry.aliases[i])) {
      stage(path, buildNoteMentionEntry({ ...entry, aliases: next }));
      publish();
    }
  });
  return () => {
    disposed = true;
    pending.clear();
    paths();
    aliases();
  };
}

function noteAliasesFromFrontmatter(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  return (value as Readonly<Record<string, unknown>>).aliases;
}

export function buildNoteMentionCatalog(
  inputs: readonly Readonly<NoteMentionCatalogInput>[]
): readonly Readonly<NoteMentionCatalogEntry>[] {
  const byPath = new Map<string, NoteMentionCatalogEntry>();
  for (const input of inputs) {
    const entry = buildNoteMentionEntry(input);
    if (entry && !byPath.has(entry.vaultRelativePath)) byPath.set(entry.vaultRelativePath, entry);
  }
  return Object.freeze([...byPath.values()].sort(compareCatalogEntries));
}

function buildNoteMentionEntry(input: Readonly<NoteMentionCatalogInput>): Readonly<NoteMentionCatalogEntry> | null {
  const vaultRelativePath = normalizeVaultRelativePath(input.vaultRelativePath);
  const fileName = input.fileName.trim();
  if (!vaultRelativePath || !fileName || !/\.md$/iu.test(vaultRelativePath)) return null;
  const normalizedPath = normalizeSearchText(vaultRelativePath);
  const aliases = normalizeNoteAliases(input.aliases);
  return Object.freeze({
    vaultRelativePath,
    fileName,
    aliases: Object.freeze(aliases),
    normalizedPath,
    directKeys: Object.freeze({
      fileName: normalizeSearchText(fileName),
      aliases: Object.freeze(aliases.map(normalizeSearchText).filter(Boolean)),
      path: normalizedPath
    })
  });
}

export function searchNoteMentionCatalog(
  catalog: readonly Readonly<NoteMentionCatalogEntry>[],
  queryValue: string,
  limit = NOTE_MENTION_LIMIT
): readonly Readonly<NoteMentionCatalogEntry>[] {
  const { results, pinyin } = prepareNoteMentionSearch(catalog, queryValue, limit);
  if (!pinyin) return results;
  for (;;) {
    const step = pinyin.next();
    if (step.done) return step.value;
  }
}

function prepareNoteMentionSearch(
  catalog: readonly Readonly<NoteMentionCatalogEntry>[],
  queryValue: string,
  limit: number
): NoteMentionSearchPlan {
  const query = normalizeSearchText(queryValue);
  const boundedLimit = Number.isFinite(limit)
    ? Math.max(0, Math.min(NOTE_MENTION_LIMIT, Math.trunc(limit)))
    : NOTE_MENTION_LIMIT;
  if (!boundedLimit) return { results: Object.freeze([]), pinyin: null };
  if (!query) return { results: Object.freeze([...catalog].sort(compareCatalogEntries).slice(0, boundedLimit)), pinyin: null };
  const ranked: RankedNoteMention[] = [];
  const previous = catalogDirectMatches.get(catalog);
  // Every direct match also satisfies fuzzy subsequence matching. Extending
  // the same query can only remove matches, regardless of its ranking tier.
  const candidates = previous && query.startsWith(previous.query) ? previous.entries : catalog;
  for (const entry of candidates) {
    const nameScore = fuzzyMatchScore(entry.directKeys.fileName, query);
    if (nameScore !== null) {
      ranked.push({ entry, tier: 0, score: nameScore });
      continue;
    }
    const aliasScore = bestFuzzyMatchScore(entry.directKeys.aliases, query);
    if (aliasScore !== null) {
      ranked.push({ entry, tier: 1, score: aliasScore });
      continue;
    }
    const pathScore = fuzzyMatchScore(entry.directKeys.path, query);
    if (pathScore !== null) ranked.push({ entry, tier: 2, score: pathScore });
  }
  const matched = ranked.map(item => item.entry);
  catalogDirectMatches.set(catalog, { query, entries: matched });
  // Direct hits always outrank pinyin. Transliteration cannot add Han
  // characters, so a pure Han query cannot gain any additional matches.
  const results = rankedNoteMentionResults(ranked, boundedLimit);
  const needsPinyin = results.length < boundedLimit && matched.length < catalog.length && !/^\p{Script=Han}+$/u.test(query);
  return {
    results,
    pinyin: needsPinyin ? scanPinyinMatches(catalog, new Set(matched), ranked, query, boundedLimit) : null
  };
}

function* scanPinyinMatches(
  catalog: NoteMentionResults,
  matched: ReadonlySet<NoteMentionCatalogEntry>,
  ranked: RankedNoteMention[],
  query: string,
  limit: number
): Generator<void, NoteMentionResults> {
  let searchKeys = catalogPinyinKeys.get(catalog);
  if (!searchKeys) {
    searchKeys = new Map();
    catalogPinyinKeys.set(catalog, searchKeys);
  }
  const cache = { searchKeys, readings: new Map<string, NotePinyin>() };
  const previous = catalogCompletedMatches.get(catalog);
  const previousMatches = previous && query.startsWith(previous.query) ? previous.entries : null;
  for (const entry of catalog) {
    if (!matched.has(entry) && (!previousMatches || previousMatches.has(entry))) {
      const match = rankPinyinMatch(entry, query, cache);
      if (match) ranked.push(match);
    }
    yield;
  }
  catalogCompletedMatches.set(catalog, { query, entries: new Set(ranked.map(item => item.entry)) });
  return rankedNoteMentionResults(ranked, limit);
}

function rankPinyinMatch(entry: Readonly<NoteMentionCatalogEntry>, query: string, cache: CatalogPinyinCache): RankedNoteMention | null {
  const nameScore = pinyinMatchScore(entry.fileName, query, cache);
  if (nameScore !== null) return { entry, tier: 3, score: nameScore };
  let aliasScore: number | null = null;
  for (const alias of entry.aliases) {
    const score = pinyinMatchScore(alias, query, cache);
    if (score !== null && (aliasScore === null || score < aliasScore)) aliasScore = score;
  }
  if (aliasScore !== null) return { entry, tier: 4, score: aliasScore };
  const pathScore = pinyinMatchScore(entry.vaultRelativePath, query, cache);
  return pathScore === null ? null : { entry, tier: 5, score: pathScore };
}

function rankedNoteMentionResults(ranked: RankedNoteMention[], limit: number): NoteMentionResults {
  ranked.sort((left, right) =>
    left.tier - right.tier
    || left.score - right.score
    || compareCatalogEntries(left.entry, right.entry)
  );
  return Object.freeze(ranked.slice(0, limit).map(({ entry }) => entry));
}

export function noteMentionQueryAtCursor(
  value: string,
  cursorValue: number | null | undefined
): NoteMentionQuery | null {
  const cursor = Number.isSafeInteger(cursorValue)
    ? Math.max(0, Math.min(value.length, cursorValue as number))
    : value.length;
  const prefix = value.slice(0, cursor);
  const match = /@([^\s@]*)$/u.exec(prefix);
  if (!match || match.index < 0) return null;
  if (match.index > 0 && !/\s/u.test(prefix[match.index - 1] ?? "")) return null;
  return Object.freeze({
    start: match.index,
    end: cursor,
    query: match[1] ?? ""
  });
}

export function removeNoteMentionQuery(
  value: string,
  query: Readonly<Pick<NoteMentionQuery, "start" | "end">>
): Readonly<{ value: string; cursor: number }> {
  const start = Math.max(0, Math.min(value.length, query.start));
  const end = Math.max(start, Math.min(value.length, query.end));
  const next = `${value.slice(0, start)}${value.slice(end)}`;
  return Object.freeze({ value: next, cursor: start });
}

export function composerNoteMentionSelections(
  input: HTMLTextAreaElement
): readonly Readonly<NoteMentionSelection>[] {
  return requireComposerState(input).selections.map((selection) => ({ ...selection }));
}

export async function snapshotComposerNoteMentions(
  app: Pick<App, "vault">,
  input: HTMLTextAreaElement,
  selections: readonly Readonly<NoteMentionSelection>[] = composerNoteMentionSelections(input)
): Promise<readonly Readonly<NoteMentionSnapshot>[]> {
  const snapshots: Readonly<NoteMentionSnapshot>[] = [];
  for (const selection of selections) {
    const file = app.vault.getAbstractFileByPath(selection.vaultRelativePath);
    if (!(file instanceof TFile) || !/\.md$/iu.test(file.path)) {
      throw new Error(`找不到提及的笔记：${selection.fileName}`);
    }
    snapshots.push(Object.freeze({
      ...selection,
      content: await app.vault.read(file)
    }));
  }
  return Object.freeze(snapshots);
}

export function addComposerNoteMentionSelection(
  input: HTMLTextAreaElement,
  selection: Readonly<NoteMentionSelection>
): boolean {
  const state = requireComposerState(input);
  const normalizedPath = normalizeVaultRelativePath(selection.vaultRelativePath);
  const fileName = selection.fileName.trim();
  if (!normalizedPath || !fileName) return false;
  if (state.selections.some((item) => item.vaultRelativePath === normalizedPath)) return false;
  state.selections.push(Object.freeze({ vaultRelativePath: normalizedPath, fileName }));
  return true;
}

export function removeComposerNoteMentionSelection(
  input: HTMLTextAreaElement,
  vaultRelativePath: string
): void {
  const state = requireComposerState(input);
  state.selections = state.selections.filter((selection) =>
    selection.vaultRelativePath !== vaultRelativePath
  );
}

export function clearComposerNoteMentions(input: HTMLTextAreaElement): void {
  const state = requireComposerState(input);
  state.selections = [];
  closeComposerNoteMentionMenu(input);
}

export function setComposerNoteMentionMenu(input: HTMLTextAreaElement, options: Readonly<{
  leadingAction?: Readonly<NoteMentionLeadingAction>;
  results: NoteMentionResults;
  cancelSearch?: () => void;
  watchCatalog?: (readCatalog: () => NoteMentionResults | null) => () => void;
  onSelect: (entry: Readonly<NoteMentionCatalogEntry>) => void;
  onRender: () => void;
  onClose: () => void;
}>): void {
  const state = requireComposerState(input);
  state.cancelSearch?.();
  state.cancelSearch = options.cancelSearch;
  state.refreshingCatalog = false;
  state.selectWhenReady = false;
  state.query = noteMentionQueryAtCursor(input.value, input.selectionStart);
  if (!state.open) state.disposeWatch = options.watchCatalog?.(() => state.catalog);
  state.leadingAction = options.leadingAction;
  state.results = options.results;
  state.activeIndex = Math.min(state.activeIndex, Math.max(0, options.results.length + (options.leadingAction ? 1 : 0) - 1));
  state.open = true;
  state.onSelect = options.onSelect;
  state.onRender = options.onRender;
  state.onClose = options.onClose;
}

export function completeComposerNoteMentionSearch(
  input: HTMLTextAreaElement,
  search: NoteMentionSearch,
  results: NoteMentionResults
): void {
  const state = requireComposerState(input);
  if (!search.cancel || state.cancelSearch !== search.cancel || !reconcileComposerNoteMentionMenuAtCursor(input)) return;
  const selectOnly = state.selectWhenReady && results.length === 1 && !state.leadingAction
    && input.isConnected && input.ownerDocument.activeElement === input;
  state.selectWhenReady = false;
  state.cancelSearch = undefined;
  state.results = results;
  if (selectOnly) state.onSelect?.(results[0]);
  else state.onRender?.();
}

export function invalidateComposerNoteMentionCatalog(
  input: HTMLTextAreaElement,
  win: Pick<Window, "setTimeout" | "clearTimeout">,
  catalog: NoteMentionResults | null,
  requery: () => void
): void {
  const state = requireComposerState(input);
  if (!state.open) return;
  state.catalog = catalog;
  state.selectWhenReady = false;
  if (state.refreshingCatalog) return;
  state.refreshingCatalog = true;
  state.cancelSearch?.();
  state.results = Object.freeze([]);
  state.activeIndex = 0;
  const timer = win.setTimeout(() => {
    if (state.cancelSearch !== cancel || !reconcileComposerNoteMentionMenuAtCursor(input)) return;
    state.refreshingCatalog = false;
    state.cancelSearch = undefined;
    requery();
  }, 0);
  const cancel = () => win.clearTimeout(timer);
  state.cancelSearch = cancel;
  state.onRender?.();
}

export function setComposerNoteMentionComposing(input: HTMLTextAreaElement, composing: boolean): void {
  requireComposerState(input).composing = composing;
  if (composing) closeComposerNoteMentionMenu(input);
}

export function isComposerNoteMentionComposing(input: HTMLTextAreaElement): boolean {
  return requireComposerState(input).composing;
}

export function composerNoteMentionMenuState(input: HTMLTextAreaElement): Readonly<{
  leadingAction?: Readonly<NoteMentionLeadingAction>;
  results: readonly Readonly<NoteMentionCatalogEntry>[];
  activeIndex: number;
  open: boolean;
  loading: boolean;
}> {
  const state = requireComposerState(input);
  return Object.freeze({
    leadingAction: state.leadingAction,
    results: state.results,
    activeIndex: state.activeIndex,
    open: state.open,
    loading: !!state.cancelSearch && !state.results.length && !state.leadingAction
  });
}

export function cachedComposerNoteMentionCatalog(
  input: HTMLTextAreaElement,
  build: () => readonly Readonly<NoteMentionCatalogEntry>[]
): readonly Readonly<NoteMentionCatalogEntry>[] {
  const state = requireComposerState(input);
  state.catalog ??= build();
  return state.catalog;
}

export function closeComposerNoteMentionMenu(input: HTMLTextAreaElement): void {
  const state = requireComposerState(input);
  state.catalog = null;
  if (!state.open) return;
  const onClose = state.onClose;
  state.open = false;
  state.cancelSearch?.();
  state.disposeWatch?.();
  state.cancelSearch = undefined;
  state.refreshingCatalog = false;
  state.selectWhenReady = false;
  state.disposeWatch = undefined;
  state.query = null;
  state.results = Object.freeze([]);
  state.leadingAction = undefined;
  state.onSelect = undefined;
  state.onRender = undefined;
  state.onClose = undefined;
  input.removeAttribute("aria-activedescendant");
  onClose?.();
}

export function reconcileComposerNoteMentionMenuAtCursor(
  input: HTMLTextAreaElement
): boolean {
  const state = requireComposerState(input);
  if (!state.open) return false;
  const query = noteMentionQueryAtCursor(input.value, input.selectionStart);
  if (query && state.query?.start === query.start && state.query.end === query.end && state.query.query === query.query) return true;
  closeComposerNoteMentionMenu(input);
  return false;
}

export function handleComposerNoteMentionKeyDown(
  event: KeyboardEvent,
  input: HTMLTextAreaElement
): boolean {
  const state = requireComposerState(input);
  if (!reconcileComposerNoteMentionMenuAtCursor(input)) return false;
  if (isImeKeyEvent(event)) return false;
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    closeComposerNoteMentionMenu(input);
    return true;
  }
  if (event.key === "Enter") {
    if (event.repeat) {
      event.preventDefault();
      event.stopPropagation();
      return true;
    }
    if (state.leadingAction && state.activeIndex === 0) {
      event.preventDefault(); event.stopPropagation(); state.leadingAction.select(); return true;
    }
    const selected = state.results[state.activeIndex - (state.leadingAction ? 1 : 0)];
    if (!selected && (!state.cancelSearch || event.shiftKey)) return false;
    event.preventDefault();
    event.stopPropagation();
    if (selected) state.onSelect?.(selected);
    else if (event.isTrusted && !state.refreshingCatalog && input.isConnected && input.ownerDocument.activeElement === input) {
      state.selectWhenReady = true;
    }
    return true;
  }
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return false;
  const count = state.results.length + (state.leadingAction ? 1 : 0);
  if (!count) return true;
  event.preventDefault();
  event.stopPropagation();
  state.activeIndex = event.key === "ArrowDown"
    ? (state.activeIndex + 1) % count
    : (state.activeIndex - 1 + count) % count;
  state.onRender?.();
  return true;
}

export function normalizeNoteAliases(value: unknown): string[] {
  const candidates = typeof value === "string"
    ? [value]
    : Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : [];
  return uniqueStrings(candidates.map((item) => item.trim()).filter(Boolean));
}

function bestFuzzyMatchScore(keys: readonly string[], query: string): number | null {
  let best: number | null = null;
  for (const key of keys) {
    const score = fuzzyMatchScore(key, query);
    if (score !== null && (best === null || score < best)) best = score;
  }
  return best;
}

function pinyinMatchScore(source: string, query: string, cache: CatalogPinyinCache): number | null {
  // pinyin-pro passes ASCII through unchanged. The direct pass already tried it.
  if (/^\p{ASCII}*$/u.test(source)) return null;
  let keys = cache.searchKeys.get(source);
  if (!keys) {
    keys = uniqueStrings(notePinyin(source, cache.readings).map(normalizeSearchText).filter(Boolean));
    cache.searchKeys.set(source, keys);
  }
  return bestFuzzyMatchScore(keys, query);
}

function fuzzyMatchScore(value: string, query: string): number | null {
  if (!value || !query) return null;
  if (value === query) return 0;
  if (value.startsWith(query)) return 1 + (value.length - query.length) / 10_000;
  const index = value.indexOf(query);
  if (index >= 0) return 2 + index / 1_000 + (value.length - query.length) / 100_000;
  let queryIndex = 0;
  let firstIndex = -1;
  let previousIndex = -1;
  let gapCount = 0;
  for (let valueIndex = 0; valueIndex < value.length && queryIndex < query.length; valueIndex += 1) {
    if (value[valueIndex] !== query[queryIndex]) continue;
    if (firstIndex < 0) firstIndex = valueIndex;
    if (previousIndex >= 0) gapCount += valueIndex - previousIndex - 1;
    previousIndex = valueIndex;
    queryIndex += 1;
  }
  if (queryIndex !== query.length) return null;
  return 3 + firstIndex / 100 + gapCount / 1_000 + (value.length - query.length) / 100_000;
}

function normalizeSearchText(value: string): string {
  return value.normalize("NFKC").trim().toLocaleLowerCase().replace(/[\s\\/_\-.]+/gu, "");
}

function normalizeVaultRelativePath(value: string): string {
  return value.trim().replace(/\\/gu, "/").replace(/^\/+|\/+$/gu, "");
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function compareCatalogEntries(
  left: Readonly<Pick<NoteMentionCatalogEntry, "normalizedPath">>,
  right: Readonly<Pick<NoteMentionCatalogEntry, "normalizedPath">>
): number {
  return left.normalizedPath < right.normalizedPath
    ? -1
    : left.normalizedPath > right.normalizedPath
      ? 1
      : 0;
}

function requireComposerState(input: HTMLTextAreaElement): ComposerNoteMentionState {
  let state = composerState.get(input);
  if (!state) {
    state = {
      selections: [],
      catalog: null,
      results: Object.freeze([]),
      activeIndex: 0,
      open: false,
      composing: false,
      refreshingCatalog: false,
      selectWhenReady: false,
      query: null
    };
    composerState.set(input, state);
  }
  return state;
}
