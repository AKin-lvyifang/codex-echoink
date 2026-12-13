import { usePerfBaseline } from "./perf-baseline.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { desktopNodeTestAliases, desktopNodeTestBanner } from "./desktop-node-test-host.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const baseline = process.argv.find(arg => arg.startsWith("--baseline="))?.slice("--baseline=".length);
if (baseline !== undefined && !/^[a-f\d]{7,40}$/iu.test(baseline)) throw new Error("Use --baseline=<commit-sha>.");
const directory = await mkdtemp(path.join(tmpdir(), "echoink-workbench-sources-"));
try {
  const output = path.join(directory, "fixtures.mjs");
  const { outputFiles } = await build({
    stdin: { contents: `
      export { TFile, TFolder } from "obsidian";
      export { DEFAULT_SETTINGS } from "./src/settings/settings";
      export { WorkbenchDataService } from "./src/home/workbench-data";
      export { emptyKnowledgeFolderBindings } from "./src/knowledge-base/folder-bindings";
    `, resolveDir: root },
    alias: desktopNodeTestAliases, banner: desktopNodeTestBanner,
    loader: { ".md": "text", ".svg": "dataurl", ".webp": "dataurl" },
    plugins: [{ name: "workbench-source-fixtures", setup(bundle) {
      bundle.onResolve({ filter: /^\.\/workbench-records$/ }, args => args.importer.replaceAll("\\", "/").endsWith("/home/workbench-data.ts")
        ? { path: "records", namespace: "workbench-fixture" } : null);
      bundle.onLoad({ filter: /^records$/, namespace: "workbench-fixture" }, () => ({ resolveDir: root, loader: "js", contents: `
        import { createHash } from "node:crypto";
        export { localWorkbenchDate, validWorkbenchDate, workbenchWeekKey } from "./src/home/workbench-source";
        export const workbenchFingerprint = value => createHash("sha256").update(value).digest("hex");
        export const getWorkbenchRecordStore = () => globalThis.syntheticWorkbenchRecords;
      ` }));
      usePerfBaseline(bundle, baseline, /\/(workbench-data|maintenance-source-state)\.ts$/);
    } }], bundle: true, platform: "node", target: "node22", format: "esm", write: false
  });
  await writeFile(output, outputFiles[0].contents);
  await run(await import(pathToFileURL(output).href));
} finally {
  await rm(directory, { recursive: true, force: true });
}

async function run({ TFile, TFolder, DEFAULT_SETTINGS, WorkbenchDataService, emptyKnowledgeFolderBindings }) {
  const entryByPath = new Map(), contents = new Map(), events = new EventEmitter();
  const counts = { fullFileScans: 0, boundRootLookups: 0, binaryReads: 0, bytesRead: 0 };
  const delay = Number(process.env.ECHOINK_PERF_DELAY_MS ?? 0);
  let readsInFlight = 0, peak = 0, large = 0, overlappedLarge = false;
  const bound = new Set(["Raw", "Raw/Nested", "Inbox", "Inbox/RawOverride"]);
  const leaf = target => target.slice(target.lastIndexOf("/") + 1);
  const parent = target => target.slice(0, Math.max(0, target.lastIndexOf("/")));
  const rootFolder = Object.assign(new TFolder(), { path: "", children: [] });
  entryByPath.set("", rootFolder);
  const folder = target => {
    const existing = entryByPath.get(target);
    if (existing) return existing;
    const entry = Object.assign(new TFolder(), { path: target, name: leaf(target), children: [] });
    folder(parent(target)).children.push(entry);
    entryByPath.set(target, entry);
    return entry;
  };
  const put = (target, text) => {
    contents.set(target, text);
    const existing = entryByPath.get(target);
    if (existing) return existing;
    const extension = target.split(".").at(-1);
    const entry = Object.assign(new TFile(target), { extension, stat: { mtime: 10, ctime: 10, size: Buffer.byteLength(text) } });
    folder(parent(target)).children.push(entry);
    entryByPath.set(target, entry);
    return entry;
  };
  const noteBody = "x".repeat(20 * 1024);
  for (let index = 0; index < 6_400; index++) put(`Attachments/${index}.png`, "unrelated");
  for (let index = 0; index < 570; index++) put(`Raw/Nested/${String(index).padStart(3, "0")}.md`, noteBody);
  put("Raw/big.md", "合".repeat(3 * 1024 * 1024));
  put("Inbox/old.md", "Existing inbox.");
  put("Inbox/bound-assets/caption.md", "Excluded attachment folder.");
  put("Raw/source.assets/description.md", "Excerpt belonging to an automatic attachment folder.");
  put("Inbox/content.txt", "Existing plain-text inbox item.");
  put("Inbox/RawOverride/dedicated.md", "Nested Raw is maintained, without an Inbox arrival.");

  let records = { version: 1, inbox: {}, tasks: {}, journals: {}, reviews: {} };
  globalThis.syntheticWorkbenchRecords = {
    async snapshot() { return structuredClone(records); },
    async update(edit) { const copy = structuredClone(records); edit(copy); records = copy; }
  };
  globalThis.window = { setTimeout };
  const vault = {
    configDir: ".obsidian",
    on(event, callback) { events.on(event, callback); return { event, callback }; },
    offref(ref) { events.off(ref.event, ref.callback); },
    getRoot: () => rootFolder,
    getFiles() { counts.fullFileScans++; return [...entryByPath.values()].filter(entry => entry instanceof TFile); },
    getMarkdownFiles: () => [...entryByPath.values()].filter(entry => entry.extension === "md"),
    getAbstractFileByPath(target) {
      if (bound.has(target)) counts.boundRootLookups++;
      return entryByPath.get(target) ?? null;
    },
    async readBinary(file) {
      counts.binaryReads++;
      peak = Math.max(peak, ++readsInFlight);
      const heavy = file.stat.size > 512 * 1024;
      if (heavy) large++;
      if (large && readsInFlight > 1) overlappedLarge = true;
      try {
        if (delay) await new Promise(resolve => setTimeout(resolve, delay));
        else await Promise.resolve();
        const bytes = new TextEncoder().encode(contents.get(file.path));
        counts.bytesRead += bytes.length;
        return bytes.buffer;
      } finally {
        readsInFlight--;
        if (heavy) large--;
      }
    }
  };
  const bindings = emptyKnowledgeFolderBindings();
  bindings.roles.raw = { ...bindings.roles.raw, enabled: true, readPaths: ["Raw", "Raw/Nested", "Inbox/RawOverride"] };
  bindings.roles.inbox = { ...bindings.roles.inbox, enabled: true, readPaths: ["Inbox"] };
  bindings.roles.assets.readPaths = ["Inbox/bound-assets"];
  const settings = structuredClone(DEFAULT_SETTINGS);
  settings.knowledgeBase.folderBindings = bindings;
  settings.lifestyle.finance.enabled = settings.pdfReading.enabled = settings.englishDiary.enabled = false;
  const app = { vault, workspace: { layoutReady: true }, metadataCache: { on: () => ({}), offref() {}, getFileCache: () => null, resolvedLinks: {} } };
  const plugin = { app, settings, manifest: { id: "fixture" }, getVaultPath: () => "/unused-synthetic-vault",
    getPluginDataDirName: () => ".obsidian/plugins/fixture", listPiConversations: async () => [],
    getKnowledgeSurfaceService: () => ({ getMaintenanceRecords: async () => [] }) };
  const service = new WorkbenchDataService(plugin);
  const evidence = { registry: {}, maintenance: new Map() };
  service.readSourceEvidence = async () => evidence;
  const now = new Date(2026, 10, 19, 12).getTime();
  const measuredLoad = async () => {
    const before = { ...counts }, start = performance.now();
    const snapshot = await service.load(now);
    const metrics = Object.fromEntries(Object.keys(counts).map(key => [key, counts[key] - before[key]]));
    return { snapshot, metrics, ms: Math.round(performance.now() - start) };
  };
  const pending = snapshot => snapshot.signals.find(signal => signal.id === 7)?.source;
  try {
    await service.ready;
    const cold = await measuredLoad();
    const first = await measuredLoad();
    assert.deepEqual(first.snapshot.issues, []);
    assert.equal(pending(first.snapshot).objects.length, 573);
    assert.equal(pending(first.snapshot).objects.includes("Inbox/RawOverride/dedicated.md"), true);
    assert.deepEqual(first.snapshot, cold.snapshot);

    const outside = put("Attachments/extra.png", "unrelated");
    events.emit("modify", outside);
    const outsideChange = await measuredLoad();
    assert.deepEqual(outsideChange.snapshot, first.snapshot);

    const changedPath = "Raw/Nested/001.md";
    const edited = put(changedPath, "y" + noteBody.slice(1));
    events.emit("modify", edited);
    const sameStamp = await measuredLoad();
    assert.notEqual(pending(sameStamp.snapshot).versions[changedPath], pending(first.snapshot).versions[changedPath]);
    assert.deepEqual(pending(sameStamp.snapshot).objects, pending(first.snapshot).objects);
    const second = await measuredLoad();
    assert.deepEqual(second.snapshot, sameStamp.snapshot);
    evidence.maintenance.set(changedPath, { path: changedPath, status: "processed",
      fingerprint: pending(second.snapshot).versions[changedPath], readOnly: true, evidencePaths: [] });
    const evidenceChange = await measuredLoad();
    assert.equal(pending(evidenceChange.snapshot).objects.includes(changedPath), false);
    bindings.roles.assets.readPaths.push("Raw/Nested");
    const settingsChange = await measuredLoad();
    assert.deepEqual([...pending(settingsChange.snapshot).objects].sort(), ["Inbox/RawOverride/dedicated.md", "Inbox/old.md", "Raw/big.md"]);
    if (!baseline) {
      assert.ok(peak > 1 && peak <= 6, "small sources share a bounded number of reads");
      assert.equal(overlappedLarge, false, "large files do not compete with other workbench reads");
      assert.equal(first.metrics.fullFileScans, 0);
      assert.equal(first.metrics.boundRootLookups, 4);
      assert.equal(first.metrics.binaryReads, 0);
      assert.equal(outsideChange.metrics.binaryReads, 0);
      assert.equal(sameStamp.metrics.binaryReads, 1);
      assert.equal(second.metrics.binaryReads, 0);
      assert.equal(evidenceChange.metrics.binaryReads, 0);
      assert.equal(settingsChange.metrics.binaryReads, 0);
    }
    const semanticDigest = createHash("sha256").update(JSON.stringify([first, outsideChange, sameStamp, evidenceChange, settingsChange]
      .map(({ snapshot }) => {
        const signal = snapshot.signals.find(signal => signal.id === 7);
        return [signal.key, signal.description, [...signal.source.objects].sort(), Object.entries(signal.source.versions).sort(),
          Object.entries(signal.dismissalBasis.objects).sort(), snapshot.issues];
      }))).digest("hex");
    console.log(JSON.stringify({ implementation: baseline ?? "working tree", files: entryByPath.size,
      delay, peak, overlappedLarge, coldMs: cold.ms, warmMs: first.ms,
      maintenanceSources: pending(first.snapshot).objects.length, semanticDigest, cold: cold.metrics, repeated: first.metrics,
      unrelatedAttachmentChange: outsideChange.metrics, sameStampEdit: sameStamp.metrics, evidenceChange: evidenceChange.metrics, settingsChange: settingsChange.metrics }));
  } finally {
    service.dispose();
    delete globalThis.syntheticWorkbenchRecords;
    delete globalThis.window;
  }
}
