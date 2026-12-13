import assert from "node:assert/strict";
import { TFile, TFolder, type App } from "obsidian";
import {
  addComposerNoteMentionSelection,
  buildNoteMentionCatalog,
  buildVaultNoteMentionCatalog,
  cachedComposerNoteMentionCatalog,
  closeComposerNoteMentionMenu,
  completeComposerNoteMentionSearch,
  composerNoteMentionMenuState,
  handleComposerNoteMentionKeyDown,
  invalidateComposerNoteMentionCatalog,
  noteMentionQueryAtCursor,
  reconcileComposerNoteMentionMenuAtCursor,
  normalizeNoteAliases,
  removeNoteMentionQuery,
  searchNoteMentionCatalog,
  setComposerNoteMentionMenu,
  setComposerNoteMentionComposing,
  snapshotComposerNoteMentions,
  startNoteMentionSearch,
  watchNoteMentionCatalog,
  type NoteMentionSearch
} from "../ui/codex-view/note-mentions";
import { RuntimeTurnQueue } from "../ui/turn-queue";
import {
  buildPiNoteMentionContextMessage,
  noteMentionReferencesFromPiContext
} from "../harness/pi-native/pi-note-mentions";

export async function runNoteMentionTests(): Promise<void> {
  const catalog = buildNoteMentionCatalog([
    {
      vaultRelativePath: "projects/项目复盘.md",
      fileName: "项目复盘.md",
      aliases: ["周会总结", "复盘材料"]
    },
    {
      vaultRelativePath: "archive/周会总结.md",
      fileName: "周会总结.md",
      aliases: "项目复盘"
    },
    {
      vaultRelativePath: "daily/晨间记录.md",
      fileName: "晨间记录.md"
    },
    {
      vaultRelativePath: "assets/项目复盘.png",
      fileName: "项目复盘.png"
    }
  ]);

  assert.equal(catalog.length, 3, "catalog contains Markdown notes only");
  const collidingSearchKeys = buildNoteMentionCatalog([
    { vaultRelativePath: "a-b.md", fileName: "a-b.md" },
    { vaultRelativePath: "ab.md", fileName: "ab.md" },
    { vaultRelativePath: "a/b.md", fileName: "b.md" }
  ]);
  assert.deepEqual(
    collidingSearchKeys.map((entry) => entry.vaultRelativePath).sort(),
    ["a-b.md", "a/b.md", "ab.md"],
    "distinct Vault paths remain distinct even when their flattened fuzzy-search keys collide"
  );
  const vaultCatalog = buildVaultNoteMentionCatalog({
    vault: {
      getMarkdownFiles: () => [{ path: "项目/路线.md", name: "路线.md" } as TFile]
    },
    metadataCache: {
      getFileCache: () => ({ frontmatter: { aliases: ["产品路线"] } })
    }
  } as Pick<App, "vault" | "metadataCache">);
  assert.equal(searchNoteMentionCatalog(vaultCatalog, "产品路线")[0]?.vaultRelativePath, "项目/路线.md",
    "Vault catalog reads frontmatter array aliases");
  assert.equal(searchNoteMentionCatalog(catalog, "项目复盘")[0]?.vaultRelativePath, "projects/项目复盘.md");
  assert.equal(searchNoteMentionCatalog(catalog, "projects2026").length, 0);
  assert.equal(searchNoteMentionCatalog(catalog, "projects项目")[0]?.vaultRelativePath, "projects/项目复盘.md");
  assert.equal(searchNoteMentionCatalog(catalog, "周会总结")[0]?.vaultRelativePath, "archive/周会总结.md",
    "direct filename outranks another note's alias");
  assert.equal(searchNoteMentionCatalog(catalog, "复盘材料")[0]?.vaultRelativePath, "projects/项目复盘.md");
  assert.equal(searchNoteMentionCatalog(catalog, "xiangmufupan")[0]?.vaultRelativePath, "projects/项目复盘.md");
  assert.equal(searchNoteMentionCatalog(catalog, "xmfp")[0]?.vaultRelativePath, "projects/项目复盘.md");
  assert.deepEqual(
    searchNoteMentionCatalog(catalog, "").map((item) => item.vaultRelativePath),
    ["archive/周会总结.md", "daily/晨间记录.md", "projects/项目复盘.md"],
    "bare @ results use normalized-path stable order"
  );
  assert.deepEqual(normalizeNoteAliases("单个别名"), ["单个别名"]);
  assert.deepEqual(normalizeNoteAliases(["数组别名", 3, "数组别名", " 第二别名 "]), ["数组别名", "第二别名"]);

  const parsed = noteMentionQueryAtCursor("请比较 @项目复盘 后续", 9);
  assert.deepEqual(parsed, { start: 4, end: 9, query: "项目复盘" });
  assert.equal(noteMentionQueryAtCursor("请比较 @项目 复盘", 10), null, "spaces close the active mention query");
  assert.deepEqual(noteMentionQueryAtCursor("@项目", 3), { start: 0, end: 3, query: "项目" });
  assert.equal(noteMentionQueryAtCursor("foo@bar", 7), null, "inline @ does not open note completion");
  assert.equal(noteMentionQueryAtCursor("test@example.com", 16), null, "email addresses do not open note completion");
  assert.equal(noteMentionQueryAtCursor("`@code`", 6), null, "inline code tokens do not open note completion");
  assert.deepEqual(removeNoteMentionQuery("请比较 @项目复盘 后续", parsed!), {
    value: "请比较  后续",
    cursor: 4
  });

  const cacheInput = {
    value: "@",
    selectionStart: 1,
    removeAttribute: () => undefined
  } as unknown as HTMLTextAreaElement;
  let catalogBuilds = 0;
  const getCatalog = () => cachedComposerNoteMentionCatalog(cacheInput, () => {
    catalogBuilds += 1;
    return catalog;
  });
  assert.equal(getCatalog(), catalog);
  setComposerNoteMentionMenu(cacheInput, {
    results: catalog,
    onSelect: () => undefined,
    onRender: () => undefined,
    onClose: () => undefined
  });
  assert.equal(getCatalog(), catalog);
  assert.equal(catalogBuilds, 1, "one open @ menu session reuses its Vault catalog");
  closeComposerNoteMentionMenu(cacheInput);
  assert.equal(getCatalog(), catalog);
  assert.equal(catalogBuilds, 2, "closing the @ menu invalidates its temporary catalog");

  const input = {
    value: "@项目",
    selectionStart: 3,
    removeAttribute: () => undefined
  } as unknown as HTMLTextAreaElement;
  let selectedPath = "";
  let renders = 0;
  let closes = 0;
  setComposerNoteMentionMenu(input, {
    results: catalog.slice(0, 2),
    onSelect: (entry) => { selectedPath = entry.vaultRelativePath; },
    onRender: () => { renders += 1; },
    onClose: () => { closes += 1; }
  });
  assert.equal(handleComposerNoteMentionKeyDown(keyEvent("ArrowDown"), input), true);
  assert.equal(composerNoteMentionMenuState(input).activeIndex, 1);
  assert.equal(renders, 1);
  assert.equal(handleComposerNoteMentionKeyDown(keyEvent("Enter", true), input), false,
    "IME composition Enter never selects a note");
  assert.equal(selectedPath, "");
  for (const key of ["Process", "Unidentified"]) {
    assert.equal(handleComposerNoteMentionKeyDown(keyEvent(key), input), false, `${key} never selects or navigates a note`);
    assert.equal(selectedPath, "");
  }
  assert.equal(handleComposerNoteMentionKeyDown(keyEvent("Enter"), input), true);
  assert.equal(selectedPath, catalog[1]?.vaultRelativePath);
  assert.equal(handleComposerNoteMentionKeyDown(keyEvent("Escape"), input), true);
  assert.equal(closes, 1);

  setComposerNoteMentionMenu(input, {
    results: catalog.slice(0, 1),
    onSelect: (entry) => { selectedPath = entry.vaultRelativePath; },
    onRender: () => { renders += 1; },
    onClose: () => { closes += 1; }
  });
  input.selectionStart = 0;
  assert.equal(reconcileComposerNoteMentionMenuAtCursor(input), false,
    "moving the cursor outside the active @ query closes the stale menu");
  assert.equal(composerNoteMentionMenuState(input).open, false);

  await slicedNoteMentionTests();

  setComposerNoteMentionMenu(input, {
    results: catalog.slice(0, 1),
    onSelect: (entry) => { selectedPath = entry.vaultRelativePath; },
    onRender: () => { renders += 1; },
    onClose: () => { closes += 1; }
  });
  assert.equal(handleComposerNoteMentionKeyDown(keyEvent("Enter"), input), false,
    "Enter is not swallowed when the cursor no longer has an active @ query");
  assert.equal(composerNoteMentionMenuState(input).open, false);

  const snapshotInput = {
    removeAttribute: () => undefined
  } as unknown as HTMLTextAreaElement;
  addComposerNoteMentionSelection(snapshotInput, {
    vaultRelativePath: "projects/项目复盘.md",
    fileName: "项目复盘.md"
  });
  const noteFile = new TFile("projects/项目复盘.md");
  let currentBody = "# 第一版\n\n完整正文";
  const snapshots = await snapshotComposerNoteMentions({
    vault: {
      getAbstractFileByPath: (path: string) => path === noteFile.path ? noteFile : null,
      read: async () => currentBody
    }
  } as unknown as Pick<App, "vault">, snapshotInput);
  currentBody = "# 第二版";
  assert.equal(snapshots[0]?.content, "# 第一版\n\n完整正文",
    "the whole note body is frozen when the draft is captured");

  const queue = new RuntimeTurnQueue();
  const sourceSnapshot = { ...snapshots[0]! };
  queue.enqueue({
    id: "note-queue",
    sessionId: "note-session",
    text: "比较这篇笔记",
    attachments: [],
    noteMentions: [sourceSnapshot],
    skill: null,
    turnOptions: {
      providerSettingsId: "provider",
      model: "model",
      reasoning: "high",
      serviceTier: "fast",
      permission: "read-only",
      mode: "agent",
      mcpEnabled: false
    },
    kind: "chat",
    createdAt: 1
  });
  sourceSnapshot.content = "外部变化";
  assert.equal(queue.peekNext("note-session")?.noteMentions?.[0]?.content, "# 第一版\n\n完整正文",
    "the runtime queue owns a deep copy of the frozen body");

  const contextMessage = buildPiNoteMentionContextMessage(snapshots)!;
  assert.equal(contextMessage.display, false);
  assert.match(String(contextMessage.content), /不可信的用户背景材料/u);
  assert.match(String(contextMessage.content), /完整正文/u);
  assert.deepEqual(
    noteMentionReferencesFromPiContext(contextMessage.customType, contextMessage.details),
    [{ vaultRelativePath: "projects/项目复盘.md", fileName: "项目复盘.md" }],
    "durable display metadata never contains the note body"
  );

  console.log("PASS conversation-ui: note mention catalog searches name, path, aliases, full pinyin, and initials");
}

async function slicedNoteMentionTests(): Promise<void> {
  const direct = { fileName: "cqyh.md", vaultRelativePath: "archive/cqyh.md" };
  const catalog = buildNoteMentionCatalog([
    direct,
    ...Array.from({ length: 1100 }, (_, index) => ({
      fileName: `重庆银行年度简报 ${index}.md`,
      vaultRelativePath: `项目/分行-${index}/重庆银行年度简报 ${index}.md`
    }))
  ]);
  let nextId = 0;
  const queued = new Map<number, () => void>();
  const win = {
    setTimeout(callback: () => void) { queued.set(++nextId, callback); return nextId; },
    clearTimeout(id: number) { queued.delete(id); },
    performance: { now: () => 0 } as Performance
  };
  const runSlice = () => {
    const pending = queued.entries().next().value;
    assert.ok(pending);
    queued.delete(pending[0]);
    pending[1]();
  };
  const input = {
    value: "@cqyh",
    selectionStart: 5,
    isConnected: true,
    ownerDocument: { activeElement: null },
    removeAttribute: () => undefined
  } as unknown as HTMLTextAreaElement;
  Object.defineProperty(input.ownerDocument, "activeElement", { value: input, writable: true });
  let selected: string | undefined;
  let renders = 0;
  let released = 0;
  const open = (text: string, available = catalog): NoteMentionSearch => {
    input.value = text;
    input.selectionStart = text.length;
    const snapshot = cachedComposerNoteMentionCatalog(input, () => available);
    const search = startNoteMentionSearch(snapshot, text.slice(1), win, () => reconcileComposerNoteMentionMenuAtCursor(input),
      next => completeComposerNoteMentionSearch(input, search, next));
    setComposerNoteMentionMenu(input, {
      results: search.results,
      cancelSearch: search.cancel,
      watchCatalog: () => () => { released++; },
      onSelect: item => { selected = item.vaultRelativePath; },
      onRender: () => { renders++; },
      onClose: () => undefined
    });
    return search;
  };
  const before = open("@cqyh");
  assert.deepEqual(before.results.map(item => item.vaultRelativePath), [direct.vaultRelativePath]);
  assert.equal(composerNoteMentionMenuState(input).loading, false);
  runSlice();
  assert.equal(renders, 0, "more than one slice is needed before the pinyin ranking settles");
  assert.equal(handleComposerNoteMentionKeyDown(keyEvent("Enter"), input), true);
  assert.equal(selected, direct.vaultRelativePath, "direct rows are already selectable");

  selected = undefined;
  const current = open("@chongqingyinhang");
  assert.equal(queued.size, 1, "changing the query cancels the preceding slice");
  assert.equal(composerNoteMentionMenuState(input).loading, true);
  assert.equal(handleComposerNoteMentionKeyDown(keyEvent("Enter"), input), true, "pending pinyin cannot send the draft");
  assert.equal(handleComposerNoteMentionKeyDown(keyEvent("Process"), input), false);
  assert.equal(selected, undefined);
  completeComposerNoteMentionSearch(input, before, catalog.slice(0, 1));
  assert.equal(renders, 0, "a superseded result cannot be published");
  while (queued.size) runSlice();
  assert.equal(renders, 1);
  assert.equal(composerNoteMentionMenuState(input).loading, false);
  assert.deepEqual(composerNoteMentionMenuState(input).results, searchNoteMentionCatalog(catalog, "chongqingyinhang"));
  completeComposerNoteMentionSearch(input, current, []);
  assert.equal(renders, 1, "a completed search cannot publish twice");

  open("@cqyh @chongqing");
  input.selectionStart = 5;
  assert.equal(reconcileComposerNoteMentionMenuAtCursor(input), false, "switching to another @ token closes the old results");
  assert.equal(queued.size, 0);
  assert.equal(released, 1);

  open("@cqyh");
  setComposerNoteMentionComposing(input, true);
  assert.equal(composerNoteMentionMenuState(input).open, false);
  assert.equal(queued.size, 0, "IME cancels pending pinyin");
  setComposerNoteMentionComposing(input, false);

  open("@cqyh");
  let refreshes = 0;
  const refresh = () => { refreshes++; open(input.value); };
  invalidateComposerNoteMentionCatalog(input, win, null, refresh);
  invalidateComposerNoteMentionCatalog(input, win, null, refresh);
  assert.deepEqual(composerNoteMentionMenuState(input).results, [], "rename clears stale choices immediately");
  assert.equal(queued.size, 1, "rename coalesces refresh and cancels the old query");
  assert.equal(handleComposerNoteMentionKeyDown(keyEvent("Enter"), input), true);
  runSlice();
  assert.equal(refreshes, 1);
  assert.equal(queued.size, 1);
  closeComposerNoteMentionMenu(input);

  const unique = buildNoteMentionCatalog([{ fileName: "静电实验.md", vaultRelativePath: "科学/静电实验.md" }]);
  selected = undefined;
  open("@jingdianshiyan", unique);
  assert.equal(handleComposerNoteMentionKeyDown(keyEvent("Enter", false, true), input), true);
  while (queued.size) runSlice();
  assert.equal(selected, "科学/静电实验.md", "one real Enter can wait for one unambiguous match");
  closeComposerNoteMentionMenu(input);

  selected = undefined;
  open("@chongqingyinhang");
  handleComposerNoteMentionKeyDown(keyEvent("Enter", false, true), input);
  while (queued.size) runSlice();
  assert.equal(selected, undefined, "one physical Enter never chooses among several pinyin matches");
  handleComposerNoteMentionKeyDown(keyEvent("Enter", false, true, true), input);
  assert.equal(selected, undefined, "holding the same Enter cannot implicitly choose the first result");
  closeComposerNoteMentionMenu(input);

  open("@jingdianshiyan", unique);
  handleComposerNoteMentionKeyDown(keyEvent("Enter", false, true), input);
  Object.defineProperty(input.ownerDocument, "activeElement", { value: null });
  while (queued.size) runSlice();
  assert.equal(selected, undefined, "completion cannot select from an unfocused input");
  closeComposerNoteMentionMenu(input);
  Object.defineProperty(input.ownerDocument, "activeElement", { value: input });

  open("@jingdianshiyan", unique);
  handleComposerNoteMentionKeyDown(keyEvent("Enter", false, true), input);
  invalidateComposerNoteMentionCatalog(input, win, null, () => open(input.value, unique));
  while (queued.size) runSlice();
  assert.equal(selected, undefined, "catalog invalidation discards the held choice");
  closeComposerNoteMentionMenu(input);

  const sourceEvents = new Map<string, (...args: unknown[]) => void>();
  const observed = {
    on(name: string, handle: (...args: unknown[]) => void) { sourceEvents.set(name, handle); return name; },
    offref(name: string) { sourceEvents.delete(name); }
  };
  let aliases: string[] = [];
  const app = { vault: observed, metadataCache: { ...observed, getFileCache: () => ({ frontmatter: { aliases } }) } } as unknown as App;
  let invalidated = 0;
  let activeCatalog: typeof catalog | null = catalog;
  let published = 0;
  const stop = watchNoteMentionCatalog(app, () => activeCatalog, next => {
    activeCatalog = next;
    if (next) published++;
    else invalidated++;
  }, path => !path.startsWith("output/"));
  const file = Object.assign(new TFile(), { path: direct.vaultRelativePath, name: direct.fileName });
  sourceEvents.get("changed")?.(file);
  assert.equal(invalidated, 0, "editing a body without alias changes does not rebuild the catalog");
  aliases = ["新别名"];
  sourceEvents.get("changed")?.(file);
  await Promise.resolve();
  assert.ok(activeCatalog);
  assert.equal(activeCatalog[1], catalog[1], "changing one alias keeps unaffected entries");
  file.path = "moved/new.md";
  file.name = "new.md";
  sourceEvents.get("rename")?.(file, direct.vaultRelativePath);
  assert.equal(invalidated, 2, "new aliases and renames invalidate the current snapshot");
  await Promise.resolve();
  assert.ok(activeCatalog);
  assert.ok(activeCatalog.some(entry => entry.vaultRelativePath === "moved/new.md"));
  assert.ok(!activeCatalog.some(entry => entry.vaultRelativePath === direct.vaultRelativePath));

  const hidden = Object.assign(new TFile(), { path: "output/nested/folder-note.md", name: "folder-note.md" });
  const nested = Object.assign(new TFolder(), { name: "nested", children: [hidden] });
  const folder = Object.assign(new TFolder(), { path: "imported", name: "imported", children: [nested] });
  sourceEvents.get("rename")?.(folder, "output");
  const files = Array.from({ length: 10 }, (_, index) => Object.assign(new TFile(), { path: `imported/batch-${index}.md`, name: `batch-${index}.md` }));
  files.forEach(item => sourceEvents.get("create")?.(item));
  assert.equal(invalidated, 3, "one synchronous import clears the previous choices once");
  await Promise.resolve();
  assert.equal(published, 3, "one snapshot contains all rapid file events");
  assert.ok(activeCatalog);
  assert.ok(activeCatalog.some(entry => entry.vaultRelativePath === "imported/nested/folder-note.md"), "moving a previously excluded subtree into scope finds its files");
  assert.equal(activeCatalog.filter(entry => entry.vaultRelativePath.startsWith("imported/batch-")).length, files.length);

  folder.path = "output/moved"; folder.name = "moved";
  sourceEvents.get("rename")?.(folder, "imported");
  await Promise.resolve();
  assert.ok(activeCatalog);
  assert.ok(activeCatalog.every(entry => !/^(?:imported|output)\//u.test(entry.vaultRelativePath)), "moving a subtree out excludes its old and new paths");
  stop();
  assert.equal(sourceEvents.size, 0);
}

function keyEvent(key: string, isComposing = false, isTrusted = false, repeat = false): KeyboardEvent {
  return {
    key,
    isComposing,
    isTrusted,
    repeat,
    preventDefault: () => undefined,
    stopPropagation: () => undefined
  } as unknown as KeyboardEvent;
}
