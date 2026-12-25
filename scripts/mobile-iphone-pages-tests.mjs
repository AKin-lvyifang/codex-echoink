import { installMobileDomHost } from "./mobile-dom-test-host.mjs";
import assert from "node:assert/strict";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { JSDOM } from "jsdom";
import esbuild from "esbuild";
import { mobileBuildOptions } from "./mobile-build.mjs";

const { entryPoints: _entryPoints, ...options } = mobileBuildOptions();
const bundle = await esbuild.build({ ...options, stdin: { contents: `
  export * from "./src/ui/iphone/workbench-pages";
  export { mountPhoneLife } from "./src/ui/iphone/life";
  export { IPhoneShell } from "./src/ui/iphone/shell";
  export { normalizeLifeSettings } from "./src/home/life/settings";
`, resolveDir: process.cwd(), loader: "ts" } });
const dom = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true, url: "https://iphone-pages.invalid" });
const notices = [];
const { window } = dom, { document } = window, module = { exports: {} };
window.HTMLElement.prototype.scrollIntoView = function () {};
vm.runInNewContext(bundle.outputFiles[0].text, { module, exports: module.exports, document, window, console,
  crypto: webcrypto, structuredClone, DOMException, TextEncoder, TextDecoder, AbortController, URL, setTimeout, clearTimeout, atob, btoa,
  HTMLElement: window.HTMLElement, Element: window.Element, MutationObserver: window.MutationObserver,
  require(name) { assert.equal(name, "obsidian", `Unexpected Node dependency: ${name}`); return { Modal: class {}, Notice: class { constructor(message) { notices.push(message); } }, setIcon(element, icon) { element.dataset.icon = icon; } }; }
});
const { createAgentFormPage, mountPhoneLife, IPhoneShell, normalizeLifeSettings } = module.exports;
installMobileDomHost(window);
window.HTMLElement.prototype.setAttr = window.HTMLElement.prototype.setAttribute;
window.HTMLElement.prototype.addClass = function (...names) { this.classList.add(...names); };
window.HTMLElement.prototype.toggleClass = function (name, active) { this.classList.toggle(name, active); };
const flush = () => new Promise(resolve => setTimeout(resolve, 0));
let passed = 0;
async function test(name, action) { await action(); passed++; console.log(`OK ${name}`); }
function fixture() {
  let registry = { schemaVersion: 1, legacyMigrationVersion: 1, agents: [
    { id: "sol", name: "总助", avatar: { kind: "preset", presetId: "sol" }, position: "总助", styleId: "execution", disabledCapabilityIds: ["hidden-desktop-capability"] },
    { id: "organizer", name: "整理员", avatar: { kind: "custom", dataUrl: "data:image/webp;base64,AA==" }, position: "整理资料", styleId: "analysis", capabilityIds: ["knowledge", "hidden-desktop-capability"] }
  ], moduleOwners: { journal: "sol", todos: "sol", finance: "sol", "knowledge-base": "organizer", "english-diary": "sol", "pdf-reading": "sol", review: "organizer" } };
  let version = "v1", writes = 0, backs = 0, removals = 0, failure, page;
  const errors = [], settings = { resources: { catalog: [], mcpConnections: {} }, get agentRegistry() { return registry; } };
  const root = document.createElement("main"); root.className = "echoink-iphone"; document.body.append(root);
  const context = { document, navigate: async () => {}, error(error) { errors.push(error); }, shell: { activePageId: "iphone-agent-form", async back() { if (await page.canLeave()) backs++; return true; } },
    host: { settings: () => settings, agents: { async snapshot() { return structuredClone({ registry, version }); }, async update(change, expected) {
      writes++; assert.equal(expected, version); if (failure) throw failure;
      const candidate = structuredClone(registry); change(candidate); registry = candidate; version = "v2"; return structuredClone({ registry, version });
    } }, services: { async refreshAgentIdentity() {}, async removeAgent() { removals++; } } }
  };
  return { context, root, get registry() { return registry; }, get writes() { return writes; }, get backs() { return backs; }, get removals() { return removals; }, errors,
    fail(error) { failure = error; }, async form(id) { page = createAgentFormPage(context, id); root.append(page.content, page.footer); await flush(); return page; },
    dispose() { page?.dispose(); root.remove(); } };
}
function input(element, value) { element.value = value; element.dispatchEvent(new window.Event("input", { bubbles: true })); }
function button(root, text) { const found = [...root.querySelectorAll("button")].find(button => button.textContent.trim() === text); assert.ok(found, `Button ${text} exists`); return found; }

try {
  await test("new Agent preset only prefills until one atomic save", async () => {
    const fixtureState = fixture(); await fixtureState.form();
    assert.equal(fixtureState.root.querySelectorAll(".ip-avatar-option").length, 15);
    fixtureState.root.querySelector(".ip-preset").click(); await flush();
    assert.equal(fixtureState.writes, 0); assert.equal(fixtureState.registry.agents.length, 2);
    const inputs = fixtureState.root.querySelectorAll("input[type=text]"); assert.equal(inputs[0].value, "整理员");
    input(inputs[0], "新整理员"); button(fixtureState.root, "创建").click(); await flush();
    assert.equal(fixtureState.writes, 1); assert.equal(fixtureState.backs, 1); assert.equal(fixtureState.registry.agents.length, 3);
    const created = fixtureState.registry.agents.find(agent => agent.name === "新整理员"); assert.ok(created);
    assert.equal(fixtureState.registry.moduleOwners["knowledge-base"], created.id);
    assert.equal(fixtureState.registry.moduleOwners.review, "organizer"); fixtureState.dispose();
  });
  await test("editing preserves custom avatar and unshown capabilities/owner", async () => {
    const fixtureState = fixture(); await fixtureState.form("organizer");
    assert.equal(fixtureState.root.querySelectorAll(".ip-avatar-option").length, 15);
    assert.ok(fixtureState.root.querySelector(".ip-agent-avatar-preview img")?.getAttribute("src")?.startsWith("data:"), "current custom avatar remains visible without becoming a preset");
    input(fixtureState.root.querySelector("input[type=text]"), "资料整理"); button(fixtureState.root, "保存").click(); await flush();
    const saved = fixtureState.registry.agents.find(agent => agent.id === "organizer"); assert.equal(saved.name, "资料整理");
    assert.ok(saved.capabilityIds.includes("hidden-desktop-capability")); assert.equal(saved.avatar.kind, "custom");
    assert.equal(fixtureState.registry.moduleOwners.review, "organizer"); assert.equal(fixtureState.writes, 1); fixtureState.dispose();
  });
  await test("save conflict retains exact typed input and does not navigate", async () => {
    const fixtureState = fixture(); await fixtureState.form("organizer"); fixtureState.fail(new Error("Agent 配置已变化"));
    input(fixtureState.root.querySelector("input[type=text]"), "未保存的新名字"); button(fixtureState.root, "保存").click(); await flush();
    assert.equal(fixtureState.root.querySelector("input[type=text]").value, "未保存的新名字");
    assert.match(fixtureState.root.querySelector(".ip-error").textContent, /Agent 配置已变化/u);
    assert.equal(fixtureState.backs, 0); assert.equal(fixtureState.registry.agents[1].name, "整理员");
    assert.equal(button(fixtureState.root, "保存").disabled, false); fixtureState.dispose();
  });
  await test("dirty leave is inline and can keep editing or discard", async () => {
    const fixtureState = fixture(); const page = await fixtureState.form("organizer");
    assert.equal(await page.canLeave(), true); input(fixtureState.root.querySelector("input[type=text]"), "还没保存");
    const keep = page.canLeave(); button(fixtureState.root, "继续编辑").click(); assert.equal(await keep, false);
    assert.equal(fixtureState.root.querySelector("input[type=text]").value, "还没保存");
    const discard = page.canLeave(); button(fixtureState.root, "放弃修改").click(); assert.equal(await discard, true);
    assert.equal(fixtureState.writes, 0); fixtureState.dispose();
  });
  await test("general assistant has no remove action and disabled hidden grant survives", async () => {
    const fixtureState = fixture(); await fixtureState.form("sol"); assert.equal(fixtureState.root.querySelector(".ip-danger-zone"), null);
    input(fixtureState.root.querySelector("input[type=text]"), "我的总助"); button(fixtureState.root, "保存").click(); await flush();
    assert.ok(fixtureState.registry.agents[0].disabledCapabilityIds.includes("hidden-desktop-capability")); assert.equal(fixtureState.removals, 0); fixtureState.dispose();
  });
  await test("custom Agent removal uses the handoff service after inline confirmation", async () => {
    const fixtureState = fixture(); await fixtureState.form("organizer"); button(fixtureState.root, "删除 Agent").click();
    assert.equal(fixtureState.removals, 0); button(fixtureState.root, "删除并交通才").click(); await flush();
    assert.equal(fixtureState.removals, 1); assert.equal(fixtureState.writes, 0); assert.equal(fixtureState.backs, 1); fixtureState.dispose();
  });
  await test("Life and Work share the page, locked panels open benefits, and corrections update the diagram", async () => {
    const { root, context, errors } = fixture();
    const shell = context.shell = new IPhoneShell(root);
    const content = document.createElement("div"), header = document.createElement("header"), work = document.createElement("div"), life = document.createElement("div");
    content.append(header, work, life);
    const now = new Date(), day = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
    const state = { state: "ready", settings: normalizeLifeSettings(), watch: { state: "locked" }, finance: { state: "locked" },
      autoDiary: { state: "off" }, isXiaoecho: true, upcomingTodos: [],
      days: [{ day, mood: "anxious", evidence: [] }], footprint: { year: now.getFullYear(), days: [], recordedDays: 1, activeDaysThisYear: 1 },
      conclusions: [{ id: "m", revision: 1, kind: "mood", mood: "anxious", text: "这周有些焦虑。", evidence: [] }] };
    let changed, route, saved, fail = true, prompted = false;
    const update = next => { Object.assign(state, next); changed(); };
    const original = structuredClone(state);
    const port = {
      async read() { return state; }, subscribe(cb) { changed = cb; return () => { changed = undefined; }; },
      async setWatch(on) { if (on) update({ watch: { state: "loading" } }); },
      async setAutoDiary() { update({ autoDiary: { state: "running", day } }); },
      async retryAutoDiary() { update({ autoDiary: { state: "done", day, path: "journal.md" } }); },
      async correctConclusion({ mood }) { update({ conclusions: [{ ...state.conclusions[0], mood, text: "", correctionId: "c" }], days: [{ ...state.days[0], mood }] }); },
      async undoCorrection() { update({ days: original.days, conclusions: original.conclusions }); },
      async saveJot(text) { if (fail) throw Error("offline"); saved = text; }
    };
    Object.assign(context.host, { runtime: { life: port }, app: { loadLocalStorage: () => prompted, saveLocalStorage: () => { prompted = true; } },
      openLegacy: async name => { route = name; }, openNote: async path => { route = path; } });
    let insights = 0, observeVisibility;
    port.refreshInsights = async () => { insights++; };
    life.getClientRects = () => life.hidden ? [] : [{}];
    window.IntersectionObserver = class {
      constructor(notify) { observeVisibility = () => notify([{ isIntersecting: !life.hidden }]); }
      observe() {}
      disconnect() {}
    };
    const page = mountPhoneLife(context, header, work, life);
    shell.mount({ id: "iphone-home", title: "工作台", header: "content", content, footer: page.footer, dispose: page.dispose });
    const settle = async () => { for (let i = 0; i < 4; i++) await flush(); };
    const get = selector => root.querySelector(selector);
    try {
      await settle(); assert.equal(work.hidden, false); assert.equal(page.footer.hidden, true);
      document.dispatchEvent(new window.Event("visibilitychange")); assert.equal(insights, 0);
      button(header, "Life").click(); observeVisibility(); await settle(); assert.equal(insights, 1);
      document.dispatchEvent(new window.Event("visibilitychange")); assert.equal(insights, 2);
      assert.deepEqual(errors, []); assert.equal(work.hidden, true); assert.equal(page.footer.hidden, false);
      assert.match(life.textContent, /会消耗点数/); button(life, "开启").click(); await settle();
      assert.match(life.textContent, /正在补写/); update({ autoDiary: { state: "failed", day } }); await settle();
      button(life, "重试").click(); await settle(); button(life, "查看").click(); await settle(); assert.equal(route, "journal.md");
      for (const name of ["watch", "finance"]) {
        const panel = get(`[data-life-section="${name}"]`);
        assert.match(panel.textContent, /PRO/); panel.click(); await flush();
        assert.match(get('[role="dialog"]').textContent, /解锁 PRO 后使用/); button(root, "查看 PRO 权益").click(); await flush(); assert.equal(route, "account");
      }
      const watch = get(".echoink-life-watch");
      update({ watch: { state: "disabled" }, modelAvailable: false }); await settle();
      button(watch, "配置模型").click(); await settle(); assert.equal(route, "providers");
      update({ modelAvailable: true }); await settle();
      assert.match(watch.textContent, /笔记标题和标签、对话主题和个人画像.*小 echo 会消耗点数/);
      button(watch, "开启").click(); await settle(); assert.equal(watch.dataset.state, "loading");
      assert.doesNotMatch(get(".echoink-life-footprint").textContent, /今年.*字/);
      assert.equal(get(".echoink-life-persona-body").hidden, true);
      assert.ok(get(".echoink-life-mood-dot.is-anxious"));
      button(life, "修改").click(); get(".echoink-life-fix select").value = "calm"; button(life, "保存").click(); await settle();
      assert.match(life.textContent, /这周偏平静。/); assert.ok(get(".echoink-life-mood-dot.is-calm"));
      button(life, "撤销").click(); await settle(); assert.ok(get(".echoink-life-mood-dot.is-anxious"));
      button(root, "说点什么").click();
      const field = get(".ip-life-input"); assert.equal(document.activeElement, field);
      input(field, "饭后散步"); button(root, "保存").click(); await settle();
      assert.equal(field.value, "饭后散步"); assert.match(get(".ip-life-editor").textContent, /保留原文/);
      button(root, "取消").click(); button(root, "继续编辑").click(); assert.equal(get(".ip-life-input").value, "饭后散步");
      fail = false; button(root, "保存").click(); await settle();
      assert.equal(saved, "饭后散步"); assert.equal(get('[role="dialog"]'), null); assert.match(notices.at(-1), /随记已保存/);
      button(header, "工作").click(); assert.equal(work.hidden, false); assert.equal(life.hidden, true); assert.equal(page.footer.hidden, true);
      document.dispatchEvent(new window.Event("visibilitychange")); assert.equal(insights, 2);
      assert.deepEqual(errors, []);
    } finally { shell.dispose(); root.remove(); delete window.IntersectionObserver; }
    assert.equal(changed, undefined);
  });
  console.log(`${passed} iPhone page scenarios passed`);
} finally { dom.window.close(); }
