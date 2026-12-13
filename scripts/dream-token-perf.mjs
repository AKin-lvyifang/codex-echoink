import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { setImmediate as tick, setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Worker as NodeWorker } from "node:worker_threads";
import { build } from "esbuild";
import { Tiktoken } from "js-tiktoken/lite";
import ranks from "js-tiktoken/ranks/o200k_base";
import { desktopNodeTestAliases } from "./desktop-node-test-host.mjs";
import { usageTokenWorkerPlugin } from "./usage-token-worker.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const tokenizerPath = fileURLToPath(import.meta.resolve("js-tiktoken/lite"));
const bundle = await build({
  stdin: { contents: `
    export * from "./src/harness/usage/token-estimator";
    export { usageTokenWorkerSource } from "./src/harness/usage/token-worker-source";
    export { DreamEngine } from "./src/harness/memory/dream-engine";
    export { DreamReconciler } from "./src/harness/memory/dream-reconciler";
    export { mergeCorrectionState, emptyDreamCorrectionState } from "./src/harness/memory/dream-correction-core";
    export { defaultDreamState } from "./src/harness/memory/dream-state-core";
    export { defaultDreamExperienceInboxState, appendDreamPublicExperience, markDreamExperiencesReconciled } from "./src/harness/memory/dream-experience-core";
    export { runDreamLedgerScenarios } from "./src/tests/dream-ledger";
  `, resolveDir: root },
  write: false, bundle: true, platform: "node", format: "cjs", target: "node22", alias: desktopNodeTestAliases,
  plugins: [usageTokenWorkerPlugin, {
    name: "observe-synchronous-tokenizer",
    setup(builder) {
      builder.onResolve({ filter: /^js-tiktoken\/lite$/ }, () => ({ namespace: "observed-tokenizer", path: "lite" }));
      builder.onLoad({ filter: /.*/, namespace: "observed-tokenizer" }, () => ({
        resolveDir: root,
        contents: `
          import { Tiktoken as Upstream } from ${JSON.stringify(tokenizerPath)};
          export class Tiktoken extends Upstream {
            constructor(ranks) { onSyncTokenizer(); super(ranks); }
          }
        `
      }));
    }
  }]
});
function load(createWorker) {
  const module = { exports: {} };
  let constructionCount = 0;
  const Worker = createWorker ? class {
    constructor() { return createWorker(module.exports.usageTokenWorkerSource); }
  } : undefined;
  new Function("require", "module", "exports", "window", "Worker", "onSyncTokenizer", bundle.outputFiles[0].text)(
    require, module, module.exports, { setTimeout, clearTimeout }, Worker, () => { constructionCount++; }
  );
  return { api: module.exports, syncConstructions: () => constructionCount };
}

function thread(source) {
  const worker = new NodeWorker(`
    const { parentPort } = require("node:worker_threads");
    const self = { postMessage: data => parentPort.postMessage(data) };
    ${source}
    parentPort.on("message", data => self.onmessage({ data }));
  `, { eval: true });
  const bridge = { postMessage: data => worker.postMessage(data), terminate: () => { void worker.terminate(); } };
  worker.on("message", data => bridge.onmessage?.({ data }));
  worker.on("error", error => bridge.onerror?.(error));
  return bridge;
}

function manualWorker() {
  const sent = [];
  const worker = { postMessage: data => sent.push(data), terminate: () => { worker.stopped = true; } };
  return { sent, worker };
}

const manual = manualWorker();
const shared = load(() => manual.worker);
const cancellation = new AbortController();
const another = new AbortController();
const cancelled = shared.api.countTextTokensAsync("共享文本", cancellation.signal);
const retained = shared.api.countTextTokensAsync("共享文本", another.signal);
assert.equal(manual.sent.filter(message => "text" in message).length, 1, "identical text shares one worker request");
cancellation.abort(new Error("cancelled_waiter"));
await assert.rejects(cancelled, /cancelled_waiter/u);
manual.worker.onmessage({ data: { id: manual.sent.at(-1).id, count: 3 } });
assert.equal(await retained, 3);
assert.equal(shared.syncConstructions(), 0);

const firstWorker = manualWorker();
const replacementWorker = manualWorker();
const recovery = load(() => firstWorker.worker.stopped ? replacementWorker.worker : firstWorker.worker);
const lone = new AbortController();
const cancelledText = "取消后立即重查同一文本";
const cancelledLone = recovery.api.countTextTokensAsync(cancelledText, lone.signal);
lone.abort(new Error("cancelled_lone"));
assert.equal(firstWorker.worker.stopped, true, "the last cancellation immediately frees a blocked worker");
const retried = recovery.api.countTextTokensAsync(cancelledText);
await assert.rejects(cancelledLone, /cancelled_lone/u);
await tick();
const joined = recovery.api.countTextTokensAsync(cancelledText);
assert.equal(replacementWorker.sent.filter(message => "text" in message).length, 1, "finishing the old flight cannot delete its replacement");
replacementWorker.worker.onmessage({ data: { id: replacementWorker.sent.at(-1).id, count: 8 } });
assert.deepEqual(await Promise.all([retried, joined]), [8, 8]);
assert.equal(recovery.syncConstructions(), 0, "a worker cannot create a fallback tokenizer after its last waiter cancels");
recovery.api.disposeUsageTokenWorker();

const different = manualWorker();
const mixed = load(() => different.worker);
const first = mixed.api.countTextTokensAsync("前面的任务还在等待");
const queuedAbort = new AbortController();
const abandoned = mixed.api.countTextTokensAsync("后续任务被取消", queuedAbort.signal);
queuedAbort.abort(new Error("cancelled_queued"));
await assert.rejects(abandoned, /cancelled_queued/u);
assert.equal(different.worker.stopped, undefined, "do not terminate a worker while a different text has a waiter");
different.worker.onmessage({ data: { id: different.sent.find(message => message.text === "前面的任务还在等待").id, count: 6 } });
assert.equal(await first, 6);
assert.equal(different.worker.stopped, true, "once the remaining waiter finishes, discard abandoned queued work");
mixed.api.disposeUsageTokenWorker();

const unload = manualWorker();
const unloaded = load(() => unload.worker);
const pending = unloaded.api.countTextTokensAsync("正在计量时卸载");
unloaded.api.disposeUsageTokenWorker();
await assert.rejects(pending, /token_worker_disposed/u);
await assert.rejects(unloaded.api.countTextTokensAsync("卸载后不能复建"), /token_worker_disposed/u);
assert.throws(() => unloaded.api.countTextTokens("同步计量也不能复建"), /token_worker_disposed/u);
assert.equal(unloaded.syncConstructions(), 0);
assert.equal(unload.worker.stopped, true);
shared.api.disposeUsageTokenWorker();

const source = "pi://fixture/conversation/session/entry?productRun=fixture";
const record = { id: "memory-1", title: "用量一致性", status: "current", pinned: true, content: "在家中保存施工图原件。",
  recallWhen: "讨论施工图原件时", date: "2026-08-03", kind: "fact", source, revision: 1 };
const quoted = { source, text: "施工图原件请在家里保存。エコー 🧭 A1。".repeat(240), position: 1, timestamp: 1,
  pointer: { vaultId: "fixture", conversationId: "conversation", sessionId: "session", entryId: "entry", productRunId: "fixture" } };
const reply = JSON.stringify({ results: [{ id: record.id, source, conclusion: "confirmed" }] });

const empty = load(() => assert.fail("an empty reconciliation must not start a worker"));
let emptyState = empty.api.defaultDreamState();
let pendingInbox = empty.api.defaultDreamExperienceInboxState();
const inspected = [];
let recoverSource = false;
const runEmpty = () => new empty.api.DreamReconciler({
  quotes: { source: () => assert.fail("there are no current memories"), experience: async entry => {
    inspected.push(entry.userText);
    return entry.userText === "waiting" && !recoverSource ? { reason: "source_pending" } : { quote: quoted };
  } },
  repository: { inspect: async () => ({ records: [], revision: 1 }), applyDreamCorrections: async ({ patch, mutations }) => {
    assert.equal(mutations.length, 0);
    emptyState = { ...emptyState, reconciliation: empty.api.mergeCorrectionState(
      emptyState.reconciliation ?? empty.api.emptyDreamCorrectionState(), patch) };
    return { revision: 1, replacementIds: [] };
  } },
  state: { read: async () => emptyState, update: async update => (emptyState = update(emptyState)), invalidate() {} },
  inbox: { read: async () => pendingInbox, commitCorrections: async (fingerprints, at, commit) => {
    const next = empty.api.markDreamExperiencesReconciled(pendingInbox, fingerprints, at);
    await commit(next);
    pendingInbox = next;
  } },
  llm: () => assert.fail("an empty reconciliation must not inspect the Provider"),
  request: () => assert.fail("an empty reconciliation must not send a request"),
  secondaryRecords: () => assert.fail("an empty reconciliation must not build a catalog"),
  runId: "empty-reconciliation", now: () => 3, signal: new AbortController().signal, tokenBudget: 1
}).run();
await runEmpty();
assert.deepEqual(inspected, []);
assert.equal(emptyState.reconciliation.diagnostic.modelCalls, 0, "an empty inbox only records diagnostics");
assert.deepEqual(emptyState.reconciliation.experiences, []);
for (const id of ["verified", "waiting"]) {
  pendingInbox = empty.api.appendDreamPublicExperience(pendingInbox, {
    conversationId: "fixture", productRunId: `run-${id}`, userEntryId: `user-${id}`, assistantEntryId: `assistant-${id}`,
    userText: id, assistantText: "答复", occurredAt: 1,
    taskResult: { terminalState: "completed", successfulToolNames: [], failedToolNames: [] }
  }, 2);
}
await runEmpty();
assert.deepEqual(inspected, ["verified", "waiting"]);
assert.deepEqual(pendingInbox.entries.map(entry => [entry.reconciledAt ?? null, entry.evaluatedAt]), [[3, null], [null, null]]);
assert.deepEqual(emptyState.reconciliation.experiences.map(entry => entry.completed), [true, false]);
recoverSource = true;
await runEmpty();
assert.deepEqual(inspected, ["verified", "waiting", "waiting"], "a completed experience uses its stored result, and a missing source is retried");
assert.deepEqual(pendingInbox.entries.map(entry => [entry.reconciledAt, entry.evaluatedAt]), [[3, null], [3, null]],
  "reconciliation leaves both experiences available for profile evaluation");
assert.equal(empty.syncConstructions(), 0);

function makeDream(api, inputTokenBudget = 128_000) {
  let state = api.defaultDreamState();
  const inbox = api.defaultDreamExperienceInboxState();
  const calls = [];
  const engine = new api.DreamEngine({
    originalQuotes: { source: async () => ({ quote: quoted }) },
    repository: { inspect: async () => ({ records: [record], revision: 1 }), applyDreamCorrections: async () => ({ revision: 1, replacementIds: [] }) },
    profileStore: { read: async () => ({ legacyUserMigration: "done" }) },
    secondaryStore: { loadAll: async () => [] },
    dreamStateStore: { read: async () => state, update: async update => (state = update(state)), invalidate() {} },
    experienceInboxStore: { read: async () => inbox, commitCorrections: async (_consumed, _at, commit) => commit(inbox) },
    llm: () => ({ inputTokenBudget, call: async request => { calls.push(request); return reply; } })
  });
  return { engine, calls, state: () => state };
}

const cancelledWorker = manualWorker();
const cancelledDream = load(() => cancelledWorker.worker);
const cancellationFixture = makeDream(cancelledDream.api);
const interrupted = cancellationFixture.engine.runOnce();
await tick();
assert.ok(cancelledWorker.sent.some(message => "text" in message), "the actual Dream reached async counting");
await cancellationFixture.engine.dispose();
assert.equal((await interrupted).error, "dream_cancelled");
assert.equal(cancellationFixture.calls.length, 0);
cancelledWorker.worker.onerror(new Error("worker_failed"));
await tick();
assert.equal(cancelledDream.syncConstructions(), 0);
cancelledDream.api.disposeUsageTokenWorker();

async function measure(name, instantiate) {
  const fixture = load(instantiate);
  try {
    const dream = makeDream(fixture.api);
    const start = performance.now();
    let last = start, longestGap = 0;
    const timer = setInterval(() => {
      const now = performance.now();
      longestGap = Math.max(longestGap, now - last);
      last = now;
    }, 1);
    try {
      const result = await dream.engine.runOnce();
      const elapsed = performance.now() - start;
      await delay(2);
      assert.equal(result.error, null);
      assert.equal(dream.calls.length, 1);
      const counts = dream.state().reconciliation.calls.at(-1);
      assert.equal(counts.status, "completed");
      console.log(JSON.stringify({ name, elapsed: Number(elapsed.toFixed(2)), longestTimerGap: Number(longestGap.toFixed(2)), syncConstructions: fixture.syncConstructions() }));
      return { counts, request: dream.calls[0], syncConstructions: fixture.syncConstructions() };
    } finally { clearInterval(timer); }
  } finally { fixture.api.disposeUsageTokenWorker(); }
}

const sync = await measure("cold exact fallback", undefined);
const async = await measure("cold worker", thread);
assert.equal(sync.syncConstructions, 1);
assert.equal(async.syncConstructions, 0);
const tokenizer = new Tiktoken(ranks);
const count = value => tokenizer.encode(value, [], []).length;
assert.equal(async.counts.inputTokens, count(async.request.systemPrompt) + count(async.request.userPrompt) + 32);
assert.equal(async.counts.outputTokens, count(reply));
for (const field of ["inputTokens", "outputTokens", "outputReserve", "tokenSource"]) {
  assert.equal(async.counts[field], sync.counts[field]);
}
const low = load(thread);
try {
  const fixture = makeDream(low.api, async.counts.inputTokens + async.counts.outputReserve - 1);
  await fixture.engine.runOnce();
  assert.equal(fixture.calls.length, 0, "moving counting to the worker does not admit a request one token over budget");
  assert.equal(low.syncConstructions(), 0);
  await low.api.runDreamLedgerScenarios();
  assert.equal(low.syncConstructions(), 0, "regular Dream derive and profile passes also use the worker");
} finally { low.api.disposeUsageTokenWorker(); }

console.log("Dream token counting: PASS (exact budget and receipts, existing Dream ledger, shared waiter, cancellation and disposal)");
