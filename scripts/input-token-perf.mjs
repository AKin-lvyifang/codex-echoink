import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { setTimeout as pause } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Worker as NodeWorker } from "node:worker_threads";
import { build } from "esbuild";
import { Tiktoken } from "js-tiktoken/lite";
import ranks from "js-tiktoken/ranks/o200k_base";
import { desktopNodeTestAliases } from "./desktop-node-test-host.mjs";
import { usageTokenWorkerPlugin } from "./usage-token-worker.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const { outputFiles, metafile } = await build({
  stdin: { contents: `
    export { shortSocialOutputLimitAsync } from "./src/harness/short-social-turn";
    export { assertGenerationInputBudgetAsync, createGenerationRequest, generationSystemPrompt, generationContextMessage } from "./src/generation/request";
    export { createPiNativeControlledProvider, buildPiNativeProviderContext } from "./src/harness/pi-native/pi-native-controlled-provider";
    export { PiContextLedgerRecorder, calculatePiEffectiveInputBudget } from "./src/harness/pi-native/pi-context-budget";
    export { usageTokenWorkerSource } from "./src/harness/usage/token-worker-source";
    export { disposeUsageTokenWorker } from "./src/harness/usage/token-estimator";
  `, resolveDir: root },
  write: false, bundle: true, metafile: true, platform: "node", format: "cjs", target: "node22",
  loader: { ".md": "text", ".svg": "dataurl" },
  alias: desktopNodeTestAliases, external: ["@earendil-works/pi-ai"],
  plugins: [usageTokenWorkerPlugin, {
    name: "input-ledger-test-session",
    setup(builder) {
      builder.onResolve({ filter: /^@earendil-works\/pi-coding-agent$/ }, () => ({ path: "session", namespace: "input-ledger-fixture" }));
      builder.onLoad({ filter: /.*/, namespace: "input-ledger-fixture" }, () => ({
        contents: `
          export const convertToLlm = values => values;
          export function sessionEntryToContextMessages() { throw new Error("Unexpected SDK fixture entry"); }
          export function formatSkillsForPrompt() { throw new Error("Unexpected fixture skills"); }
        `
      }));
    }
  }]
});
const module = { exports: {} };
const counted = new Map();
let workers = 0;
class WorkerFixture {
  constructor() {
    workers++;
    this.thread = new NodeWorker(`
      const { parentPort } = require("node:worker_threads");
      const self = { postMessage: data => parentPort.postMessage(data) };
      ${module.exports.usageTokenWorkerSource}
      parentPort.on("message", data => self.onmessage({ data }));
    `, { eval: true });
    this.thread.on("message", data => this.onmessage?.({ data }));
    this.thread.on("error", error => this.onerror?.(error));
  }
  postMessage(data) {
    if (data.text) counted.set(data.text, (counted.get(data.text) ?? 0) + 1);
    this.thread.postMessage(data);
  }
  terminate() { void this.thread.terminate(); }
}
const piPaths = Object.values(metafile.outputs).flatMap(output => output.imports)
  .map(item => item.path).filter(path => path.startsWith("@earendil-works/pi-ai"));
const piModules = new Map(await Promise.all([...new Set(piPaths)].map(async path => [path, await import(path)])));
new Function("require", "module", "exports", "window", "Worker", outputFiles[0].text)(
  name => piModules.get(name) ?? require(name), module, module.exports, { setTimeout, clearTimeout }, WorkerFixture
);
const api = module.exports;
const tokenizer = new Tiktoken(ranks);
const tokens = text => tokenizer.encode(text, [], []).length;
const config = { providerId: "fixture", modelRef: "fixture", apiProtocol: "openai-completions", authMode: "api_key" };
const model = { provider: config.providerId, id: config.modelRef, api: config.apiProtocol,
  name: "Fixture", baseUrl: "https://fixture.invalid", maxTokens: 8_000, contextWindow: 100_000, input: ["text"], reasoning: false };
const execution = { conversationId: "note", runId: "run", turnId: "turn", correlationId: "fixture", purpose: "conversation", shortReply: true };
const accepted = { systemPrompt: "用用户的语言简短回应。", messages: [{ role: "user", content: "你好！", timestamp: 1 }] };
const shortReply = { api: model.api, provider: model.provider, model: model.id, content: [{ type: "text", text: "你好。" }], stopReason: "stop", role: "assistant", timestamp: 2 };
let sent;
const provider = api.createPiNativeControlledProvider({
  config: { read: async () => config }, model, currentExecutionContext: () => execution,
  controlledStream: { stream: async input => {
    sent = input;
    return { async *[Symbol.asyncIterator]() { yield { type: "done", reason: "stop", message: shortReply }; } };
  } }
});
try {
  const started = performance.now();
  let last = started, gap = 0;
  const timer = setInterval(() => { const now = performance.now(); gap = Math.max(gap, now - last); last = now; }, 1);
  try {
    const result = await provider.stream(model, accepted, {}).result();
    assert.equal(result.stopReason, "stop");
    assert.deepEqual(sent.context, api.buildPiNativeProviderContext(accepted, true, true));
    assert.deepEqual(sent.context.messages, accepted.messages);
    assert.equal(sent.options.maxTokens, 64);
    await pause(2);
    console.log(JSON.stringify({ coldShortReply: Number((performance.now() - started).toFixed(2)), longestTimerGap: Number(gap.toFixed(2)), workers }));
  } finally { clearInterval(timer); }

  const request = api.createGenerationRequest({
    id: "brief", name: "简报", description: "", instructions: "保留原文引用。", outputKind: "markdown"
  }, ["资料/施工.md"], "Output");
  const userText = "请从所附材料写简报。";
  const sources = [{ path: "资料/施工.md", content: "施工尺寸规格 🔧 2026 東京\n".repeat(1800) }];
  for (const attempt of [{ kind: "initial" }, { kind: "repair", failedOutput: "原回复", validationError: "缺少资料引用" }, { kind: "fallback" }]) {
    const expected = tokens(api.generationSystemPrompt(request, attempt)) + tokens(api.generationContextMessage(request, sources, attempt).content) + tokens(userText) + 1024;
    await api.assertGenerationInputBudgetAsync(request, sources, expected, userText, attempt);
    await assert.rejects(api.assertGenerationInputBudgetAsync(request, sources, expected - 1, userText, attempt), /处理上限/u);
  }
  const cancelled = new AbortController();
  cancelled.abort(new Error("fixture_cancelled"));
  await assert.rejects(api.assertGenerationInputBudgetAsync(request, sources, 100_000, userText, undefined, undefined, cancelled.signal), /fixture_cancelled/u);
  assert.equal(await api.shortSocialOutputLimitAsync(undefined, Array(100).fill(accepted.messages[0])), undefined);

  const logs = [];
  const ledger = new api.PiContextLedgerRecorder({
    conversationId: execution.conversationId, piSessionId: "session", model,
    budget: api.calculatePiEffectiveInputBudget({ contextWindow: model.contextWindow, maxOutputReserve: model.maxTokens }),
    sessionManager: { getSessionId: () => "session", getLeafId: () => null, buildContextEntries: () => [], appendCustomEntry: (_kind, value) => logs.push(value) },
    vaultToolNames: [], mcpToolNames: []
  });
  const inlineText = "长正文完整保留🙂，不缩写。".repeat(4600);
  const inline = { systemPrompt: "正文提案", messages: [{ role: "user", content: inlineText, timestamp: 2 }] };
  const normalized = JSON.stringify({ role: "user", content: inlineText });
  const nativeCount = 1200;
  const inlineCount = tokens(inline.systemPrompt) + tokens(normalized) + nativeCount;
  await assert.rejects(ledger.recordProviderRequestAsync(inline, execution, nativeCount, actual => {
    assert.equal(actual, inlineCount);
    assert.equal(counted.get(normalized), 1, "the guard gets the ledger's one measured long body");
    throw new Error("blocked");
  }), /blocked/u);
  assert.equal(logs.length, 0);
  const recorded = await ledger.recordProviderRequestAsync(inline, execution, nativeCount, actual => assert.equal(actual, inlineCount));
  assert.equal(recorded.requestSequence, 1);
  assert.equal(logs.length, 1);
  assert.equal(workers, 1);
  const cancelledLedger = new AbortController();
  const cancelledAdmission = ledger.recordProviderRequestAsync(inline, execution, nativeCount,
    () => assert.fail("cancelled input cannot reach admission"), cancelledLedger.signal);
  cancelledLedger.abort(new Error("inline_count_cancelled"));
  await assert.rejects(cancelledAdmission, /inline_count_cancelled/u);
  assert.equal(logs.length, 1, "cancelled inputs cannot append a ledger");
  const resumed = await ledger.recordProviderRequestAsync(inline, execution, nativeCount);
  assert.equal(resumed.requestSequence, 2, "the next valid dispatch retains contiguous ledger numbering");
} finally { api.disposeUsageTokenWorker(); }
console.log("Input budgets: PASS (short reply wire context, generation initial/repair/fallback parity, shared inline count, cancellation and denied dispatch ledger)");
