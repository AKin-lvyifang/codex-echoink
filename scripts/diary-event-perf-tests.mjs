import { usePerfBaseline } from "./perf-baseline.mjs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { desktopNodeTestAliases, desktopNodeTestBanner } from "./desktop-node-test-host.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const baselineOption = process.argv.find(argument => argument === "--baseline" || argument.startsWith("--baseline="));
const baseline = baselineOption?.slice("--baseline=".length);
if (baselineOption && !/^[a-f0-9]{7,40}$/iu.test(baseline ?? "")) throw new Error("Use --baseline=<commit-sha> to compare with an explicit commit.");
const { outputFiles } = await build({
  stdin: { contents: `
    export { DiaryOrganizerService } from "./src/plugin/diary-organizer-service";
    export { HomeWorkbenchDataService } from "./src/home/home-workbench-data";
    export { diaryFingerprint } from "./src/diary-organizer/identity";
    export { TFile, TFolder } from "obsidian";
  `, resolveDir: root },
  banner: desktopNodeTestBanner,
  alias: desktopNodeTestAliases,
  plugins: baseline ? [{ name: "diary-baseline", setup(plugin) {
    usePerfBaseline(plugin, baseline, /\/(diary-organizer-service|home-workbench-data)\.ts$/);
  } }] : [],
  bundle: true, platform: "node", target: "node22", format: "esm", write: false
});
const { DiaryOrganizerService, HomeWorkbenchDataService, diaryFingerprint, TFile, TFolder } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
);

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function timerHost() {
  const pending = new Map();
  let nextId = 0;
  let time = 0;
  const original = globalThis.window;
  globalThis.window = {
    ...original,
    setTimeout(callback, delay) { pending.set(++nextId, { callback, due: time + delay }); return nextId; },
    clearTimeout(id) { pending.delete(id); }
  };
  return {
    pending,
    advance(ms = 100) {
      time += ms;
      for (const [id, timer] of pending) {
        if (timer.due > time) continue;
        pending.delete(id);
        timer.callback();
      }
    },
    restore() { globalThis.window = original; }
  };
}

const diaryText = "- [ ] 到图书馆还书";
const datestr = index => new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10);
const stateWith = path => ({ version: 1, enabledAt: 1, startDate: "2026-01-01", items: [],
  documents: [{ id: "stable-document", path, fingerprint: diaryFingerprint(diaryText) }]
});

function fixture({ enabled = false, state = null } = {}) {
  const clock = timerHost();
  const files = new Map();
  const listeners = new Map();
  const counts = { scans: 0, metadata: 0, bodies: 0, notifications: 0, targetWrites: 0, stateWrites: 0 };
  const rootFolder = new TFolder();
  const notify = (event, ...args) => { for (const callback of listeners.get(event) ?? []) callback(...args); };
  const host = {
    getRoot: () => rootFolder,
    on(event, callback) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event).push(callback);
    },
    getAbstractFileByPath: path => files.get(path) ?? null,
    getMarkdownFiles() { counts.scans++; return [...files.values()].filter(file => file instanceof TFile && file.extension === "md"); },
    async read(file) { counts.bodies++; return file.content; },
    getResourcePath: file => `fake:${file.path}`
  };
  function index(file) {
    files.set(file.path, file);
    if (!file.path.includes("/")) rootFolder.children.push(file);
  }
  function remove(file) {
    files.delete(file.path);
    if (!file.path.includes("/")) rootFolder.children.splice(rootFolder.children.indexOf(file), 1);
  }
  function folder(path, emit = false) {
    const file = Object.assign(new TFolder(), { path });
    index(file);
    if (emit) notify("create", file);
    return file;
  }
  function note(path, emit = false, content = diaryText) {
    const file = new TFile(path);
    setPath(file, path);
    Object.assign(file, { content, stat: { mtime: 100, ctime: 80 } });
    index(file);
    if (emit) notify("create", file);
    return file;
  }
  function setPath(file, path) {
    file.path = path;
    if (file instanceof TFile) {
      file.extension = path.split(".").at(-1);
      file.basename = path.split("/").at(-1).slice(0, -(file.extension.length + 1));
      file.parent = files.get(path.slice(0, path.lastIndexOf("/"))) ?? rootFolder;
    }
  }
  function rename(file, path) {
    const old = file.path;
    const descendants = file instanceof TFolder ? [...files.values()].filter(item => item.path.startsWith(`${old}/`)) : [];
    remove(file);
    setPath(file, path);
    index(file);
    for (const item of descendants) {
      remove(item);
      setPath(item, path + item.path.slice(old.length));
      index(item);
    }
    notify("rename", file, old);
  }
  folder("journal");
  folder("notes");
  const plugin = {
    app: { vault: host, internalPlugins: { plugins: { "daily-notes": { instance: { options: { folder: "journal" } } } } },
      metadataCache: { getFileCache() { counts.metadata++; return { embeds: [] }; } } },
    settings: { journalDirectory: "journal", diaryOrganizerEnabled: enabled, diaryOrganizerPromptDismissed: false, knowledgeBase: {} },
    lifestyle: { finance: {} },
    getVaultPath: () => "/unused-in-memory-fixture",
    getPluginDataDirName: () => ".obsidian/plugins/codex-echoink",
    registerEvent() {},
    async saveSettings() {},
    notifyHomeSurfacesChanged() { counts.notifications++; }
  };
  const service = new DiaryOrganizerService(plugin);
  service.ports.loadState = async () => state;
  service.ports.saveState = async () => { counts.stateWrites++; };
  return {
    clock, counts, service, plugin, host, folder, note, rename, notify,
    options: plugin.app.internalPlugins.plugins["daily-notes"].instance.options,
    delete(file) { remove(file); notify("delete", file); },
    async flush() { await new Promise(resolve => setImmediate(resolve)); clock.advance(); },
    close() { service.dispose(); clock.restore(); }
  };
}

async function measure() {
  const test = fixture();
  try {
    for (let index = 0; index < 4000; index++) test.note(`notes/preexisting-${index}.md`);
    for (let index = 0; index < 80; index++) test.note(`journal/${datestr(index)}.md`);
    await test.service.initialize();
    await test.flush();
    const startup = { ...test.counts };
    assert.equal(test.service.hasJournals, true);
    const initialAvailability = { ...test.counts };
    for (let index = 0; index < 400; index++) {
      const note = test.note(`notes/import-${index}.md`, true);
      if (index % 2 === 0) test.rename(note, `notes/renamed-${index}.md`);
      if (index % 20 === 0) await Promise.resolve();
    }
    await test.flush();
    const burst = Object.fromEntries(Object.entries(test.counts).map(([key, value]) => [key, value - initialAvailability[key]]));
    console.log(JSON.stringify({ implementation: baseline ?? "working tree", notes: 4080, creates: 400, renames: 200,
      startup, firstAvailabilityScans: initialAvailability.scans - startup.scans, burst }));
    if (baseline) return;
    assert.equal(startup.scans, 0);
    assert.equal(initialAvailability.scans, 1);
    assert.equal(initialAvailability.metadata, 0);
    assert.deepEqual(burst, { scans: 0, metadata: 0, bodies: 0, notifications: 0, targetWrites: 0, stateWrites: 0 });
    const sources = await test.service.ports.listDiaries();
    assert.equal(sources.length, 80);
    assert.deepEqual(sources[0], { path: "journal/2026-01-01.md", date: "2026-01-01", mtime: 100 });
    assert.equal(test.counts.metadata, 0);
    assert.equal(test.counts.bodies, 0);
    const records = await new HomeWorkbenchDataService(test.plugin.app).buildJournalRecords();
    assert.equal(records.records.length, 80);
    assert.equal(records.records[0].journalDate, "2026-01-01");
    assert.equal(test.counts.metadata, 80);
  } finally { test.close(); }
}

await measure();
if (baseline) process.exit(0);

const test = fixture();
try {
  await test.service.initialize();
  await test.flush();
  assert.equal(test.service.hasJournals, false);
  for (let index = 0; index < 150; index++) test.note(`notes/another-${index}.md`, true);
  await test.flush();
  assert.equal(test.counts.scans, 1);
  assert.equal(test.counts.notifications, 1);

  for (let index = 0; index < 300; index++) test.note(`notes/burst-${index}.md`, true);
  const candidate = test.note("notes/2026-01-02.md");
  test.rename(candidate, "journal/2026-01-02.md");
  assert.equal(test.clock.pending.size, 2, "one event timer plus the periodic organizer timer");
  await test.flush();
  assert.equal(test.counts.scans, 2, "overflow performs one scan for the whole burst");
  assert.equal(test.counts.notifications, 2, "the first diary in the burst exposes the invitation once");
  assert.equal(test.service.hasJournals, true);

  test.rename(candidate, "notes/2026-01-02.md");
  await test.flush();
  assert.equal(test.service.hasJournals, false);
  assert.equal(test.counts.notifications, 3);
  const transient = test.note("journal/2026-01-03.md", true);
  test.delete(transient);
  await test.flush();
  assert.equal(test.service.hasJournals, false);
  assert.equal(test.counts.notifications, 3);

  test.options.folder = "";
  test.options.echoInkJournalFormats = ["[archive/]YYYY-MM-DD", "[outputs/英文日记/]YYYY-MM-DD"];
  const generated = test.note("outputs/英文日记/2026-01-04.md", true);
  await test.flush();
  assert.equal(test.service.hasJournals, false, "generated resources stay out of diary availability");
  test.delete(generated);
  const historical = test.note("archive/2026-01-04.md", true);
  await test.flush();
  assert.equal(test.service.hasJournals, true, "the native root and format history are honored");
  test.delete(historical);
  await test.flush();
  assert.equal(test.service.hasJournals, false);
  const moved = test.folder("incoming");
  test.note("incoming/2026-01-05.md");
  test.rename(moved, "archive");
  await test.flush();
  assert.equal(test.service.hasJournals, true, "a folder rename can change availability without a child event");

  const beforeEnable = test.counts.notifications;
  await test.service.setEnabled(true);
  await test.flush();
  assert.equal(test.counts.notifications, beforeEnable + 1, "settings and engine save share the same refresh");
  test.plugin.saveSettings = async () => { throw new Error("save failed"); };
  await assert.rejects(test.service.setEnabled(false), /save failed/u);
  assert.equal(test.plugin.settings.diaryOrganizerEnabled, true);
} finally { test.close(); }

const trackedPath = "journal/2026-01-01.md";
const writer = fixture({ enabled: true, state: stateWith(trackedPath) });
try {
  const source = writer.note(trackedPath);
  const input = { extractionId: "extract-1", diaryPath: trackedPath, diaryDate: "2026-01-01",
    sourceFingerprint: diaryFingerprint(diaryText), candidate: { type: "todo", text: "到图书馆还书", quote: diaryText } };
  await writer.service.initialize();
  await writer.flush();
  let beforeWrite = async () => {};
  writer.plugin.getTodoStore = () => ({
    async addFromDiary(_id, _path, _input, check) {
      await beforeWrite();
      check();
      writer.counts.targetWrites++;
      return { version: "v1", record: { id: "todo-1", title: input.candidate.text } };
    }
  });
  const readStarted = deferred();
  const readReady = deferred();
  const originalRead = writer.host.read;
  writer.host.read = async () => { readStarted.resolve(); await readReady.promise; return diaryText; };
  const staleRead = assert.rejects(writer.service.ports.writeTodo(input), /日记已改变/u);
  await readStarted.promise;
  writer.notify("modify", source);
  readReady.resolve();
  await staleRead;
  writer.host.read = originalRead;

  const writeStarted = deferred();
  const writeReady = deferred();
  beforeWrite = () => { writeStarted.resolve(); return writeReady.promise; };
  const staleWrite = assert.rejects(writer.service.ports.writeTodo(input), /日记已改变/u);
  await writeStarted.promise;
  writer.rename(source, "notes/moved.md");
  writer.rename(source, trackedPath);
  await writer.flush();
  assert.deepEqual(writer.service.engine.getState().documents.map(({ id, path }) => ({ id, path })), [{ id: "stable-document", path: trackedPath }]);
  assert.equal(writer.counts.stateWrites, 2, "both steps of a tracked rename are persisted in order");
  beforeWrite = async () => {};
  await writer.service.ports.writeTodo(input);
  assert.equal(writer.counts.targetWrites, 1, "a new write reads the current source while a stale write is pending");
  writeReady.resolve();
  await staleWrite;

  beforeWrite = async () => {
    const directory = writer.host.getAbstractFileByPath("journal");
    writer.rename(directory, "relocated");
    writer.rename(directory, "journal");
  };
  await assert.rejects(writer.service.ports.writeTodo(input), /日记已改变/u);
  beforeWrite = () => writer.service.setEnabled(false);
  await assert.rejects(writer.service.ports.writeTodo(input), /日记自动整理已关闭/u);
  assert.equal(writer.counts.targetWrites, 1);
  for (let index = 0; index < 1000; index++) {
    const note = writer.note(`notes/churn-${index}.md`, true);
    writer.notify("modify", note);
    writer.delete(note);
  }
  assert.equal(writer.service.activeSources.size, 0, "guards leave no path entries after writes or unrelated changes");

  const saveStarted = deferred();
  const finishSave = deferred();
  writer.service.ports.saveState = async () => { saveStarted.resolve(); await finishSave.promise; };
  writer.rename(source, "journal/2026-01-02.md");
  await saveStarted.promise;
  const notifications = writer.counts.notifications;
  writer.service.dispose();
  finishSave.resolve();
  await writer.flush();
  assert.equal(writer.counts.notifications, notifications, "a state write that resolves after disposal cannot refresh the home");
  assert.equal(writer.clock.pending.size, 0);
} finally { writer.close(); }

const closing = fixture();
try {
  const ready = deferred();
  closing.service.ports.loadState = () => ready.promise;
  const initializing = closing.service.initialize();
  closing.service.dispose();
  closing.note("journal/2026-01-01.md", true);
  ready.resolve(null);
  await initializing;
  await closing.flush();
  assert.equal(closing.counts.notifications, 0);
  assert.equal(closing.clock.pending.size, 0, "a closed service cannot start the periodic organizer after loading");
} finally { closing.close(); }

console.log("Diary event and write guard regressions passed");
