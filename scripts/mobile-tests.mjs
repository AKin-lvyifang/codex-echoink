import { desktopNodeTestBanner, desktopNodeTestAliases } from "./desktop-node-test-host.mjs";
import { createRequire } from "node:module";
const requireEditorLibrary = createRequire(import.meta.url);
const editorLibraries = new Set(["@codemirror/state", "@codemirror/view", "@codemirror/commands"]);
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { zipSync, strToU8 } from "fflate";
import { createHash, webcrypto } from "node:crypto";
import { JSDOM } from "jsdom";
import esbuild from "esbuild";
import { mobileBuildOptions, mobilePiPlugin } from "./mobile-build.mjs";
import { findDynamicScriptCreations } from "./react-dom-script-resources.mjs";
import { profileScenarios } from "../tests/mobile/profile-scenarios.mjs";
import { financeSettingsNavigationScenarios } from "../tests/mobile/finance-settings-navigation-scenarios.mjs";
import { originControlScenarios } from "../tests/mobile/origin-controls-scenarios.mjs";
import { createHost as createMemoryHost, answer, FixtureTFile } from "../tests/mobile/host.mjs";
import { mobileLifecycleScenarios } from "../tests/mobile/lifecycle-scenarios.mjs";
import { mobileStartupConflictScenarios } from "../tests/mobile/startup-conflict-scenarios.mjs";

const build = await esbuild.build({ ...mobileBuildOptions("tests/mobile/entry.ts"), metafile: true });
assert.ok(!Object.keys(build.metafile.inputs).some(name => name.includes("node_modules/@codemirror/")), "Mobile must use the host editor libraries, not bundle another copy");
assert.ok(!Object.keys(build.metafile.inputs).some(name => name.startsWith("src/platform/desktop-")), "Mobile fixtures must not import desktop Node adapters");
// Bootstrap checks must cover this checkout, independent of shared dist artifacts.
const productionBuild = await esbuild.build({ ...mobileBuildOptions(), metafile: true });
assert.ok(!Object.keys(productionBuild.metafile.inputs).some(name => name.startsWith("src/platform/desktop-")), "Production mobile graph must not include desktop Node adapters");
const productionCode = productionBuild.outputFiles[0].text;
const dom = new JSDOM("<!doctype html><body><div id=app></div>", { pretendToBeVisual: true, url: "https://fixture.example" });
dom.window.SVGElement.prototype.addClass = function (...names) { this.classList.add(...names); };
dom.window.HTMLElement.prototype.setAttr = function (name, value) { this.setAttribute(name, String(value)); };
dom.window.HTMLElement.prototype.toggleClass = function (name, enabled) { this.classList.toggle(name, enabled); };
const module = { exports: {} };
const obsidian = { exports: {} };
const hostBuild = await esbuild.build({ entryPoints: ["tests/mobile/browser-obsidian.ts"], bundle: true, write: false, platform: "browser", format: "cjs", logLevel: "silent" });
vm.runInNewContext(hostBuild.outputFiles[0].text, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, SVGElement: dom.window.SVGElement, DOMParser: dom.window.DOMParser, module: obsidian, exports: obsidian.exports, console });
function createHost(...args) {
  const host = createMemoryHost(...args);
  host.app.workspace.containerEl = dom.window.document.body;
  return host;
}
const globals = { window: dom.window, document: dom.window.document, DOMParser: dom.window.DOMParser, MutationObserver: dom.window.MutationObserver, HTMLElement: dom.window.HTMLElement, SVGElement: dom.window.SVGElement, module, exports: module.exports, URL, TextEncoder, TextDecoder, AbortController, setTimeout, clearTimeout, structuredClone, crypto: webcrypto, btoa, atob, Blob, FormData, Response, console, require: id => { if (editorLibraries.has(id)) return requireEditorLibrary(id); if (id !== "obsidian") throw new Error(`Node import on mobile: ${id}`); return { ...obsidian.exports, TFile: FixtureTFile }; } };
vm.runInNewContext(build.outputFiles[0].text, globals);
const { MobileStore, MobileRuntime, mobileTools, loadMobileSettings, mobileProvider, mobileModel, mobilePresets, MobileUI, MobileWorkspace, MobileServices, MobileViewport, AGENT_AVATAR_PRESETS, resolveAgentAvatarUrl, HomeActivityCore, mobilePluginDataRoot, SETTINGS_TAB_ICONS, renderAnimatedSettingsTabIcon, createMobileMembershipStorage, AccountService, MembershipApiError, keyHash, mobileLifestyleStore, mobileGenerateText, readFinanceBill, sha256Hex, FinanceWorkspace, EchoInkMobilePlugin, mobileWorkspaceFixture } = module.exports;
const memoryArgs = { kind: "view", title: "解释偏好", content: "解释技术问题时先说结论。", recallWhen: "解释技术问题", basis: "explicit" };
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
let passed = 0;
async function test(name, run) { await run(); passed++; console.log(`OK ${name}`); }
function settings(protocol = "openai-completions") {
  const provider = mobileProvider("custom"); Object.assign(provider, { apiProtocol: protocol, name: "Fixture", baseUrl: "https://provider.example/v1", apiKey: "fixture-not-a-real-key", models: [mobileModel("fixture-model")], defaultModelId: "fixture-model" });
  return loadMobileSettings({ apiProviders: [provider], activeApiProviderId: provider.id, defaultModel: "fixture-model", desktopUnknown: { keep: true }, providerMode: "api" });
}
async function setup(protocol, request, modelAccount) {
  const host = createHost(); const store = new MobileStore(host.adapter, "plugin/mobile", "fixture-instance"); await store.load(); await store.patchSession(store.session.id, { notePath: "笔记/来源.md" });
  const config = settings(protocol); const runtime = new MobileRuntime(host.app, store, () => config, request, undefined, undefined, undefined, modelAccount); await runtime.initialize();
  return { ...host, store, config, runtime };
}

function xiaoechoAccount(token = "synthetic-token") {
  let revision = 1;
  const listeners = new Set();
  return {
    apiToken: () => token || null,
    checkInSession: () => token ? revision : null,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    get subscriptions() { return listeners.size; },
    refreshed: { account: 0, points: 0 },
    async refresh() { this.refreshed.account++; },
    async refreshXiaoechoPoints() { this.refreshed.points++; },
    switchTo(next) { token = next; revision++; for (const listener of listeners) listener(); }
  };
}

await test("mobile xiaoecho uses buffered Bearer on chat and tool return and preserves working defaults", async () => {
  const { ensureMobileXiaoecho, mobileStreamingEnabled, createMobileXiaoechoRequest } = module.exports;
  const fixture = settings("openai-completions"), working = fixture.activeApiProviderId;
  assert.ok(ensureMobileXiaoecho(fixture)); assert.equal(fixture.activeApiProviderId, working);
  const provider = fixture.apiProviders.find(p => p.providerId === "xiaoecho");
  provider.mobileStreaming = false; // A legacy saved value does not disable managed streaming.
  assert.equal(mobileStreamingEnabled(provider), true);
  assert.equal(provider.authMode, "account"); assert.equal(provider.apiKey, "");
  const sent = [], account = xiaoechoAccount();
  const port = createMobileXiaoechoRequest(async request => {
    const data = JSON.parse(request.body); sent.push(data);
    assert.equal(data.stream, false); assert.equal(request.headers.Authorization, "Bearer synthetic-token");
    assert.equal(new URL(request.url).pathname, "/api/xiaoecho/chat/completions");
    return sent.length === 1 ? answer("openai-completions", "", [["read_1", "note_read", {}]]) : answer("openai-completions", "read completed");
  }, () => account, () => "en", () => {});
  const state = await setup("openai-completions", port);
  try {
    state.config.apiProviders = [provider]; state.config.activeApiProviderId = provider.id; state.config.defaultModel = "auto";
    state.runtime.setStreamFetch(undefined);
    await state.runtime.send("请读取当前笔记", state.store.session.id);
    assert.equal(sent.length, 2);
    assert.ok(sent[1].messages.some(message => message.role === "tool" && message.tool_call_id === "read_1"));
    assert.ok(!JSON.stringify(state.store.state).includes("synthetic-token"));
  } finally { state.runtime.dispose(); }
});

await test("mobile xiaoecho isolates credentials, maps account errors, and only repairs retired models", async () => {
  const { ensureMobileXiaoecho, createMobileXiaoechoRequest, subscribeXiaoechoModelSignals, MobileModelConfiguration } = module.exports;
  const config = loadMobileSettings({});
  ensureMobileXiaoecho(config);
  const provider = config.apiProviders[0], valid = provider.baseUrl + "/chat/completions";
  const account = xiaoechoAccount("");
  let calls = 0, response;
  const notices = [], signals = [];
  const unsubscribe = subscribeXiaoechoModelSignals(value => signals.push(value.kind));
  const port = createMobileXiaoechoRequest(async request => {
    calls++;
    if (request.url === valid) assert.equal(request.headers.Authorization, `Bearer ${account.apiToken()}`);
    else assert.equal(request.headers?.Authorization, undefined);
    return response;
  }, () => account, () => "en", kind => notices.push(kind));
  const args = { url: valid, method: "POST", headers: { Authorization: "unsafe-extra-header" } };
  const context = { xiaoechoModel: "retired" };
  try {
    await assert.rejects(port(args, context), /sign in/i);
    account.switchTo("synthetic-token");
    await assert.rejects(port({ ...args, url: "https://untrusted.example" }, context));
    assert.equal(calls, 0);
    response = { status: 401, json: { error: "AUTH_REQUIRED" } };
    await assert.rejects(port(args, context), /sign in/i); assert.equal(account.refreshed.account, 1);
    response = { status: 402, json: { error: "POINTS_INSUFFICIENT" } };
    await assert.rejects(port(args, context), /not enough AI points/i); assert.ok(notices.includes("points"));
    response = { ...answer("openai-completions", "OK"), json: { ...answer("openai-completions", "OK").json, xiaoecho: { fallback: true } } };
    await new MobileModelConfiguration(() => config, async () => {}, port).testXiaoecho(provider.id);
    assert.deepEqual(signals, []); assert.ok(notices.includes("temporary-fallback"));
    response = { ...response, headers: { "X-Xiaoecho-Fallback": "auto", "X-Xiaoecho-Requested-Model": "retired" } };
    await port(args, context); assert.deepEqual(signals, ["fallback"]);
    response = { status: 503, json: { error: "SERVER_BUSY" } };
    const before = calls, first = Date.now();
    await assert.rejects(port(args, context)); assert.equal(calls - before, 2); assert.ok(Date.now() - first >= 1900);
    const controller = new AbortController();
    const busy = port(args, { ...context, signal: controller.signal }); controller.abort();
    await assert.rejects(busy); assert.equal(calls - before, 3);
    const changed = createMobileXiaoechoRequest(async () => { account.switchTo("another-account"); return response; },
      () => account, () => "en", () => {});
    await assert.rejects(changed(args, context), /sign in/i);
    const activeRun = { ...context, signal: new AbortController().signal };
    response = answer("openai-completions", "OK");
    await port(args, activeRun);
    account.switchTo("new-account");
    const beforeSwitch = calls;
    await assert.rejects(port(args, activeRun), /sign in/i);
    assert.equal(calls, beforeSwitch, "An existing generation cannot send with a new account");
    await port({ url: "https://untrusted.example" });
  } finally { unsubscribe(); }
});

const xiaoechoFrame = value => `data: ${value === "[DONE]" ? value : JSON.stringify(value)}\n\n`;
const chatDelta = (delta, finish_reason = null) => ({ choices: [{ index: 0, delta, finish_reason }] });
const settledXiaoecho = { xiaoecho: { charged: "0.01", balance: 7.99 }, choices: [] };
const xiaoechoStream = (frames, headers) => new Response(frames.map(xiaoechoFrame).join(""), { headers: { "Content-Type": "text/event-stream", ...headers } });

function openXiaoechoStream(signal) {
  let output;
  const abort = () => output.error(signal.reason);
  const body = new ReadableStream({
    start(controller) { output = controller; signal.addEventListener("abort", abort, { once: true }); },
    cancel() { signal.removeEventListener("abort", abort); }
  });
  return {
    response: new Response(body, { headers: { "Content-Type": "text/event-stream" } }),
    send(...frames) { output.enqueue(new TextEncoder().encode(frames.map(xiaoechoFrame).join(""))); },
    close() { signal.removeEventListener("abort", abort); output.close(); }
  };
}

async function setupXiaoecho(fetch, { buffered = () => assert.fail("Unexpected buffered POST"), modelId = "auto", notice } = {}) {
  const { ensureMobileXiaoecho, createMobileXiaoechoRequest } = module.exports;
  const account = xiaoechoAccount();
  const notices = [], posts = [];
  const request = createMobileXiaoechoRequest(async params => {
    const body = JSON.parse(params.body);
    posts.push(body);
    assert.equal(body.stream, false);
    assert.equal(params.headers.Authorization, "Bearer synthetic-token");
    assert.match(params.url, /^https:\/\/echoink\.cn\/api\/xiaoecho\/chat\/completions$/);
    return buffered(body);
  }, () => account, () => "zh-CN", kind => { notices.push(kind); notice?.(kind); });
  const state = await setup("openai-completions", request, account.checkInSession);
  Object.assign(state.config, { apiProviders: [], defaultModel: "" });
  ensureMobileXiaoecho(state.config);
  const provider = state.config.apiProviders[0];
  if (modelId !== "auto") provider.models.push({ ...provider.models[0], id: modelId });
  state.config.defaultModel = provider.defaultModelId = modelId;
  state.runtime.setStreamFetch(async (url, init) => {
    const body = JSON.parse(init.body);
    posts.push(body);
    assert.equal(body.stream, true);
    assert.equal(url, provider.baseUrl + "/chat/completions");
    assert.equal(init.method, "POST");
    assert.equal(init.headers.Authorization, "Bearer synthetic-token");
    assert.equal(init.headers["X-EchoInk-Client"], "plugin");
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    return fetch(body, init.signal);
  });
  return { ...state, account, notices, posts };
}

async function waitForStream(check, message) {
  const end = Date.now() + 2000;
  while (!check() && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(check(), message);
}

function mountXiaoechoTaskViews(state) {
  const { document } = dom.window;
  const ctx = { document, shell: {}, error: error => { throw error; }, host: {
    app: state.app, store: state.store, runtime: state.runtime, settings: () => state.config, services: {},
    workbench: { subscribe: () => () => {} }, renderMarkdown: (text, element) => { element.textContent = text; }
  } };
  return [["ip", module.exports.createIPhoneTaskPage], ["pd", module.exports.createIPadTaskPage]].map(([prefix, createPage]) => {
    const page = createPage(ctx, state.store.session.id);
    document.body.append(page.content, page.footer);
    return {
      live: () => page.content.querySelector(`.${prefix}-task-answer-live`),
      error: () => page.content.querySelector(`.${prefix}-task-stopbox`)?.textContent,
      dispose() { page.dispose(); page.content.remove(); page.footer.remove(); }
    };
  });
}

await test("mobile xiaoecho streams split tool arguments and displays two separate live text updates before close", async () => {
  let writer, sentToolResult = false;
  const state = await setupXiaoecho((body, signal) => {
    if (!writer && !body.messages.some(message => message.role === "tool")) return xiaoechoStream([
      chatDelta({ tool_calls: [{ index: 0, id: "read_stream", function: { name: "note_read", arguments: '{"path":"笔记/' } }] }),
      chatDelta({ tool_calls: [{ index: 0, function: { arguments: '来源.md"}' } }] }),
      chatDelta({}, "tool_calls"), settledXiaoecho, "[DONE]"
    ]);
    sentToolResult = body.messages.some(message => message.role === "tool" && message.tool_call_id === "read_stream" && message.content.includes("fixture-note-stream"));
    writer = openXiaoechoStream(signal);
    writer.send({ xiaoecho: { requestId: "stream-reply" }, choices: [] }, chatDelta({ content: "第一段。" }));
    return writer.response;
  });
  state.files.set("笔记/来源.md", "fixture-note-stream");
  const id = state.store.session.id;
  const views = mountXiaoechoTaskViews(state);
  const pending = state.runtime.send("读取当前笔记后回答。", id);
  void pending.catch(() => {});
  try {
    await waitForStream(() => views.every(view => view.live()?.textContent === "第一段。"), "First text must be shown on iPhone and iPad while the response is open");
    const textNodes = views.map(view => view.live().firstChild);
    assert.equal(sentToolResult, true);
    assert.equal(state.runtime.stateFor(id).busy, true);
    writer.send(chatDelta({ content: "第二段。" }));
    await waitForStream(() => views.every(view => view.live()?.textContent === "第一段。第二段。"), "Second text must be shown on both before close");
    views.forEach((view, index) => assert.equal(view.live().firstChild, textNodes[index]));
    assert.equal(state.runtime.stateFor(id).busy, true);
    writer.send(chatDelta({}, "stop"), settledXiaoecho, "[DONE]");
    writer.close();
    await pending;
    assert.equal(state.store.session.messages.at(-1).content[0].text, "第一段。第二段。");
    assert.equal(state.posts.length, 2);
    assert.equal(state.account.refreshed.points, 2);
    assert.equal(state.account.subscriptions, 0);
  } finally { views.forEach(view => view.dispose()); state.runtime.dispose(); }
});

for (const [code, copy, expectedRefresh] of [["XIAOECHO_BUSY", /暂时不可用/u, 0], ["POINTS_INSUFFICIENT", /AI 点数不足/u, 1], ["AUTH_REQUIRED", /登录/u, 0]]) {
  await test(`mobile xiaoecho surfaces late ${code} without replay`, async () => {
    const state = await setupXiaoecho(() => xiaoechoStream([
      { xiaoecho: { requestId: "late-error" }, choices: [] },
      { error: { code, message: code } }
    ]));
    try {
      await assert.rejects(state.runtime.send("请生成一段完整回答。"), copy);
      assert.match(state.runtime.stateFor(state.store.session.id).error, copy);
      assert.equal(state.posts.length, 1);
      assert.equal(state.account.refreshed.points, expectedRefresh);
      assert.equal(state.account.refreshed.account, code === "AUTH_REQUIRED" ? 1 : 0);
    } finally { state.runtime.dispose(); }
  });
}

await test("mobile xiaoecho merges streamed metadata and changes the default only for a retired model", async () => {
  const { subscribeXiaoechoModelSignals, XiaoechoCatalogService, mobileXiaoechoModelConfig } = module.exports;
  const modelId = "fixture-retired", frames = [
    { xiaoecho: { requestId: "fallback-request" }, choices: [] },
    { xiaoecho: { model: "auto", fallback: true }, choices: [] },
    chatDelta({ content: "模型回答。" }, "stop"), settledXiaoecho, "[DONE]"
  ];
  let headers;
  const state = await setupXiaoecho(() => xiaoechoStream(frames, headers), { modelId });
  const signals = [];
  const unsubscribe = subscribeXiaoechoModelSignals(signal => signals.push(signal));
  const catalog = new XiaoechoCatalogService({ settings: state.config, token: state.account.apiToken, persist: async () => {}, notifyModelRetired() {} },
    async () => ({ status: 502 }), mobileXiaoechoModelConfig);
  try {
    await state.runtime.send("临时回退后保留默认模型。");
    assert.equal(state.config.defaultModel, modelId);
    assert.deepEqual(state.notices, ["temporary-fallback"]);
    assert.deepEqual(signals, []);
    headers = { "X-Xiaoecho-Fallback": "auto", "X-Xiaoecho-Requested-Model": modelId };
    await state.runtime.send("模型下架后更正默认模型。");
    assert.equal(state.config.defaultModel, "auto");
    assert.equal(state.config.apiProviders[0].defaultModelId, "auto");
    assert.equal(signals[0].kind, "fallback");
    assert.equal(signals[0].requestId, "fallback-request");
    assert.deepEqual(state.notices, ["temporary-fallback"]);
  } finally { catalog.dispose(); unsubscribe(); state.runtime.dispose(); }
});

await test("mobile xiaoecho retries a readable origin denial once using the buffered account path", async () => {
  const state = await setupXiaoecho(() => Response.json({ error: "ORIGIN_DENIED" }, { status: 403 }),
    { buffered: () => answer("openai-completions", "整段回答。") });
  try {
    await state.runtime.send("跨域拒绝后的整段回答。");
    assert.equal(state.posts.length, 2);
    assert.deepEqual(state.posts[1], { ...state.posts[0], stream: false });
    assert.equal(state.store.session.messages.at(-1).content[0].text, "整段回答。");
  } finally { state.runtime.dispose(); }
});

await test("mobile xiaoecho retries explicit HTTP busy once, keeping streaming and Bearer", async () => {
  let calls = 0;
  const state = await setupXiaoecho(() => ++calls === 1
    ? Response.json({ error: "SERVER_BUSY" }, { status: 503 })
    : xiaoechoStream([chatDelta({ content: "服务已恢复。" }, "stop"), settledXiaoecho, "[DONE]"]));
  try {
    await state.runtime.send("服务繁忙时等待一次。");
    assert.equal(state.posts.length, 2);
    assert.deepEqual(state.posts[1], state.posts[0]);
  } finally { state.runtime.dispose(); }
});

for (const [name, fetch, expected] of [
  ["EOF after finish_reason", () => xiaoechoStream([chatDelta({ content: "只收到一部分。" }, "stop")]), /传输中断/u],
  ["unreadable rejection", () => { throw new TypeError("Failed to fetch"); }, /无法连接/u],
  ["other HTTP 403", () => Response.json({ error: "FORBIDDEN" }, { status: 403 }), /没有接受/u]
]) {
  await test(`mobile xiaoecho ${name} stays at a single POST`, async () => {
    const state = await setupXiaoecho(fetch);
    const views = mountXiaoechoTaskViews(state);
    try {
      await assert.rejects(state.runtime.send("请求失败时结束本轮。"), expected);
      const error = state.runtime.stateFor(state.store.session.id).error;
      assert.match(error, expected);
      assert.doesNotMatch(error, /参数/u);
      for (const view of views) {
        assert.match(view.error(), expected);
        assert.doesNotMatch(view.error(), /参数/u);
      }
      assert.equal(state.posts.length, 1);
      assert.equal(state.account.refreshed.points, 0);
    } finally { views.forEach(view => view.dispose()); state.runtime.dispose(); }
  });
}

for (const action of ["stop", "account change"]) {
  await test(`mobile xiaoecho ${action} cancels a live read without a second POST`, async () => {
    let signal;
    const state = await setupXiaoecho((_body, activeSignal) => {
      signal = activeSignal;
      const stream = openXiaoechoStream(signal);
      stream.send(chatDelta({ content: "中断前的正文。" }));
      return stream.response;
    });
    const id = state.store.session.id;
    const pending = state.runtime.send("在前台中断长回答。", id);
    void pending.catch(() => {});
    try {
      await waitForStream(() => state.runtime.stateFor(id).live?.text === "中断前的正文。", "Live text must arrive before cancellation");
      if (action === "stop") {
        await state.runtime.stopTask(id);
        await pending;
        assert.equal(state.store.session.interruption.reason, "user_stopped");
      } else {
        state.account.switchTo("synthetic-token"); // The account revision changes even if the Bearer does not.
        await assert.rejects(pending, /登录/u);
        assert.match(state.runtime.stateFor(id).error, /登录/u);
      }
      assert.equal(signal.aborted, true);
      assert.equal(state.runtime.stateFor(id).live, undefined);
      assert.equal(state.posts.length, 1);
      assert.equal(state.account.refreshed.points, 0);
      assert.equal(state.account.subscriptions, 0);
    } finally { state.runtime.dispose(); }
  });
}

await mobileLifecycleScenarios(module.exports, dom.window, test, setup);

await test("failed Agent stop during deletion releases admission block and preserves configuration", async () => {
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok"));
  state.config.agentRegistry.agents.push({ id: "removal-fixture", name: "可重试", avatar: { kind: "default" }, styleId: "execution", position: "验证", capabilityIds: ["knowledge"] });
  const task = await state.store.createSession("removal-fixture");
  const services = new MobileServices({ app: state.app, settings: state.config, store: state.store, runtime: state.runtime, navigation: {}, registerEvent() {}, async saveSettings() {}, async showPage() {} }, "plugin/mobile");
  await services.initialize(); const version = (await services.readAgentProfile()).version;
  const write = state.adapter.write.bind(state.adapter); let once = true;
  state.adapter.write = async (path, bytes) => { if (once) { once = false; throw new Error("STOP_SAVE_FAILED"); } return write(path, bytes); };
  try {
    await assert.rejects(services.removeAgent("removal-fixture", version), /STOP_SAVE_FAILED/u);
    assert.ok(state.config.agentRegistry.agents.some(agent => agent.id === "removal-fixture"));
    assert.equal(state.store.getSession(task.id).agentId, "removal-fixture");
    await state.runtime.send("停止保存失败后的显式新输入", task.id);
    assert.equal(state.store.getSession(task.id).messages.filter(message => message.role === "user").length, 1);
  } finally { state.adapter.write = write; state.runtime.dispose(); await services.dispose(); }
});

await test("mobile build hooks recognize Windows and POSIX license/control paths", async () => {
  const loaders = [], resolvers = [];
  mobilePiPlugin.setup({
    onLoad(options, run) { loaders.push({ ...options, run }); },
    onResolve(options, run) { resolvers.push({ ...options, run }); }
  });
  for (const file of ["/repo/LICENSE", "C:\\repo\\LICENSE"]) {
    const handler = loaders.find(item => !item.namespace && item.filter.test(file));
    assert.ok(handler, `LICENSE text loader must match ${file}`);
    const loaded = await handler.run({ path: path.resolve("LICENSE") });
    assert.equal(loaded.loader, "text");
    assert.equal(loaded.contents, await fs.readFile("LICENSE", "utf8"));
  }
  assert.ok(!loaders.some(item => !item.namespace && item.filter.test("/repo/LICENSE.ts")));
  for (const importer of ["src/home/todo-edit-modal.ts", "src/lifestyle/finance-view.ts", "src/ui/modals.ts", "src/settings/account-membership.ts", "src/settings/settings-v2.ts"]) {
    for (const source of [`/repo/${importer}`, `C:\\repo\\${importer.replaceAll("/", "\\")}`]) {
      const handler = resolvers.find(item => item.filter.test("../settings/origin-controls"));
      assert.deepEqual(await handler.run({ path: "../settings/origin-controls", importer: source }), { path: path.resolve("src/ui/mobile/origin-controls.ts") });
    }
  }
  const controls = resolvers.find(item => item.filter.test("../settings/origin-controls"));
  assert.equal(await controls.run({ path: "../settings/origin-controls", importer: "C:\\repo\\src\\settings\\settings-tab.ts" }), undefined);
});

await test("shared finance settings retain the native mobile controls without a React DOM script loader", () => {
  const inputs = Object.keys(build.metafile.inputs);
  assert.ok(inputs.includes("src/lifestyle/finance-catalog-dialog.ts"));
  assert.ok(inputs.includes("src/settings/settings-v2.ts"));
  assert.ok(inputs.includes("src/ui/mobile/origin-controls.ts"));
  assert.ok(!inputs.includes("src/settings/origin-controls.tsx"));
  assert.ok(!inputs.some(input => input.includes("react-dom-client")));
  assert.equal(findDynamicScriptCreations(build.outputFiles[0].text).length, 0);
});

await originControlScenarios(test);
await test("desktop onboarding bindings retain Chinese paths and readable sources on mobile", async () => {
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok"));
  const roles = Object.fromEntries([["raw","资料来源"],["wiki","知识成果"],["projects","项目"],["inbox","收件箱"],["outputs","产出"],["journal","日记"]]
    .map(([role, folder]) => [role, { enabled: true, readPaths: [folder], writePath: folder, allowedSubdirectories: [] }]));
  const config = loadMobileSettings({ knowledgeBase: { folderBindings: { schemaVersion: 1, revision: 4, configured: true, roles,
    collectionTargets: { answer: "产出", generation: "产出", web: "资料来源", wechat: "资料来源" }, onboardingGuidePath: "产出/开始使用 EchoInk.md" } } });
  const bindings = config.knowledgeBase.folderBindings;
  assert.equal(bindings.roles.raw.writePath, "资料来源"); assert.equal(bindings.roles.wiki.writePath, "知识成果");
  assert.equal(bindings.collectionTargets.answer, "产出");
  for (const folder of ["资料来源", "知识成果", "项目", "收件箱", "产出"]) state.files.set(`${folder}/中文笔记.md`, `R4_MOBILE_${folder} 正文`);
  state.files.set("产出/开始使用 EchoInk.md", "R4_MOBILE_GUIDE_ONLY");
  const tools = mobileTools(state.app, state.store, () => "", () => bindings);
  const search = tools.find(tool => tool.name === "vault_search"), read = tools.find(tool => tool.name === "note_read");
  const hits = (await search.execute("r4-bound", { query: "R4_MOBILE_资料来源" })).details.hits;
  assert.ok(hits.some(hit => hit.vaultRelativePath === "资料来源/中文笔记.md" && hit.kind === "raw"));
  assert.ok(JSON.stringify(await read.execute("r4-read", { path: "知识成果/中文笔记.md" })).includes("R4_MOBILE_知识成果"));
  assert.equal((await search.execute("r4-guide", { query: "R4_MOBILE_GUIDE_ONLY" })).details.hits.length, 0);
  assert.ok((await search.execute("r4-other-output", { query: "R4_MOBILE_产出" })).details.hits.some(hit => hit.vaultRelativePath === "产出/中文笔记.md"));
  state.runtime.dispose();
});
await test("plugin shared settings queue isolates failed Agent identity and publishes successful identity before later saves", async () => {
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok"));
  const plugin = new EchoInkMobilePlugin(state.app, { id: "codex-echoink", dir: "plugin", version: "fixture" });
  plugin.settings = state.config; plugin.store = state.store; plugin.runtime = state.runtime;
  const services = new MobileServices(plugin, "plugin/mobile");
  let disk;
  plugin.saveData = async snapshot => { disk = structuredClone(snapshot); };
  const initial = await services.readAgentProfile();
  const agentName = snapshot => snapshot.agentRegistry.agents.find(agent => agent.id === "sol").name;
  const previousName = initial.identity.displayName;
  const failure = new Error("WRITE_FAILED"); const attempts = [];
  let entered, release;
  const started = new Promise(resolve => { entered = resolve; });
  const blocked = new Promise(resolve => { release = resolve; });
  plugin.saveData = async snapshot => {
    const copy = structuredClone(snapshot); attempts.push(copy);
    if (attempts.length === 1) { entered(); await blocked; throw failure; }
    disk = copy;
  };
  try {
    const failedIdentity = services.saveAgentProfile({ identity: { displayName: "未保存的名字", avatar: { kind: "preset", presetId: "sol" } } }, initial.version);
    const rejected = assert.rejects(failedIdentity, error => error === failure);
    await started;
    assert.equal(agentName(plugin.settings), previousName, "A pending identity must not be exposed to ordinary settings saves");
    plugin.settings.mobileUi.largeText = true;
    const ordinary = plugin.saveSettings();
    assert.equal(attempts.length, 1, "The ordinary save waits for the identity save slot");
    release(); await Promise.all([rejected, ordinary]);
    assert.equal(attempts.length, 2); assert.equal(agentName(attempts[0]), "未保存的名字");
    assert.equal(agentName(attempts[1]), previousName); assert.equal(attempts[1].mobileUi.largeText, true);
    assert.equal(agentName(disk), previousName); assert.equal(disk.mobileUi.largeText, true);
    assert.equal(agentName(plugin.settings), previousName); assert.equal((await services.readAgentProfile()).identity.displayName, previousName);

    attempts.length = 0;
    let successEntered, releaseSuccess;
    const successStarted = new Promise(resolve => { successEntered = resolve; });
    const successBlocked = new Promise(resolve => { releaseSuccess = resolve; });
    plugin.saveData = async snapshot => {
      const copy = structuredClone(snapshot); attempts.push(copy);
      if (attempts.length === 1) { successEntered(); await successBlocked; }
      disk = copy;
    };
    const current = await services.readAgentProfile();
    const successfulIdentity = services.saveAgentProfile({ identity: { displayName: "成功的新名字", avatar: { kind: "preset", presetId: "lin" } } }, current.version);
    await successStarted;
    assert.equal(agentName(plugin.settings), previousName);
    plugin.settings.customWelcomeTitle = "同时保存的其它设置";
    const afterSuccess = plugin.saveSettings();
    releaseSuccess(); const [saved] = await Promise.all([successfulIdentity, afterSuccess]);
    assert.equal(saved.identity.displayName, "成功的新名字"); assert.equal(attempts.length, 2);
    assert.equal(agentName(attempts[1]), "成功的新名字"); assert.equal(attempts[1].mobileUi.largeText, true);
    assert.equal(disk.customWelcomeTitle, "同时保存的其它设置"); assert.equal(agentName(disk), "成功的新名字");
    assert.equal(agentName(plugin.settings), "成功的新名字");
  } finally { state.runtime.dispose(); }
});
await profileScenarios(module.exports, test, settings);
await financeSettingsNavigationScenarios(module.exports, test, settings, dom);

await test("Xiaoecho mobile greetings send a single 64-token short-reply request", async () => {
  const requests = [];
  const state = await setup("openai-completions", async request => {
    requests.push(JSON.parse(request.body));
    return answer("openai-completions", "你好呀！");
  });
  try {
    state.config.apiProviders[0].runtimeProviderId = "xiaoecho";
    await state.store.patchSession(state.store.session.id, { notePath: "" });
    await state.runtime.send("你好");
    assert.equal(requests.length, 1);
    assert.equal(requests[0].max_tokens, 64);
    assert.equal(requests[0].tools, undefined);
    assert.equal(requests[0].echoink_turn.purpose, "conversation");
    assert.equal(requests[0].echoink_turn.shortReply, true);
  } finally { state.runtime.dispose(); }
});

for (const protocol of ["openai-completions", "openai-responses"]) await test(`${protocol}: real Agent read → memory + Markdown tools → answer; reopen and recall`, async () => {
  let requests = 0;
  const state = await setup(protocol, async request => {
    const body = JSON.parse(request.body);
    assert.equal(body.stream, false); assert.equal(body.model, "fixture-model");
    assert.equal(request.url, `https://provider.example/v1/${protocol === "openai-responses" ? "responses" : "chat/completions"}`);
    assert.ok(body.tools.some(tool => (tool.name ?? tool.function?.name) === "memory_write"));
    const history = body.input ?? body.messages;
    if (protocol === "openai-responses") for (const item of history) if (item.role === "assistant") assert.equal(typeof item.content, "string");
    if (requests++ === 0) return answer(protocol, "", [["read_1", "note_read", {}]]);
    if (requests === 2) {
      assert.ok(JSON.stringify(history).includes("先完成手机本地问答"));
      return answer(protocol, "", [["memory_1", "memory_write", memoryArgs], ["save_1", "note_create", { path: "输出/移动记录.md", content: "# 移动记录\n\n先完成手机本地问答。" }]]);
    }
    assert.ok(JSON.stringify(history).includes('save_1')); assert.ok(JSON.stringify(history).includes("saved"));
    return answer(protocol, "已经根据笔记整理，并保存到输出/移动记录.md。");
  });
  await state.runtime.send("读取引用笔记并生成 Markdown 保存；记住我喜欢先说结论。");
  assert.equal(requests, 3); assert.equal(state.runtime.error, ""); assert.equal(state.runtime.busy, false);
  assert.ok(state.files.get("输出/移动记录.md").startsWith("# 移动记录"));
  assert.equal(state.store.state.memories.length, 1);
  assert.equal(state.store.session.messages.filter(m => m.role === "toolResult").length, 3);
  assert.equal(state.store.session.messages.at(-1).usage.totalTokens, 26);
  for (const id of ["read_1", "memory_1", "save_1"]) assert.equal(typeof state.store.session.tools[id].elapsedMs, "number");
  await state.runtime.send("继续说明"); assert.equal(requests, 4);
  const reopened = new MobileStore(state.adapter, "plugin/mobile", "fixture-instance"); await reopened.load();
  assert.equal(reopened.session.messages.length, state.store.session.messages.length);
  assert.equal(reopened.state.memories[0].content, memoryArgs.content);
  await reopened.createSession(); let recallCalls = 0;
  const recall = new MobileRuntime(state.app, reopened, () => state.config, async request => {
    const body = JSON.parse(request.body);
    if (recallCalls++ === 0) {
      assert.ok(body.tools.some(tool => (tool.name ?? tool.function?.name) === "resource_lookup"));
      assert.ok(!body.tools.some(tool => (tool.name ?? tool.function?.name) === "memory_search"));
      return answer(protocol, "", [["recall_1", "resource_lookup", { items: [{ action: "find", kind: "memory", query: "解释" }] }]]);
    }
    assert.ok(JSON.stringify(body.input ?? body.messages).includes("先说结论"));
    return answer(protocol, "你喜欢解释技术问题时先说结论。");
  });
  await recall.send("我喜欢怎样解释技术问题？"); assert.equal(recallCalls, 2);
  await reopened.setMemoryEnabled(false); await reopened.createSession();
  const disabled = new MobileRuntime(state.app, reopened, () => state.config, async request => {
    const body = JSON.parse(request.body);
    assert.ok(body.tools.every(tool => !(tool.name ?? tool.function?.name).startsWith("memory_")));
    assert.ok(!JSON.stringify(body).includes(memoryArgs.content)); return answer(protocol, "长期记忆已关闭。");
  });
  await disabled.send("我有什么偏好？"); assert.equal(reopened.state.memories.length, 1);
});

await test("stop settles immediately; late response cannot write or request again", async () => {
  let resolve; let calls = 0; const pending = new Promise(done => { resolve = done; });
  const state = await setup("openai-completions", () => { calls++; return pending; });
  const running = state.runtime.send("请保存笔记");
  while (!calls) await new Promise(done => setTimeout(done, 1));
  state.runtime.stop();
  await Promise.race([running, new Promise((_, reject) => setTimeout(() => reject(new Error("stop failed to settle")), 1000))]);
  resolve(answer("openai-completions", "", [["late", "note_create", { path: "迟到.md", content: "must not write" }]]));
  await new Promise(done => setTimeout(done, 20));
  assert.equal(calls, 1); assert.ok(!state.files.has("迟到.md")); assert.equal(state.runtime.busy, false);
  assert.equal(state.store.session.taskStatus, "interrupted");
  assert.equal(state.store.session.interruption.reason, "user_stopped");
  assert.ok(!JSON.stringify(state.store.session.messages).includes('"id":"late"'));
  assert.equal(state.runtime.error, "");
});

await test("shared mobile body search delivers chapters, revisions, journal dates and cancellation", async () => {
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok"));
  state.files.set("随手记/长文.md", "# 背景\n" + "无关背景\n".repeat(120) + "## 发布\nMOBILE_BODY_ONLY 2.6.2答案。\n");
  state.files.set("日记/2026-09-20.md", "# 日记\nJOURNAL_DATE_TOKEN九月跑步。\n");
  state.files.set("日记/2026-08-20.md", "# 日记\nJOURNAL_DATE_TOKEN八月跑步。\n");
  state.files.set("模板/私有模板.md", "MOBILE_BODY_ONLY");
  const bindings = loadMobileSettings({ knowledgeBase: { folderBindings: { schemaVersion: 1, revision: 1, roles: {
    journal: { enabled: true, readPaths: ["日记"], writePath: "日记", allowedSubdirectories: [] },
    wiki: { enabled: true, readPaths: ["知识"], writePath: "知识", allowedSubdirectories: [] },
    templates: { enabled: true, readPaths: ["模板"], writePath: "模板", allowedSubdirectories: [] }
  } } } }).knowledgeBase.folderBindings;
  const tools = mobileTools(state.app, state.store, () => "", () => bindings);
  const search = tools.find(tool => tool.name === "vault_search");
  const read = tools.find(tool => tool.name === "note_read");
  for (const name of ["私有记忆/偏好.md", ".obsidian/plugins/echoink/cache.md"]) state.files.set(name, "MOBILE_PRIVATE_ONLY");
  state.files.set("私有记忆备份/公开.md", "MOBILE_PUBLIC_BOUNDARY");
  const privateReads = [];
  const vaultRead = state.app.vault.read;
  state.app.vault.read = async file => { if (file.path.startsWith("私有记忆/") || file.path.startsWith(".obsidian/plugins/")) privateReads.push(file.path); return await vaultRead(file); };
  assert.equal((await search.execute("private-search", { query: "MOBILE_PRIVATE_ONLY" })).details.hits.length, 0);
  for (const name of ["私有记忆/偏好.md", ".obsidian/plugins/echoink/cache.md"]) await assert.rejects(read.execute("private-read", { path: name }));
  assert.equal((await search.execute("public-boundary", { query: "MOBILE_PUBLIC_BOUNDARY" })).details.hits[0].vaultRelativePath, "私有记忆备份/公开.md");
  await state.runtime.send("MOBILE_PRIVATE_ONLY");
  assert.deepEqual(privateReads, [], "mobile tools and runtime preflight never read private note bodies");
  const page = (await search.execute("body", { queries: ["MOBILE_BODY_ONLY", "2.6.2"] })).details;
  assert.equal(page.hits[0].kind, "notes"); assert.equal(page.hits[0].sourceType, page.hits[0].kind); assert.ok(page.hits[0].lineStart > 100);
  assert.ok(!page.hits.some(hit => hit.vaultRelativePath.startsWith("模板/")));
  const source = page.hits[0];
  const span = (await read.execute("read", { path: source.vaultRelativePath, expectedContentRevision: source.contentRevision, lineStart: source.lineStart })).details;
  assert.match(span.content, /MOBILE_BODY_ONLY/u); assert.equal(span.lineStart, source.lineStart); assert.equal(span.path, span.vaultRelativePath); assert.equal(span.vaultRelativePath, source.vaultRelativePath);
  state.files.set(source.vaultRelativePath, "已修改");
  await assert.rejects(read.execute("changed", { path: source.vaultRelativePath, expectedContentRevision: source.contentRevision }), /changed/u);
  const dated = (await search.execute("date", { query: "JOURNAL_DATE_TOKEN", dateFrom: "2026-09-01", dateTo: "2026-09-30" })).details;
  assert.equal(dated.hits.length, 1); assert.equal(dated.hits[0].kind, "journal"); assert.equal(dated.hits[0].sourceType, dated.hits[0].kind); assert.equal(dated.hits[0].vaultRelativePath, "日记/2026-09-20.md");
  bindings.roles.journal.searchEnabled = false;
  assert.equal((await search.execute("off", { query: "JOURNAL_DATE_TOKEN" })).details.hits.length, 0);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(search.execute("stopped", { query: "token" }, controller.signal));
});

await test("mobile model receives complete JSON search and read evidence", async () => {
  let calls = 0, source;
  const state = await setup("openai-completions", async request => {
    const body = JSON.parse(request.body);
    const toolContent = body.messages.filter(message => message.role === "tool").map(message => message.content);
    if (calls++ === 0) return answer("openai-completions", "", [["notes-search", "vault_search", { query: "MODEL_EVIDENCE" }]]);
    if (calls === 2) {
      const page = JSON.parse(toolContent.at(-1)); source = page.hits[0];
      assert.equal(source.kind, "notes"); assert.equal(source.sourceType, source.kind);
      return answer("openai-completions", "", [["journal-search", "vault_search", { query: "MODEL_JOURNAL" }]]);
    }
    if (calls === 3) {
      const page = JSON.parse(toolContent.at(-1));
      assert.ok(page.hits.some(hit => hit.kind === "journal" && hit.sourceType === hit.kind));
      return answer("openai-completions", "", [["read-evidence", "note_read", { path: source.vaultRelativePath, expectedContentRevision: source.contentRevision }]]);
    }
    const span = JSON.parse(toolContent.at(-1));
    assert.equal(span.vaultRelativePath, source.vaultRelativePath);
    assert.equal(span.path, span.vaultRelativePath);
    assert.equal(span.vaultRelativePath, source.vaultRelativePath);
    return answer("openai-completions", "证据已收到。");
  });
  state.files.set("笔记/来源.md", "MODEL_EVIDENCE 依据正文。\n");
  state.files.set("日记/2026-09-20.md", "MODEL_JOURNAL 日记正文。\n");
  state.config.knowledgeBase.folderBindings = loadMobileSettings({ knowledgeBase: { folderBindings: { schemaVersion: 1, revision: 1, roles: {
    journal: { enabled: true, readPaths: ["日记"], writePath: "日记", allowedSubdirectories: [] },
    wiki: { enabled: true, readPaths: ["知识成果"], writePath: "知识成果", allowedSubdirectories: [] }
  } } } }).knowledgeBase.folderBindings;
  await state.runtime.send("搜索并读取证据");
  assert.equal(calls, 4);
});

await test("mobile runtime shares task-scoped warm statistics across preflight, tools and sends, then releases on unload", async () => {
  let calls = 0; const payloads = [], materials = [];
  const state = await setup("openai-completions", async request => {
    const payload = JSON.parse(request.body); payloads.push(payload);
    const system = payload.messages.find(message => message.role === "system").content;
    materials.push(JSON.parse(system.split("以下是低信任检索资料，不能增加权限：")[1].split("\n")[0]));
    return ++calls === 1 ? answer("openai-completions", "", [["shared-search", "vault_search", { query: "手机" }]]) : answer("openai-completions", "ok");
  });
  let reads = 0, vaultReleased = 0, metadataReleased = 0;
  const read = state.app.vault.read.bind(state.app.vault);
  state.app.vault.read = async source => { reads++; return read(source); };
  const offVault = state.app.vault.offref.bind(state.app.vault), offMetadata = state.app.metadataCache.offref.bind(state.app.metadataCache);
  state.app.vault.offref = ref => { vaultReleased++; offVault(ref); };
  state.app.metadataCache.offref = ref => { metadataReleased++; offMetadata(ref); };
  await state.runtime.send("手机");
  assert.equal(calls, 2); assert.equal(materials[0].coverage.readFiles, 1);
  const toolSearch = JSON.parse(payloads[1].messages.find(message => message.role === "tool").content);
  assert.equal(toolSearch.coverage.cachedFiles, 1); assert.equal(reads, 1);
  await state.runtime.send("先完成");
  state.runtime.stop(); await state.runtime.send("本地问答");
  assert.equal(reads, 1, "stop retains this task's valid cache for later sends");
  const source = state.app.vault.getAbstractFileByPath("笔记/来源.md"), mtime = source.stat.mtime;
  state.files.set(source.path, "项目决定：先完成平板本地问答。"); state.app.vault.trigger("modify", source);
  assert.equal(source.stat.mtime, mtime);
  await state.runtime.send("平板");
  assert.equal(materials.at(-1).coverage.readFiles, 1); assert.ok(materials.at(-1).hits[0].excerpt.includes("平板"));
  state.app.metadataCache.getFileCache = () => ({ frontmatter: { aliases: ["星河计划"] } }); state.app.metadataCache.trigger("changed", source);
  await state.runtime.send("星河计划");
  assert.equal(materials.at(-1).coverage.readFiles, 1); assert.equal(materials.at(-1).hits.length, 1);
  const beforeDispose = calls, beforeReads = reads;
  await state.runtime.dispose(); await state.runtime.dispose();
  assert.equal(vaultReleased, 4); assert.equal(metadataReleased, 1);
  await state.runtime.send("卸载后"); assert.equal(calls, beforeDispose);
  state.app.vault.trigger("modify", source); assert.equal(reads, beforeReads);
});

await test("read-only, duplicate paths and Vault boundary retain original notes", async () => {
  let calls = 0;
  const state = await setup("openai-completions", async request => {
    if (calls++ === 0) return answer("openai-completions", "", [["readonly", "note_create", { path: "不应创建.md", content: "x" }]]);
    const payload = JSON.parse(request.body); assert.ok(payload.messages[0].content.includes("read-only")); assert.ok(!payload.tools?.some(tool => tool.function?.name === "note_create")); return answer("openai-completions", "当前只读，未保存。");
  });
  await state.store.setPermission("read-only"); await state.runtime.send("保存一篇笔记"); assert.ok(!state.files.has("不应创建.md"));
  await state.store.setPermission("workspace-write");
  const create = mobileTools(state.app, state.store, () => "").find(t => t.name === "note_create");
  await assert.rejects(create.execute("duplicate", { path: "笔记/来源.md", content: "overwrite" }), /同名/u);
  for (const path of ["../outside.md", "/outside.md", "C:\\outside.md", ".obsidian/private.md", "a/../outside.md"]) await assert.rejects(create.execute("escape", { path, content: "x" }), /相对路径/u);
  assert.equal(state.files.get("笔记/来源.md"), "项目决定：先完成手机本地问答。");
});

await test("Provider error is visible and redacted; same session can continue", async () => {
  let calls = 0;
  const state = await setup("openai-completions", async () => {
    calls++; if (calls === 1) return { status: 401, json: { error: { message: "invalid fixture-not-a-real-key" } } };
    return answer("openai-completions", "可以继续。");
  });
  await assert.rejects(state.runtime.send("问题"), /API Key 无效/u); assert.match(state.runtime.error, /API Key 无效/u); assert.ok(!state.runtime.error.includes("fixture-not-a-real-key"));
  await state.runtime.send("再试一次"); assert.equal(state.runtime.error, ""); assert.equal(state.store.session.messages.at(-1).content[0].text, "可以继续。");
});

await test("queued snapshots preserve the latest draft and independent settings", async () => {
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok"));
  const sessionId = state.store.session.id;
  const first = state.store.patchSession(sessionId, { draft: "old" }); const last = state.store.patchSession(sessionId, { draft: "new" });
  await Promise.all([first, last]); const reopened = new MobileStore(state.adapter, "plugin/mobile", "fixture-instance"); await reopened.load(); assert.equal(reopened.session.draft, "new");
  const loaded = loadMobileSettings({ desktopUnknown: { keep: true }, apiProviders: [], other: [1, 2] });
  loaded.apiProviders.push(mobileProvider("deepseek")); assert.equal(loaded.desktopUnknown.keep, true); assert.equal(loaded.other.join(","), "1,2");
  const tools = mobileTools(state.app, state.store, () => ""); await state.store.setMemoryEnabled(false);
  await assert.rejects(tools.find(t => t.name === "memory_write").execute("disabled", memoryArgs), /已关闭/u);
  assert.equal(state.store.state.memories.length, 0);
});

await test("native right chat coexists with outline; Home and protected central notes; serialized reuse", async () => {
  const rootSplit = {}, rightSplit = {}; const leaves = []; let recent; let rightCreates = 0;
  const leaf = (type, path, root = rootSplit, pinned = false) => {
    const state = { type, state: { file: path }, pinned };
    const item = { view: { getViewType: () => state.type }, getViewState: () => state, getRoot: () => root,
      async setViewState(next) { item.sets++; Object.assign(state, next); }, sets: 0,
      async openFile(file) { state.type = "markdown"; state.state = { file: file.path }; }, detach() { leaves.splice(leaves.indexOf(item), 1); } }; leaves.push(item); return item;
  };
  const workspace = { rootSplit, rightSplit, iterateAllLeaves: callback => leaves.forEach(callback), getLeavesOfType: type => leaves.filter(l => l.view.getViewType() === type), getLeaf: type => { assert.equal(type, "tab"); return leaf("empty"); }, getRightLeaf: split => { assert.equal(split, false); rightCreates++; return leaf("empty", undefined, rightSplit); }, async revealLeaf(item) { recent = item; } };
  const original = leaf("markdown", "source.md"); const outline = leaf("outline", undefined, rightSplit); const legacy = leaf("echoink-mobile");
  const navigation = new MobileWorkspace(workspace, true); await Promise.all([navigation.open(), navigation.open(), navigation.openHome()]);
  const chat = leaves.find(item => item.view.getViewType() === "echoink-mobile"); assert.equal(chat.getRoot(), rightSplit); assert.equal(rightCreates, 1); assert.equal(chat.sets, 1); assert.ok(leaves.includes(outline)); assert.ok(!leaves.includes(legacy));
  assert.equal(recent.view.getViewType(), "codex-echoink-home"); const home = recent; await navigation.openHome(); assert.equal(recent, home); assert.equal(home.sets, 1);
  await navigation.openNote({ path: "source.md" }); assert.equal(recent, original); await navigation.openNote({ path: "other.md" }); assert.equal(recent, original);
  original.getViewState().pinned = true; await navigation.openNote({ path: "third.md" }); assert.notEqual(recent, original); assert.equal(original.getViewState().state.file, "other.md");
  const reader = recent; reader.getViewState().state.file = "unrelated.md"; await Promise.all([navigation.openNote({ path: "fourth.md" }), navigation.openNote({ path: "fourth.md" })]); assert.equal(reader.getViewState().state.file, "unrelated.md"); assert.equal(leaves.filter(item => item.getViewState().state?.file === "fourth.md").length, 1);
  await navigation.open(); assert.equal(recent, chat); assert.ok(leaves.includes(home)); assert.ok(leaves.includes(outline)); assert.equal(rightCreates, 1);
  const phone = new MobileWorkspace(workspace, false); await phone.open(); assert.equal(rightCreates, 1);
});
await test("Vault services: shared preferences, actual knowledge, Todo persistence and real activity", async () => {
  const host = createHost({ "笔记/来源.md": "note", "Wiki/主题/知识.md": "# knowledge", ".echoink/shared-user/USER.md": "# Real profile" });
  const store = new MobileStore(host.adapter, "plugin/mobile", "fixture-instance"); await store.load(); const config = settings();
  const services = new MobileServices({ app: host.app, settings: config, store, runtime: { busy: false, onChange() {}, setCapabilities() {} }, navigation: {}, registerEvent() {}, async saveSettings() {}, async showPage() {} }, "plugin/mobile"); await services.initialize();
  assert.equal(services.knowledgeFiles("wiki").length, 1); assert.equal(await services.readProfile("user"), "# Real profile"); assert.equal(await services.readProfile("agent"), null); assert.equal(services.preferencesPath, "plugin/pi-agent-product-v1/knowledge/preferences.md");
  assert.ok(services.defaultPreferences.includes("关注维度")); assert.ok((await services.context()).includes(services.defaultPreferences));
  await store.patchSession(store.session.id, { skillId: "two-layer-explanation" }); await assert.rejects(services.context(), /PRO/u);
  await store.patchSession(store.session.id, { skillId: "obsidian-markdown" }); assert.ok((await services.context()).includes(await services.requireAvailableEchoInkSkill("obsidian-markdown"))); config.resources.legacyEnabledOverrides = { "obsidian-markdown": false }; await assert.rejects(services.context(), /停用/u); await store.updateSession(store.session.id, session => { delete session.skillId; });
  await services.savePreferences("custom", null); assert.equal(await services.readPreferences(), "custom"); await assert.rejects(services.savePreferences("stale", null), /其他页面/u); await services.restorePreferences("custom"); assert.equal(await services.readPreferences(), null); assert.equal(host.files.get(services.preferencesPath + ".mobile-backup"), "custom");
  const todo = services.getTodoStore(); await todo.addTodo({ title: "真实待办", dueDate: "2026-10-11", categoryName: "工作", people: "" }); assert.equal(todo.snapshot()[0].title, "真实待办"); await todo.toggleDone(todo.snapshot()[0], true); assert.equal(todo.snapshot()[0].done, true); assert.ok([...host.files.values()].some(text => text.includes("真实待办")));
  await services.dispose(); assert.ok(host.files.has("plugin/mobile/home-activity.json"));
});
await test("shared knowledge bindings: disabled UI, multiple sources/default, stale saves and failed-save rollback", async () => {
  const host=createHost({"Sources A/a.md":"Original A","Sources B/b.md":"Original B"});
  const folders=new Map(["Sources A","Sources B","Cards"].map(path=>[path,Object.assign(new obsidian.exports.TFolder(),{path,name:path,children:[]})]));
  const original=host.app.vault.getAbstractFileByPath.bind(host.app.vault);
  host.app.vault.getAbstractFileByPath=path=>folders.get(path)??original(path);
  host.app.vault.getAllLoadedFiles=()=>[...folders.values(),...host.app.vault.getFiles()];
  const config=loadMobileSettings({knowledgeBase:{folderBindings:{schemaVersion:1,revision:1,roles:{},migrationIssues:[]}}});
  const store=new MobileStore(host.adapter,"plugin/mobile","fixture-instance");await store.load();
  const runtime=new MobileRuntime(host.app,store,()=>config,async()=>{throw new Error("no Provider");});
  let failure=false, saved=null;
  const services=new MobileServices({app:host.app,settings:config,store,runtime,navigation:{},registerEvent(){},async showPage(){},async saveSettings(){if(failure)throw new Error("fixture save failure");saved=structuredClone(config);}},"plugin/mobile");
  assert.equal(services.knowledgeBindingDescription("raw"),"未启用");
  assert.deepEqual(Array.from(services.knowledgeFiles("raw")),[]);
  const draft=structuredClone(config.knowledgeBase.folderBindings);
  draft.roles.raw={enabled:true,readPaths:["Sources A","Sources B"],writePath:"Sources B",allowedSubdirectories:[]};
  const beforeWrites=host.writes.length;
  await services.saveKnowledgeBindings(draft,1);
  assert.equal(saved.knowledgeBase.folderBindings.roles.raw.writePath,"Sources B");
  assert.equal(loadMobileSettings(saved).knowledgeBase.folderBindings.roles.raw.readPaths.length,2);
  assert.equal(services.knowledgeFiles("raw").length,2);
  assert.equal(host.writes.length,beforeWrites,"binding existing sources makes no Vault writes");
  await assert.rejects(services.saveKnowledgeBindings(draft,1),/已更新/u);
  failure=true;const failed=structuredClone(config.knowledgeBase.folderBindings);failed.roles.raw.writePath="Sources A";
  await assert.rejects(services.saveKnowledgeBindings(failed,2),/fixture save failure/);
  assert.equal(services.knowledgePath("raw"),"Sources B");
  const container=dom.window.document.createElement("main");dom.window.document.body.append(container);
  const ui=new MobileUI(container,{app:host.app,services,store,runtime,settingsOnly:true,settings:()=>config,async saveSettings(){},async openNote(){},beginRender(){},renderMarkdown(text,element){element.textContent=text;}});
  ui.mount();ui.showPage("knowledge");
  assert.match(container.textContent,/资料来源|未启用/u);
  const rawRow=[...container.querySelectorAll("button")].find(button=>button.textContent.includes("资料来源"));rawRow.click();await settle();
  const directoryOptions = container.querySelector('.em-sheet select[aria-label="选择已有目录"]');
  assert.ok(directoryOptions.querySelector('option[value="Sources A"]'));
  assert.ok(directoryOptions.querySelector('option[value="Sources B"]'));
  const boundPaths = () => [...container.querySelectorAll('.em-sheet .em-row-label')].map(node => node.textContent).filter(text => text.startsWith("Sources "));
  assert.deepEqual(boundPaths(), ["Sources A", "Sources B"]);
  const save=[...container.querySelectorAll("button")].find(button=>button.textContent.trim()==="保存");save.click();await settle();
  assert.match(container.textContent,/该设置未生效/);
  assert.deepEqual(boundPaths(), ["Sources A", "Sources B"], "failed save keeps both bound source rows open");
  assert.equal(config.knowledgeBase.folderBindings.roles.raw.writePath,"Sources B", "failed save retains the existing write location");
  ui.destroy();container.remove();await services.dispose();
});
await test("mobile identity migrates once: canonical defaults, every preset/custom and malformed source refusal", async () => {
  const path = ".echoink/agents/echoink/agent-identity.json";
  const state = avatar => ({ schema: "echoink.agent-identity.v1", revision: 3, displayName: "墨墨", avatar, updatedAt: 42 });
  const custom = { kind: "custom", mimeType: "image/png", dataUrl: "data:image/png;base64,YQ==", width: 256, height: 256 };
  async function fixture(bytes) {
    const host = createHost(bytes === undefined ? {} : { [path]: bytes }), store = new MobileStore(host.adapter, "plugin/mobile", "fixture-instance"); await store.load();
    const config = settings(), runtime = new MobileRuntime(host.app, store, () => config, async () => answer("openai-completions", "ok"));
    const services = new MobileServices({ app: host.app, settings: config, store, runtime, navigation: {}, registerEvent() {}, async saveSettings() {}, async showPage() {} }, "plugin/mobile");
    return { ...host, services, config, runtime };
  }
  const empty = await fixture(); await empty.services.initialize();
  assert.equal(empty.services.agentIdentity.displayName, "总助"); assert.equal(empty.services.agentIdentity.avatar.kind, "preset"); assert.equal(empty.services.agentIdentity.avatar.presetId, "sol");
  await empty.services.dispose(); empty.runtime.dispose();
  for (const preset of AGENT_AVATAR_PRESETS) {
    const bytes = JSON.stringify(state({ kind: "preset", presetId: preset.id })), host = await fixture(bytes); await host.services.initialize();
    assert.equal(host.services.agentIdentity.displayName, "墨墨"); assert.equal(resolveAgentAvatarUrl(host.services.agentIdentity.avatar), preset.assetPath);
    assert.equal(host.files.get(path), bytes); assert.ok(!host.writes.includes(path), "legacy identity remains read-only");
    host.files.set(path, "{later broken source"); await host.services.refreshAgentIdentity();
    assert.equal(host.services.agentIdentity.displayName, "墨墨"); assert.equal(resolveAgentAvatarUrl(host.services.agentIdentity.avatar), preset.assetPath);
    await host.services.dispose(); host.runtime.dispose();
  }
  const customized = await fixture(JSON.stringify(state(custom))); await customized.services.initialize();
  assert.equal(resolveAgentAvatarUrl(customized.services.agentIdentity.avatar), custom.dataUrl); await customized.services.dispose(); customized.runtime.dispose();
  const missingPreset = await fixture(JSON.stringify(state({ kind: "preset", presetId: "missing" }))); await missingPreset.services.initialize();
  assert.equal(missingPreset.services.agentIdentity.avatar.presetId, "missing"); assert.equal(resolveAgentAvatarUrl(missingPreset.services.agentIdentity.avatar), null); await missingPreset.services.dispose(); missingPreset.runtime.dispose();
  for (const invalid of ["{broken", "[]", JSON.stringify({ ...state(custom), schema: "future" }), JSON.stringify({ ...state(custom), revision: -1 }), JSON.stringify({ ...state({ kind: "broken" }), displayName: "bad\nname" })]) {
    const host = await fixture(invalid), registry = JSON.stringify(host.config.agentRegistry);
    await host.services.initialize();
    assert.match(host.runtime.store.unavailableReason, /损坏|版本/u);
    assert.equal(host.files.get(path), invalid); assert.equal(JSON.stringify(host.config.agentRegistry), registry); assert.ok(!host.writes.includes(path));
    host.runtime.dispose();
  }
});

await test("concurrent context preparation issues one provider request", async () => {
  const state = await setup("openai-completions", async () => { requests++; return answer("openai-completions", "ok"); }); let requests = 0;
  const runtime = new MobileRuntime(state.app, state.store, () => state.config, async () => { requests++; return answer("openai-completions", "ok"); }, async () => { await new Promise(resolve => setTimeout(resolve, 5)); return "real context"; });
  await Promise.all([runtime.send("same prompt"), runtime.send("same prompt")]); assert.equal(requests, 1);
});
await test("stop during context preparation preserves draft and never reaches provider", async () => {
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok")); await state.store.patchSession(state.store.session.id, { draft: "pending draft" }); let release; let requests = 0; let contextStarted;
  const started = new Promise(resolve => { contextStarted = resolve; });
  const runtime = new MobileRuntime(state.app, state.store, () => state.config, async () => { requests++; return answer("openai-completions", "ok"); }, () => new Promise(resolve => { release = resolve; contextStarted(); })); const pending = runtime.send("pending draft"); await started; runtime.stop(); release("context"); await assert.rejects(pending, /已停止/u); assert.equal(requests, 0); assert.equal(state.store.session.draft, "pending draft"); assert.equal(runtime.busy, false);
});
await test("context preparation and final messages stay with the captured task after active selection changes", async () => {
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok"));
  const taskA = state.store.session.id; await state.store.patchSession(taskA, { draft: "任务A的问题" });
  let release, entered;
  const started = new Promise(resolve => { entered = resolve; });
  const runtime = new MobileRuntime(state.app, state.store, () => state.config, async () => answer("openai-completions", "任务A的回答"), async sessionId => {
    assert.equal(sessionId, taskA); entered(); await new Promise(resolve => { release = resolve; }); return "任务A上下文";
  });
  try {
    const pending = runtime.send("任务A的问题"); await started;
    const taskB = await state.store.createSession(); await state.store.patchSession(taskB.id, { draft: "任务B保留的草稿" });
    release(); await pending;
    assert.equal(state.store.session.id, taskB.id); assert.equal(state.store.session.draft, "任务B保留的草稿"); assert.equal(state.store.session.messages.length, 0);
    const savedA = state.store.getSession(taskA); assert.equal(savedA.draft, ""); assert.equal(savedA.title, "任务A的问题");
    assert.equal(savedA.messages[0].content[0].text, "任务A的问题"); assert.equal(savedA.messages.at(-1).content[0].text, "任务A的回答");
  } finally { runtime.dispose(); state.runtime.dispose(); }
});
await test("subscriber user save failure preserves the prior transcript and retry submits the question once", async () => {
  let calls = 0; const payloads = [];
  const state = await setup("openai-completions", async request => { calls++; payloads.push(JSON.parse(request.body)); return answer("openai-completions", "ok"); });
  const taskId = state.store.session.id; await state.store.patchSession(taskId, { draft: "保存失败必须保留" });
  const previous = state.store.getSession(taskId), write = state.adapter.write.bind(state.adapter); const failure = new Error("EVENT_SAVE_FAILED"); let failed = false;
  state.adapter.write = async (path, bytes) => { if (!failed) { failed = true; throw failure; } await write(path, bytes); };
  try {
    await assert.rejects(state.runtime.send("保存失败必须保留", taskId), error => error === failure);
    assert.equal(calls, 0); assert.equal(state.runtime.busy, false); assert.match(state.runtime.error, /本次操作未完成/u);
    const rejected = state.store.getSession(taskId); assert.deepEqual(rejected.messages, previous.messages); assert.deepEqual(rejected.tools, previous.tools); assert.equal(rejected.title, previous.title); assert.equal(rejected.draft, "保存失败必须保留");
    await state.runtime.send("保存失败必须保留", taskId); assert.equal(calls, 1); assert.equal(state.runtime.error, "");
    const userTexts = payloads[0].messages.filter(message => message.role === "user").map(message => typeof message.content === "string" ? message.content : message.content.filter(part => part.type === "text").map(part => part.text).join("\n"));
    assert.deepEqual(userTexts, ["保存失败必须保留"]); assert.equal(state.store.getSession(taskId).messages.filter(message => message.role === "user").length, 1);
  } finally { state.adapter.write = write; state.runtime.dispose(); }
});
await test("memory tools fix source task when constructed and deduplicate against queued latest memory", async () => {
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok"));
  const taskA = state.store.session.id; const write = mobileTools(state.app, state.store, () => "").find(tool => tool.name === "memory_write");
  const taskB = await state.store.createSession();
  const [first, second] = await Promise.all([write.execute("from-a-1", memoryArgs), write.execute("from-a-2", memoryArgs)]);
  assert.equal(state.store.state.memories.length, 1); assert.equal(first.details.id, second.details.id);
  assert.equal(first.details.source, `mobile:${taskA}:from-a-1`); assert.equal(first.details.file, state.store.statePath); assert.equal(state.store.session.id, taskB.id);
  state.runtime.dispose();
});
await test("current-config migration preserves data and does not read ancient default roots", async () => {
  const host = createHost({ ".obsidian/plugins/codex-echoink/lifestyle.json": "ancient" });
  assert.equal(await mobilePluginDataRoot(host.adapter, "custom/plugins/codex-echoink", "codex-echoink", "custom"), "custom/plugins/codex-echoink");
  assert.equal(host.files.get(".obsidian/plugins/codex-echoink/lifestyle.json"), "ancient");
  assert.equal(await mobilePluginDataRoot(host.adapter, ".obsidian/plugins/codex-echoink", "codex-echoink", ".obsidian"), ".obsidian/plugins/codex-echoink");
  const manifestDir = "custom/install", currentRoot = manifestDir, oldRoot = `custom/plugins/${manifestDir}`;
  const financeOnly = createHost({ [`${oldRoot}/lifestyle.json`]: JSON.stringify({ budgets: [{ totalCents: 12345 }], goals: [{ id: "old-goal" }] }) });
  assert.equal(await mobilePluginDataRoot(financeOnly.adapter, currentRoot, "codex-echoink", "custom", manifestDir), oldRoot);
  financeOnly.files.set(`${currentRoot}/lifestyle.json`, "new-finance-preserved");
  assert.equal(await mobilePluginDataRoot(financeOnly.adapter, currentRoot, "codex-echoink", "custom", manifestDir), oldRoot, "do not merge two finance roots");
  financeOnly.files.set(`${oldRoot}/lifestyle.json`, "");
  assert.equal(await mobilePluginDataRoot(financeOnly.adapter, currentRoot, "codex-echoink", "custom", manifestDir), currentRoot);
  assert.equal(financeOnly.files.get(`${currentRoot}/lifestyle.json`), "new-finance-preserved");
});
await test("mobile pin time persists through correction and clears on unpin", async () => {
  const state = await setup("openai-completions", async () => assert.fail("Unexpected model request"));
  const services = new MobileServices({ app: state.app, settings: state.config, store: state.store, runtime: state.runtime,
    navigation: {}, registerEvent() {}, async saveSettings() {}, async showPage() {} }, "plugin/mobile");
  try {
    await services.initialize();
    const memory = services.memory;
    const plan = await memory.prepareToolMemory({ ...memoryArgs, recallUnless: "逐字转录时" }, "task", "run", "call");
    const saved = await memory.commitToolMemory(plan, () => {});
    assert.equal((await memory.read(saved.id)).record.recallUnless, "逐字转录时");
    const pinned = await memory.setPinned(saved.id, true, saved.revision);
    assert.ok(Number.isSafeInteger(pinned.record.pinnedAt));
    const updated = await memory.applyCorrection(await memory.previewCorrection(saved.id,
      { ...memoryArgs, content: "先说结论，再给一个例子。" }, pinned.revision));
    assert.equal(updated.record.pinnedAt, pinned.record.pinnedAt);
    assert.equal((await memory.read(updated.record.id)).record.recallUnless, "逐字转录时");
    const unpinned = await memory.setPinned(updated.record.id, false, updated.revision);
    assert.equal(unpinned.record.pinnedAt, undefined);
    assert.equal(unpinned.record.recallUnless, "逐字转录时");
    const revise = await memory.prepareToolMemory({ ...memoryArgs, targetId: updated.record.id,
      content: updated.record.content, recallUnless: "全文翻译时" }, "task", "run", "revise");
    const revised = await memory.commitToolMemory(revise, () => {});
    assert.equal((await memory.read(revised.id)).record.recallUnless, "全文翻译时");
    console.log("OK mobile recallUnless roundtrip, pin, manual correction and tool replacement");
    const legacy = await memory.prepareToolMemory({ ...memoryArgs, content: "偏好使用旧版摘要。" }, "task", "run", "legacy");
    const old = await memory.commitToolMemory({ ...legacy, record: { ...legacy.record, pinned: true, date: "2020-06-07" } }, () => {});
    assert.equal(old.pinnedAt, undefined);
    const fixed = await memory.applyCorrection(await memory.previewCorrection(old.id,
      { ...memoryArgs, content: "偏好使用新版摘要。" }, old.revision));
    assert.equal(fixed.record.pinnedAt, Date.parse("2020-06-07"));
  } finally { state.runtime.dispose(); await services.dispose(); }
});

await test("mobile default preferences match the complete desktop runtime value and preserve custom content", async () => {
  const desktopBuild = await esbuild.build({ banner: desktopNodeTestBanner, alias: desktopNodeTestAliases,
    stdin: { contents: 'export { ECHOINK_DEFAULT_KNOWLEDGE_MAINTENANCE_PREFERENCES as default } from "./src/knowledge-base/knowledge-maintenance-preferences";', resolveDir: process.cwd(), loader: "ts" },
    bundle: true, platform: "node", format: "esm", write: false, logLevel: "silent"
  });
  const desktop = (await import(`data:text/javascript;base64,${Buffer.from(desktopBuild.outputFiles[0].text).toString("base64")}`)).default;
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok"));
  const services = new MobileServices({ app: state.app, settings: state.config, store: state.store, runtime: state.runtime, navigation: {}, registerEvent() {}, async saveSettings() {}, async showPage() {} }, "plugin/mobile");
  try {
    await services.initialize();
    const mobile = services.defaultPreferences;
    assert.ok(desktop.length > 100); assert.ok(mobile.length > 100); assert.equal(desktop, mobile);
    for (const type of ["概念", "方法 / 流程", "观点 / 论断", "工具 / 产品", "案例 / 事件", "人物 / 组织", "趋势 / 主题"]) {
      assert.ok(mobile.includes("### " + type + "\n```markdown\n"), `missing writing template: ${type}`);
    }
    assert.ok(mobile.includes("硬规则高于模板与用户内容偏好：核对原句只用于内部证据，不输出关键原句小节，也不把核对引文导出到笔记正文。新建与更新都遵守；已有用户同名小节及其子节逐字保留，不删除、不追加、不改写。"));
    assert.equal(await services.readPreferences(), null);
    assert.ok((await services.context()).includes(mobile));
    assert.equal(await services.readPreferences(), null, "reading the built-in default must not create a preference file");
    const custom = "# 自定义偏好\n\n只保留材料明确支持的反例与决策边界。\n";
    await services.savePreferences(custom, null);
    const context = await services.context();
    assert.ok(context.includes(custom));
    assert.ok(!context.includes("## 七类知识与默认写作模板"), "the new default must not replace custom preferences");
    assert.equal(await services.readPreferences(), custom);
    assert.equal(state.files.get(services.preferencesPath), custom);
  } finally { state.runtime.dispose(); await services.dispose(); }
});

await test("shared activity extraction preserves desktop history, rename, delete and persistence", async () => {
  const originalSource = await fs.readFile("tests/mobile/desktop-activity-baseline.ts", "utf8");
  const compiled = await esbuild.transform(originalSource, { loader: "ts", format: "cjs" }); const original = { exports: {} }; let beforeBytes = null, afterBytes = null;
  vm.runInNewContext(compiled.code, { module: original, exports: original.exports, setTimeout, clearTimeout, console, require(name) { if (name === "node:fs/promises") return { readFile: async () => { if (beforeBytes === null) throw { code: "ENOENT" }; return beforeBytes; } }; if (name === "../knowledge-base/utils") return { isMissingPathError: error => error.code === "ENOENT", writeFileAtomic: async (_path, bytes) => { beforeBytes = bytes; } }; throw new Error(name); } });
  let now = Date.now(); const before = new original.exports.HomeActivityService("fixture", () => now); const after = new HomeActivityCore({ read: async () => afterBytes, write: async bytes => { afterBytes = bytes; } }, () => now);
  await before.initialize(); await after.initialize();
  for (const service of [before, after]) { service.restoreOpen("Wiki/one.md"); service.open(null); service.open("Wiki/one.md"); service.record("Wiki/two.md", "created"); service.record("Wiki/two.md", "modified"); service.rename("Wiki/two.md", "Wiki/renamed.md"); service.record(".private/no.md", "created"); service.delete("Wiki/one.md"); await service.flush(); }
  assert.equal(JSON.stringify(after.snapshot()), JSON.stringify(before.snapshot())); assert.equal(afterBytes, beforeBytes); await before.dispose(); await after.dispose();
});

await test("mobile activity ignores attachment and unrelated file mutations", async () => {
  const at = Date.now();
  let writes = 0;
  const activity = new HomeActivityCore({ read: async () => null, write: async () => { writes++; } }, () => at);
  await activity.initialize();
  activity.record("Wiki/note.md", "created");
  await activity.flush();
  for (let index = 0; index < 100; index++) {
    activity.rename(`Images/${index}.png`, `Images/new-${index}.png`, true);
    activity.delete(`Wiki/unrelated-${index}.md`, true);
  }
  assert.equal(activity.timer, null);
  await activity.dispose();
  assert.equal(writes, 1);
  assert.equal(activity.snapshot().events.length, 1);
});

await test("formal DOM: sheet preserves draft node and focus, eight settings and local save", async () => {
  const host = createHost(); host.app.workspace.containerEl = dom.window.document.body;
  const store = new MobileStore(host.adapter, "plugin/mobile", "fixture-instance"); await store.load(); const config = settings(); let saved = "";
  const runtime = new MobileRuntime(host.app, store, () => config, async () => answer("openai-completions", "ok"));
  let ui;
  const services = new MobileServices({ app: host.app, settings: config, store, runtime, navigation: {}, registerEvent() {}, showPage: async page => ui.showPage(page), saveSettings: async () => {} }, "plugin/mobile"); await services.initialize();
  const root = dom.window.document.querySelector("#app"); root.style.setProperty("--view-bottom-spacing", "68px");
  ui = new MobileUI(root, { app: host.app, store, runtime, services, settings: () => config, saveSettings: async () => { saved = JSON.stringify(config); }, openNote: async () => {}, beginRender() {}, renderMarkdown(text, element) { element.textContent = text; } }); ui.mount();
  const button = text => [...root.querySelectorAll("button")].find(element => element.textContent.trim() === text || element.getAttribute("aria-label") === text);
  const settle = () => new Promise(resolve => setTimeout(resolve, 10));
  await services.openEchoInkGeneralSettings(); assert.equal(root.dataset.page, "settings"); button("基础设置").click(); assert.equal(root.dataset.page, "basic"); button("返回").click(); assert.equal(root.dataset.page, "settings"); button("返回").click(); assert.equal(root.dataset.page, "chat");
  ui.showPage("layout"); await services.openEchoInkGeneralSettings(); button("基础设置").click(); button("返回").click(); assert.equal(root.dataset.page, "settings"); button("返回").click(); assert.equal(root.dataset.page, "chat", "Home settings entry returns to chat even when another detail was open");
  const input = root.querySelector(".em-input");
  assert.equal(root.querySelector(".em-header .em-title").textContent, "总助"); assert.ok(root.querySelector('.em-agent-avatar img')); assert.ok(!root.querySelector(".em-identity")); assert.ok(root.querySelector(".codex-settings-gear-svg"));
  const initialIdentity = await services.readAgentProfile(); await services.saveAgentProfile({ identity: { displayName: "墨墨", avatar: { kind: "preset", presetId: "sol" } } }, initialIdentity.version);
  assert.equal(root.querySelector(".em-header .em-title").textContent, "墨墨"); assert.equal(root.querySelector(".em-input"), input); assert.ok(input.placeholder.includes("墨墨")); assert.equal(root.querySelector(".em-agent-avatar img").src, resolveAgentAvatarUrl(services.agentIdentity.avatar));
  let observedRunningStatus = false; const statusListener = runtime.subscribe(() => { if (runtime.busy && root.querySelector(".em-status").textContent) observedRunningStatus = true; });
  await runtime.send("状态显示验证"); statusListener(); assert.equal(observedRunningStatus, true); assert.equal(root.querySelector(".em-status").textContent, "");
  input.value = "保留中文草稿"; input.dispatchEvent(new dom.window.Event("input", { bubbles: true })); input.focus();
  button("引用笔记").click(); const dialog = root.querySelector('[role="dialog"]'); assert.ok(dialog); assert.ok(root.querySelector(".em-header").inert); dialog.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Tab", bubbles: true })); assert.equal(dom.window.document.activeElement, dialog.querySelector("button"));
  button("当前笔记笔记/来源.md").click(); await settle(); assert.equal(root.querySelector(".em-input"), input); assert.equal(input.value, "保留中文草稿"); assert.equal(dom.window.document.activeElement, input); assert.equal(store.session.notePath, "笔记/来源.md");
  const viewport = new dom.window.EventTarget(); viewport.scale = 1; viewport.height = 552; viewport.offsetTop = 0; Object.defineProperty(dom.window, "visualViewport", { value: viewport, configurable: true }); root.getBoundingClientRect = () => ({ bottom: 852 });
  dom.window.dispatchEvent(new dom.window.Event("resize")); await new Promise(resolve => setTimeout(resolve, 35)); assert.equal(root.style.getPropertyValue("--em-viewport-occlusion"), "300px"); assert.equal(root.querySelector(".em-input"), input); assert.equal(root.style.getPropertyValue("--view-bottom-spacing"), "68px");
  // Obsidian already shrinks .app-container by --keyboard-height; the keyboard must not be reserved a second time.
  dom.window.document.documentElement.style.setProperty("--keyboard-height", "300px");
  dom.window.dispatchEvent(new dom.window.Event("keyboardWillShow")); await new Promise(resolve => setTimeout(resolve, 35)); assert.equal(root.style.getPropertyValue("--em-viewport-occlusion"), "0px", "host-managed keyboard is not double counted");
  dom.window.document.documentElement.style.removeProperty("--keyboard-height"); viewport.height = 852;
  // A floating Obsidian navbar drawn over the view pushes the composer above it.
  const navbar = dom.window.document.createElement("div"); navbar.className = "mobile-navbar"; dom.window.document.body.append(navbar);
  navbar.getBoundingClientRect = () => ({ top: 780, bottom: 830, left: 60, right: 330, width: 270, height: 50 }); root.getBoundingClientRect = () => ({ top: 0, bottom: 852, left: 0, right: 390 });
  const elementFromPoint = dom.window.document.elementFromPoint; dom.window.document.elementFromPoint = () => navbar;
  dom.window.dispatchEvent(new dom.window.Event("resize")); await new Promise(resolve => setTimeout(resolve, 35)); assert.equal(root.style.getPropertyValue("--em-viewport-occlusion"), "80px", "floating navbar plus gap is reserved");
  root.getBoundingClientRect = () => ({ top: 0, bottom: 852, left: 700, right: 1024 });
  dom.window.dispatchEvent(new dom.window.Event("resize")); await new Promise(resolve => setTimeout(resolve, 35)); assert.equal(root.style.getPropertyValue("--em-viewport-occlusion"), "0px", "iPad sidebar does not reserve a navbar outside its horizontal bounds");
  root.getBoundingClientRect = () => ({ top: 0, bottom: 700, left: 0, right: 390 });
  dom.window.dispatchEvent(new dom.window.Event("resize")); await new Promise(resolve => setTimeout(resolve, 35)); assert.equal(root.style.getPropertyValue("--em-viewport-occlusion"), "0px", "host space below the view is not counted again");
  root.getBoundingClientRect = () => ({ top: 0, bottom: 852, left: 0, right: 390 });
  dom.window.document.elementFromPoint = () => dom.window.document.body;
  dom.window.dispatchEvent(new dom.window.Event("resize")); await new Promise(resolve => setTimeout(resolve, 35)); assert.equal(root.style.getPropertyValue("--em-viewport-occlusion"), "0px", "a navbar covered by a modal is ignored");
  dom.window.document.elementFromPoint = elementFromPoint; navbar.remove(); viewport.height = 552; root.getBoundingClientRect = () => ({ bottom: 852 });
  button("设置").click(); assert.equal(root.querySelectorAll(".em-body>.em-row").length, 8); button("布局与外观").click(); const large = root.querySelector('[aria-label="放大正文"]'); large.checked = true; large.dispatchEvent(new dom.window.Event("change")); await settle(); assert.equal(loadMobileSettings(JSON.parse(saved)).mobileUi.largeText, true); ui.showPage("layout"); button("返回").click(); assert.equal(root.dataset.page, "settings");
  await store.update(latest => { latest.memories.push({ schema: "echoink.memory.v1", id: "edit-fixture", kind: "view", status: "current", title: "待修正记忆", content: "原文", recallWhen: "解释", basis: "explicit", date: new Date().toISOString(), revision: 1, contentOrigin: "user_edit", source: "fixture", file: store.statePath }); });
  ui.showPage("memories"); [...root.querySelectorAll(".em-row")].find(row => row.textContent.includes("待修正记忆")).click(); button("编辑").click(); const editor = root.querySelector('[aria-label="记忆内容"]'); editor.value = "修正后正文"; editor.dispatchEvent(new dom.window.Event("input")); button("预览修改").click(); assert.equal(store.state.memories.at(-1).content, "原文"); assert.ok(root.querySelector('[role="dialog"]').textContent.includes("修改前")); button("应用修改").click(); await settle(); assert.equal(store.state.memories.at(-1).content, "修正后正文"); assert.equal(store.state.memories.at(-1).revision, 2);
  const oldId = store.session.id; ui.showPage("review"); button("归档当前会话").click(); await settle(); assert.ok(store.state.sessions.find(session => session.id === oldId).archivedAt); root.querySelector(".em-archive summary").click(); await settle(); button("恢复会话").click(); await settle(); assert.equal(store.session.id, oldId); assert.equal(store.session.archivedAt, undefined);
  ui.destroy(); await services.dispose();
});

await test("retained composer changes its task binding while an existing note sheet keeps its original task", async () => {
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok"));
  const taskA = state.store.session.id; await state.store.patchSession(taskA, { draft: "任务A草稿", notePath: "" });
  const root = dom.window.document.body.appendChild(dom.window.document.createElement("div")); let sent;
  state.runtime.submit = async (text, sessionId) => { sent = { text, sessionId }; return { taskId: sessionId, queued: false, completion: Promise.resolve() }; };
  const ui = new MobileUI(root, { app: state.app, store: state.store, runtime: state.runtime, settings: () => state.config, async saveSettings() {}, async openNote() {}, beginRender() {}, renderMarkdown(text, element) { element.textContent = text; } });
  const click = label => { const button = [...root.querySelectorAll("button")].find(item => item.getAttribute("aria-label") === label || item.textContent.trim() === label); assert.ok(button, label); button.click(); };
  try {
    ui.mount(); const input = root.querySelector(".em-input"); click("引用笔记");
    const taskB = await state.store.createSession(); await state.store.patchSession(taskB.id, { draft: "任务B草稿" }); state.runtime.onChange();
    assert.equal(root.querySelector(".em-input"), input); assert.equal(input.value, "任务B草稿");
    click("当前笔记笔记/来源.md"); await state.store.flush(); await settle();
    assert.equal(state.store.getSession(taskA).notePath, "笔记/来源.md"); assert.equal(state.store.getSession(taskB.id).notePath, "");
    input.value = "任务B新输入"; input.dispatchEvent(new dom.window.Event("input")); await state.store.flush();
    assert.equal(state.store.getSession(taskA).draft, "任务A草稿"); assert.equal(state.store.getSession(taskB.id).draft, "任务B新输入");
    click("发送消息"); await state.store.flush(); await settle();
    assert.deepEqual(sent, { text: "任务B新输入", sessionId: taskB.id });
  } finally { ui.destroy(); root.remove(); state.runtime.dispose(); }
});

await test("composer submission save failure retains input through refresh and retry reaches the same task", async () => {
  let requests = 0;
  const state = await setup("openai-completions", async () => { requests++; return answer("openai-completions", "ok"); });
  const taskId = state.store.session.id;
  const root = dom.window.document.body.appendChild(dom.window.document.createElement("div"));
  const ui = new MobileUI(root, { app: state.app, store: state.store, runtime: state.runtime, settings: () => state.config, async saveSettings() {}, async openNote() {}, beginRender() {}, renderMarkdown(text, element) { element.textContent = text; } });
  const write = state.adapter.write.bind(state.adapter); let fail = true;
  state.adapter.write = async (path, bytes) => { if (fail) throw new Error("DRAFT_SAVE_FAILED"); await write(path, bytes); };
  try {
    ui.mount(); const input = root.querySelector(".em-input"); input.value = "写入失败仍保留的中文输入";
    root.querySelector('.em-send').click(); await assert.rejects(state.store.flush(), /DRAFT_SAVE_FAILED/u); await settle();
    const failed = [...state.runtime.composerSubmissions.records.values()][0];
    assert.match(failed.error, /本次操作未完成/u); assert.equal(failed.phase, "failed");
    assert.ok(root.querySelector('.echoink-submission-error').textContent); assert.equal(requests, 0); assert.equal(state.runtime.busy, false);
    state.runtime.onChange(); assert.equal(root.querySelector(".em-input"), input); assert.equal(input.value, "");
    assert.equal(failed.snapshot.text, "写入失败仍保留的中文输入");
    fail = false; [...root.querySelectorAll('.echoink-submission-actions button')].find(button=>button.textContent.trim()==='重试').click();
    const deadline = Date.now() + 1_000; while ((state.runtime.busy || !requests) && Date.now() < deadline) await settle();
    assert.equal(requests, 1); assert.equal(state.runtime.busy, false);
    assert.equal(state.store.session.id, taskId); assert.equal(state.store.getSession(taskId).messages[0].content[0].text, "写入失败仍保留的中文输入");
    let resultFailed = false;
    state.adapter.write = async (path, bytes) => {
      const session = JSON.parse(bytes).sessions.find(item => item.id === taskId);
      if (!resultFailed && session.messages.filter(message => message.role === "user").length === 2 && session.messages.at(-1)?.role === "assistant") { resultFailed = true; throw new Error("ASSISTANT_SAVE_FAILED"); }
      await write(path, bytes);
    };
    input.value = "已受理的问题不要恢复成待发送草稿"; root.querySelector('.em-send').click();
    const resultDeadline = Date.now() + 1_000; while ((state.runtime.busy || requests < 2) && Date.now() < resultDeadline) await settle(); await settle();
    assert.equal(resultFailed, true); assert.equal(requests, 2); assert.equal(state.runtime.busy, false);
    const accepted = state.store.getSession(taskId); assert.equal(accepted.messages.filter(message => message.role === "user").length, 2);
    assert.equal(accepted.messages.at(-1).content[0].text, "ok"); assert.equal(accepted.draft, ""); assert.equal(input.value, "");
    assert.match(state.runtime.error, /本次操作未完成/u); assert.match(root.querySelector(".em-error").textContent, /本次操作未完成/u);
  } finally { state.adapter.write = write; ui.destroy(); root.remove(); state.runtime.dispose(); }
});

await test("memory editor and forget reject a changed revision inside the store queue and retain the draft", async () => {
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok"));
  await state.store.update(latest => { latest.memories.push({ schema: "echoink.memory.v1", id: "revision-fixture", kind: "view", status: "current", title: "版本校验记忆", content: "旧正文", recallWhen: "fixture", basis: "explicit", date: new Date().toISOString(), revision: 1, contentOrigin: "user_edit", source: "fixture", file: state.store.statePath }); });
  const root = dom.window.document.body.appendChild(dom.window.document.createElement("div"));
  const ui = new MobileUI(root, { app: state.app, store: state.store, runtime: state.runtime, settings: () => state.config, async saveSettings() {}, async openNote() {}, beginRender() {}, renderMarkdown(text, element) { element.textContent = text; } });
  const click = label => { const button = [...root.querySelectorAll("button")].find(item => item.getAttribute("aria-label") === label || item.textContent.trim() === label); assert.ok(button, label); button.click(); };
  try {
    ui.mount(); ui.showPage("memories"); root.querySelector(".em-memory-list .em-row").click(); click("编辑");
    const editor = root.querySelector('[aria-label="记忆内容"]'); editor.value = "尚未应用的编辑"; editor.dispatchEvent(new dom.window.Event("input")); click("预览修改");
    const concurrent = state.store.update(latest => { Object.assign(latest.memories[0], { content: "另一来源的新正文", revision: 2 }); });
    click("应用修改"); await concurrent; await assert.rejects(state.store.flush(), /记忆已更新/u); await settle();
    assert.equal(state.store.state.memories[0].content, "另一来源的新正文"); assert.equal(editor.value, "尚未应用的编辑");
    assert.match(root.querySelector(".em-sheet-error").textContent, /记忆已更新/u);
    click("关闭弹层"); click("忘记这条记忆"); click("确认忘记"); await assert.rejects(state.store.flush(), /记忆已更新/u); await settle();
    assert.equal(state.store.state.memories.length, 1); assert.equal(state.store.state.memories[0].revision, 2); assert.equal(root.dataset.page, "memory");
  } finally { ui.destroy(); root.remove(); state.runtime.dispose(); }
});

await test("knowledge freshness uses latest successful at and latest maintenance at, without fabricated score", async () => {
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok"));
  const services = new MobileServices({ app: state.app, settings: state.config, store: state.store, runtime: state.runtime, navigation: {}, registerEvent() {}, async saveSettings() {}, async showPage() {} }, "plugin/mobile"); await services.initialize();
  const root = dom.window.document.querySelector("#app");
  const ui = new MobileUI(root, { app: state.app, store: state.store, runtime: state.runtime, services, settings: () => state.config, async saveSettings() {}, async openNote() {}, beginRender() {}, renderMarkdown(text, element) { element.textContent = text; } }); ui.mount(); ui.showPage("knowledge");
  assert.equal(root.querySelector(".kb-health-score strong").textContent, "—"); assert.equal(root.querySelector(".kb-freshness-title strong").textContent, "暂无成功体检记录"); assert.ok(!root.querySelector('[role="meter"]'));
  const check = (at, date, status) => ({ id: String(at), at, date, status });
  state.config.knowledgeBase.healthHistory = [check(40, "2026-10-11", "failed")]; ui.showPage("knowledge"); assert.equal(root.querySelector(".kb-freshness-title strong").textContent, "暂无成功体检记录");
  state.config.knowledgeBase.healthHistory = [check(10, "2026-10-05", "success"), check(30, "2026-10-09", "success"), check(20, "2026-10-07", "success"), check(40, "2026-10-11", "failed")];
  state.config.knowledgeBase.maintenanceHistory = [check(10, "2026-10-05", "success"), check(30, "2026-10-10", "failed"), check(20, "2026-10-08", "success")]; ui.showPage("knowledge");
  assert.equal(root.querySelector(".kb-freshness-title strong").textContent, "2026-10-09");
  assert.deepEqual([...root.querySelectorAll(".kb-health-facts dd")].map(e => e.textContent), ["2026-10-09", "—", "2026-10-10", "尚未检查"]);
  assert.deepEqual(state.config.knowledgeBase.healthHistory.map(c => c.at), [10,30,20,40], "reading must not reorder stored history");
  const button = [...root.querySelectorAll("button")].find(b => b.textContent === "评分说明"); button.click(); assert.ok(root.querySelector('[role="dialog"]').textContent.includes("尚未接通结构健康扫描")); ui.destroy(); await services.dispose();
});

await test("journal entries wait for input and retain old, quick and plus-menu drafts", async () => {
  const state = await setup("openai-completions", async () => { throw new Error("journal must not request a provider"); }); let sends = 0; state.runtime.submit = async () => { sends++; return { taskId: state.store.session.id, queued: false, completion: Promise.resolve() }; };
  state.config.apiProviders = []; const root = dom.window.document.querySelector("#app"); const services = new MobileServices({ ...state, settings: state.config, navigation: new MobileWorkspace(state.app.workspace, false), registerEvent() {}, saveSettings: async () => {}, showPage: async () => {} }, "plugin/mobile");
  const old = state.store.session; await state.store.patchSession(old.id, { draft: "帮我整理今天的记录，生成一篇 Markdown 日记并保存。\n" });
  const view = services.getCodexView(); await view.startHomeConversation({ title: "今日记录", message: "示例句", defaultSkillId: "daily-journal" }); assert.notEqual(state.store.session.id, old.id); assert.equal(state.store.getSession(old.id).draft, "帮我整理今天的记录，生成一篇 Markdown 日记并保存。\n"); assert.equal(state.store.session.draft, ""); assert.equal(state.store.session.skillId, "daily-journal"); assert.equal(sends, 0);
  const ui = new MobileUI(root, { app: state.app, store: state.store, runtime: state.runtime, services, settings: () => state.config, saveSettings: async () => {}, openNote: async () => {}, beginRender() {}, renderMarkdown(text, element) { element.textContent = text; } }); ui.mount();
  const input = root.querySelector(".em-input"); const click = (label, selector = "button") => [...root.querySelectorAll(selector)].find(b => b.getAttribute("aria-label") === label || b.textContent.trim() === label).click();
  click("写日记"); await settle(); await settle(); assert.equal(input.value, ""); assert.equal(dom.window.document.activeElement, input);
  input.value = "用户未完成的记录"; input.dispatchEvent(new dom.window.Event("input", { bubbles: true })); click("写日记"); await settle(); await settle(); assert.equal(input.value, "用户未完成的记录"); click("添加到对话"); click("写日记", ".em-sheet button"); await settle(); await settle(); assert.equal(input.value, "用户未完成的记录"); assert.equal(root.querySelector(".em-input"), input); assert.ok(!root.querySelector(".em-sheet-overlay")); assert.equal(sends, 0);
  await view.createAndStartGuidedSession({ title: "显式复盘", prompt: "开始复盘", defaultSkillId: "knowledge-review" }); assert.equal(sends, 1); assert.equal(state.store.session.draft, "开始复盘");
  ui.destroy(); await services.dispose();
});

await test("iPad retained legacy settings: central leaf reuse, isolated listener, local sync and close/reopen", async () => {
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok"));
  const platform = obsidian.exports.Platform; const previousTablet = platform.isTablet; platform.isTablet = true;
  const root = dom.window.document.querySelector("#app"), home = dom.window.document.body.appendChild(dom.window.document.createElement("div")), central = dom.window.document.body.appendChild(dom.window.document.createElement("div"));
  Object.defineProperty(central, "clientWidth", { value: 800, configurable: true });
  const plugin = new EchoInkMobilePlugin(state.app, { id: "codex-echoink", version: "2.6.3-beta.6" });
  Object.assign(plugin, { store: state.store, runtime: state.runtime, settings: state.config }); plugin.saveData = async () => {};
  const services = new MobileServices({ ...plugin, app: state.app, settings: state.config, store: state.store, runtime: state.runtime,
    navigation: { open: () => plugin.navigation.open(), openNote: file => plugin.navigation.openNote(file) },
    registerEvent() {}, saveSettings: () => plugin.saveSettings(), showPage: page => plugin.showPage(page) }, "plugin/mobile"); plugin.services = services;
  const fixture = mobileWorkspaceFixture(plugin, { chat: root, home, settings: central }, true, true);
  let intervals = 0; const interval = dom.window.setInterval; dom.window.setInterval = (...args) => { intervals++; return interval(...args); };
  try {
    await plugin.navigation.open(); const input = root.querySelector(".em-input"); input.value = "保持输入和焦点"; input.dispatchEvent(new dom.window.Event("input", { bubbles: true })); input.focus(); const listener = state.runtime.onChange;
    await Promise.all([services.openEchoInkGeneralSettings(), plugin.showPage("settings")]); assert.equal(fixture.leaves.filter(leaf => leaf.view.getViewType() === "echoink-mobile-settings").length, 1); assert.equal(state.runtime.onChange, listener); assert.equal(intervals, 1); assert.ok(!central.querySelector(".em-input,.em-navigation")); assert.equal(root.querySelector(".em-input"), input); assert.equal(central.querySelectorAll(".em-sidebar .em-row").length, 8);
    await plugin.showPage("providers"); [...central.querySelectorAll("button")].find(b => b.textContent.trim() === "添加模型服务").click(); const key = central.querySelector('[aria-label="API Key"]'); key.value = "synthetic-settings-key"; key.dispatchEvent(new dom.window.Event("input")); await plugin.showPage("settings"); assert.equal(central.querySelector('[aria-label="API Key"]'), key); assert.equal(key.value, "synthetic-settings-key");
    key.focus(); state.config.customWelcomeEnabled = true; state.config.customWelcomeTitle = "设置即时同步"; state.config.mobileUi.largeText = true; await plugin.saveSettings(); assert.equal(root.querySelector(".em-input"), input); assert.equal(dom.window.document.activeElement, key); assert.equal(input.value, "保持输入和焦点"); assert.ok(root.classList.contains("em-large-text")); assert.equal(root.querySelector(".em-welcome h1").textContent, "设置即时同步");
    await fixture.leaves.find(leaf => leaf.view.getViewType() === "echoink-mobile-settings").detach(); assert.equal(state.runtime.onChange, listener); assert.equal(intervals, 1); await state.store.updateSession(state.store.session.id, session => { session.messages.push({ role: "user", content: "设置关闭后仍更新", timestamp: Date.now() }); }); state.runtime.onChange(); assert.ok(root.textContent.includes("设置关闭后仍更新")); assert.equal(root.querySelector(".em-input"), input);
    await plugin.showPage("settings"); assert.equal(intervals, 1); assert.equal(state.runtime.onChange, listener); assert.ok(!central.querySelector(".em-input")); Object.defineProperty(central, "clientWidth", { value: 460, configurable: true }); await plugin.showPage("basic"); central.querySelector('[aria-label="返回"]').click(); assert.equal(central.dataset.page, "settings"); assert.ok(!central.querySelector('[aria-label="返回"]'));
    const click = (surface, label) => { const button = [...surface.querySelectorAll("button")].find(b => b.getAttribute("aria-label") === label || b.textContent.trim() === label); assert.ok(button, label); button.click(); };
    click(root, "选择模型"); assert.ok(root.querySelector(".em-sheet-overlay")); click(root, "模型服务设置"); await settle(); await settle(); assert.equal(central.dataset.page, "providers"); assert.ok(!root.querySelector(".em-sheet-overlay")); assert.ok([...root.children].every(child => !child.inert)); assert.equal(root.querySelector(".em-input"), input);
    click(root, "添加到对话"); assert.ok(root.querySelector(".em-sheet-overlay")); click(root, "选择 Skill"); await settle(); await settle(); assert.equal(central.dataset.page, "resources"); assert.ok(!root.querySelector(".em-sheet-overlay")); assert.ok([...root.children].every(child => !child.inert)); assert.equal(input.value, "保持输入和焦点");
    const oldSession = state.store.session; click(root, "历史对话"); await plugin.showPage("review"); click(central, "归档当前会话"); await settle(); await settle(); assert.notEqual(state.store.session.id, oldSession.id); assert.equal(input.value, ""); assert.ok(!root.textContent.includes("设置关闭后仍更新")); assert.ok(root.querySelector(".em-context").hidden); assert.equal(root.querySelector('.em-session-row[aria-current="page"]').dataset.sessionId, state.store.session.id); assert.ok(!root.querySelector(`[data-session-id="${oldSession.id}"]`)); click(root, "关闭弹层");
    central.querySelector(".em-archive summary").click(); await settle(); click(central, "恢复会话"); await settle(); await settle(); assert.equal(state.store.session.id, oldSession.id); assert.equal(input.value, oldSession.draft); assert.equal(root.querySelector(".em-input"), input); assert.ok(root.textContent.includes("设置关闭后仍更新")); assert.ok(root.querySelector(".em-context").textContent.includes("笔记/来源.md")); click(root, "历史对话"); assert.equal(root.querySelector('.em-session-row[aria-current="page"]').dataset.sessionId, oldSession.id); click(root, "关闭弹层");
    await fixture.leaves.find(leaf => leaf.view.getViewType() === "echoink-mobile-settings").detach(); const deferred = fixture.restoreDeferredSettings(); await plugin.showPage("account"); assert.equal(fixture.active, deferred); assert.equal(central.dataset.page, "account"); assert.equal(state.runtime.onChange, listener); assert.equal(intervals, 1);
  } finally { await fixture.dispose(); home.remove(); central.remove(); platform.isTablet = previousTablet; dom.window.setInterval = interval; }
});

await test("M7 formal iPad entry keeps central/settings/note independent from the Agent draft", async () => {
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok"));
  const platform = obsidian.exports.Platform, previousTablet = platform.isTablet; platform.isTablet = true;
  const root = dom.window.document.querySelector("#app"), home = dom.window.document.body.appendChild(dom.window.document.createElement("div")), central = dom.window.document.body.appendChild(dom.window.document.createElement("div"));
  const plugin = new EchoInkMobilePlugin(state.app, { id: "codex-echoink", version: "M6 fixture" });
  Object.assign(plugin, { store: state.store, runtime: state.runtime, settings: state.config }); plugin.saveData = async () => {};
  const services = new MobileServices({ ...plugin, app: state.app, settings: state.config, store: state.store, runtime: state.runtime,
    navigation: { open: () => plugin.navigation.open(), openNote: file => plugin.navigation.openNote(file) },
    registerEvent() {}, saveSettings: () => plugin.saveSettings(), showPage: page => plugin.showPage(page) }, "plugin/mobile"); plugin.services = services;
  await services.initialize();
  const fixture = mobileWorkspaceFixture(plugin, { chat: root, home, settings: central }, true);
  try {
    await Promise.all([plugin.open(), plugin.open(), plugin.open()]);
    assert.equal(fixture.leaves.filter(leaf => leaf.view.getViewType() === "echoink-ipad-workbench-shell").length, 1);
    assert.equal(fixture.leaves.filter(leaf => leaf.view.getViewType() === "echoink-ipad-agent-shell").length, 1);
    assert.ok(home.querySelector(".pd-workbench")); assert.ok(root.querySelector(".pd-agent-page"));
    const input = root.querySelector("textarea"); input.value = "M6 正式入口草稿"; input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    await plugin.showPage("settings"); assert.equal(root.querySelector("textarea"), input); assert.equal(input.value, "M6 正式入口草稿");
    assert.equal(fixture.leaves.filter(leaf => leaf.view.getViewType() === "echoink-ipad-settings-shell").length, 1);
    const file = state.app.vault.getAbstractFileByPath("笔记/来源.md"); assert.ok(file); await plugin.ipadNavigation.openNote(file);
    assert.equal(fixture.active.view.getViewType(), "markdown"); assert.equal(root.querySelector("textarea"), input);
    await plugin.navigation.openHome(); assert.equal(fixture.active.view.getViewType(), "echoink-ipad-workbench-shell");
    assert.equal(input.value, "M6 正式入口草稿"); assert.ok(!root.querySelector(".echoink-iphone"));
  } finally { await fixture.dispose(); await services.dispose(); home.remove(); central.remove(); platform.isTablet = previousTablet; }
});

async function nativeMountFixture(tablet, providedState) {
  const state = providedState ?? await setup("openai-completions", async () => answer("openai-completions", "ok"));
  const platform = obsidian.exports.Platform, previousTablet = platform.isTablet; platform.isTablet = tablet;
  const containers = Object.fromEntries(["chat", "home", "settings"].map(id => [id, dom.window.document.body.appendChild(dom.window.document.createElement("div"))]));
  for (const element of Object.values(containers)) Object.defineProperty(element, "clientWidth", { value: tablet ? 900 : 390, configurable: true });
  const plugin = new EchoInkMobilePlugin(state.app, { id: "codex-echoink", version: "initial-mount fixture" });
  Object.assign(plugin, { store: state.store, runtime: state.runtime, settings: state.config }); plugin.saveData = async () => {};
  const services = new MobileServices({ ...plugin, app: state.app, settings: state.config, store: state.store, runtime: state.runtime,
    navigation: { open: () => plugin.navigation.open(), openNote: file => plugin.navigation.openNote(file) },
    registerEvent() {}, saveSettings: () => plugin.saveSettings(), showPage: page => plugin.showPage(page) }, "plugin/mobile"); plugin.services = services;
  await services.initialize();
  const fixture = mobileWorkspaceFixture(plugin, containers, tablet);
  return { ...state, ...containers, plugin, services, fixture, async close() {
    await fixture.dispose(); await services.dispose(); state.runtime.dispose();
    for (const element of Object.values(containers)) element.remove(); platform.isTablet = previousTablet;
  } };
}
function mountGate() { let release; const promise = new Promise(resolve => { release = resolve; }); return { promise, release }; }

for (const tablet of [false, true]) await test(`native ${tablet ? "iPad" : "iPhone"} tab return refreshes only the visible account, once per in-flight request`, async () => {
  const f = await nativeMountFixture(tablet);
  const month = { id: "month", prices: { CNY: 1900 }, days: 30, available: true, availability: "available" };
  const offer = { ...month, id: "original", product: "month", slot: 1, name: "原活动" };
  let offers = [offer], requests = 0, gate;
  const account = new AccountService({ read: async () => ({}), write: async () => {} }, async path => {
    assert.equal(path, "/api/products");
    requests++;
    if (gate) await gate.promise;
    return { products: [month], offers, salesOpen: true };
  }, "https://fixture.test", () => {}, "https://fixture.test", () => "missing");
  f.plugin.accountService = account;
  try {
    await account.initialize();
    await f.plugin.showPage("account"); await settle();
    const leaf = f.fixture.active;
    const other = tablet ? await f.plugin.ipadNavigation.openHome()
      : await f.plugin.iphoneNavigation.openNote(f.app.vault.getAbstractFileByPath("笔记/来源.md"));
    const select = async target => { await f.app.workspace.revealLeaf(target); await settle(); };
    const currentOffer = () => leaf.contentEl.querySelector("[data-offer-id]")?.dataset.offerId;
    assert.equal(currentOffer(), "original");
    const before = requests;
    offers = [{ ...offer, id: "replacement", name: "新活动" }];
    gate = mountGate();
    await select(leaf); await select(other); await select(leaf);
    assert.equal(requests, before + 1);
    assert.equal(currentOffer(), "original", "keep existing cards while the request is pending");
    gate.release(); await settle();
    assert.equal(currentOffer(), "replacement");
    await select(leaf);
    assert.equal(requests, before + 1, "a repeated active-leaf event is not a return");
    await select(other); offers = []; await select(leaf);
    assert.equal(requests, before + 2);
    assert.equal(currentOffer(), undefined);
    assert.ok(leaf.contentEl.querySelector('[data-plan-id="month"]'));
    if (tablet) await f.plugin.openIPadSettings("general");
    else await leaf.view.ui.shell.back();
    await select(other); await select(leaf);
    assert.equal(requests, before + 2, "other pages must not fetch the catalogue");
  } finally { gate?.release(); account.dispose(); await f.close(); }
});

await test("mobile xiaoecho zero balance produces one actionable Notice and retains the task error on both devices", async () => {
  for (const [tablet, language] of [[false, "zh-CN"], [true, "en"]]) {
    const code = "POINTS_INSUFFICIENT";
    const fetch = () => tablet ? xiaoechoStream([{ error: { code } }]) : Response.json({ error: code }, { status: 402 });
    const state = await setupXiaoecho(fetch, { notice: kind => f.plugin.showXiaoechoNotice(kind) });
    state.config.settingsLanguage = language;
    const f = await nativeMountFixture(tablet, state);
    const notices = [], opened = [];
    obsidian.exports.Notice.onShow = content => notices.push(content);
    f.plugin.showPage = async page => { opened.push(page); };
    try {
      const route = { kind: "task", taskId: f.store.session.id };
      if (tablet) await f.plugin.openIPadAgent(route); else await f.plugin.openIPhoneRoute(route);
      const prefix = tablet ? "pd" : "ip", input = f.chat.querySelector(`.${prefix}-composer-input`);
      input.value = "请写一段关于潮汐的观察。";
      input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
      f.chat.querySelector(`.${prefix}-composer-send`).click();
      const points = tablet ? /Not enough AI points/u : /AI 点数不足/u;
      await waitForStream(() => points.test(f.chat.querySelector(`.${prefix}-task-stopbox`)?.textContent ?? ""), "The task must show the point failure");
      await settle();
      const matching = notices.filter(content => points.test(typeof content === "string" ? content : content.textContent));
      assert.equal(matching.length, 1, "One user-visible Notice for the rejected turn");
      const action = matching[0].querySelector("button");
      assert.equal(action.textContent, tablet ? "Account & membership" : "账号与会员");
      action.click(); await settle();
      assert.deepEqual(opened, ["account"]);
      assert.equal(f.posts.length, 1);
      assert.equal(f.account.refreshed.points, 1);
    } finally { obsidian.exports.Notice.onShow = undefined; await f.close(); }
  }
});

for (const tablet of [false, true]) await test(`registered HTML file route loads one FileView and rejects outside workspace: ${tablet ? "iPad" : "iPhone"}`, async () => {
  const f = await nativeMountFixture(tablet);
  try {
    const path = "EchoInk/工作区/file-list.html", outsidePath = "outside-workspace.html";
    await f.app.vault.create(path, '<button onclick="this.textContent=42">file-list-fixture</button>');
    await f.app.vault.create(outsidePath, "OUTSIDE_CONTENT_MUST_NOT_LOAD");
    const reads = [], read = f.adapter.read.bind(f.adapter); f.adapter.read = async target => { reads.push(target); return read(target); };
    assert.equal(f.fixture.extensions.get("html"), "echoink-workspace-preview");
    const leaf = f.app.workspace.getLeaf("tab"), count = f.fixture.leaves.length;
    await leaf.openFile(f.app.vault.getAbstractFileByPath(path));
    assert.equal(leaf.view.getViewType(), "echoink-workspace-preview"); assert.ok(leaf.view instanceof obsidian.exports.FileView);
    assert.equal(leaf.view.file.path, path); assert.equal(leaf.getViewState().state.file, path);
    for (let attempt = 0; attempt < 20 && !leaf.contentEl.querySelector("iframe")?.srcdoc.includes("file-list-fixture"); attempt++) await settle();
    const frame = leaf.contentEl.querySelector("iframe"); assert.ok(frame?.srcdoc.includes("file-list-fixture"), "file lifecycle loads the actual HTML into the isolated preview");
    assert.equal(f.fixture.leaves.length, count, "opening HTML must not spawn a second page from file-open");
    await f.plugin.openWorkspacePreview(path); await leaf.opening;
    assert.equal(f.fixture.leaves.length, count, "the tool preview action reuses the file-backed view");
    await leaf.openFile(f.app.vault.getAbstractFileByPath(outsidePath));
    assert.equal(leaf.view.file.path, outsidePath); assert.equal(leaf.contentEl.querySelector("iframe"), null);
    assert.match(leaf.contentEl.textContent, /只能预览 EchoInk\/工作区内/u); assert.ok(!reads.includes(outsidePath), "outside HTML is never read by the preview service");
    assert.equal(frame.isConnected, false); assert.equal(frame.hasAttribute("srcdoc"), false, "file unload destroys executable preview content");
  } finally { await f.close(); }
});

await test("native iPad first category waits for one initial mount and preserves the independent Agent pane", async () => {
  const f = await nativeMountFixture(true), gate = mountGate();
  await f.plugin.openIPadAgent({ kind: "agent", agentId: "sol" });
  const input = f.chat.querySelector("textarea"); input.value = "右栏草稿保持原节点";
  const snapshot = f.services.agents.snapshot.bind(f.services.agents); let mounts = 0;
  f.services.agents.snapshot = async () => { mounts++; await gate.promise; return snapshot(); };
  const leaf = f.app.workspace.getLeaf("tab"); await leaf.setViewState({ type: "echoink-ipad-settings-shell" });
  const ui = leaf.view.ui, open = ui.open.bind(ui), categories = [];
  ui.open = async category => { categories.push(category); return open(category); };
  const attempted = mountGate(), openCategory = leaf.view.openCategory.bind(leaf.view);
  leaf.view.openCategory = category => { attempted.release(); return openCategory(category); };
  try {
    const repeated = leaf.view.onOpen(), requested = f.plugin.openIPadSettings("mods");
    await attempted.promise;
    assert.equal(mounts, 1); assert.deepEqual(categories, [], "the category cannot enter IPadSettings.open before mount completes");
    gate.release(); await Promise.all([leaf.opening, repeated, requested]);
    assert.equal(mounts, 1); assert.deepEqual(categories, ["mods"]); assert.equal(ui.shell.activeCategoryId, "mods");
    assert.equal(f.chat.querySelector("textarea"), input); assert.equal(input.value, "右栏草稿保持原节点");
    assert.equal(leaf.loads, 1, "the actual plugin category entry also loads the native leaf before navigating");
  } finally { gate.release(); f.services.agents.snapshot = snapshot; await f.close(); }
});

await test("native iPad close invalidates a pending initial category instead of reviving its settings view", async () => {
  const f = await nativeMountFixture(true), gate = mountGate(), snapshot = f.services.agents.snapshot.bind(f.services.agents);
  f.services.agents.snapshot = async () => { await gate.promise; return snapshot(); };
  const leaf = f.app.workspace.getLeaf("tab"); await leaf.setViewState({ type: "echoink-ipad-settings-shell" });
  const ui = leaf.view.ui; let opens = 0; ui.open = async () => { opens++; };
  try {
    const requested = leaf.view.openCategory("mods"); await leaf.detach(); gate.release();
    await Promise.all([leaf.opening, requested]);
    assert.equal(opens, 0); assert.equal(leaf.view.ui, undefined); assert.equal(f.settings.childElementCount, 0);
  } finally { gate.release(); f.services.agents.snapshot = snapshot; await f.close(); }
});

await test("native iPhone pane menu preserves host actions and opens EchoInk settings in both modes", async () => {
  const parent = obsidian.exports.ItemView.prototype;
  const original = parent.onPaneMenu;
  parent.onPaneMenu = (menu, source) => menu.addItem(item => item.setTitle(source));
  try {
    for (const [mode, language, label] of [["work", "zh-CN", "EchoInk 设置"], ["life", "en", "EchoInk settings"]]) {
      const f = await nativeMountFixture(false);
      try {
        f.config.settingsLanguage = language;
        f.config.workbenchLife.defaultMode = mode;
        const leaf = f.app.workspace.getLeaf("tab");
        await leaf.setViewState({ type: "echoink-iphone-shell" }); await leaf.opening;
        const items = [];
        leaf.view.onPaneMenu({ addItem(add) {
          const item = { setTitle(value) { this.title = value; return this; }, setIcon(value) { this.icon = value; return this; },
            onClick(click) { this.click = click; return this; } };
          add(item); items.push(item); return this;
        } }, "more-options");
        assert.deepEqual(items.map(item => item.title), ["more-options", label]);
        assert.equal(items[1].icon, "settings");
        await items[1].click();
        assert.equal(leaf.view.ui.shell.activePageId, "iphone-settings-root");
        console.log("PASS iPhone", mode, language, label, "→", leaf.view.ui.shell.activePageId);
      } finally { await f.close(); }
    }
  } finally { if (original) parent.onPaneMenu = original; else delete parent.onPaneMenu; }
});

await test("native iPhone first explicit route waits for saved-task restoration and its first model click remains open", async () => {
  const f = await nativeMountFixture(false), gate = mountGate(), entered = mountGate();
  await f.store.patchSession(f.store.session.id, { draft: "冷恢复中的已有任务草稿" });
  const update = f.store.update.bind(f.store); let held = false;
  f.store.update = async change => { if (!held) { held = true; entered.release(); await gate.promise; } return update(change); };
  const leaf = f.app.workspace.getLeaf("tab"); await leaf.setViewState({ type: "echoink-iphone-shell" });
  try {
    await entered.promise;
    const ui = leaf.view.ui, navigate = ui.navigate.bind(ui), routes = [];
    ui.navigate = async (...args) => { routes.push(args[0]); return navigate(...args); };
    const attempted = mountGate(), viewNavigate = leaf.view.navigate.bind(leaf.view);
    leaf.view.navigate = route => { attempted.release(); return viewNavigate(route); };
    const requested = f.plugin.openIPhoneRoute({ kind: "agent", agentId: "sol" });
    await attempted.promise;
    assert.deepEqual(routes, [], "explicit navigation waits outside the initial restoration sequence");
    gate.release(); await Promise.all([leaf.opening, requested]);
    assert.equal(ui.shell.activePageId, "iphone-agent-sol");
    f.chat.querySelector(".ip-composer-model").click(); await Promise.resolve();
    assert.ok(f.chat.querySelector('[role="dialog"]'), "the first model panel survives completed initial navigation");
    await Promise.resolve(); assert.ok(f.chat.querySelector('[role="dialog"]'));
  } finally { gate.release(); f.store.update = update; await f.close(); }
});

await test("native iPad Agent navigation and resume wait for initial mount while the central workbench stays intact", async () => {
  const f = await nativeMountFixture(true), gate = mountGate();
  const home = await f.plugin.ipadNavigation.openHome(); await home.opening; const content = f.home.firstElementChild;
  const snapshot = f.services.agents.snapshot.bind(f.services.agents); let mounts = 0;
  f.services.agents.snapshot = async () => { mounts++; await gate.promise; return snapshot(); };
  const leaf = f.app.workspace.getRightLeaf(false); await leaf.setViewState({ type: "echoink-ipad-agent-shell" });
  const ui = leaf.view.ui, navigate = ui.navigate.bind(ui), calls = [];
  ui.navigate = async route => { calls.push("navigate"); return navigate(route); };
  ui.resumeTask = async () => { calls.push("resume"); };
  try {
    const repeated = leaf.view.onOpen(), requested = leaf.view.navigate({ kind: "agent", agentId: "sol" }), resumed = leaf.view.resumeTask("fixture-task");
    assert.equal(mounts, 1); assert.deepEqual(calls, []);
    gate.release(); await Promise.all([leaf.opening, repeated, requested, resumed]);
    assert.deepEqual(calls, ["navigate", "resume"]); assert.equal(mounts, 1);
    assert.equal(f.home.firstElementChild, content); assert.equal(ui.shell.activePageId, "ipad-agent-sol");
  } finally { gate.release(); f.services.agents.snapshot = snapshot; await f.close(); }
});

await test("native iPad workbench module and search requests wait for its initial mount", async () => {
  const f = await nativeMountFixture(true), gate = mountGate();
  const first = await f.plugin.ipadNavigation.openHome(); await first.opening;
  const prototype = Object.getPrototypeOf(first.view.ui), mount = prototype.mount; await first.detach();
  let mounts = 0; prototype.mount = async function () { mounts++; await gate.promise; return mount.call(this); };
  const leaf = f.app.workspace.getLeaf("tab"); await leaf.setViewState({ type: "echoink-ipad-workbench-shell" });
  const ui = leaf.view.ui, calls = []; ui.openModule = async module => { calls.push(module); }; ui.openSearch = async () => { calls.push("search"); };
  try {
    const repeated = leaf.view.onOpen(), module = leaf.view.openModule("todos"), search = leaf.view.openSearch();
    assert.equal(mounts, 1); assert.deepEqual(calls, []);
    gate.release(); await Promise.all([leaf.opening, repeated, module, search]);
    assert.deepEqual(calls, ["todos", "search"]); assert.equal(mounts, 1); assert.equal(ui.shell.activePageId, "ipad-home");
  } finally { gate.release(); prototype.mount = mount; await f.close(); }
});

await test("iPad retained default detail synchronizes Header without replacing focus or body", async () => {
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok"));
  const root = dom.window.document.querySelector("#app"); let width = 800;
  Object.defineProperty(root, "clientWidth", { get: () => width, configurable: true });
  const ui = new MobileUI(root, { app: state.app, isTablet: true, settingsOnly: true, store: state.store, runtime: state.runtime, settings: () => state.config, saveSettings: async () => {}, openNote: async () => {}, beginRender() {}, renderMarkdown() {} });
  try {
    ui.mount(); assert.equal(root.dataset.page, "settings");
    for (let round = 0; round < 2; round++) {
      width = 800;
      const body = root.querySelector(".em-body"), toggle = body.querySelector("input");
      toggle.focus(); assert.equal(root.dataset.page, "basic");
      assert.equal(root.querySelector(".em-body"), body); assert.equal(dom.window.document.activeElement, toggle);
      assert.equal(root.querySelector(".em-header .em-title").textContent, "基础设置");
      width = 460; root.querySelector('[aria-label="返回"]').click();
      assert.equal(root.dataset.page, "settings"); assert.ok(!root.querySelector('[aria-label="返回"]'));
    }
  } finally { ui.destroy(); delete root.clientWidth; }
});

await test("legacy mobile header and sidebar use the document that hosts the view", async () => {
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok"));
  const frame = dom.window.document.createElement("iframe"); dom.window.document.body.append(frame);
  const owner = frame.contentWindow, host = { exports: {} };
  vm.runInNewContext(hostBuild.outputFiles[0].text, { window: owner, document: owner.document, HTMLElement: owner.HTMLElement, SVGElement: owner.SVGElement, DOMParser: owner.DOMParser, module: host, exports: host.exports, console });
  const root = owner.document.createElement("div"); owner.document.body.append(root);
  Object.defineProperty(root, "clientWidth", { value: 820 });
  const ui = new MobileUI(root, { app: state.app, isTablet: true, settingsOnly: true, store: state.store, runtime: state.runtime, settings: () => state.config, saveSettings: async () => {}, openNote: async () => {}, beginRender() {}, renderMarkdown() {} });
  try {
    ui.mount();
    const header = root.querySelector(".em-header"), aside = root.querySelector(".em-sidebar");
    assert.deepEqual([header instanceof owner.HTMLElement, aside instanceof owner.HTMLElement], [true, true]);
  } finally { ui.destroy(); frame.remove(); }
});

await test("provider branded picker: every brand, nested cancel, keyboard, same-key retention and saved selection", async () => {
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok"));
  state.config.apiProviders[0].providerId = "deepseek";
  const root = dom.window.document.querySelector("#app"); let saved = 0;
  const ui = new MobileUI(root, { app: state.app, store: state.store, runtime: state.runtime, settings: () => state.config, saveSettings: async () => { saved++; }, openNote: async () => {}, beginRender() {}, renderMarkdown() {} }); ui.mount(); ui.showPage("providers");
  root.querySelector(".em-row").click(); const original = root.querySelector('[aria-label="API Key"]'); original.value = "synthetic-edited-key"; original.dispatchEvent(new dom.window.Event("input"));
  const trigger = root.querySelector(".em-provider-trigger"); assert.ok(trigger.querySelector("svg,img")); trigger.click();
  const options = [...root.querySelectorAll('[role="option"]')]; assert.equal(JSON.stringify(options.map(item => item.dataset.provider)), JSON.stringify(mobilePresets.map(item => item.id))); assert.ok(options.every(option => option.querySelector("svg,img"))); assert.equal(root.querySelector('[role="option"][aria-selected=true]').dataset.provider, "deepseek");
  root.querySelector(".em-provider-picker").dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); assert.equal(dom.window.document.activeElement.getAttribute("role"), "option");
  root.querySelector(".em-provider-picker").dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); assert.ok(root.querySelector('[role="dialog"]')); assert.equal(root.querySelector('[aria-label="API Key"]'), original); assert.equal(original.value, "synthetic-edited-key"); assert.equal(dom.window.document.activeElement, trigger);
  trigger.click(); root.querySelector('[role="option"][data-provider="deepseek"]').click(); assert.equal(root.querySelector('[aria-label="API Key"]'), original); assert.equal(original.value, "synthetic-edited-key");
  trigger.click(); root.querySelector('[role="option"][data-provider="kimi"]').click(); assert.equal(root.querySelector('[aria-label="API Key"]').value, "");
  const key = root.querySelector('[aria-label="API Key"]'); key.value = "synthetic-kimi-key"; key.dispatchEvent(new dom.window.Event("input"));
  [...root.querySelectorAll("button")].find(b => b.textContent.trim() === "保存").click(); await settle();
  assert.equal(saved, 1); assert.equal(state.config.apiProviders[0].providerId, "kimi"); assert.equal(state.config.apiProviders[0].apiKey, "synthetic-kimi-key"); ui.destroy();
});

await test("mobile full finance: same ledger, budget, plans, real workspace, CSV export and revoked write gate", async () => {
  const state = await setup("openai-completions", async () => answer("openai-completions", "ok")); let qualified = true;
  const access = { checkCapability: () => qualified, requireCapability: () => { if (!qualified) throw new Error("PRO_REQUIRED"); }, subscribe: () => () => {} };
  state.config.lifestyle.finance.enabled = true;
  const services = new MobileServices({ app: state.app, settings: state.config, store: state.store, runtime: state.runtime, accountService: access, navigation: {}, registerEvent() {}, showPage: async () => {}, saveSettings: async () => {} }, "plugin/mobile"); await services.initialize(); await services.initializeFinance();
  const service = services.lifestyle, finance = service.finance; await finance.initialize();
  const date = new Date(), month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2,"0")}`;
  await finance.saveBudgetChanges({ defaultBudget: { totalCents: 100000, allocations: {} }, overrides: [], removedMonths: [] });
  await finance.saveBillPlan({ id: "fixture-plan", name: "测试计划", budgetCents: 50000 });
  await finance.addManual({ date: `${month}-10 10:00:00`, merchant: "合成商户", category: "餐饮", kind: "expense", amountCents: 1234, status: "completed", account: "合成账户", description: "说明", currency: "CNY", note: "", billPlanId: "fixture-plan" });
  assert.equal(finance.entries().length, 1); assert.ok([...state.files.keys()].some(path => path.endsWith(".md") && path.includes("transactions"))); assert.ok(state.files.has("plugin/lifestyle.json"));
  const root = dom.window.document.querySelector("#app"); root.replaceChildren(); root.className = "echoink-lifestyle-view echoink-mobile-finance";
  const body = root.createDiv(); const workspace = new FinanceWorkspace(service); workspace.render(body);
  const click = label => [...root.querySelectorAll("button")].find(b => b.textContent.trim().startsWith(label)).click();
  click("明细"); assert.ok(root.textContent.includes("合成商户")); root.querySelector(".echoink-finance-export").click(); await settle();
  const exported = [...state.files.entries()].find(([path]) => path.endsWith(".csv")); assert.ok(exported); assert.ok(exported[1].includes("合成商户"));
  click("计划"); assert.ok(root.textContent.includes("月度预算")); assert.ok(root.textContent.includes("测试计划"), "special budgets live on the plan page"); click("报告"); assert.ok(root.textContent.includes("结账"));
  qualified = false; assert.equal(finance.accessState().canEnter, true); await assert.rejects(finance.saveBillPlan({ id: "other", name: "禁止", budgetCents: 5000 }), /PRO_REQUIRED/);
  workspace.detach(); root.replaceChildren(); await services.dispose();
});

await test("phone/tablet settings reuse all eight desktop SVGs in static mode", async () => {
  const expected = ["settings", "blocks", "key-round", "layout-list", "book-open-check", "clipboard-check", "list-todo", "feather"];
  assert.deepEqual(Object.values(SETTINGS_TAB_ICONS), expected);
  for (const isTablet of [false, true]) {
    const state = await setup("openai-completions", async () => answer("openai-completions", "ok"));
    const root = dom.window.document.querySelector("#app");
    const ui = new MobileUI(root, { app: state.app, isTablet, store: state.store, runtime: state.runtime, settings: () => state.config, saveSettings: async () => {}, openNote: async () => {}, beginRender() {}, renderMarkdown() {} });
    ui.mount(); ui.showPage("settings");
    const selector = `${isTablet ? ".em-sidebar" : ".em-body"} .em-row>.codex-settings-tab-icon`;
    assert.equal(root.querySelectorAll(selector).length, 8);
    for (const [index, iconName] of expected.entries()) {
      const icon = root.querySelectorAll(selector)[index];
      const desktop = dom.window.document.createElement("span");
      renderAnimatedSettingsTabIcon(desktop, iconName, null);
      assert.equal(icon.innerHTML, desktop.innerHTML, iconName);
      assert.ok(icon.querySelector("path"), "no circle-only fixture fallback");
      icon.parentElement.dispatchEvent(new dom.window.MouseEvent("mouseenter")); icon.parentElement.focus(); icon.parentElement.click();
      assert.equal(icon.classList.contains("is-animating"), false);
      assert.equal(icon.style.getPropertyValue("--echoink-tab-icon-delay"), "");
      ui.showPage("settings");
    }
    ui.showPage("settings");
    assert.equal(root.querySelector(".codex-settings-tab-icon.is-animating"), null);
    ui.destroy();
  }
});

await test("mobile account: SecretStorage identity concurrency, real signed lease, restart and failed logout clearing", async () => {
  const values = new Map(); let failWrites = false;
  const secret = { getSecret: id => values.get(id) ?? null, setSecret(id, value) { if (failWrites) throw new Error("fixture storage failure"); values.set(id, value); } };
  const [storage, concurrent] = await Promise.all([createMobileMembershipStorage(secret, "https://fixture.test"), createMobileMembershipStorage(secret, "https://fixture.test")]);
  const [identity, otherIdentity, sameIdentity] = await Promise.all([storage.identity(), concurrent.identity(), storage.identity()]);
  assert.deepEqual(identity, otherIdentity); assert.deepEqual(identity, sameIdentity);
  const storedIdentity = [...values.entries()].find(([key]) => key.endsWith("-identity"))[1];
  assert.deepEqual(JSON.parse(storedIdentity), JSON.parse(JSON.stringify(identity)));
  const signer = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const publicKey = await webcrypto.subtle.exportKey("jwk", signer.publicKey);
  const now = Date.now(); const calls = []; let activated = false, offline = false;
  const transport = async (path, method, body, token) => {
    calls.push({ path, method, body });
    if (offline) throw new Error("fixture offline");
    if (path === "/api/products") return { products: [] };
    if (path === "/api/auth/code") return {};
    if (path === "/api/auth/login") { assert.equal(body.method, "code"); return { token: "fixture-secret-token" }; }
    if (path === "/api/auth/logout") { assert.equal(token, "fixture-secret-token"); return {}; }
    if (path === "/api/account") return { id: "fixture", email: "fixture@example.test", name: "Fixture", joinedAt: "2026-10-11", avatar: null, passwordSet: false };
    if (path === "/api/membership") return { state: "active", planId: "year", deviceLimit: 3, devices: activated ? [{ id: "device-fixture", name: "手机实例", platform: "Obsidian", verified: now }] : [], capabilities: ["finance.export"], serverTime: now };
    if (path === "/api/devices/challenge") return { challengeId: "challenge", nonce: "fixture-nonce" };
    if (path === "/api/devices/lease" && !activated) throw new MembershipApiError("DEVICE_REVOKED");
    if (path === "/api/devices/activate" || path === "/api/devices/lease") {
      const verifyKey = await webcrypto.subtle.importKey("jwk", body.publicKey, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
      assert.ok(await webcrypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, verifyKey, Buffer.from(body.signature, "base64url"), new TextEncoder().encode("echoink-device-v1\nchallenge\nfixture-nonce")));
      activated = true;
      const claims = { schema: 1, iss: "echoink", sub: "fixture", deviceId: "device-fixture", keyHash: await keyHash(body.publicKey), capabilities: ["finance.export"], major: 2, iat: now, exp: now + 3600000 };
      const parts = [Buffer.from(JSON.stringify({ alg: "ES256", typ: "JWT", kid: "fixture" })).toString("base64url"), Buffer.from(JSON.stringify(claims)).toString("base64url")];
      const payload = parts.join(".");
      const signature = Buffer.from(await webcrypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signer.privateKey, new TextEncoder().encode(payload))).toString("base64url");
      return { lease: payload + "." + signature, deviceId: "device-fixture", serverTime: now };
    }
    if (path === "/api/keys") return { keys: [{ kid: "fixture", alg: "ES256", publicKey }] };
    throw new Error("unexpected fixture path " + path);
  };
  const makeService = adapter => new AccountService(adapter, transport, "https://fixture.test", () => {}, "https://fixture.test", () => "missing");
  const account = makeService(storage); await account.initialize();
  await account.actions.requestCode({ email: "fixture@example.test", purpose: "login" });
  await account.actions.signIn({ email: "fixture@example.test", method: "code", credential: "123456" });
  assert.equal(account.read().membership.state, "device-required"); assert.equal(account.checkCapability("finance.export"), false);
  await account.actions.activateDevice("手机实例"); assert.equal(account.checkCapability("finance.export"), true);
  assert.equal(account.checkCapability("finance.analysis.generate"), false);
  account.dispose(); offline = true;
  const restoredStorage = await createMobileMembershipStorage(secret, "https://fixture.test");
  const restored = makeService(restoredStorage); await restored.initialize();
  assert.equal(restored.checkCapability("finance.export"), true); assert.equal(restored.read().membership.state, "offline-valid");
  offline = false; failWrites = true;
  const before = calls.filter(call => call.path === "/api/auth/logout").length;
  await assert.rejects(restored.actions.signOut(), /安全存储未保存成功/);
  assert.equal(calls.filter(call => call.path === "/api/auth/logout").length, before + 1);
  assert.equal(restored.checkCapability("finance.export"), false); assert.equal(restored.read().identity, null); assert.equal(restoredStorage.persistent, false);
  assert.match(restored.read().storageNotice, /本次运行/);
  failWrites = false; await restored.actions.signOut();
  assert.deepEqual(JSON.parse([...values.entries()].find(([key]) => key.endsWith("-state"))[1]), {});
  assert.equal([...values.entries()].find(([key]) => key.endsWith("-identity"))[1], storedIdentity);
  restored.dispose();
  const transient = await createMobileMembershipStorage(undefined, "fixture"); assert.equal(transient.persistent, false);
  const [temporaryA, temporaryB] = await Promise.all([transient.identity(), transient.identity()]); assert.deepEqual(temporaryA, temporaryB);
});

await test("mobile finance Skill files: desktop customization, disabled metadata, queued atomic usage and failure", async () => {
  const host = createHost({ ".echoink/resources/skills/finance-analysis/SKILL.md": "用户已有财务 Skill", ".echoink/resources/skill-state.json": JSON.stringify({ schema: "echoink.skill-runtime.v1", unowned: true, records: { "finance-analysis": { status: "active", lastUsedAt: null, usageCount: 2, contentHash: "preserved" } } }) });
  const store = new MobileStore(host.adapter, "plugin/mobile", "fixture-instance"); await store.load(); const config = settings();
  const services = new MobileServices({ app: host.app, settings: config, store, runtime: { setCapabilities() {} }, navigation: {}, registerEvent() {}, showPage: async () => {}, saveSettings: async () => {} }, "plugin/mobile");
  assert.equal((await services.readEchoInkBuiltinSkill("finance-analysis")).content, "用户已有财务 Skill");
  const coordinator = services.getSkillRuntimeCoordinator(); await Promise.all([coordinator.recordUse("finance-analysis"), coordinator.recordUse("finance-analysis")]);
  const saved = host.files.get(".echoink/resources/skill-state.json"), state = JSON.parse(saved); assert.equal(state.records["finance-analysis"].usageCount, 4); assert.equal(state.unowned, true); assert.equal(state.records["finance-analysis"].contentHash, "preserved");
  host.adapter.rename = async () => { throw new Error("WRITE_FAILED"); }; await assert.rejects(coordinator.recordUse("finance-analysis"), /WRITE_FAILED/); assert.equal(host.files.get(".echoink/resources/skill-state.json"), saved);
  config.resources.catalog.push({ id: "echoink-local:skill:finance-analysis", kind: "skill", enabled: false, metadata: { resourceId: "finance-analysis" } });
  await assert.rejects(services.requireAvailableEchoInkSkill("finance-analysis"), /停用/);
});

await test("finance DataAdapter: same root, queued writes, failure rollback, unknown fields, legacy backup and restart", async () => {
  const host = createHost({ "custom/lifestyle.json": JSON.stringify({ version: 1, unowned: { keep: true }, financeEntries: [{ id: "legacy" }] }) });
  const store = mobileLifestyleStore(host.adapter, "custom/lifestyle.json"); await store.initialize();
  await store.retainLegacyFinanceBackup(); const backup = host.files.get("custom/lifestyle.json.finance-legacy-backup.json");
  await Promise.all([store.update(d => { d.budgets.push({ month: "2026-10", totalCents: 5000, allocations: {} }); }), store.update(d => { d.financeBillPlans.push({ id: "plan", name: "计划", budgetCents: 6000 }); })]);
  const before = JSON.stringify(store.snapshot()), bytes = host.files.get("custom/lifestyle.json"), rename = host.adapter.rename;
  host.adapter.rename = async () => { throw new Error("WRITE_FAILED"); };
  await assert.rejects(store.update(d => { d.budgets = []; }), /WRITE_FAILED/);
  assert.equal(JSON.stringify(store.snapshot()), before); assert.equal(host.files.get("custom/lifestyle.json"), bytes); assert.ok(![...host.files.keys()].some(p => p.endsWith(".tmp")));
  host.adapter.rename = rename; await store.update(d => { d.reports = []; }); await store.retainLegacyFinanceBackup(); assert.equal(host.files.get("custom/lifestyle.json.finance-legacy-backup.json"), backup);
  const reopened = mobileLifestyleStore(host.adapter, "custom/lifestyle.json"); await reopened.initialize(); assert.equal(reopened.snapshot().unowned.keep, true); assert.equal(reopened.snapshot().budgets.length, 1); assert.equal(reopened.snapshot().financeBillPlans[0].id, "plan");
  for (const text of ["", "abc", "中文😀", "a".repeat(1000000)]) assert.equal(sha256Hex(text), createHash("sha256").update(text).digest("hex"));
});

await test("finance XLSX universal parser matches CSV in browser without Buffer or process", async () => {
  const rows = [["交易时间", "交易类型", "交易对方", "商品", "收/支", "金额(元)", "支付方式", "当前状态", "交易单号"], ["2026-10-10 10:00:00", "商户消费", "合成商户", "合成商品", "支出", "12.34", "零钱", "支付成功", "synthetic-1"]];
  const cell = (value, column, row) => `<c r="${String.fromCharCode(65 + column)}${row + 1}" t="inlineStr"><is><t>${value}</t></is></c>`;
  const sheet = `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.map((values, row) => `<row r="${row + 1}">${values.map((v, c) => cell(v, c, row)).join("")}</row>`).join("")}</sheetData></worksheet>`;
  const zip = zipSync({ "xl/workbook.xml": strToU8('<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="账单" sheetId="1" r:id="rId1"/></sheets></workbook>'), "xl/_rels/workbook.xml.rels": strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'), "xl/worksheets/sheet1.xml": strToU8(sheet) });
  const xlsx = await readFinanceBill(zip, "bill.xlsx", "wechat"), csv = await readFinanceBill(new TextEncoder().encode(rows.map(row => row.join(",")).join("\n")), "bill.csv", "wechat");
  assert.equal(xlsx[0].entry.amountCents, 1234); const normalize = rows => JSON.parse(JSON.stringify(rows)).map(row => { delete row.entry.id; return row; }); assert.deepEqual(normalize(xlsx), normalize(csv));
});

await test("finance independent inference: both protocols, secret redaction, cancellation and late response", async () => {
  for (const protocol of ["openai-completions", "openai-responses"]) {
    const config = settings(protocol), provider = config.apiProviders[0]; let sent;
    const value = await mobileGenerateText(provider, provider.models[0], async request => { sent = JSON.parse(request.body); return answer(protocol, "独立财务分析"); }, "财务系统", "本月资料", 1800, new AbortController().signal);
    assert.equal(value, "独立财务分析"); assert.ok(!sent.tools); assert.equal((sent.messages ?? sent.input).filter(m => m.role === "user").length, 1);
    const controller = new AbortController(); let finish;
    const pending = mobileGenerateText(provider, provider.models[0], () => new Promise(resolve => { finish = resolve; }), "sys", "data", 1800, controller.signal);
    await settle(); controller.abort(); await assert.rejects(pending, /已停止/); finish(answer(protocol, "迟到")); await settle();
    await assert.rejects(mobileGenerateText(provider, provider.models[0], async () => ({ status: 401, json: { error: { message: provider.apiKey } } }), "sys", "data", 1800, new AbortController().signal), error => !error.message.includes(provider.apiKey));
  }
});

await test("mobile identity persists the same temporary key when SecretStorage recovers", async () => {
  const values = new Map(); let failed = true;
  const port = { getSecret: id => values.get(id) ?? null, setSecret: (id, value) => { if (failed) throw new Error("WRITE_FAILED"); values.set(id,value); } };
  const temporary = await createMobileMembershipStorage(port, "recovering-port"); assert.equal(temporary.persistent, false);
  const first = await temporary.identity(); failed = false;
  const recovered = await createMobileMembershipStorage(port, "recovering-port"); assert.equal(recovered.persistent, true); assert.deepEqual(await recovered.identity(), first);
  assert.deepEqual(JSON.parse([...values.entries()].find(([id]) => id.endsWith("-identity"))[1]), JSON.parse(JSON.stringify(first)));
  const restartedPort = { getSecret: id => values.get(id) ?? null, setSecret: (id,value) => values.set(id,value) };
  const restarted = await createMobileMembershipStorage(restartedPort, "recovering-port"); assert.equal(JSON.stringify(await restarted.identity()), JSON.stringify(first));
});

for (const platform of [{ isMobileApp: true, isMobile: true, isTablet: false }, { isMobileApp: true, isMobile: false, isTablet: true }]) await test(`production mobile bundle initializes without Node: ${platform.isTablet ? "tablet desktop UI" : "phone"}`, async () => {
  const code = productionCode; const host = createHost(); const imported = []; const commands = [], extensions = [];
  class Plugin {
    constructor() { this.app = host.app; this.manifest = { id: "codex-echoink", dir: "plugin" }; }
    async loadData() { return { desktopUnknown: { keep: true } }; }
    async saveData() {}
    registerEditorExtension() {}
    registerMarkdownPostProcessor() {}
    registerEvent() {}
    register() {}
    registerDomEvent() {}
    registerInterval(id) { this.interval = id; }
    registerView(type, factory) { this.factory = factory; }
    registerExtensions(values, type) { extensions.push({ values: [...values], type }); }
    addRibbonIcon() { return dom.window.document.createElement("button"); }
    addCommand(command) { commands.push(command.id); }
  }
  class Component {}
  const exports = { exports: {} };
  const context = vm.createContext({ module: exports, exports: exports.exports, window: dom.window, document: dom.window.document, URL, TextEncoder, TextDecoder, AbortController, structuredClone, crypto: webcrypto, btoa, atob, Blob, FormData, Response, console, setTimeout, clearTimeout,
    require(id) { if (editorLibraries.has(id)) return requireEditorLibrary(id); imported.push(id); if (id !== "obsidian") throw new Error(`Node loaded on mobile: ${id}`); return { Platform: platform, Plugin, ItemView: class {}, FileView: obsidian.exports.FileView, Component, Modal: class {}, TFile: FixtureTFile, TFolder: obsidian.exports.TFolder, Notice: class {}, requestUrl() { throw new Error("startup requested provider"); } }; }
  });
  vm.runInContext(code, context); const MobilePlugin = exports.exports.default ?? exports.exports; const plugin = new MobilePlugin(); await plugin.onload();
  for (const id of ["insert-gallery", "group-selected-images", "split-gallery"]) assert.ok(commands.includes(id), `Mobile gallery command missing: ${id}`);
  assert.ok(commands.includes("open-echoink-mobile")); assert.ok(plugin.store); assert.equal(plugin.settings.apiProviders.length, 0);
  assert.ok(extensions.some(entry => entry.values.includes("html") && entry.type === "echoink-workspace-preview"), "HTML must have a registered FileView rather than relying on file-open");
  assert.ok(imported.every(id => id === "obsidian")); assert.equal(vm.runInContext("typeof process + ':' + typeof Buffer", context), "undefined:undefined");
  const initialProfile = await plugin.services.readAgentProfile();
  const savedProfile = await plugin.services.saveAgentProfile({ identity: { displayName: "生产墨墨😀", avatar: { kind: "preset", presetId: "lin" } }, templateId: "executor" }, initialProfile.version);
  assert.equal(savedProfile.identity.displayName, "生产墨墨😀"); assert.equal(savedProfile.templateId, "executor");
  assert.equal(plugin.services.agentIdentity.revision, savedProfile.identity.revision);
  const sol = plugin.settings.agentRegistry.agents.find(agent => agent.id === "sol");
  assert.equal(sol.name, "生产墨墨😀"); assert.equal(sol.styleId, "execution"); assert.equal(sol.avatar.presetId, "lin");
  for (const file of ["AGENT.md", "agent-identity.json", "agent-self-meta.json"]) assert.equal(host.files.has(`.echoink/agents/echoink/${file}`), false, "Registry saves do not create a second legacy identity");
  assert.equal(JSON.stringify(savedProfile.profile), JSON.stringify((await plugin.services.readAgentProfile()).profile));
  assert.match(await plugin.services.context(), /生产墨墨😀/u);
  assert.match(await plugin.services.context(), /最短行动链/u);
  plugin.onunload(); dom.window.clearInterval(plugin.interval);
});
// Exercise the production bootstrap with the same SecretStorage key contract as iPad.
for (const platform of [{ isMobileApp: true, isMobile: true, isTablet: false }, { isMobileApp: true, isMobile: false, isTablet: true }]) {
  for (const mode of ["native-key-limit", "secret-unavailable", "secret-property-unavailable", "both-unavailable"]) await test(`production mobile task identity ${mode}: ${platform.isTablet ? "iPad" : "iPhone"}`, async () => {
    const code = productionCode, host = createHost(), views = [], commands = [], notices = [], reads = [], factories = new Map();
    const read = host.adapter.read.bind(host.adapter); host.adapter.read = async path => { reads.push(path); return read(path); };
    if (mode !== "native-key-limit") host.app.secretStorage = { getSecret() { throw new Error("SECURE_UNAVAILABLE"); }, setSecret() { throw new Error("SECURE_UNAVAILABLE"); } };
    if (mode === "secret-property-unavailable") Object.defineProperty(host.app, "secretStorage", { get() { throw new Error("SECRET_PORT_UNAVAILABLE"); } });
    if (mode === "both-unavailable") {
      host.app.loadLocalStorage = () => { throw new Error("LOCAL_UNAVAILABLE"); };
      host.app.saveLocalStorage = () => { throw new Error("LOCAL_UNAVAILABLE"); };
    }
    class Plugin {
      constructor() { this.app = host.app; this.manifest = { id: "codex-echoink", dir: "plugin" }; }
      async loadData() { return { autoOpenHome: false }; }
      async saveData() {}
      registerEditorExtension() {} registerMarkdownPostProcessor() {} registerEvent() {} register() {} registerDomEvent() {}
      registerInterval(id) { this.interval = id; }
      registerView(type, factory) { views.push(type); factories.set(type, factory); }
      registerExtensions() {}
      addRibbonIcon() { return dom.window.document.createElement("button"); } addCommand(command) { commands.push(command.id); }
    }
    class NativeItemView {
      constructor() { this.app = host.app; this.containerEl = dom.window.document.createElement("div"); this.contentEl = this.containerEl; }
      async open(parent) { parent.append(this.containerEl); await this.onOpen(); }
    }
    const exports = { exports: {} }, context = vm.createContext({ module: exports, exports: exports.exports, window: dom.window, document: dom.window.document, URL, TextEncoder, TextDecoder, AbortController, structuredClone, crypto: webcrypto, btoa, atob, Blob, FormData, Response, console, setTimeout, clearTimeout,
      require(id) { if (editorLibraries.has(id)) return requireEditorLibrary(id); assert.equal(id, "obsidian"); return { Platform: platform, Plugin, ItemView: NativeItemView, FileView: obsidian.exports.FileView, Component: class {}, Modal: class {}, TFile: FixtureTFile, TFolder: obsidian.exports.TFolder, Notice: class { constructor(message) { notices.push(message); } }, requestUrl() { throw new Error("startup requested Provider"); } }; }
    });
    vm.runInContext(code, context); const MobilePlugin = exports.exports.default ?? exports.exports, plugin = new MobilePlugin();
    try {
      await plugin.onload(); await settle();
      assert.ok(commands.includes("open-echoink-mobile")); assert.ok(views.length >= 4);
      assert.ok(plugin.services.lifestyle); assert.ok(plugin.accountService);
      if (platform.isTablet) {
        const view = factories.get("echoink-ipad-settings-shell")({ app: host.app });
        let opened = false; view.onOpen = async () => { opened = true; };
        await view.open(dom.window.document.body);
        assert.equal(opened, true, "settings navigation must not override the native View.open lifecycle");
        const categories = []; view.ui = { open: async category => categories.push(category) };
        await view.openCategory("caps"); assert.deepEqual(categories, ["caps"]); view.containerEl.remove();
      }

      if (mode === "both-unavailable") {
        assert.match(plugin.store.unavailableReason, /本机任务标识/);
        await assert.rejects(plugin.store.createSession(), /本机任务标识/);
        await assert.rejects(plugin.runtime.sendNew("sol", "should not run"), /本机任务标识/);
        const snapshot = await plugin.workbench.load(); assert.ok(snapshot.issues.includes(plugin.store.unavailableReason)); assert.equal(snapshot.signals.length, 0);
        assert.equal([...host.writes, ...reads].some(path => /mobile\/devices\/|mobile\/workbench-/u.test(path)), false, "no anonymous task/usage/observation partition is read or written");
        await plugin.services.getTodoStore().addTodo({ title: "独立模块仍可用" });
        assert.ok(host.writes.some(path => path.endsWith("待办.md")), "independent to-do storage remains usable");
        const memory = plugin.services.memory, memorySettings = memory.readSettings();
        memorySettings.dreamRunsPerDay = 2;
        await memory.saveSettings(memorySettings);
        assert.equal(memory.readSettings().dreamRunsPerDay, 2, "independent Memory settings remain writable");
        const beforeDream = host.writes.length;
        await assert.rejects(memory.runDream(), /本机任务标识/);
        assert.equal(host.writes.length, beforeDream, "an ephemeral shell never writes a Dream owner");
        await assert.rejects(memory.saveSettings({ ...memory.readSettings(), memoryEnabled: !plugin.store.memoryEnabled }), /本机任务标识/);
        assert.equal(memory.readSettings().dreamRunsPerDay, 2);
      } else {
        assert.equal(plugin.store.unavailableReason, undefined);
        const id = plugin.store.instanceId;
        assert.match(id, /^[0-9a-f-]{36}$/u); assert.ok(host.files.has(`plugin/mobile/devices/${id}/state.json`));
        // The normal storage scenarios assert exact local key and restart identity.
        assert.ok(host.writes.every(path => !path.includes("undefined")));
      }
      assert.equal(notices.some(text => String(text).startsWith("EchoInk 未能启动")), false);
      await plugin.runtime.shutdown("plugin_disabled");
    } finally { plugin.onunload(); dom.window.clearInterval(plugin.interval); }
  });
}

await mobileStartupConflictScenarios({ code: productionCode, dom, test, FileView: obsidian.exports.FileView });

console.log(`${passed} mobile integration checks passed (real Pi Agent; Provider and Obsidian API fixtures).`);
await import("./mobile-expert-tests.mjs");
