import { usePerfBaseline } from "./perf-baseline.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { desktopNodeTestAliases, desktopNodeTestBanner } from "./desktop-node-test-host.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const baseline = process.argv.find(arg => arg.startsWith("--baseline="))?.slice("--baseline=".length);
if (baseline !== undefined && !/^[a-f\d]{7,40}$/iu.test(baseline)) throw new Error("Use --baseline=<commit-sha>.");
const { outputFiles } = await build({
  stdin: { contents: `
    export { TFile, TFolder } from "obsidian";
    export { subscribeVaultFileChanges } from "./src/platform/vault-events";
    export { bindVaultBodySearchEvents, VaultBodySearch } from "./src/knowledge-base/vault-body-search";
    export { WorkbenchDataService } from "./src/home/workbench-data";
    export { EchoInkMcpController } from "./src/mcp-server/plugin-service";
    export { DiaryOrganizerService } from "./src/plugin/diary-organizer-service";
    export { emptyKnowledgeFolderBindings } from "./src/knowledge-base/folder-bindings";
    export { paidTestAccess } from "./src/tests/membership-access";
  `, resolveDir: root },
  alias: desktopNodeTestAliases, banner: desktopNodeTestBanner, loader: { ".md": "text", ".svg": "text", ".webp": "dataurl" },
  plugins: [{ name: "in-memory-event-fixtures", setup(plugin) {
    plugin.onResolve({ filter: /^\.\/server$/ }, args => args.importer.replaceAll("\\", "/").endsWith("/mcp-server/plugin-service.ts")
      ? { path: "mcp", namespace: "events-fixture" } : null);
    plugin.onResolve({ filter: /^\.\/workbench-records$/ }, args => args.importer.replaceAll("\\", "/").endsWith("/home/workbench-data.ts")
      ? { path: "records", namespace: "events-fixture" } : null);
    plugin.onLoad({ filter: /^mcp$/, namespace: "events-fixture" }, () => ({ loader: "js", contents: `
      export class EchoInkMcpServer {
        state = { status: "stopped" }; listeners = new Set();
        subscribe(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
        read() { return this.state; }
        revoke() {}
        set(state) { this.state = state; for (const listener of this.listeners) listener(); }
        async start(port) { this.set({ status: "running", port }); }
        async stop() { this.set({ status: "stopped" }); }
      }
    ` }));
    plugin.onLoad({ filter: /^records$/, namespace: "events-fixture" }, () => ({ resolveDir: root, loader: "js", contents: `
      import { createHash } from "node:crypto";
      export { localWorkbenchDate, validWorkbenchDate, workbenchWeekKey } from "./src/home/workbench-source";
      export const workbenchFingerprint = value => createHash("sha256").update(value).digest("hex");
      export const getWorkbenchRecordStore = () => globalThis.__echoInkEventFixtureRecords;
    ` }));
    usePerfBaseline(plugin, baseline, /\/(vault-body-search|workbench-data|link-health|mcp-server\/plugin-service|diary-organizer-service)\.ts$/);
  } }],
  bundle: true, platform: "node", target: "node22", format: "esm", write: false
});
const directory = await mkdtemp(join(tmpdir(), "echoink-vault-events-"));
let exports;
try {
  const bundle = join(directory, "events.mjs");
  await writeFile(bundle, outputFiles[0].contents);
  exports = await import(pathToFileURL(bundle).href);
} finally { await rm(directory, { recursive: true, force: true }); }
const { TFile, TFolder, subscribeVaultFileChanges, bindVaultBodySearchEvents, VaultBodySearch, WorkbenchDataService,
  EchoInkMcpController, DiaryOrganizerService, emptyKnowledgeFolderBindings, paidTestAccess } = exports;

function eventHost() {
  const emitter = new EventEmitter();
  return {
    on(event, callback) { emitter.on(event, callback); return { event, callback }; },
    offref(ref) { emitter.off(ref.event, ref.callback); },
    count: event => emitter.listenerCount(event),
    emit: (event, ...args) => emitter.emit(event, ...args)
  };
}

function fixture() {
  const vaultEvents = eventHost(), metadata = eventHost(), files = new Map(), bodies = new Map(), releases = [];
  const counts = { pathReads: 0, snapshots: 0, writes: 0, binaryReads: 0 };
  let reading;
  let records = { inbox: {}, tasks: {}, journals: {}, reviews: {} };
  globalThis.__echoInkEventFixtureRecords = {
    async snapshot() { counts.snapshots++; return structuredClone(records); },
    async update(update) { counts.writes++; const copy = structuredClone(records); update(copy); records = copy; }
  };
  const inbox = Object.assign(new TFolder(), { path: "inbox" });
  files.set(inbox.path, inbox);
  const note = (name, text = "original") => {
    const file = new TFile();
    Object.defineProperty(file, "path", { get() { counts.pathReads++; return name; }, set(path) { name = path; } });
    Object.assign(file, { extension: name.split(".").at(-1), stat: { mtime: 1, ctime: 1, size: text.length } });
    if (/^inbox\/[^/]+$/u.test(name)) inbox.children.push(file);
    files.set(name, file); bodies.set(name, text); return file;
  };
  const app = { vault: { ...vaultEvents, configDir: ".obsidian", getRoot: () => ({ children: [inbox] }),
    getFiles: () => [...files.values()].filter(file => file instanceof TFile), getAbstractFileByPath: path => files.get(path) ?? null,
    async readBinary(file) { counts.binaryReads++; const bytes = new TextEncoder().encode(bodies.get(file.path)); await reading?.(); return bytes.buffer; }
  }, metadataCache: { ...metadata, getFileCache: () => null }, workspace: { layoutReady: true } };
  const bindings = emptyKnowledgeFolderBindings();
  bindings.roles.inbox = { enabled: true, readPaths: ["inbox"], writePath: "inbox", allowedSubdirectories: [] };
  const vaultPath = "/unused-synthetic-vault";
  const plugin = { app, accountService: paidTestAccess, manifest: { version: "fixture" }, lifestyle: { finance: { subscribeEntries: () => () => {} } },
    settings: { knowledgeBase: { folderBindings: bindings }, diaryOrganizerEnabled: false,
      mcpServer: { enabled: false, knowledge: true, memory: false, port: 27184,
        token: "synthetic", tokenVault: createHash("sha256").update(vaultPath).digest("hex") } },
    getVaultPath: () => vaultPath, getPluginDataDirName: () => ".obsidian/plugins/codex-echoink",
    async persistPiNativeSettings() {}, notifyHomeSurfacesChanged() {}, registerEvent(ref) { releases.push(() => vaultEvents.offref(ref)); }
  };
  function rename(from, to) {
    const file = files.get(from), text = bodies.get(from);
    files.delete(from); bodies.delete(from);
    inbox.children = inbox.children.filter(entry => entry !== file);
    if (/^inbox\/[^/]+$/u.test(to)) inbox.children.push(file);
    file.path = to; files.set(to, file); bodies.set(to, text);
    vaultEvents.emit("rename", file, from);
  }
  return { app, plugin, vaultEvents, metadata, counts, bodies, note, rename,
    setReading: callback => { reading = callback; }, records: () => records,
    release: () => releases.splice(0).forEach(release => release()) };
}

const test = fixture();
const workbench = new WorkbenchDataService(test.plugin);
await workbench.ready;
const first = new VaultBodySearch(test.app, () => null), second = new VaultBodySearch(test.app, () => null);
const releaseFirst = bindVaultBodySearchEvents(test.app, first), releaseSecond = bindVaultBodySearchEvents({ ...test.app }, second);
const diary = new DiaryOrganizerService(test.plugin);
diary.ports.loadState = async () => null;
diary.ports.saveState = async () => {};
let diaryRenames = 0;
const renameDiary = diary.engine.renameDiary.bind(diary.engine);
diary.engine.renameDiary = (...args) => { diaryRenames++; return renameDiary(...args); };
await diary.initialize();
const mcp = new EchoInkMcpController(test.plugin);
let contextClears = 0;
mcp.tools.invalidateContext = () => { contextClears++; };
try {
  const watchers = { vaultRename: test.vaultEvents.count("rename"), metadataChanged: test.metadata.count("changed") };
  for (let i = 0; i < 100; i++) test.note(`attachments/${i}.txt`);
  const before = { ...test.counts };
  for (let i = 0; i < 100; i++) test.rename(`attachments/${i}.txt`, `attachments/${i}-new.txt`);
  await workbench.observationQueue;
  const batch = { pathReads: test.counts.pathReads - before.pathReads, inboxSnapshots: test.counts.snapshots - before.snapshots,
    diaryRenames, contextClears };
  console.log(JSON.stringify({ implementation: baseline ?? "working tree", batch: "100 unrelated attachment renames", watchers, ...batch }));
  if (!baseline) {
    assert.deepEqual(watchers, { vaultRename: 1, metadataChanged: 1 });
    assert.deepEqual(batch, { pathReads: 100, inboxSnapshots: 0, diaryRenames: 0, contextClears: 0 });

    await mcp.update({ enabled: true });
    const mcpNote = test.note("notes/mcp.md");
    test.vaultEvents.emit("modify", mcpNote);
    test.rename("notes/mcp.md", "notes/mcp-next.md");
    test.metadata.emit("changed", mcpNote);
    assert.equal(contextClears, 3, "MCP clears one pack per relevant event, including a rename");
    await mcp.update({ enabled: false });
    const stopped = contextClears;
    test.vaultEvents.emit("modify", mcpNote);
    assert.equal(contextClears, stopped, "opening settings and stopping MCP leaves no patrol");
    await mcp.update({ enabled: true, knowledge: false });
    test.vaultEvents.emit("modify", mcpNote);
    assert.equal(contextClears, stopped, "memory-only MCP does not subscribe to note events");

    const original = test.note("inbox/first.md");
    test.vaultEvents.emit("create", original);
    await workbench.observationQueue;
    assert.equal(typeof Object.values(test.records().inbox)[0].entries["inbox/first.md"].enteredAt, "number");
    test.rename("inbox/first.md", "inbox/next.md");
    await workbench.observationQueue;
    test.rename("inbox/next.md", "wiki/processed.md");
    await workbench.observationQueue;
    const entries = Object.values(test.records().inbox)[0].entries;
    assert.equal(entries["inbox/next.md"].processed?.resultPath, "wiki/processed.md");

    const source = test.note("raw/source.md", "before");
    let readingStarted, unblock;
    const started = new Promise(resolve => { readingStarted = resolve; });
    test.setReading(() => new Promise(resolve => { unblock = resolve; readingStarted(); }));
    const reading = workbench.readSourceSummary(source);
    await started;
    test.setReading(undefined);
    test.bodies.set("raw/source.md", "recent");
    test.vaultEvents.emit("modify", source);
    unblock();
    assert.equal((await reading).fingerprint, createHash("sha256").update("recent").digest("hex"), "same metadata replacement invalidates an already in-flight read");
    const large = test.note("raw/large.md", "x".repeat(9 * 1024 * 1024));
    const summary = await workbench.readSourceSummary(large);
    const afterLarge = test.counts.binaryReads;
    assert.equal(await workbench.readSourceSummary(large), summary);
    assert.equal(test.counts.binaryReads, afterLarge, "even large sources safely reuse their fixed-size summary");
    assert(JSON.stringify(summary).length < 512);
    assert(Object.values(Object.getOwnPropertyDescriptors(summary)).every(descriptor => !descriptor.get), "no getter retains the original bytes");
    for (let i = 0; i < 8_210; i++) await workbench.readSourceSummary(test.note(`raw/${i}.md`));
    assert.equal(workbench.sourceReads.size, 0);
    assert.equal(workbench.sourceSummaries.size, 8_192);
    assert.equal(workbench.sourceSummaries.has("raw/large.md"), true, "a scan above the cap does not evict warm entries");
  }
} finally { releaseFirst(); releaseSecond(); first.dispose(); second.dispose(); diary.dispose(); workbench.dispose(); mcp.dispose(); test.release(); }
assert.equal(test.vaultEvents.count("rename"), 0);
assert.equal(test.metadata.count("changed"), 0);
if (baseline) process.exit(0);

const other = fixture(), order = [], errors = [];
let releaseB = () => {}, releaseC = () => {};
const releaseA = subscribeVaultFileChanges(test.app.vault, event => {
  order.push(`a:${event.kind}`);
  releaseB();
  releaseC = subscribeVaultFileChanges(test.app.vault, next => order.push(`c:${next.kind}`));
  releaseA();
  throw new Error("fixture listener error");
});
releaseB = subscribeVaultFileChanges(test.app.vault, event => order.push(`b:${event.kind}`));
const releaseD = subscribeVaultFileChanges(test.app.vault, event => order.push(`d:${event.kind}`));
const releaseIsolated = subscribeVaultFileChanges(other.app.vault, event => order.push(`other:${event.kind}`));
const log = console.error;
try {
  console.error = message => errors.push(message);
  test.vaultEvents.emit("create", test.note("notes/order.md"));
  other.vaultEvents.emit("modify", other.note("notes/order.md"));
  test.vaultEvents.emit("delete", test.note("notes/order.md"));
} finally { console.error = log; releaseA(); releaseB(); releaseC(); releaseD(); releaseIsolated(); }
assert.deepEqual(order, ["a:create", "d:create", "other:modify", "d:delete", "c:delete"]);
assert.deepEqual(errors, ["EchoInk Vault event subscriber failed"]);
assert.equal(test.vaultEvents.count("modify"), 0);
assert.equal(other.vaultEvents.count("modify"), 0);
console.log("PASS Vault identity, ordered observers, Inbox moves/cache, and MCP lifecycle");
