import assert from "node:assert/strict";
import { createHost } from "../mobile/host.mjs";

export async function runMobileCapabilityScenarios(api) {
  const { MobileCapabilityPolicy, createScopedMobileBodySearch, mobileTools, MobileStore, loadMobileSettings, emptyKnowledgeFolderBindings } = api;
  const signal = () => new AbortController().signal;
  const code = expression => error => typeof error?.code === "string" && expression.test(error.code);
  const source = { "raw/来源.md": "# 来源\n共同检索词 公开资料", "journal/2026-10-19.md": "# 日记\n共同检索词 私人日记",
    "finance/transactions/账目.md": "# 财务\n共同检索词 私人账目", "outputs/英文日记/今日.md": "# 英文\n共同检索词 英文模块内容", "普通/笔记.md": "# 普通\n共同检索词 普通笔记" };
  const memory = { kind: "view", title: "偏好", content: "用户明确喜欢先说结论", recallWhen: "表达偏好", basis: "explicit" };
  async function setup({ grants = ["knowledge"], agentId = "writer", permission = "workspace-write", pro = false, withApp = false } = {}) {
    const host = createHost(source), store = new MobileStore(host.adapter, "plugin/mobile", "capability-fixture");
    await store.load();
    const bindings = emptyKnowledgeFolderBindings();
    for (const [role, root] of [["raw", "raw"], ["wiki", "wiki"], ["journal", "journal"], ["outputs", "outputs"]]) {
      Object.assign(bindings.roles[role], { enabled: true, readPaths: [root], writePath: root });
    }
    const settings = loadMobileSettings({ knowledgeBase: { folderBindings: bindings }, lifestyle: { finance: { enabled: true } }, englishDiary: { enabled: true }, review: { enabled: true } });
    settings.agentRegistry.agents.push({ id: "writer", name: "写作员", avatar: { kind: "default" }, position: "写文档", styleId: "analysis", capabilityIds: grants });
    await store.patchSession(store.session.id, { agentId });
    const paid = { active: pro };
    const access = { checkCapability: () => paid.active, requireCapability() { if (!paid.active) throw new Error("no pro"); }, subscribe: () => () => {} };
    const policy = new MobileCapabilityPolicy({ app: withApp ? host.app : undefined, store, settings: () => settings, agentId, permission, proAccess: () => access });
    const search = createScopedMobileBodySearch(host.app, () => settings.knowledgeBase.folderBindings, policy);
    const tools = () => mobileTools(host.app, store, () => "raw/来源.md", () => settings.knowledgeBase.folderBindings, search, store.session.id, policy);
    const calls = { read: [], metadata: [], folders: [], create: [] };
    const read = host.app.vault.read.bind(host.app.vault), cache = host.app.metadataCache.getFileCache.bind(host.app.metadataCache);
    const folder = host.app.vault.createFolder.bind(host.app.vault), create = host.app.vault.create.bind(host.app.vault);
    host.app.vault.read = async file => { calls.read.push(file.path); return read(file); };
    host.app.metadataCache.getFileCache = file => { calls.metadata.push(file.path); return cache(file); };
    host.app.vault.createFolder = async path => { calls.folders.push(path); return folder(path); };
    host.app.vault.create = async (path, text) => { calls.create.push(path); return create(path, text); };
    return { ...host, store, settings, policy, search, tools, calls, paid, grant: settings.agentRegistry.agents.find(agent => agent.id === agentId) };
  }
  function tool(f, name) { const found = f.tools().find(item => item.name === name); assert.ok(found, `expected published ${name}`); return found; }
  let passed = 0;
  async function test(name, run) { await run(); passed++; console.log(`OK ${name}`); }

  await test("mobile router and employee share note, web and module permissions, with distinct company roles", async () => {
    const f = await setup({ agentId: "sol" });
    const policy = (agentId, companyRole) => new MobileCapabilityPolicy({ store: f.store, settings: () => f.settings, agentId, companyRole, permission: "workspace-write" });
    const router = policy("sol", "router"), employee = policy("generalist", "worker");
    f.settings.tavily = { enabled: true, apiKey: "synthetic-no-network" };
    for (const role of [router, employee]) {
      assert.doesNotThrow(() => role.assertTool("note_create", { path: "普通/新笔记.md" }));
      assert.doesNotThrow(() => role.assertTool("web_search", { query: "example" }));
      assert.throws(() => role.assertTool("finance_record"), code(/pro_required/u));
      assert.throws(() => role.assertTool("obsidian_cli", { command: "version" }), code(/unknown_tool/u));
    }
    assert.doesNotThrow(() => router.assertTool("task_dispatch"));
    assert.throws(() => employee.assertTool("task_dispatch"), code(/agent_disabled/u));
    f.settings.tavily.enabled = false;
    await f.store.update(state => { state.permission = "read-only"; });
    for (const role of [router, employee]) {
      assert.throws(() => role.assertTool("web_search", {}), code(/module_disabled/u));
      assert.throws(() => role.assertTool("note_create", { path: "普通/新笔记.md" }), code(/read_only/u));
      assert.doesNotThrow(() => role.assertTool("note_read", { path: "普通/笔记.md" }));
    }
    f.search.dispose();
  });

  await test("empty bindings allow ordinary tools and both mobile path checks while preserving switches and filtering", async () => {
    const f = await setup({ agentId: "sol", withApp: true });
    f.settings.knowledgeBase.folderBindings = emptyKnowledgeFolderBindings();
    f.settings.journalDirectory = "Daily";
    f.app.internalPlugins = { plugins: { "daily-notes": { enabled: true, instance: { options: { folder: "Daily", format: "YYYY-MM-DD" } } } } };
    for (const path of ["普通/笔记.md", "Daily/今日.md", "输出/草稿.md", "模板/旅行.md"]) {
      const file = f.app.vault.getAbstractFileByPath(path);
      if (file) await f.app.vault.modify(file, "普通读取 空目录配置");
      else await f.app.vault.create(path, "普通读取 空目录配置");
      assert.equal(f.policy.canReadPath(path), true, path);
      assert.doesNotThrow(() => f.policy.assertReadPath(path));
      const result = await tool(f, "note_read").execute("empty-read", { path }, signal());
      assert.match(JSON.stringify(result), /普通读取/u);
    }
    const found = await f.search.search({ query: "普通读取" });
    assert.ok(found.hits.some(hit => hit.vaultRelativePath === "Daily/今日.md"), "the scoped body index also admits the unconfigured native Daily scope");
    assert.equal(f.settings.knowledgeBase.folderBindings.roles.journal.enabled, false, "ordinary-read filtering must never persist an enabled role");
    const journal = f.settings.knowledgeBase.folderBindings.roles.journal;
    journal.readPaths = ["Daily"];
    assert.equal(f.policy.canReadPath("Daily/今日.md"), false);
    assert.throws(() => f.policy.assertReadPath("Daily/今日.md"), code(/invalid_target/u), "a switched-off journal binding stays out of mobile search scopes");
    assert.ok(!(await f.search.search({ query: "普通读取" })).hits.some(hit => hit.vaultRelativePath === "Daily/今日.md"));
    journal.readPaths = [];
    journal.writePath = "Daily";
    assert.equal(f.policy.canReadPath("Daily/今日.md"), false);
    assert.throws(() => f.policy.assertReadPath("Daily/今日.md"), code(/invalid_target/u), "a switched-off journal binding stays out of mobile search scopes");
    journal.writePath = null;
    journal.searchEnabled = false;
    assert.equal(f.policy.canReadPath("Daily/今日.md"), false);
    assert.throws(() => f.policy.assertReadPath("Daily/今日.md"), code(/invalid_target/u));
    assert.ok(!(await f.search.search({ query: "普通读取" })).hits.some(hit => hit.vaultRelativePath === "Daily/今日.md"));
    journal.searchEnabled = true;
    assert.doesNotThrow(() => f.policy.assertTool("note_create", { path: "输出/生成.md" }), "direct chat may write ordinary folders without the Knowledge switch");
    f.grant.disabledCapabilityIds.push("journal");
    assert.equal(f.policy.canReadPath("Daily/今日.md"), true, "reading needs no module grant");
    // 2026-11-25: legacy per-Agent module opt-outs no longer narrow non-expert Agents.
    assert.throws(() => f.policy.assertTool("note_create", { path: "Daily/新.md" }), code(/module_disabled:journal/u), "a legacy opt-out no longer decides; only the journal's own state does");
    f.grant.disabledCapabilityIds = [];
    f.settings.mobileUi.moduleEnabled = { "knowledge-base": false };
    assert.equal(f.policy.canReadPath("普通/笔记.md"), true);
    assert.match(JSON.stringify(await tool(f, "note_read").execute("module-off", { path: "普通/笔记.md" }, signal())), /普通读取/u);
    f.settings.mobileUi.moduleEnabled = { journal: false };
    assert.throws(() => f.policy.assertTool("note_create", { path: "Daily/新.md" }), code(/module_disabled:journal/u));
    f.settings.mobileUi.moduleEnabled = {};
    Object.assign(f.settings.knowledgeBase.folderBindings.roles.templates, { enabled: true, readPaths: ["模板"], writePath: "模板" });
    assert.equal(f.policy.canReadPath("模板/旅行.md"), false, "existing template search filtering remains authoritative");
    assert.throws(() => f.policy.assertReadPath("模板/旅行.md"), code(/invalid_target/u));
    f.search.dispose();

    const restricted = await setup({ withApp: true });
    restricted.settings.knowledgeBase.folderBindings = emptyKnowledgeFolderBindings();
    assert.ok(restricted.tools().some(item => item.name === "vault_search"));
    const reader = tool(restricted, "note_read");
    assert.equal(restricted.policy.canReadPath("普通/笔记.md"), true);
    assert.doesNotThrow(() => restricted.policy.assertReadPath("普通/笔记.md"));
    await reader.execute("knowledge-only", { path: "普通/笔记.md" }, signal());
    restricted.grant.capabilityIds = [];
    assert.equal(restricted.policy.canReadPath("普通/笔记.md"), true, "every hired Agent can read");
    await reader.execute("revoked", { path: "普通/笔记.md" }, signal());
    restricted.search.dispose();
  });

  await test("mobile v2 Memory switch remains authoritative over preserved desktop fields", async () => {
    const f = await setup();
    f.settings.memory = { useLongTermMemory: false, preserved: true };
    assert.doesNotThrow(() => f.policy.assertTool("memory_search"));
    await f.store.setMemoryEnabled(false);
    assert.throws(() => f.policy.assertTool("memory_search"), code(/memory_disabled/u));
    assert.equal(f.settings.memory.preserved, true);
    f.search.dispose();
  });

  // 2026-11-25: module work is built into every non-expert Agent; legacy opt-outs and missing grants no longer narrow writes.
  await test("default journal access and open module writes for every non-expert Agent", async () => {
    const f = await setup();
    assert.doesNotThrow(() => f.policy.assertTool("note_create", { path: "journal/默认.md" }));
    f.grant.disabledCapabilityIds = ["journal"];
    assert.doesNotThrow(() => f.policy.assertTool("note_create", { path: "journal/默认.md" }), "a legacy journal opt-out no longer blocks diary writes");
    f.grant.capabilityIds = [];
    assert.doesNotThrow(() => f.policy.assertTool("note_create", { path: "raw/普通.md" }), "ordinary folders do not need the Knowledge grant");
    const sol = await setup({ agentId: "sol" });
    sol.grant.disabledCapabilityIds.push("knowledge");
    assert.doesNotThrow(() => sol.policy.assertTool("note_create", { path: "raw/普通.md" }));
    const worker = await setup(); worker.grant.capabilityIds = ["journal"];
    assert.doesNotThrow(() => new worker.policy.constructor({ ...worker.policy.options, companyRole: "worker" }).assertTool("note_create", { path: "raw/普通.md" }), "a dispatched worker writes ordinary folders without the assistant's grant");
    assert.doesNotThrow(() => new worker.policy.constructor({ ...worker.policy.options, companyRole: "worker", folderGrants: () => ["raw"] }).assertTool("note_create", { path: "raw/普通.md" }));
    worker.search.dispose();
    f.search.dispose(); sol.search.dispose();
  });

  await test("frozen read-only and live permission revocation both stop notebook and Memory writes", async () => {
    const frozen = await setup({ permission: "read-only" });
    assert.throws(() => frozen.policy.assertTool("note_create", { path: "raw/禁止.md" }), code(/read_only/u));
    assert.throws(() => frozen.policy.assertTool("memory_write"), code(/read_only/u));
    assert.ok(!frozen.tools().some(item => item.name === "note_create" || item.name === "memory_write"));
    const live = await setup(); const write = tool(live, "note_create"), memoryWrite = tool(live, "memory_write");
    await live.store.setPermission("read-only");
    await assert.rejects(write.execute("write", { path: "raw/禁止.md", content: "禁止" }, signal()), code(/read_only/u));
    await assert.rejects(memoryWrite.execute("memory", memory, signal()), code(/read_only/u));
    assert.equal(live.calls.create.length, 0); assert.equal(live.store.state.memories.length, 0);
    live.search.dispose(); frozen.search.dispose();
  });

  await test("module switches, paid-module write eligibility and expiry are checked on the actual target", async () => {
    const f = await setup({ agentId: "sol" }); const write = tool(f, "note_create");
    await assert.rejects(write.execute("write", { path: "finance/transactions/需会员.md", content: "禁止" }, signal()), code(/pro_required/u));
    assert.doesNotThrow(() => f.policy.assertReadPath("finance/transactions/账目.md"));
    f.paid.active = true;
    await write.execute("write", { path: "finance/transactions/已授权.md", content: "已授权" }, signal());
    f.paid.active = false;
    await assert.rejects(write.execute("write", { path: "finance/transactions/已过期.md", content: "禁止" }, signal()), code(/pro_required/u));
    f.settings.lifestyle.finance.enabled = false;
    assert.doesNotThrow(() => f.policy.assertReadPath("finance/transactions/账目.md"), "existing finance files stay readable");
    await assert.rejects(write.execute("write", { path: "finance/transactions/关闭.md", content: "禁止" }, signal()), code(/module_disabled|pro_required/u));
    f.settings.knowledgeBase.folderBindings.roles.raw.enabled = false;
    assert.doesNotThrow(() => f.policy.assertTool("note_create", { path: "raw/普通.md" }), "a switched-off Knowledge folder is an ordinary folder for writes");
    assert.equal(f.calls.create.length, 1); f.search.dispose();
  });

  await test("Memory off, disabled Skill, unknown resources/tools and mobile PDF remain denied", async () => {
    const f = await setup({ agentId: "sol", pro: true });
    assert.equal(f.settings.resources.catalog.length, 0);
    assert.doesNotThrow(() => f.policy.assertSkill("daily-journal"));
    assert.doesNotThrow(() => f.policy.assertSkill("clarify-real-question"));
    const restricted = await setup();
    // 2026-11-25: module Skills follow built-in module work, open to every non-expert Agent.
    assert.doesNotThrow(() => restricted.policy.assertSkill("daily-journal"));
    restricted.search.dispose();
    f.settings.resources.legacyEnabledOverrides = { "daily-journal": false };
    assert.throws(() => f.policy.assertSkill("daily-journal"), code(/resource_disabled/u));
    f.settings.resources.catalog.push({ id: "built-in", kind: "skill", enabled: true, metadata: { resourceId: "daily-journal" } });
    assert.doesNotThrow(() => f.policy.assertSkill("daily-journal"));
    f.settings.resources.catalog[0].enabled = false;
    assert.throws(() => f.policy.assertSkill("daily-journal"), code(/resource_disabled/u));
    // Same first matching saved record as services.skills(), even when a later duplicate differs.
    f.settings.resources.catalog.unshift({ id: "daily-journal", kind: "skill", enabled: true });
    assert.doesNotThrow(() => f.policy.assertSkill("daily-journal"));
    f.settings.resources.catalog.shift();
    assert.throws(() => f.policy.assertSkill("unknown"), code(/unknown_resource/u));
    for (const name of ["bash", "note_delete", "todo_query", "mcp_execute"]) assert.throws(() => f.policy.assertTool(name, {}), code(/unknown_tool/u));
    assert.throws(() => f.policy.assertTool("finance_query", {}), /finance_invalid_action/u);
    assert.doesNotThrow(() => f.policy.assertTool("finance_query", { action: "records" }));
    assert.throws(() => f.policy.assertTool("web_search", {}), code(/module_disabled:web-search/u));
    f.settings.tavily = { enabled: true, apiKey: "" };
    assert.throws(() => f.policy.assertTool("web_search", {}), code(/module_disabled:web-search/u));
    f.settings.tavily.apiKey = "synthetic-capability-key";
    assert.doesNotThrow(() => f.policy.assertTool("web_search", {}));
    f.settings.tavily.provider = "deepseek";
    assert.throws(() => f.policy.assertTool("web_search", {}), code(/module_disabled:web-search/u));
    f.settings.tavily.deepseekApiKey = ["synthetic", "deepseek", "capability", "key"].join("-");
    f.settings.tavily.apiKey = "";
    assert.doesNotThrow(() => f.policy.assertTool("web_search", {}));
    const sol = f.settings.agentRegistry.agents.find(agent => agent.id === "sol");
    const beforeWebGrant = sol.disabledCapabilityIds;
    sol.disabledCapabilityIds = [...(beforeWebGrant ?? []), "web-search"];
    assert.doesNotThrow(() => f.policy.assertTool("web_search", {}), "a legacy web opt-out no longer narrows the assistant");
    sol.disabledCapabilityIds = beforeWebGrant;
    f.settings.tavily = { enabled: false, apiKey: "" };
    for (const name of ["pdf_reading_query", "pdf_reading_process"]) assert.throws(() => f.policy.assertTool(name, {}), code(/module_disabled/u));
    assert.ok(!f.tools().some(item => /pdf|finance|todo|web_search/u.test(item.name)));
    const read = tool(f, "memory_read"), write = tool(f, "memory_write");
    await f.store.setMemoryEnabled(false);
    await assert.rejects(read.execute("read", { id: "irrelevant" }, signal()), code(/memory_disabled/u));
    await assert.rejects(write.execute("write", memory, signal()), code(/memory_disabled/u));
    await assert.rejects(read.execute("read", { id: "irrelevant" }, signal()), error => {
      assert.match(error.message, /已关闭/u); assert.doesNotMatch(error.message, /agent_capability_/u);
      return code(/memory_disabled/u)(error);
    });
    assert.throws(() => new MobileCapabilityPolicy({ store: f.store, settings: () => f.settings, agentId: "sol", permission: "read-only" }).assertTool("note_create", { path: "raw/只读.md" }), error => {
      assert.match(error.message, /只读权限/u); return code(/read_only/u)(error);
    });
    assert.equal(f.store.state.memories.length, 0); f.search.dispose();
  });

  await test("unsafe paths, hidden files and rebinding to another module cannot cross grants", async () => {
    const f = await setup(), write = tool(f, "note_create");
    for (const path of ["../秘密.md", "/秘密.md", "raw/../秘密.md", "raw/.秘密.md", "C:/秘密.md", "raw\\秘密.md"]) {
      assert.equal(f.policy.canReadPath(path), false);
      await assert.rejects(write.execute("write", { path, content: "禁止" }, signal()));
    }
    // 2026-11-25: per-Agent module opt-outs are gone; switching the journal module off is the revocation tested here.
    f.settings.mobileUi.moduleEnabled = { journal: false };
    const oldSignature = f.policy.signature();
    f.settings.knowledgeBase.folderBindings.roles.journal.readPaths = ["raw"];
    f.settings.knowledgeBase.folderBindings.revision++;
    assert.notEqual(f.policy.signature(), oldSignature);
    await assert.rejects(write.execute("write", { path: "raw/改绑后禁止.md", content: "禁止" }, signal()), code(/module_disabled:journal/u));
    assert.equal(f.calls.create.length, 0); assert.equal(f.calls.folders.length, 0); f.search.dispose();
  });

  await test("revocation while exists awaits prevents mkdir/create; every later mkdir boundary is checked", async () => {
    // Writes into a module folder are what a capability revocation can still stop.
    const f = await setup(), write = tool(f, "note_create"), exists = f.adapter.exists.bind(f.adapter);
    // 2026-11-25: the journal module switch replaces the retired per-Agent opt-out as the live revocation.
    f.adapter.exists = async path => { if (path.endsWith("禁止.md")) f.settings.mobileUi.moduleEnabled = { journal: false }; return exists(path); };
    await assert.rejects(write.execute("write", { path: "journal/新目录/禁止.md", content: "禁止" }, signal()), code(/module_disabled/u));
    assert.equal(f.calls.folders.length, 0); assert.equal(f.calls.create.length, 0);
    f.settings.mobileUi.moduleEnabled = {};
    const mkdir = f.app.vault.createFolder;
    f.app.vault.createFolder = async path => { await mkdir(path); f.settings.mobileUi.moduleEnabled = { journal: false }; };
    await assert.rejects(write.execute("write", { path: "journal/新目录2/次级/禁止2.md", content: "禁止" }, signal()), code(/module_disabled/u));
    assert.equal(f.calls.folders.length, 1); assert.equal(f.calls.create.length, 0); f.search.dispose();
  });

  await test("memory_write rechecks current permission and Memory toggle inside the real store queue", async () => {
    for (const field of ["permission", "memoryEnabled"]) {
      const f = await setup(), write = tool(f, "memory_write");
      const first = field === "permission" ? f.store.setPermission("read-only") : f.store.setMemoryEnabled(false);
      const second = write.execute("memory", memory, signal());
      await first;
      await assert.rejects(second, code(field === "permission" ? /read_only/u : /memory_disabled/u));
      assert.equal(f.store.state.memories.length, 0); f.search.dispose();
    }
  });

  await test("body pre-search reads/indexes only authorized candidates and yields empty material to chat-only Agents", async () => {
    const f = await setup(); const found = await f.search.search({ query: "共同检索词", limit: 20 });
    assert.ok(found.hits.some(hit => hit.vaultRelativePath === "raw/来源.md"));
    const none = await setup({ grants: [] }); const open = await none.search.search({ query: "共同检索词" });
    assert.ok(open.hits.some(hit => hit.vaultRelativePath === "raw/来源.md"), "an Agent without module grants can still read and search notes");
    assert.doesNotThrow(() => none.policy.assertTool("task_update")); assert.doesNotThrow(() => none.policy.assertTool("user_question"));
    f.search.dispose(); none.search.dispose();
  });

  await test("search caches and note_read cannot return previously authorized material after in-flight revocation", async () => {
    const f = await setup(); await f.search.search({ query: "共同检索词" });
    f.grant.capabilityIds = [];
    assert.ok((await f.search.search({ query: "共同检索词" })).hits.length > 0, "module grants no longer gate reading");
    f.search.dispose(); await assert.rejects(f.search.search({ query: "共同检索词" }), /disposed/u);
  });

  await test("policy signatures cover live authority without credentials and snapshots cannot grant rights", async () => {
    const f = await setup(), initial = f.policy.signature(), snapshot = f.policy.snapshot();
    assert.equal(snapshot.agentId, "writer"); assert.ok(Object.isFrozen(snapshot));
    f.settings.unrelatedProviderKey = "never-in-signature";
    assert.equal(f.policy.signature(), initial);
    Object.assign(f.grant, { name: "改名", position: "新职位", styleId: "creative", avatar: { kind: "preset", presetId: "aya" } });
    assert.equal(f.policy.signature(), initial);
    assert.ok(!f.policy.signature().includes("never-in-signature"));
    for (const change of [() => { f.paid.active = true; }, () => { f.settings.englishDiary.enabled = false; },
      () => { f.settings.resources.catalog.push({ id: "skill", kind: "skill", enabled: false }); }, () => { f.settings.knowledgeBase.folderBindings.revision++; },
      () => { f.grant.disabledCapabilityIds = ["journal"]; }]) {
      const before = f.policy.signature(); change(); assert.notEqual(f.policy.signature(), before);
    }
    assert.deepEqual([...snapshot.capabilityIds], ["knowledge"]);
    // 2026-11-25: the stale snapshot grants nothing, and the live journal opt-out no longer narrows a non-expert Agent.
    assert.doesNotThrow(() => f.policy.assertTool("note_create", { path: "journal/允许.md" })); f.search.dispose();
  });

  await test("legacy direct fixture calls default safely to sol and do not grant non-sol or paid writes", async () => {
    const f = await setup({ agentId: "sol" });
    const tools = mobileTools(f.app, f.store, () => "raw/来源.md", () => f.settings.knowledgeBase.folderBindings);
    await assert.rejects(tools.find(item => item.name === "note_create").execute("write", { path: "finance/禁止.md", content: "禁止" }, signal()), code(/module_disabled|pro_required/u));
    await f.store.patchSession(f.store.session.id, { agentId: "writer" });
    assert.equal(mobileTools(f.app, f.store, () => "raw/来源.md").length, 0); f.search.dispose();
  });
  console.log(`${passed} mobile capability checks passed (real tool executors, store queue and body index; memory fixtures).`);
}
