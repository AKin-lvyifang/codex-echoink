// Exercise both local prompt construction and the provider-owned catalog
// path with synthetic data. No model, disk-backed repository or cloud call.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { Worker as NodeWorker } from "node:worker_threads";
import { build } from "esbuild";
import { desktopNodeTestAliases } from "./desktop-node-test-host.mjs";
import { usageTokenWorkerPlugin } from "./usage-token-worker.mjs";
import { usePerfBaseline } from "./perf-baseline.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const baseline = process.argv[2]?.match(/^--baseline=([a-f0-9]{7,40})$/u)?.[1];
if (process.argv[2] && !baseline) throw Error("Use --baseline=<commit>.");
const { outputFiles } = await build({
  stdin: { resolveDir: root, contents: `
    export { countTextTokensAsync, disposeUsageTokenWorker } from "./src/harness/usage/token-estimator";
    export { usageTokenWorkerSource } from "./src/harness/usage/token-worker-source";
    export { selectCompleteMemoryDirectory } from "./src/harness/memory/memory-directory-selector";
    export { PersonalMemoryRecallHarness } from "./src/harness/memory/personal-memory-recall-harness";
    export { prepareDreamAssociationBatch } from "./src/harness/memory/dream-association-batch";
  ` },
  bundle: true, write: false, platform: "node", format: "cjs", target: "node22",
  alias: desktopNodeTestAliases, loader: { ".md": "text" },
  plugins: [usageTokenWorkerPlugin, { name: "routing-revision", setup(context) {
    usePerfBaseline(context, baseline, /\/(?:memory-catalog|memory-directory-selector|dream-association-batch|personal-memory-recall-harness)\.ts$/);
  } }]
});

const module = { exports: {} };
let sent = 0, characters = 0;
class WorkerBridge {
  constructor() {
    const worker = new NodeWorker(`
      const { parentPort } = require("node:worker_threads");
      const self = { postMessage: data => parentPort.postMessage(data) };
      ${module.exports.usageTokenWorkerSource}
      parentPort.on("message", data => self.onmessage({ data }));
    `, { eval: true });
    this.worker = worker;
    worker.on("message", data => this.onmessage?.({ data }));
    worker.on("error", error => this.onerror?.(error));
  }
  postMessage(message) {
    if (typeof message.text === "string") { sent++; characters += message.text.length; }
    this.worker.postMessage(message);
  }
  terminate() { void this.worker.terminate(); }
}
new Function("require", "module", "window", "Worker", outputFiles[0].text)(
  createRequire(import.meta.url), module, { setTimeout, clearTimeout }, WorkerBridge
);
const { prepareDreamAssociationBatch, selectCompleteMemoryDirectory, PersonalMemoryRecallHarness, countTextTokensAsync, disposeUsageTokenWorker } = module.exports;
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 20);
const directory = Array.from({ length: 1500 }, (_, i) => ({
  id: "mem_" + digest(i), kind: "fact", title: "第 " + i + " 次项目周会和 EchoInk 的安排",
  recallWhen: "需要回顾第 " + i + " 次约定时", summary: "用于性能测量的合成记忆 <事项> & 记录。",
  activity: i % 21, score: i % 7 ? 0 : 1, date: "2026-10-" + String(1 + i % 28).padStart(2, "0")
}));
const timed = async (scenario, run) => {
  characters = 0; sent = 0;
  const start = performance.now(), details = await run();
  console.log(JSON.stringify({ implementation: baseline ?? "current", scenario,
    ms: Math.round((performance.now() - start) * 10) / 10, sent, characters, ...details }));
};
async function decision(completeCatalog) {
  const ids = [], batches = [];
  const harness = new PersonalMemoryRecallHarness({
    prepareTurnSnapshot: async request => {
      if (request.includeUnmatchedCandidates) request.selectCandidateIds(directory);
      return { user: {}, core: [], injectionKeys: [], scanned: directory.length,
        search: { items: [], total: 0, remaining: 0, exhausted: true } };
    }
  }, {
    completeCatalog, includeNavigation: false,
    decisions: { judgeMemory: async ({ memories }) => {
      batches.push(memories.length);
      ids.push(...memories.map(entry => entry.id));
      return { selected: [], probabilities: Object.fromEntries(memories.map(entry => [entry.id, 0])) };
    } }
  });
  const result = await harness.prepareTurnContext({ vaultId: "fixture", conversationId: "test", piSessionId: "session",
    productRunId: "test-run", memoryMode: "normal", query: "回顾一下项目会议", tokenBudget: 2000, decisionTurnId: "decision" });
  const attempt = result.selectionReceipt.attempts[0];
  assert.equal(ids.length, completeCatalog ? directory.length : 1000);
  assert.deepEqual(attempt.sentIds, ids);
  assert.equal(new Set(ids).size, ids.length);
  return { batches, orderedIds: digest(ids), prefilter: attempt.prefilterReason ?? null };
}
try {
  await countTextTokensAsync("Warm up the shared tokenizer");
  assert(sent > 0);
  await timed("complete", () => decision(true));
  await timed("limited", () => decision(false));
  const records = directory.slice(0, 80).map(entry => ({ ...entry, content: entry.summary.repeat(4) }));
  for (const budget of [128000, 24000]) await timed("association-" + budget, async () => {
    const batch = await prepareDreamAssociationBatch(records, directory.slice(0, 300), {
      rules: "Only use this synthetic directory.", tokenBudget: budget, inputTokenBudget: budget, maxInputChars: 2000
    });
    assert(batch && batch.inputTokens + batch.maxTokens <= budget && batch.maxTokens <= 4000);
    return { selected: batch.records.length, catalog: batch.catalog.entries.length, input: batch.inputTokens,
      reserve: batch.maxTokens, payload: digest([batch.systemPrompt, batch.userPrompt]) };
  });
  await timed("directory-fallback", async () => {
    const requests = [];
    const entries = directory.slice(0, 80).map(row => ({ ...row, summary: row.summary.repeat(7) }));
    const result = await selectCompleteMemoryDirectory({ entries, query: "项目计划", memoryMode: "normal",
      modelInputBudget: 16_000, now: 1789900000000,
      llm: { call: async ({ systemPrompt, userPrompt }) => {
        requests.push(digest([systemPrompt, userPrompt])); return { text: "[]" };
      } }
    });
    assert.equal(result.status, "selected");
    assert.equal(result.stats.included, entries.length);
    return { requests: requests.length, payload: digest(requests), tokens: result.stats.tokens };
  });
} finally { disposeUsageTokenWorker(); }
