import { Scope, setIcon, type App } from "obsidian";
import { createOriginButton, createOriginInput, disposeOriginControls } from "../settings/origin-controls";
import { isComposingInput, isImeKeyEvent, watchImeComposition } from "../ui/ime-composition";
import {
  searchNoteMentionCatalog,
  startNoteMentionSearch,
  watchNoteMentionCatalog,
  type NoteMentionCatalogEntry,
  type NoteMentionSearch
} from "../ui/codex-view/note-mentions";

let pickerId = 0;

/** Reuse @-mention ranking, aliases and pinyin without binding to the Composer draft. */
export function mountGenerationNotePicker(parent: HTMLElement, options: {
  readCatalog: () => readonly Readonly<NoteMentionCatalogEntry>[];
  canInclude(path: string): boolean;
  excludedPaths: readonly string[];
  app?: App;
  scope?: Scope;
  onSelect(path: string): void;
  onClose(): void;
}): () => void {
  const root = parent.createDiv({ cls: "echoink-generation-note-picker" });
  const search = root.createDiv({ cls: "echoink-generation-note-search" });
  setIcon(search.createSpan({ attr: { "aria-hidden": "true" } }), "search");
  const listId = `echoink-generation-notes-${++pickerId}`;
  const input = createOriginInput(search, { attr: { placeholder: "搜索笔记", "aria-label": "搜索笔记", role: "combobox", "aria-autocomplete": "list", "aria-expanded": "true", "aria-controls": listId } });
  const list = root.createDiv({ cls: "echoink-generation-note-results", attr: { id: listId, role: "listbox", "aria-label": "可添加的笔记" } });
  const doc = input.ownerDocument;
  const win = doc.defaultView;
  const excluded = new Set(options.excludedPaths);
  const scope = options.app && options.scope ? new Scope(options.scope) : null;
  if (scope) {
    scope.register(null, "Escape", event => {
      if (isImeKeyEvent(event)) return;
      options.onClose();
      return false;
    });
    options.app!.keymap.pushScope(scope);
  }
  const releaseImeTracking = watchImeComposition(root);
  let catalog: readonly Readonly<NoteMentionCatalogEntry>[] | null = null;
  let searchTask: NoteMentionSearch | null = null;
  let selectWhenReady = false;
  let refreshTimer: number | undefined;
  let composing = false;
  let needsSearch = false;
  let disposed = false;
  let windowFocused = true;
  let active = 0;
  let results: readonly Readonly<NoteMentionCatalogEntry>[] = [];
  const select = (index: number) => {
    active = index;
    const rows = Array.from(list.querySelectorAll<HTMLElement>('[role="option"]'));
    rows.forEach((row, rowIndex) => { row.toggleClass("is-selected", rowIndex === active); row.setAttr("aria-selected", String(rowIndex === active)); });
    if (rows[active]) { input.setAttr("aria-activedescendant", rows[active].id); rows[active].scrollIntoView({ block: "nearest" }); }
    else input.removeAttribute("aria-activedescendant");
  };
  const render = (next: readonly Readonly<NoteMentionCatalogEntry>[], pending: boolean, preserveActive = false) => {
    disposeOriginControls(list); list.empty();
    results = next;
    list.setAttribute("aria-busy", String(pending));
    results.forEach((entry, index) => {
      const row = createOriginButton(list, { cls: "echoink-generation-note-option", attr: { id: `${listId}-${index}`, role: "option", tabindex: "-1", "aria-selected": "false" } });
      setIcon(row.createSpan({ attr: { "aria-hidden": "true" } }), "file-text");
      const copy = row.createSpan({ cls: "echoink-generation-note-copy" });
      copy.createSpan({ text: entry.fileName.replace(/\.md$/iu, "") });
      copy.createSpan({ cls: "echoink-generation-note-path", text: entry.vaultRelativePath });
      row.onmouseenter = () => select(index);
      row.onmousedown = event => event.preventDefault();
      row.onclick = () => { if (results.includes(entry)) options.onSelect(entry.vaultRelativePath); };
    });
    if (!results.length && !pending) list.createDiv({ cls: "echoink-generation-empty", text: "没有可添加的笔记" });
    select(preserveActive ? Math.min(active, Math.max(0, results.length - 1)) : 0);
  };
  const isActive = () => !disposed && !composing && windowFocused && input.isConnected && input.ownerDocument === doc && doc.activeElement === input;
  const cancel = () => {
    searchTask?.cancel?.();
    searchTask = null;
    selectWhenReady = false;
    if (refreshTimer !== undefined) win?.clearTimeout(refreshTimer);
    refreshTimer = undefined;
  };
  const update = () => {
    cancel();
    if (disposed || composing) return;
    const query = input.value;
    if (query && win && !isActive()) {
      needsSearch = true;
      render([], true);
      return;
    }
    needsSearch = false;
    catalog ??= options.readCatalog().filter(item => !excluded.has(item.vaultRelativePath));
    if (!win) {
      render(searchNoteMentionCatalog(catalog, query), false);
      return;
    }
    const task = startNoteMentionSearch(catalog, query, win, () => isActive() && input.value === query, next => {
      if (searchTask !== task || !isActive() || input.value !== query) return;
      searchTask = null;
      const selectOnly = selectWhenReady && next.length === 1;
      selectWhenReady = false;
      if (selectOnly) options.onSelect(next[0].vaultRelativePath);
      else render(next, false, true);
    });
    searchTask = task.cancel ? task : null;
    render(task.results, searchTask !== null);
  };
  const pause = () => {
    if (!searchTask && refreshTimer === undefined) return;
    cancel();
    needsSearch = true;
  };
  const resume = () => { if (needsSearch && isActive()) update(); };
  const onWindowBlur = () => { windowFocused = false; pause(); };
  const onWindowFocus = () => { windowFocused = true; resume(); };
  const startComposition = () => {
    if (composing) return;
    composing = true;
    pause();
    render([], true);
  };
  const invalidate = (next: readonly Readonly<NoteMentionCatalogEntry>[] | null) => {
    catalog = next;
    if (refreshTimer !== undefined) return;
    cancel();
    needsSearch = true;
    render([], true);
    if (win && isActive()) {
      refreshTimer = win.setTimeout(() => {
        refreshTimer = undefined;
        resume();
      }, 0);
    }
  };
  const releaseCatalog = options.app
    ? watchNoteMentionCatalog(options.app, () => catalog, invalidate, path => !excluded.has(path) && options.canInclude(path))
    : null;
  input.oninput = event => {
    if (isComposingInput(event)) { startComposition(); return; }
    update();
  };
  input.addEventListener("compositionstart", startComposition);
  input.addEventListener("compositionend", () => {
    composing = false;
    needsSearch = true;
    resume();
  });
  input.addEventListener("blur", pause);
  input.addEventListener("focus", resume);
  win?.addEventListener("blur", onWindowBlur);
  win?.addEventListener("focus", onWindowFocus);
  input.onkeydown = event => {
    if (isImeKeyEvent(event)) return;
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); options.onClose(); return; }
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) && results.length) {
      event.preventDefault(); event.stopPropagation();
      select(event.key === "Home" ? 0 : event.key === "End" ? results.length - 1 : (active + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
    } else if (event.key === "Enter" && (results[active] || searchTask || needsSearch)) {
      event.preventDefault(); event.stopPropagation();
      if (event.repeat) return;
      if (results[active]) options.onSelect(results[active].vaultRelativePath);
      else if (searchTask && event.isTrusted && !event.shiftKey && isActive()) selectWhenReady = true;
    }
  };
  update(); input.focus();
  return () => {
    disposed = true;
    cancel();
    releaseCatalog?.(); releaseImeTracking();
    win?.removeEventListener("blur", onWindowBlur);
    win?.removeEventListener("focus", onWindowFocus);
    if (scope) options.app!.keymap.popScope(scope);
    disposeOriginControls(root); root.remove();
  };
}
