import { usePerfBaseline } from "./perf-baseline.mjs";
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { desktopNodeTestAliases } from "./desktop-node-test-host.mjs";

if (!globalThis.gc) throw new Error("Run with node --expose-gc.");
const root = fileURLToPath(new URL("../", import.meta.url));
let baseline;
let count = 2000;
for (const arg of process.argv.slice(2)) {
  if (/^--baseline=[a-f0-9]{40}$/u.test(arg)) baseline = arg.slice(11);
  else if (arg === "--count=2000" || arg === "--count=20000") count = Number(arg.slice(8));
  else throw new Error("Use [--baseline=<40-character Git commit>] [--count=2000|20000].");
}
const source = file => baseline ? execFileSync("git", ["show", baseline + ":" + file], { cwd: root, encoding: "utf8" }) : readFileSync(path.join(root, file), "utf8");
const main = ts.createSourceFile("src/main.ts", source("src/main.ts"), ts.ScriptTarget.Latest, true);
const activityReader = main.statements.filter(ts.isClassDeclaration).flatMap(node => Array.from(node.members))
  .find(member => ts.isMethodDeclaration(member) && member.name?.getText(main) === "readKnowledgeInitialActivities");
if (!activityReader) throw new Error("Could not find readKnowledgeInitialActivities in main.ts.");
const local = ts.createSourceFile("src/plugin/pi-local-data-service.ts", source("src/plugin/pi-local-data-service.ts"), ts.ScriptTarget.Latest, true);
const localCreate = local.statements.filter(ts.isClassDeclaration).flatMap(node => Array.from(node.members))
  .find(member => ts.isMethodDeclaration(member) && member.name?.getText(local) === "create");
const prepareProductRuns = localCreate?.body?.statements.find(statement => /^await productRuns\.(?:initialize|prepare)\((?:prepareLayout)?\);$/u.test(statement.getText(local)));
if (!prepareProductRuns) throw new Error("Could not find the ProductRun initialization step in PiLocalDataService.create.");
const prepareSharedLayout = prepareProductRuns.getText(local).includes("(prepareLayout)") ? `
      const prepareLayout = createPiNativeVaultLayoutPreparation();
      // The catalog already prepared the layout when startup reaches ProductRun.
      await prepareLayout(piNativeVaultFileLayout(temporary, "fixture"));
` : "";

const fixture = `
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FileProductRunStore } from "./src/harness/pi-native/file-product-run-store";
import { createPiNativeVaultLayoutPreparation, piNativeVaultFileLayout, stablePathToken } from "./src/harness/pi-native/file-store-utils";
import { projectMaintenanceInitialActivity } from "./src/knowledge-base/maintenance-activity";

class ActivityReader {
  constructor(local) { this.local = local; }
  async ensurePiLocalData() { return this.local; }
  ${activityReader.getText(main)}
}

module.exports = async function run(metrics, baseline, count) {
  const temporary = await mkdtemp(path.join(tmpdir(), "echoink-product-runs-perf-"));
  try {
    const catalog = { async list() { return [{ conversationId: "conversation-0" }, { conversationId: "conversation-1100" }]; } };
    const metadataCachePath = path.join(temporary, "product-run-index.v1.json");
    const openStore = () => new FileProductRunStore({ storageRootPath: temporary, vaultId: "fixture", catalog, metadataCachePath });
    const seedStore = openStore();
    await mkdir(seedStore.rootPath, { recursive: true });
    function writeRun(index, includeActivity = index === 1100 || index === 1101) {
      const productRunId = "run-" + index, conversationId = "conversation-" + index;
      const toolCallIds = Array.from({ length: 240 }, (_, call) => "synthetic-" + index + "-" + call + "-" + "abcdefghij".repeat(4));
      const run = { productRunId, conversationId, piSessionId: "session-" + index, userEntryId: "user-" + index,
        toolCallIds, memoryMode: "normal", state: "accepted", activeLeafId: null, createdAt: index + 1, updatedAt: index + 1 };
      if (includeActivity) run.maintenanceActivity = { version: 1, sourcePaths: ["Synthetic.md"],
        progress: { version: 1, stage: "scan", status: "running", elapsedMs: {}, waitingReasons: [], updatedAt: 1, failures: [], notified: [] } };
      return writeFile(path.join(seedStore.rootPath, stablePathToken(productRunId) + ".json"), JSON.stringify({ schemaVersion: 1, vaultId: "fixture", run }));
    }
    for (let from = 0; from < count; from += 16) {
      await Promise.all(Array.from({ length: Math.min(16, count - from) }, (_, offset) => writeRun(from + offset)));
    }
    async function measure(expectedActivities, inspect = false) {
      const productRuns = openStore();
      const reader = new ActivityReader({ productRuns, catalog });
      ${prepareSharedLayout}
      const startup = await metrics(async () => { ${prepareProductRuns.getText(local)} });
      const activities = await metrics(async () => {
        assert.deepEqual((await reader.readKnowledgeInitialActivities()).map(activity => activity.id), expectedActivities);
      });
      if (!inspect) return { startup, activities };
      const inspectRun = async () => {
        assert.deepEqual((await productRuns.listReadOnly("conversation-0")).map(run => run.productRunId), ["run-0"]);
      };
      return { startup, activities, inspection: await metrics(inspectRun), repeatInspection: await metrics(inspectRun) };
    }
    async function measureConcurrent() {
      const productRuns = openStore();
      const reader = new ActivityReader({ productRuns, catalog });
      ${prepareSharedLayout}
      ${prepareProductRuns.getText(local)}
      const tasks = () => Array.from({ length: 5 }, (_, i) => productRuns.list("conversation-" + i));
      const scan = await metrics(async () => {
        const [activities, ...groups] = await Promise.all([reader.readKnowledgeInitialActivities(), ...tasks()]);
        assert.deepEqual(activities.map(activity => activity.id), ["run:run-0", "run:run-1100"]);
        for (const [i, runs] of groups.entries()) assert.deepEqual(runs.map(run => run.productRunId), ["run-" + i]);
      });
      return { scan, repeat: await metrics(() => Promise.all(tasks())) };
    }
    const missing = await measure(["run:run-1100"]);
    const indexSizeBytes = await stat(metadataCachePath).then(info => info.size, () => 0);
    const reopened = await measure(["run:run-1100"], true);
    await writeRun(0, true);
    const changed = await measure(["run:run-0", "run:run-1100"]);
    await writeFile(metadataCachePath, "{ invalid disposable index");
    const damaged = await measure(["run:run-0", "run:run-1100"]);
    await rm(metadataCachePath, { force: true });
    const concurrentMissing = await measureConcurrent();
    const concurrentReopened = await measureConcurrent();
    if (!baseline) {
      assert.ok(concurrentMissing.scan.reads <= count + 6, "overlapping startup requests share one cold body inventory");
      assert.ok(concurrentReopened.scan.stats <= count + 6, "overlapping reopened requests share one stamp inventory");
      assert.equal(concurrentReopened.repeat.stats, 5, "warm conversation lists only stat their selected files");
    }
    console.log(JSON.stringify({ implementation: baseline ?? "working tree", runCount: count, indexSizeBytes, missing, reopened, changed, damaged, concurrentMissing, concurrentReopened }));
  } finally { await rm(temporary, { recursive: true, force: true }); }
};
`;

const { outputFiles } = await build({
  stdin: { contents: fixture, resolveDir: root, loader: "ts" }, bundle: true, platform: "node", format: "cjs", write: false,
  plugins: [{ name: "runs-fixture", setup(context) {
    context.onResolve({ filter: /^obsidian$/ }, () => ({ path: desktopNodeTestAliases.obsidian }));
    usePerfBaseline(context, baseline, /file-product-run-store\.ts$/);
  } }]
});
const require = createRequire(import.meta.url);
const fileSystem = require("node:fs/promises");
const readFile = fileSystem.readFile, stat = fileSystem.stat, rename = fileSystem.rename;
let counters;
const isRun = file => typeof file === "string" && path.basename(path.dirname(file)) === "product-runs" && file.endsWith(".json");
const isIndex = file => typeof file === "string" && path.basename(file) === "product-run-index.v1.json";
fileSystem.readFile = async (...args) => {
  const sample = counters;
  if (sample && isIndex(args[0])) {
    const buffer = await readFile(...args);
    sample.indexBytes += Buffer.byteLength(buffer);
    return buffer;
  }
  if (!sample || !isRun(args[0])) return await readFile(...args);
  sample.pending++;
  sample.peakPending = Math.max(sample.peakPending, sample.pending);
  try {
    const buffer = await readFile(...args);
    sample.reads++;
    sample.bytes += Buffer.byteLength(buffer);
    if (sample.reads % 32 === 0) sample.peakHeap = Math.max(sample.peakHeap, process.memoryUsage().heapUsed);
    return buffer;
  } finally {
    sample.pending--;
  }
};
fileSystem.stat = async (...args) => {
  if (counters && isRun(args[0])) counters.stats++;
  return await stat(...args);
};
fileSystem.rename = async (...args) => {
  await rename(...args);
  if (counters && isIndex(args[1])) counters.indexWrites++;
};
const metrics = async operation => {
  globalThis.gc();
  counters = { reads: 0, stats: 0, bytes: 0, indexBytes: 0, indexWrites: 0, pending: 0, peakPending: 0, peakHeap: process.memoryUsage().heapUsed };
  const start = performance.now();
  await operation();
  const durationMs = Math.round(performance.now() - start);
  const { reads, stats, bytes, indexBytes, indexWrites, peakPending, peakHeap } = counters;
  const sampledPeakHeapMiB = Math.round(Math.max(peakHeap, process.memoryUsage().heapUsed) / 2 ** 20);
  counters = undefined;
  globalThis.gc();
  return { reads, stats, bytes, indexBytes, indexWrites, durationMs, peakConcurrentReads: peakPending, sampledPeakHeapMiB, heapAfterGcMiB: Math.round(process.memoryUsage().heapUsed / 2 ** 20) };
};
const module = { exports: {} };
new Function("require", "module", outputFiles[0].text)(require, module);
await module.exports(metrics, baseline, count);
