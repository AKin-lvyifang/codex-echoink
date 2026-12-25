import { installObsidianDom } from "./obsidian-dom";
import assert from "node:assert/strict";
import { AgentEditorController } from "../ui/codex-view/agent-editor";
import type { AgentEditorHost } from "../ui/codex-view/agent-editor-contract";
import { DEFAULT_SETTINGS, createApiProviderConfig } from "../settings/settings";
import { agentReasoningChoices } from "../agents/agent-model";
import type { AgentDefinition, AgentModuleId } from "../agents/types";
import type { EchoInkResource } from "../resources/types";
import { mcpToolCapabilityId, vaultSkillCapabilityId } from "../agents/capability-policy";
import { agentPersonaLength, getAgentPersonaTemplate } from "../agents/persona";

const settle = async () => { for (let pass = 0; pass < 3; pass++) await new Promise(resolve => setTimeout(resolve, 0)); };
const deferred = () => { let resolve!: () => void; const promise = new Promise<void>(done => { resolve = done; }); return { promise, resolve }; };

function assertCapabilityStructure(root: HTMLElement): string {
  const major = [...root.querySelectorAll(".echoink-agent-editor-major > h3")];
  assert.deepEqual(major.map(node => node.textContent), ["模型", "人格", "岗位知识", "负责的模块", "能用的能力"]);
  assert.equal(root.querySelectorAll(".echoink-agent-editor-resource-group").length, 1, "both capability groups share a single container");
  const group = root.querySelector<HTMLElement>(".echoink-agent-editor-resource-group")!;
  assert.equal(group.getAttribute("role"), "group");
  const labelledBy = group.getAttribute("aria-labelledby")!;
  assert.equal(major[4].id, labelledBy, "the shared group belongs to the capabilities heading");
  assert.equal(group.parentElement, major[4].parentElement);
  // 2026-11-25: module tools are built into every non-expert Agent, so only Skills and MCP remain.
  assert.equal(group.querySelectorAll(":scope > .echoink-agent-editor-resource-section").length, 2);
  assert.deepEqual([...group.querySelectorAll("h4")].map(node => node.textContent), ["技能", "MCP"]);
  const skillsHeading = [...group.querySelectorAll("h4")][0];
  assert.equal(skillsHeading.parentElement!.lastElementChild?.tagName, "BUTTON", "refresh stays at the end of the Skills heading row");
  assert.equal(root.querySelector(".echoink-agent-editor-identity .echoink-agent-editor-major"), null, "identity labels keep their existing hierarchy");
  return labelledBy;
}

export async function runAgentEditorTests(win: Window & typeof globalThis): Promise<void> {
  installObsidianDom(win);
  const create = function(this: HTMLElement, tag: string, options: any = {}) {
    const node = this.ownerDocument.createElement(tag); if (options.cls) node.className = options.cls;
    if (options.text !== undefined) node.textContent = options.text;
    for (const [key, value] of Object.entries(options.attr ?? {})) node.setAttribute(key, String(value));
    this.append(node); return node;
  };
  Object.assign(win.Element.prototype, {
    empty(this: Element) { this.replaceChildren(); },
    addClass(...names: string[]) { this.classList.add(...names); }, removeClass(...names: string[]) { this.classList.remove(...names); },
    toggleClass(name: string, value: boolean) { this.classList.toggle(name, value); },
    setAttr(name: string, value: string) { this.setAttribute(name, value); }, setText(value: string) { this.textContent = value; },
    createEl: create, createDiv(options: any) { return create.call(this, "div", options); }, createSpan(options: any) { return create.call(this, "span", options); },
    hasPointerCapture() { return false; }, setPointerCapture() {}, releasePointerCapture() {}, scrollIntoView() {},
    setCssProps(this: HTMLElement, props: Record<string, string>) { for (const [key, value] of Object.entries(props)) this.style.setProperty(key, value); }
  });
  const button = (root: HTMLElement, label: string) => [...root.querySelectorAll<HTMLButtonElement>("button")].find(node => node.textContent === label)!;
  const input = (root: HTMLElement, value: string) => { const node = root.querySelector<HTMLInputElement>('[data-field="name"]')!; node.value = value; node.dispatchEvent(new win.Event("input", { bubbles: true })); };
  const check = (root: HTMLElement, id: string) => root.querySelector<HTMLButtonElement>(`[data-capability-id="${id}"]`)!;
  const fixture = () => {
    const settings = structuredClone(DEFAULT_SETTINGS);
    let resources: EchoInkResource[] = [];
    let saveFailure = false, deleteFailure = false, resourceFailure = false;
    let saveGate: Promise<void> | null = null, deleteGate: Promise<void> | null = null;
    let counts = { total: 3, running: 1 }, countCalls = 0, deletes = 0, loads = 0;
    const saved: Array<{ agent: AgentDefinition; moduleIds: readonly AgentModuleId[] }> = [], closed: Array<string | undefined> = [];
    const host: AgentEditorHost = {
      get settings() { return settings; }, draftCacheKey: {},
      async loadResources() { loads++; if (resourceFailure) throw new Error("资源暂时不可读"); return resources; },
      getCapabilityAvailability: id => id === "finance" ? { available: false, reason: "PRO 已到期" } : { available: true },
      async saveAgent(agent, moduleIds) {
        saved.push({ agent: structuredClone(agent), moduleIds: [...moduleIds] }); if (saveGate) await saveGate;
        if (saveFailure) throw new Error("磁盘写入失败");
        const old = settings.agentRegistry.agents.findIndex(item => item.id === agent.id);
        if (old < 0) settings.agentRegistry.agents.push(agent); else settings.agentRegistry.agents[old] = agent;
        for (const id of moduleIds) settings.agentRegistry.moduleOwners[id] = agent.id;
      },
      async getDeleteCounts() { countCalls++; return { ...counts }; },
      async deleteAgent(id) { deletes++; if (deleteGate) await deleteGate; if (deleteFailure) throw new Error("停止任务失败，未删除 Agent"); settings.agentRegistry.agents = settings.agentRegistry.agents.filter(agent => agent.id !== id); },
      onClose(id) { closed.push(id); }
    };
    const root = win.document.createElement("div"); win.document.body.append(root);
    let editor = new AgentEditorController(host);
    return { settings, host, root, saved, closed, get editor() { return editor; }, setResources(value: EchoInkResource[]) { resources = value; },
      failSave(value: boolean) { saveFailure = value; }, failDelete(value: boolean) { deleteFailure = value; }, failResources(value: boolean) { resourceFailure = value; },
      saveGate(value: Promise<void> | null) { saveGate = value; }, deleteGate(value: Promise<void> | null) { deleteGate = value; },
      setCounts(value: typeof counts) { counts = value; }, get deletes() { return deletes; }, get countCalls() { return countCalls; }, get loads() { return loads; },
      async open(id?: string) { editor.open(id); editor.render(root); await settle(); },
      async reopen(id?: string) { editor.dispose(); editor = new AgentEditorController(host); editor.open(id); editor.render(root); await settle(); },
      dispose() { editor.dispose(); root.remove(); }
    };
  };

  {
    const f = fixture(); await f.open();
    assertCapabilityStructure(f.root);
    assert.equal(f.root.querySelector('[data-preset]')!.closest(".echoink-agent-editor-major"), null, "preset labels do not become major headings");
    assert.equal(f.root.querySelectorAll("[data-preset]").length, 5); assert.equal(f.saved.length, 0);
    assert.equal(f.root.querySelector('[aria-label="返回 Agent 任务"]')!.textContent, "");
    assert.equal(f.root.querySelector(".echoink-agent-editor-back")?.parentElement, f.root.querySelector(".echoink-agent-editor-header"), "ordinary sidebar editor keeps its compact header");
    assert.equal(f.root.querySelector('[data-field="position"]')!.tagName, "INPUT");
    assert.equal(f.root.querySelector<HTMLInputElement>('[data-field="name"]')!.placeholder, "例如：小林");
    assert.equal(f.root.querySelector<HTMLInputElement>('[data-field="position"]')!.placeholder, "例如：选题编辑");
    assert.equal(f.root.querySelector<HTMLInputElement>('[data-field="positionDescription"]')!.placeholder, "一句话：负责什么");
    assert.equal(f.root.querySelector("details .echoink-agent-editor-avatar-grid"), null, "avatar choices stay directly visible");
    assert.equal(f.root.querySelectorAll("[data-persona-template]").length, 4);
    assert.equal(f.root.querySelector('[data-field="persona"]')!.tagName, "TEXTAREA");
    f.root.querySelector<HTMLButtonElement>('[data-preset="organizer"]')!.click(); await settle();
    assert.equal(f.root.querySelector<HTMLInputElement>('[data-field="name"]')!.value, "整理员");
    assert.equal(f.root.querySelector('[data-module-id="knowledge-base"]')!.getAttribute("aria-checked"), "true");
    assert.equal(f.settings.agentRegistry.moduleOwners["knowledge-base"], "");
    assert.equal(f.root.querySelector(".echoink-agent-editor-ownership")?.textContent, "");
    assert.equal(check(f.root, "knowledge"), null, "module tools are no longer listed");
    assert.doesNotMatch(f.root.textContent!, /必须能用/);
    input(f.root, "𠮷".repeat(25)); assert.equal(f.root.querySelector<HTMLButtonElement>('[data-action="save-agent"]')!.disabled, true);
    assert.match(f.root.textContent!, /1–24/);
    input(f.root, "𠮷".repeat(24)); assert.equal(f.root.querySelector<HTMLButtonElement>('[data-action="save-agent"]')!.disabled, false);
    input(f.root, "保留修改");
    f.root.querySelector<HTMLButtonElement>('[data-preset="bookkeeper"]')!.click(); await settle();
    assert.equal(f.root.querySelector<HTMLInputElement>('[data-field="name"]')!.value, "保留修改");
    button(f.root, "保留修改").click(); await settle();
    f.root.querySelector<HTMLButtonElement>('[data-preset="bookkeeper"]')!.click(); await settle(); button(f.root, "使用预设").click(); await settle();
    assert.equal(f.root.querySelector<HTMLInputElement>('[data-field="name"]')!.value, "记账员");
    assert.equal(f.settings.lifestyle.finance.enabled, false, "selecting capabilities must not enable the global module");
    const gate = deferred(); f.saveGate(gate.promise); f.failSave(true);
    f.root.querySelector<HTMLButtonElement>('[data-action="save-agent"]')!.click(); f.root.querySelector<HTMLButtonElement>('[data-action="save-agent"]')!.click();
    assert.equal(f.saved.length, 1); assert.equal(f.root.querySelector('[data-action="save-agent"]')!.getAttribute("aria-busy"), "true");
    gate.resolve(); await settle(); assert.match(f.root.textContent!, /磁盘写入失败/); assert.equal(f.closed.length, 0);
    assert.equal(f.root.querySelector<HTMLInputElement>('[data-field="name"]')!.value, "记账员");
    f.failSave(false); f.saveGate(null); f.root.querySelector<HTMLButtonElement>('[data-action="save-agent"]')!.click(); await settle();
    assert.equal(f.saved.length, 2); assert.deepEqual(f.saved[1].moduleIds, ["finance"]); assert.deepEqual(f.saved[1].agent.capabilityIds, ["finance"]);
    assert.equal(f.closed[0], f.saved[1].agent.id); f.dispose();
    console.log("PASS real editor/Origin presets, Unicode name validation, deferred ownership, save failure preservation and duplicate prevention");
  }
  {
    const f = fixture(); await f.open(); input(f.root, "导入的人格");
    const persona = f.root.querySelector<HTMLTextAreaElement>('[data-field="persona"]')!;
    const save = f.root.querySelector<HTMLButtonElement>('[data-action="save-agent"]')!;
    assert.ok(f.root.querySelector('[data-action="paste-persona"]'));
    persona.value = "😀".repeat(4001); persona.dispatchEvent(new win.Event("input", { bubbles: true }));
    assert.equal(agentPersonaLength(persona.value), 4001);
    assert.equal(save.disabled, true);
    assert.match(f.root.textContent!, /请缩短到 4000 字以内/u);
    persona.value = "修订后的正文"; persona.dispatchEvent(new win.Event("input", { bubbles: true }));
    assert.equal(save.disabled, false); save.click(); await settle();
    assert.equal(f.saved[0].agent.persona, "修订后的正文");
    f.dispose();
  }
  {
    const f = fixture(); await f.open(); input(f.root, "跨窗口草稿");
    const journal = () => f.root.querySelector<HTMLButtonElement>('[data-module-id="journal"]')!;
    journal().click(); await settle();
    await f.reopen(); assert.equal(f.root.querySelector<HTMLInputElement>('[data-field="name"]')!.value, "跨窗口草稿");
    assert.equal(journal().getAttribute("aria-checked"), "true");
    button(f.root, "取消").click(); await f.reopen(); assert.equal(f.root.querySelector<HTMLInputElement>('[data-field="name"]')!.value, "");
    assert.equal(journal().getAttribute("aria-checked"), "false");
    const groupLabel = assertCapabilityStructure(f.root);
    f.failResources(true); button(f.root, "刷新").click();
    assert.equal(assertCapabilityStructure(f.root), groupLabel, "loading keeps one group with the same heading association");
    await settle(); assert.match(f.root.textContent!, /资源暂时不可读/);
    assert.equal(assertCapabilityStructure(f.root), groupLabel, "resource failure preserves the three-group hierarchy");
    input(f.root, "读取失败不丢草稿"); f.failResources(false); button(f.root, "刷新").click(); await settle();
    assert.equal(f.root.querySelector<HTMLInputElement>('[data-field="name"]')!.value, "读取失败不丢草稿");
    assert.equal(assertCapabilityStructure(f.root), groupLabel); f.dispose();
    console.log("PASS data-only View draft restoration, explicit cancel discard and resource error/retry preservation");
  }
  {
    const f = fixture();
    const server: EchoInkResource = { id: "manual:mcp-server:alpha", name: "Alpha", description: "", enabled: true, kind: "mcp-server", source: "manual", bridgeMode: "structured-tools" };
    const empty: EchoInkResource = { ...server, id: "manual:mcp-server:empty", name: "Empty" };
    const skill: EchoInkResource = { id: "echoink-local:skill:custom", name: "自建 Skill", description: "", enabled: false, kind: "skill", source: "echoink-local", bridgeMode: "prompt-only", metadata: { resourceId: "custom" } };
    const tool = (name: string) => ({ name, description: "", readOnly: true, destructive: false, inputSchema: { type: "object" } });
    f.settings.resources.mcpConnections[server.id] = { transport: "http", url: "https://mcp.invalid", trusted: true, tools: [tool("read"), tool("write")], toolPolicies: { read: { enabled: true, trusted: true }, write: { enabled: true, trusted: true } } };
    f.settings.resources.mcpConnections[empty.id] = { ...f.settings.resources.mcpConnections[server.id], tools: [] };
    f.setResources([server, empty, skill]);
    f.settings.agentRegistry.agents.push({ id: "ordinary", name: "普通同事", avatar: { kind: "default" }, position: "", styleId: "execution", capabilityIds: ["unknown-preserved"] });
    await f.open("ordinary");
    assertCapabilityStructure(f.root);
    assert.equal(check(f.root, vaultSkillCapabilityId(skill.id)).closest(".echoink-agent-editor-resource-group"), f.root.querySelector(".echoink-agent-editor-resource-group"));
    const serviceCheck = () => f.root.querySelector<HTMLButtonElement>('[aria-label="MCP 服务：Alpha"]')!;
    assert.equal(f.root.querySelector<HTMLButtonElement>('[aria-label="MCP 服务：Empty"]')!.disabled, true); assert.match(f.root.querySelector('[aria-label="MCP 服务：Empty"]')!.getAttribute("aria-description")!, /尚未发现可用工具/);
    const details = f.root.querySelector<HTMLDetailsElement>(`details[data-resource-id="${server.id}"]`)!;
    assert.equal(details.open, false); serviceCheck().click(); await settle(); assert.equal(serviceCheck().getAttribute("aria-checked"), "true");
    details.open = true; await settle(); check(f.root, mcpToolCapabilityId(server.id, "write")).click(); await settle();
    assert.equal(serviceCheck().getAttribute("aria-checked"), "mixed");
    assert.equal(check(f.root, mcpToolCapabilityId(server.id, "read")).getAttribute("aria-checked"), "true");
    assert.match(check(f.root, vaultSkillCapabilityId(skill.id)).getAttribute("aria-description")!, /资源未启用/); check(f.root, vaultSkillCapabilityId(skill.id)).click();
    f.root.querySelector<HTMLButtonElement>('[data-module-id="journal"]')!.click(); await settle();
    assert.equal(check(f.root, "journal"), null, "owning a module no longer adds a locked module tool");
    f.settings.resources.mcpConnections[server.id].tools.push(tool("new-tool")); button(f.root, "刷新").click(); await settle();
    assertCapabilityStructure(f.root);
    const again = f.root.querySelector<HTMLDetailsElement>(`details[data-resource-id="${server.id}"]`)!; again.open = true; await settle();
    assert.equal(check(f.root, mcpToolCapabilityId(server.id, "new-tool")).getAttribute("aria-checked"), "false");
    f.root.querySelector<HTMLButtonElement>('[data-action="save-agent"]')!.click(); await settle();
    assert.deepEqual(new Set(f.saved[0].agent.capabilityIds), new Set(["unknown-preserved", mcpToolCapabilityId(server.id, "read"), vaultSkillCapabilityId(skill.id)]));
    assert.deepEqual(f.saved[0].moduleIds, ["journal"]);
    assert.deepEqual(f.saved[0].agent.disabledCapabilityIds ?? [], []);
    assert.equal(f.settings.resources.catalog.some(item => item.enabled), false, "editor does not mutate the resource registry");
    f.dispose();
    const s = fixture(); s.setResources([server]); s.settings.resources.mcpConnections[server.id] = structuredClone(f.settings.resources.mcpConnections[server.id]);
    s.settings.agentRegistry.agents.find(agent => agent.id === "generalist")!.disabledCapabilityIds = ["finance", mcpToolCapabilityId(server.id, "write"), "unknown-disabled"];
    await s.open("generalist"); assert.equal(s.root.querySelector('[aria-label="MCP 服务：Alpha"]')!.getAttribute("aria-checked"), "mixed");
    assert.equal(s.root.querySelector('[data-action="delete-agent"]'), null);
    const solDetails = s.root.querySelector<HTMLDetailsElement>("details[data-resource-id]")!; solDetails.open = true; await settle();
    assert.equal(check(s.root, mcpToolCapabilityId(server.id, "new-tool")).getAttribute("aria-checked"), "true");
    s.root.querySelector<HTMLButtonElement>('[data-action="save-agent"]')!.click(); await settle();
    assert.deepEqual(s.saved[0].agent.disabledCapabilityIds, ["finance", mcpToolCapabilityId(server.id, "write"), "unknown-disabled"]); assert.equal(s.saved[0].agent.capabilityIds, undefined);
    s.dispose();
    console.log("PASS real MCP service/tool tri-state, new-tool defaults, Sol exclusion/ordinary whitelist storage and unchanged module/resource switches");
  }
  {
    const f = fixture(); f.settings.agentRegistry.agents.push({ id: "colleague", name: "同事", avatar: { kind: "default" }, position: "", styleId: "companion", capabilityIds: [] });
    await f.open("colleague"); input(f.root, "未保存的新名字");
    const deleteTrigger = f.root.querySelector<HTMLButtonElement>('[data-action="delete-agent"]')!;
    assert.equal(deleteTrigger.classList.contains("echoink-delete-button"), true);
    assert.equal(deleteTrigger.querySelectorAll(".echoink-delete-button-icon").length, 1);
    f.root.querySelector<HTMLButtonElement>('[data-action="delete-agent"]')!.click(); await settle();
    assert.equal(f.root.querySelector('[data-action="confirm-delete"]')!.classList.contains("echoink-delete-button"), true);
    assert.equal(button(f.root, "取消删除").classList.contains("echoink-delete-button"), false, "cancel keeps its existing presentation");
    assert.equal(f.countCalls, 1); assert.match(f.root.textContent!, /3 件事（1 件正在进行）会交给通才/);
    assert.match(f.root.textContent!, /不会自动重新执行/); button(f.root, "取消删除").click(); await settle(); assert.equal(f.deletes, 0);
    f.setCounts({ total: 3, running: 0 }); f.root.querySelector<HTMLButtonElement>('[data-action="delete-agent"]')!.click(); await settle();
    const idleCopy = f.root.querySelector(".echoink-agent-editor-confirm p")!.textContent!;
    assert.equal(idleCopy, "它名下有 3 件事会交给通才，负责的模块变为未指定。");
    button(f.root, "取消删除").click(); await settle(); assert.equal(f.deletes, 0);
    f.setCounts({ total: 5, running: 2 }); f.root.querySelector<HTMLButtonElement>('[data-action="delete-agent"]')!.click(); await settle(); assert.match(f.root.textContent!, /5 件事（2 件正在进行）/);
    const gate = deferred(); f.deleteGate(gate.promise); f.failDelete(true);
    f.root.querySelector<HTMLButtonElement>('[data-action="confirm-delete"]')!.click(); f.root.querySelector<HTMLButtonElement>('[data-action="confirm-delete"]')!.click();
    assert.equal(f.deletes, 1); assert.match(f.root.textContent!, /正在停止任务并交通才/); assert.equal(f.closed.length, 0);
    gate.resolve(); await settle(); assert.match(f.root.textContent!, /停止任务失败/); assert.ok(f.settings.agentRegistry.agents.find(agent => agent.id === "colleague"));
    assert.equal(f.root.querySelector<HTMLInputElement>('[data-field="name"]')!.value, "未保存的新名字");
    f.deleteGate(null); f.failDelete(false); f.root.querySelector<HTMLButtonElement>('[data-action="delete-agent"]')!.click(); await settle();
    assert.equal(f.countCalls, 4); f.root.querySelector<HTMLButtonElement>('[data-action="confirm-delete"]')!.click(); await settle();
    assert.equal(f.closed[0], "sol"); assert.equal(f.settings.agentRegistry.agents.some(agent => agent.id === "colleague"), false); f.dispose();
    console.log("PASS latest deletion totals/running counts, inline cancel, in-flight duplicate guard and failure preservation");
  }
  {
    const f = fixture(); f.settings.agentRegistry.agents.push({ id: "mobile-colleague", name: "同事", avatar: { kind: "default" }, position: "", styleId: "companion", capabilityIds: [] });
    win.document.body.classList.add("is-mobile");
    try {
      await f.open("mobile-colleague");
      assert.equal(f.root.querySelector("[data-field=knowledgeInstructions]"), null);
      const trigger = f.root.querySelector<HTMLButtonElement>('[data-action="delete-agent"]')!;
      assert.equal(trigger.classList.contains("echoink-delete-button"), false);
      assert.equal(trigger.querySelector(".echoink-delete-button-icon"), null);
      trigger.click(); await settle();
      assert.equal(f.root.querySelector('[data-action="confirm-delete"]')!.classList.contains("echoink-delete-button"), false);
      button(f.root, "取消删除").click(); await settle(); assert.equal(f.deletes, 0);
    } finally { f.dispose(); win.document.body.classList.remove("is-mobile"); }
    console.log("PASS desktop delete presentation is absent from the shared editor's mobile host");
  }
  {
    const f = fixture(); await f.open(); input(f.root, "头像测试");
    const preview = () => f.root.querySelector(".echoink-agent-editor-avatar-preview")!.innerHTML;
    assert.equal(f.root.querySelector(".echoink-agent-editor-avatar-preview img"), null, "default avatar must not impersonate the Sol preset");
    const before = preview();
    const picker = f.root.querySelector<HTMLInputElement>('[data-field="avatar-file"]')!;
    Object.defineProperty(picker, "files", { configurable: true, value: [] }); picker.dispatchEvent(new win.Event("change"));
    assert.equal(preview(), before);
    Object.defineProperty(picker, "files", { configurable: true, value: [new Blob(['<svg width="256" height="256"><script>bad</script></svg>'], { type: "image/svg+xml" })] });
    picker.dispatchEvent(new win.Event("change")); await settle(); assert.match(f.root.textContent!, /头像处理失败/);
    assert.equal(preview(), before);
    globalThis.createImageBitmap = async () => ({ width: 256, height: 256, close() {} }) as ImageBitmap;
    win.HTMLCanvasElement.prototype.getContext = (() => ({ drawImage() {} })) as never;
    win.HTMLCanvasElement.prototype.toBlob = function(callback) { callback(new win.Blob(["synthetic raster"], { type: "image/webp" })); };
    const next = f.root.querySelector<HTMLInputElement>('[data-field="avatar-file"]')!;
    Object.defineProperty(next, "files", { configurable: true, value: [new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><circle cx="128" cy="128" r="100" /></svg>'], { type: "image/svg+xml" })] });
    next.dispatchEvent(new win.Event("change")); await settle(); await settle();
    f.root.querySelector<HTMLButtonElement>('[data-action="save-agent"]')!.click(); await settle();
    assert.equal(f.saved[0].agent.avatar.kind, "custom"); assert.equal((f.saved[0].agent.avatar as any).mimeType, "image/webp");
    assert.match((f.saved[0].agent.avatar as any).dataUrl, /^data:image\/webp;base64,/); f.dispose();
    console.log("PASS existing avatar SVG validation/rasterization pipeline, picker cancel and invalid upload preservation");
  }
  {
    const f = fixture(), load = deferred();
    f.host.loadResources = async () => { await load.promise; return []; };
    f.editor.open(); f.editor.render(f.root);
    button(f.root, "取消").click(); load.resolve(); await settle();
    assert.equal(f.root.children.length, 0, "a late resource reply cannot rebuild a disposed form");
    await f.reopen(); input(f.root, "保存中的旧草稿");
    const save = deferred(); f.saveGate(save.promise);
    f.root.querySelector<HTMLButtonElement>('[data-action="save-agent"]')!.click();
    await f.reopen(); input(f.root, "重新打开后的新修改");
    save.resolve(); await settle();
    assert.equal(f.closed.length, 1, "a detached save callback cannot navigate the reopened View");
    assert.equal(f.root.querySelector<HTMLInputElement>('[data-field="name"]')!.value, "重新打开后的新修改");
    await f.reopen(); assert.equal(f.root.querySelector<HTMLInputElement>('[data-field="name"]')!.value, "重新打开后的新修改", "an older save cannot erase a newer cached revision");
    f.dispose();
    console.log("PASS disposal releases its mount and stale resource/save callbacks cannot replace a newer View draft");
  }
  {
    const f = fixture(); await f.open("sol");
    assert.equal(f.root.querySelector("[data-field=knowledgeInstructions]"), null);
    f.root.querySelector<HTMLButtonElement>('[data-persona-template="analysis"]')!.click(); await settle();
    const writePersona = (value: string) => { const field = f.root.querySelector<HTMLTextAreaElement>('[data-field="persona"]')!; field.value = value; field.dispatchEvent(new win.Event("input", { bubbles: true })); };
    writePersona("自己写的人格");
    assert.equal(f.root.querySelector('[data-persona-template="analysis"]')!.getAttribute("aria-pressed"), "true", "editing prose retains the selected fallback template");
    f.root.querySelector<HTMLButtonElement>('[data-persona-template="creative"]')!.click(); await settle();
    assert.equal(f.root.querySelector<HTMLTextAreaElement>('[data-field="persona"]')!.value, "自己写的人格");
    button(f.root, "保留修改").click(); await settle();
    f.root.querySelector<HTMLButtonElement>('[data-persona-template="creative"]')!.click(); await settle(); button(f.root, "替换").click(); await settle();
    assert.equal(f.root.querySelector<HTMLTextAreaElement>('[data-field="persona"]')!.value, getAgentPersonaTemplate("creative"));
    writePersona("😀".repeat(4001)); assert.equal(agentPersonaLength(f.root.querySelector<HTMLTextAreaElement>('[data-field="persona"]')!.value), 4000);
    assert.equal(f.root.querySelector(".echoink-agent-editor-persona-count")!.textContent, "4000 / 4000");
    f.root.querySelector<HTMLButtonElement>('[data-action="save-agent"]')!.click(); await settle();
    assert.equal(agentPersonaLength(f.saved[0].agent.persona!), 4000); assert.equal(f.saved[0].agent.styleId, "creative");
    f.dispose(); console.log("PASS Sol persona editing, retained fallback, inline template replacement and 4000 Unicode limit");
  }
  {
    const f = fixture();
    const field = () => f.root.querySelector<HTMLTextAreaElement>("[data-field=knowledgeInstructions]")!;
    const write = (value: string) => { field().value = value; field().dispatchEvent(new win.Event("input")); };
    const save = () => f.root.querySelector<HTMLButtonElement>("[data-action=save-agent]")!;
    await f.open("generalist");
    assert.equal(field().value, "");
    assert.equal(field().placeholder, "输入工作方法、规范或标准");
    write("😀".repeat(4001)); assert.equal(save().disabled, true);
    write("😀".repeat(4000)); assert.equal(save().disabled, false);
    write("  先核对原文。\n保留来源。  ");
    f.failSave(true); save().click(); await settle();
    assert.equal(field().value.trim(), "先核对原文。\n保留来源。");
    f.failSave(false); save().click(); await settle();
    assert.equal(f.saved.at(-1)?.agent.knowledgeInstructions, "先核对原文。\n保留来源。");
    f.settings.settingsLanguage = "en"; f.root.classList.add("echoink-agent-settings-editor");
    await f.reopen("generalist");
    assert.equal(field().value, "先核对原文。\n保留来源。");
    assert.equal(field().getAttribute("aria-label"), "Role knowledge");
    assert.equal(field().placeholder, "Enter work methods, guidelines, or standards");
    write(""); button(f.root, "Cancel").click(); await f.reopen("generalist");
    assert.equal(field().value, "先核对原文。\n保留来源。");
    write("   "); save().click(); await settle();
    assert.equal(Object.hasOwn(f.saved.at(-1)!.agent, "knowledgeInstructions"), false);
    f.dispose(); console.log("PASS role knowledge: Unicode limit, failed save, bilingual reopen, cancel and clear");
  }
  {
    const f = fixture(); await f.open();
    const identity = ["name", "position", "positionDescription"].map(field => f.root.querySelector<HTMLInputElement>(`[data-field="${field}"]`)!);
    assert.deepEqual([...f.root.querySelectorAll<HTMLInputElement>('[data-field="name"],[data-field="position"],[data-field="positionDescription"]')], identity, "three identity fields keep their editing order");
    assert.equal(identity[0].required, true); assert.equal(identity[1].required, false); assert.equal(identity[2].required, false);
    for (const [index, value] of [" 小林 ", " 编辑 ", " 写文章、整理资料 "].entries()) { identity[index].value = value; identity[index].dispatchEvent(new win.Event("input", { bubbles: true })); }
    f.root.querySelector<HTMLButtonElement>('[data-action="save-agent"]')!.click(); await settle();
    assert.equal(f.saved[0].agent.name, "小林"); assert.equal(f.saved[0].agent.position, "编辑"); assert.equal(f.saved[0].agent.positionDescription, "写文章、整理资料");
    await f.reopen(f.saved[0].agent.id);
    for (const field of ["position", "positionDescription"]) { const control = f.root.querySelector<HTMLInputElement>(`[data-field="${field}"]`)!; control.value = ""; control.dispatchEvent(new win.Event("input", { bubbles: true })); }
    f.root.querySelector<HTMLButtonElement>('[data-action="save-agent"]')!.click(); await settle();
    assert.equal(f.saved[1].agent.position, ""); assert.equal(f.saved[1].agent.positionDescription, "");
    f.dispose(); console.log("PASS three-field editor roundtrip and name-only validation");
  }
  {
    const f = fixture(); let dismissals = 0, about = 0;
    f.settings.agentRegistry.agents.push({ id: "expert-socrates", name: "苏格拉底", avatar: { kind: "preset", presetId: "lin" }, position: "追问到想明白", styleId: "analysis", kind: "expert",
      expert: { expertId: "socrates", hired: true, packageVersion: "1", summary: "公开简介", disclosureShown: false, events: [] }, capabilityIds: ["knowledge"] });
    f.host.dismissExpert = async () => { dismissals++; }; f.host.showExpertAbout = () => { about++; };
    await f.open("expert-socrates");
    assert.equal(f.root.querySelector("[data-field=knowledgeInstructions]"), null);
    assert.ok(f.root.querySelector('[data-field="name"]'));
    assert.equal(f.root.querySelectorAll('[data-field="position"],[data-field="positionDescription"],[data-field="persona"],[data-persona-template]').length, 0);
    assert.equal(check(f.root, "knowledge").getAttribute("aria-checked"), "true");
    assert.equal(check(f.root, "finance").getAttribute("aria-checked"), "false");
    assert.deepEqual([...f.root.querySelectorAll("[data-identity-field]")].map(node => (node as HTMLElement).dataset.identityField), ["position", "positionDescription"]);
    assert.equal(f.root.querySelector('[data-identity-field="positionDescription"]')!.textContent, "公开简介");
    assert.equal(f.root.querySelector(".echoink-agent-editor-title")!.textContent, "苏格拉底");
    assert.equal(f.root.querySelector(".echoink-agent-editor-subtitle"), null);
    assert.ok(f.root.querySelector('.echoink-agent-editor-footer [data-action="dismiss-expert"]'));
    assert.equal(f.root.querySelectorAll(".echoink-agent-editor-lock").length, 0); assert.equal(f.loads, 1);
    assert.equal(f.root.querySelector('[data-action="delete-agent"]'), null);
    assert.equal([...f.root.querySelectorAll("button")].some(node => node.textContent?.trim() === "关于" || node.textContent?.trim() === "About"), false);
    assert.equal(about, 0, "the form never exposes or invokes the retained internal About hook");
    button(f.root, "解聘").click(); await settle(); assert.equal(dismissals, 1); assert.equal(f.deletes, 0); assert.equal(f.closed[0], "sol");
    f.dispose(); console.log("PASS expert editable name, module gates, private persona and separate dismissal hook");
  }
  {
    const f = fixture(); f.settings.settingsLanguage = "en";
    f.settings.agentRegistry.agents.push({ id: "english-ui", name: "用户原名", avatar: { kind: "default" }, position: "用户的原始职位，不翻译", styleId: "analysis", capabilityIds: [] });
    const skill: EchoInkResource = { id: "echoink-local:skill:unchanged", name: "用户自建 Skill 名字", description: "", kind: "skill", source: "echoink-local", enabled: false, bridgeMode: "prompt-only", metadata: { resourceId: "unchanged" } };
    const server: EchoInkResource = { id: "manual:mcp-server:english", name: "用户服务名称", description: "", kind: "mcp-server", source: "manual", enabled: true, bridgeMode: "structured-tools" };
    f.setResources([skill, server]);
    f.settings.resources.mcpConnections[server.id] = { transport: "http", url: "https://mcp.invalid", trusted: true, tools: [{ name: "用户工具名称", description: "", readOnly: true, destructive: false, inputSchema: { type: "object" } }], toolPolicies: {} };
    await f.open("english-ui");
    assert.equal(f.root.lang, "en"); assert.equal(f.root.querySelector("h2")?.textContent, "用户原名");
    assert.ok(f.root.querySelector('[aria-label="Back to Agent tasks"]')); assert.ok(button(f.root, "Save")); assert.ok(button(f.root, "Cancel")); assert.ok(button(f.root, "Delete Agent"));
    assert.deepEqual([...f.root.querySelectorAll("h3")].map(node => node.textContent), ["Identity", "Model", "Persona", "Role knowledge", "Responsible for", "Capabilities"]);
    assert.match(check(f.root, vaultSkillCapabilityId(skill.id)).getAttribute("aria-description")!, /Resource disabled/);
    assert.match(f.root.textContent!, /用户自建 Skill 名字/); assert.match(f.root.textContent!, /用户服务名称/);
    const details = f.root.querySelector<HTMLDetailsElement>("details[data-resource-id]")!; assert.match(details.textContent!, /1 tool/); details.open = true; await settle();
    assert.match(details.textContent!, /用户工具名称/); assert.match(check(f.root, mcpToolCapabilityId(server.id, "用户工具名称")).getAttribute("aria-description")!, /Tool disabled/);
    assert.equal(f.root.querySelector<HTMLInputElement>('[data-field="name"]')!.value, "用户原名");
    assert.equal(f.root.querySelector<HTMLTextAreaElement>('[data-field="position"]')!.value, "用户的原始职位，不翻译");
    assert.ok(f.root.querySelector('[role="group"][aria-label="Persona templates"] [data-persona-template="analysis"][aria-pressed="true"]'));
    f.root.querySelector<HTMLButtonElement>('[data-persona-template="analysis"]')!.click(); await settle();
    assert.equal(f.root.querySelector<HTMLTextAreaElement>('[data-field="persona"]')!.value, getAgentPersonaTemplate("analysis", "en"));
    assert.match(f.root.querySelector<HTMLTextAreaElement>('[data-field="persona"]')!.value, /Check assumptions, evidence/);
    assert.equal(f.root.querySelector<HTMLInputElement>('[data-field="name"]')!.placeholder, "e.g., Alex");
    assert.equal(f.root.querySelector<HTMLInputElement>('[data-field="position"]')!.placeholder, "e.g., Topic Editor");
    assert.equal(f.root.querySelector<HTMLInputElement>('[data-field="positionDescription"]')!.placeholder, "In one sentence: what it handles");
    input(f.root, ""); assert.match(f.root.textContent!, /Use 1–24 characters without line breaks or tabs/); input(f.root, "用户原名");
    f.setCounts({ total: 3, running: 0 }); f.root.querySelector<HTMLButtonElement>('[data-action="delete-agent"]')!.click(); await settle();
    assert.equal(f.root.querySelector(".echoink-agent-editor-confirm p")!.textContent, "Its 3 tasks will be transferred to the generalist. Its modules will be unassigned.");
    button(f.root, "Cancel deletion").click(); await settle();
    f.setCounts({ total: 3, running: 1 }); f.root.querySelector<HTMLButtonElement>('[data-action="delete-agent"]')!.click(); await settle();
    assert.match(f.root.textContent!, /Its 3 tasks \(1 running\) will be transferred to the generalist/);
    assert.match(f.root.textContent!, /will not restart automatically/); assert.ok(button(f.root, "Delete and transfer to the generalist"));
    button(f.root, "Cancel deletion").click(); await settle(); assert.equal(f.deletes, 0);
    f.root.querySelector<HTMLButtonElement>('[data-action="save-agent"]')!.click(); await settle();
    assert.equal(f.saved[0].agent.name, "用户原名"); assert.equal(f.saved[0].agent.position, "用户的原始职位，不翻译"); f.dispose();
    const creation = fixture(); creation.settings.settingsLanguage = "en"; await creation.open();
    assert.equal(creation.root.querySelector("h2")!.textContent, "New Agent"); assert.match(creation.root.textContent!, /Start from a preset/);
    assert.equal(creation.root.querySelectorAll(".echoink-agent-editor-resource-group .echoink-agent-editor-options").length, 0, "no empty custom Skill list is rendered");
    assert.equal(creation.root.querySelectorAll(".echoink-agent-editor-resource-group .echoink-agent-editor-services").length, 0, "no empty MCP service list is rendered");
    assert.ok(creation.root.querySelector('[data-preset="organizer"][aria-label="Organizer"]'));
    assert.match(creation.root.textContent!, /No skills/); assert.match(creation.root.textContent!, /No connected MCP services/); assert.ok(button(creation.root, "Create"));
    creation.dispose();
    console.log("PASS English renderer labels/status/style/deletion copy and unchanged user identity/resource/tool content");
  }
  {
    // 2026-11-25: model section, takeover hint and the assistant page without the retired folder switch.
    const f = fixture();
    const provider = createApiProviderConfig("deepseek", "editor-provider"); provider.apiKey = "sk-synthetic-editor-0000000000";
    f.settings.apiProviders = [provider];
    const model = provider.models[0];
    f.settings.agentRegistry.agents.push({ id: "owner", name: "老负责人", avatar: { kind: "default" }, position: "", styleId: "execution", capabilityIds: [] },
      { id: "picker", name: "新同事", avatar: { kind: "default" }, position: "", styleId: "execution", capabilityIds: [] });
    f.settings.agentRegistry.moduleOwners.finance = "owner";
    await f.open("picker");
    const order = [...f.root.querySelectorAll(".echoink-agent-editor-fields > section > h3")].map(node => node.textContent);
    assert.deepEqual(order, ["身份", "模型", "人格", "岗位知识", "负责的模块", "能用的能力"]);
    const select = f.root.querySelector<HTMLElement & { value: string }>('[data-field="model"]')!;
    assert.equal(select.value, "", "a new Agent follows the conversation");
    assert.match(select.textContent!, /跟随当前对话/);
    assert.equal(f.root.querySelector<HTMLElement>(".echoink-agent-editor-model-effort")!.hidden, true, "following has no effort control");
    select.value = JSON.stringify([provider.id, model.id]); select.dispatchEvent(new win.Event("change", { bubbles: true })); await settle();
    const effort = f.root.querySelector<HTMLElement>(".echoink-agent-editor-model-effort")!;
    assert.equal(effort.hidden, false);
    const choices = agentReasoningChoices(provider, model);
    if (choices.kind === "none") assert.match(effort.textContent!, /此模型不支持深度思考。/);
    else {
      assert.match(effort.textContent!, choices.kind === "toggle" ? /深度思考/ : /思考强度/);
      assert.equal(effort.querySelectorAll(".echoink-agent-editor-effort-option").length, choices.options.length);
      assert.equal(effort.querySelectorAll('[role="radio"]').length, choices.options.length, "one shared-track radio per effort");
      assert.equal(effort.querySelector<HTMLElement>(".echoink-agent-editor-effort")!.style.getPropertyValue("--echoink-agent-effort-count"), String(choices.options.length));
    }
    const finance = f.root.querySelector<HTMLButtonElement>('[data-module-id="finance"]')!;
    const ownership = () => finance.closest("label")!.querySelector(".echoink-agent-editor-ownership")!.textContent;
    assert.equal(ownership(), "老负责人");
    finance.click(); await settle();
    assert.equal(ownership(), "将从老负责人接管");
    f.root.querySelector<HTMLButtonElement>('[data-action="save-agent"]')!.click(); await settle();
    assert.equal(f.saved[0].agent.model?.providerSettingsId, provider.id); assert.equal(f.saved[0].agent.model?.modelId, model.id);
    assert.equal(f.saved[0].agent.capabilityIds?.includes("finance"), false, "owning a module adds no capability grant");
    f.dispose();
    const sol = fixture(); await sol.open("sol");
    assert.deepEqual([...sol.root.querySelectorAll(".echoink-agent-editor-fields > section > h3")].map(node => node.textContent), ["身份", "模型", "人格", "员工审批"]);
    assert.doesNotMatch(sol.root.textContent!, /开放文件夹/);
    sol.dispose();
    console.log("PASS model section order/follow/effort, takeover hint and assistant page without folder grants");
  }
}
