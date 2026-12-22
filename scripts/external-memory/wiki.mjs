import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { withHost } from "./host.mjs";
import { DecisionClient, setDecisionClient } from "../../src/membership/decision-client";
import { createProductionPiKnowledgeRuntime } from "../../src/plugin/pi-production-runtime-composition";
import { collectChatKnowledgeCandidates } from "../../src/knowledge-base/chat-knowledge-candidates";
import { KnowledgeDeepCheckupTaskService } from "../../src/knowledge-base/knowledge-deep-checkup-task";

const note = (id, content, folder = "wiki") => ({ id, path: `${folder}/${id}.md`, content, aliases: [] });
const link = (type, id, reason = "核对条件") => `- ${type ? type + "：" : ""}[[wiki/${id}.md|${id}]] — ${reason}`;
const block = (...lines) => `\n\n## 相关条目\n\n<!-- echoink-related:BEGIN -->\n${lines.join("\n")}\n<!-- echoink-related:END -->`;
const digest = value => createHash("sha256").update(value).digest("hex");
const fields = `---\n领域: 办理 token=PRIVATE_DOMAIN\n何时需要: 发起申请 /Users/PRIVATE_NAME/PRIVATE_FILE.txt\n何时不需要: 只查日期 password=PRIVATE_WORD ${"文".repeat(34)} token=PRIVATE_CUT_${"X".repeat(80)}\n---\n`;
const flow = note("TripForm", fields + 'TripForm 先填单。token="PRIVATE_DIRECT VALUE" /Users/PRIVATE_NAME/PRIVATE_FILE.txt C:\\Users\\PRIVATE_PC\\notes.txt' + block(
  link("结果", "Later"), link("下位", "Child"), link("上位", "Parent"), link("方法", "Manual"),
  link("约束", "Budget", "办理之前要看上限 token=PRIVATE_REASON C:\\Users\\PRIVATE_WIN\\file.txt"),
  link("对比", "Other"), link("原因", "Before")));
const budget = note("Budget", "---\n类型待确认: true\n---\n每天五百元 token=PRIVATE_LEAD /home/PRIVATE_HOST/PRIVATE_DATA\n" +
  "数".repeat(145) + "sk-" + "PRIVATE_EDGE".repeat(20) + block(link("受约束", "TripForm"), link("上位", "Indirect")));
const docs = [flow, budget, ...["Manual","Parent","Child","Other","Later","Before","Indirect"].map(id => note(id, id + " 说明。"))];
const titles = items => items.map(item => item.title);
const noLeak = value => assert.doesNotMatch(JSON.stringify(value), /PRIVATE_|echoink-related|echoink-source|<home>|C:\\\\Users/iu);

async function matrix(mode) {
  await withHost(async ({ fixture, access, ports, tools, index }) => {
    access.memory = false;
    const sent = [];
    const client = new DecisionClient({ state: () => ({ enabled: mode !== "off", introSeen: true }), token: () => "fake",
      fetch: async (url, method, input) => {
        if (url.endsWith("/status")) return { status: 200, json: { available: true, tier: "beta",
          quota: { used: 1, remaining: 0, limit: 1, showCount: true, resetAt: "2099-12-01T00:00:00+08:00" } } };
        assert.ok(url.endsWith("/knowledge"));
        sent.push(input.notes);
        const probabilities = Object.fromEntries(input.notes.map(item =>
          [item.id, input.text === "TripForm" && item.title === "Budget" ? 0.005 : 0.9]));
        return { status: 200, json: { probabilities, threshold: 0.65 } };
      } });
    if (mode === "spent") { await client.refreshStatus(); assert.ok(client.exhausted()); }
    ports.context.decisions = () => client;
    setDecisionClient(client);
    const runtime = createProductionPiKnowledgeRuntime({ vaultRootPath: fixture.vaultPath, knowledgeAgentIndex: index,
      knowledgePreferences: {}, usage: {} });
    try {
      for (const route of ["mcp", "chat"]) for (const question of ["TripForm", "Budget"]) {
        const before = sent.length;
        let items;
        if (route === "mcp") {
          const result = await tools.call("get_context", { task: question }, mode + question);
          assert.equal(result.ok, true, JSON.stringify(result.error));
          noLeak(result);
          assert.equal(result.data.notes.selection, mode === "on" ? "judged" : "unjudged");
          if (mode !== "on") assert.equal(result.data.reason, mode === "off" ? "smart_judgment_off" : "quota_exhausted");
          items = result.data.notes.items;
        } else {
          const request = { vaultId: "v", conversationId: "c", piSessionId: "s", productRunId: "p", question,
            explicitPaths: [], includeUnrefined: false, decisionTurnId: "chat-" + question };
          const result = await runtime.retrieveChat({ ...request, knowledgePickApproved: mode === "on",
            candidates: mode === "on" ? runtime.collectChatCandidates(request) : undefined });
          noLeak(result);
          if (mode !== "on") assert.match(result.providerResourceText, /未精选/u);
          items = JSON.parse(result.providerResourceText).sources;
          assert.deepEqual(titles(items), titles(result.references));
          const verified = await runtime.verifyAskReferences({ conversationId: "c", references: result.references });
          assert.ok(verified.references.every(item => item.verificationStatus === "local_revision_verified"));
        }
        assert.equal(sent.length - before, mode === "on" ? 1 : 0);
        if (mode === "on") noLeak(sent.at(-1));
        if (question === "Budget") { assert.ok(!titles(items).includes("TripForm")); continue; }
        assert.deepEqual(titles(items), ["TripForm","Budget","Manual","Parent","Child","Other"], route + mode);
        assert.equal(items[1].wiki.via.type, "约束");
        assert.equal(items[1].wiki.via.source, flow.path);
        assert.match(items[1].wiki.via.reason, /要看上限/u);
        assert.match(items[1].excerpt, /每天五百元/u);
        assert.match(items[1].wiki.warnings.join(), /待确认/u);
        assert.match(items.at(-1).wiki.warnings.join(), /仅供对照，不作依据/u);
        if (mode === "on") {
          const notes = sent.at(-1);
          assert.equal(notes.length, 6);
          assert.ok(notes.every(item => item.excerpt.length <= 2000));
          assert.match(notes[0].excerpt, /领域：办理.*\n何时需要：发起申请.*\n何时不需要：只查日期/u);
          assert.ok(!JSON.stringify(notes).includes("wiki/"));
          assert.match(notes[1].excerpt, /办理之前要看上限/u);
        }
      }
      console.log("PASS Wiki MCP + chat", mode, "knowledge decisions", sent.length);
    } finally { setDecisionClient(null); }
  }, docs, []);
}

async function clippedMiss() {
  const page = note("Orchid", "---\n何时需要: " + "甲".repeat(90) + "仅此场景\n---\nOrchid 说明。");
  await withHost(async ({ access, tools, requests }) => {
    access.memory = false;
    for (const turn of ["first","again"]) {
      const result = await tools.call("get_context", { task: "Orchid" }, turn);
      assert.equal(result.data.notes.status, "partial");
      assert.ok(result.data.notes.reasons.includes("excerpt_truncated"));
      assert.ok(!result.data.cached);
    }
    assert.equal(requests.length, 2);
    console.log("PASS clipped Wiki guidance and empty judgment: partial, no cache");
  }, [page], [], () => 0);
}

async function withdrawals() {
  await withHost(async ({ tools, ports, access, body, index, fixture }) => {
    access.memory = false;
    const original = body.allowsPath.bind(body);
    const collect = ports.context.noteCandidates;
    let withdrawn = false;
    body.allowsPath = name => original(name) && !(withdrawn && name === budget.path);
    const client = ports.context.decisions();
    const seen = [];
    client.judgeKnowledge = async input => {
      seen.push(input.notes);
      return { threshold: 0.65, probabilities: Object.fromEntries(input.notes.map(item => [item.id, 0.9])) };
    };
    ports.context.noteCandidates = async (...args) => {
      const result = await collect(...args);
      withdrawn = true;
      return result;
    };
    const filtered = await tools.call("get_context", { task: "TripForm" }, "withdrawn");
    assert.ok(filtered.ok && seen.length);
    assert.doesNotMatch(JSON.stringify([seen, filtered]), /Budget|办理之前要看上限/u);
    withdrawn = false;
    setDecisionClient(client);
    try {
      const chat = createProductionPiKnowledgeRuntime({ vaultRootPath: fixture.vaultPath, knowledgeAgentIndex: index,
        knowledgePreferences: {}, usage: {} });
      const result = await chat.retrieveChat({ question: "TripForm", conversationId: "c", decisionTurnId: "chat", explicitPaths: [],
        candidates: collect("TripForm"), knowledgePickApproved: true, onStage: async () => { withdrawn = true; } });
      assert.doesNotMatch(JSON.stringify([seen, result]), /Budget|办理之前要看上限/u);
    } finally { setDecisionClient(null); }
    withdrawn = false;
    ports.context.noteCandidates = collect;
    tools.invalidateContext();
    const first = await tools.call("get_context", { task: "TripForm" }, "first");
    assert.match(JSON.stringify(first), /办理之前要看上限/u);
    await writeFile(path.join(fixture.vaultPath, budget.path), "已经改过");
    const changed = await tools.call("get_context", { task: "TripForm" }, "changed");
    assert.ok(changed.ok);
    assert.doesNotMatch(JSON.stringify(changed), /Budget|办理之前要看上限/u);
    // No mtime or Vault event is given to the fixture. Check actual bytes before and after the judgment.
    await writeFile(path.join(fixture.vaultPath, budget.path), budget.content);
    ports.context.noteCandidates = async (...args) => {
      const result = await collect(...args);
      await writeFile(path.join(fixture.vaultPath, budget.path), "写在判断开始前");
      return result;
    };
    const before = await tools.call("get_context", { task: "TripForm" }, "before");
    assert.ok(before.ok);
    assert.doesNotMatch(JSON.stringify([seen.at(-1), before]), /Budget|办理之前要看上限/u);
    await writeFile(path.join(fixture.vaultPath, budget.path), budget.content);
    ports.context.noteCandidates = collect;
    const judge = client.judgeKnowledge;
    client.judgeKnowledge = async input => {
      await writeFile(path.join(fixture.vaultPath, flow.path), "判断期间修改来源");
      return judge(input);
    };
    const after = await tools.call("get_context", { task: "TripForm" }, "after");
    assert.ok(after.ok);
    assert.doesNotMatch(JSON.stringify(after), /TripForm|Budget|办理之前要看上限/u);
  }, docs, []);
}

async function provenance() {
  const raw = note("Original", "ProjectTea 限额三份。", "raw");
  for (const scenario of ["same", "outdated", "split", "named"]) {
    const source = JSON.stringify({ path: raw.path, revision: "sha256:" + digest(scenario === "outdated" ? "older" : raw.content) });
    const wiki = note("ProjectTea", (scenario === "split" ? "ProjectTea 限额未定。" : raw.content) + "\n\n## 来源\n<!-- echoink-source: " + source + " -->");
    await withHost(async ({ ports }) => {
      const result = await ports.context.noteCandidates("ProjectTea" + (scenario === "named" ? " 原文" : ""));
      const paths = result.candidates.map(item => item.hit.vaultRelativePath);
      assert.ok(paths.includes(wiki.path));
      assert.equal(paths.includes(raw.path), scenario !== "same", scenario);
    }, [raw,wiki], []);
  }
}

async function evidence() {
  const trigger = note("TeaEvent", "TeaEvent 旧页。");
  for (const scenario of ["conflict","stale","both","bad","hand","legacy","code"]) {
    const page = { ...trigger };
    if (scenario === "both") page.content = '---\n并列保留: ["[[wiki/Budget]]"]\n---\n' + page.content;
    page.content += scenario === "hand" ? "\n\n## 相关条目\n" + link("约束","Budget")
      : block(link(scenario === "legacy" ? "" : "约束","Budget"));
    if (scenario === "code") page.content = page.content.replace("<!--", "```\n<!--") + "\n```";
    if (scenario === "bad") page.content = page.content.replace("echoink-related:END", "broken");
    await withHost(async ({ ports, body }) => {
      const finding = { kind: "contradiction", paths: [page.path, budget.path], revisions: {
        [page.path]: digest(scenario === "stale" ? "before" : page.content), [budget.path]: digest(budget.content) } };
      const deep = new KnowledgeDeepCheckupTaskService({ load: async () => ({ status: "completed", batches: [{findings:[finding]}] }) });
      Object.defineProperty(body, "contradictionsFor", { value: paths => deep.contradictionsFor(paths) });
      const result = await ports.context.noteCandidates("TeaEvent");
      assert.equal(result.candidates.length, ["bad","hand","legacy","code"].includes(scenario) ? 1 : 2);
      assert.equal(!!result.incompleteWiki, scenario === "bad" || scenario === "code");
      const labels = result.candidates[0].wiki?.warnings?.join() ?? "";
      if (scenario === "stale") assert.match(labels, /重新核对/u);
      if (scenario === "conflict") assert.match(labels, /矛盾，尚未处理/u);
      if (scenario === "both") assert.equal(labels, "");
    }, [page,budget], []);
  }
  const many = Array.from({length:28}, (_,i) => note("Direct" + i, "CrowdedTitle 第" + i + "篇" + block(link("约束","Shared"),link("上位","Rule" + i))));
  await withHost(async ({ index, fixture }) => {
    const start = performance.now();
    const result = await collectChatKnowledgeCandidates({ vaultPath: fixture.vaultPath, agentIndex: index, question: "CrowdedTitle", maxCandidates: 35 });
    console.log("Wiki 25+5", result.stopReason, result.candidates.length, "candidates,", result.coverage?.indexedFiles,
      "files indexed,", (performance.now() - start).toFixed(1), "ms");
    assert.equal(result.candidates.length, 30);
    assert.equal(result.candidates.filter(c => c.wiki?.via).length, 5);
    assert.equal(new Set(result.candidates.map(c => c.hit.vaultRelativePath)).size, 30);
  }, [...many, note("Shared","共用规则"), ...many.map((_,i) => note("Rule" + i, "一条规则"))], []);
}

async function governedDelivery() {
  const form = (id, name, count) => note(id, "CounterDesk 办理申请" + block(
    link("约束", "Common", name + "核对共同额度 token=PRIVATE_LINK"),
    ...Array.from({ length: count }, (_, n) => link("约束", name + n))));
  const alpha = form("Alpha", "East", 3), beta = form("Beta", "West", 3);
  const rules = [note("Common", "共同上限" + block(link("受约束", "Alpha"))),
    ...["East","West"].flatMap(side => [0,1,2].map(n => note(side+n, "单项限制")))];
  await withHost(async ({ tools, ports, access, fixture, requests, index }) => {
    access.memory = false;
    const client = ports.context.decisions(), collect = ports.context.noteCandidates;
    let scores = {};
    client.judgeKnowledge = async ({ notes }) => {
      requests.push(notes);
      noLeak(notes);
      return { threshold: 0.65, probabilities: Object.fromEntries(notes.map(n => [n.id, scores[n.title] ?? 0.01])) };
    };
    const ask = async (id, next, task = "CounterDesk") => {
      scores = next;
      const response = await tools.call("get_context", { task }, id);
      assert.equal(response.ok, true);
      noLeak(response);
      return response;
    };
    const missed = await ask("miss", { Common: 0.99 });
    assert.deepEqual(titles(missed.data.notes.items), [], "a pure neighbour cannot stand in for its missing parent");
    tools.invalidateContext();
    const single = await ask("one", { Beta: 0.95 });
    assert.deepEqual(titles(single.data.notes.items), ["Beta","Common","West0","West1"]);
    assert.equal(single.data.notes.items[1].wiki.via.source, beta.path);
    assert.match(single.data.notes.items[1].wiki.via.reason, /West核对/u);
    assert.equal(single.data.notes.status, "partial", "another constraint lay outside the five neighbour slots");
    const both = await ask("round-robin", { Alpha: 0.99, Beta: 0.96 });
    assert.ok(!both.data.cached);
    assert.equal(requests.at(-1).length, 7);
    assert.deepEqual(titles(both.data.notes.items), ["Alpha","Common","East0","East1","Beta","West0","West1"]);
    assert.ok(!both.data.notes.reasons.includes("selection_limit"));
    setDecisionClient(client);
    try {
      const chat = createProductionPiKnowledgeRuntime({ vaultRootPath: fixture.vaultPath, knowledgeAgentIndex: index,
        knowledgePreferences: {}, usage: {} });
      const request = { question: "CounterDesk", conversationId: "c", decisionTurnId: "chat-order", explicitPaths: [],
        includeUnrefined: false, knowledgePickApproved: true };
      const result = await chat.retrieveChat({ ...request, candidates: chat.collectChatCandidates(request) });
      assert.deepEqual(titles(result.references), ["Alpha","Beta","Common","West0","East0","West1","East1"]);
      console.log("PASS shared rule order, MCP", titles(both.data.notes.items), "chat", titles(result.references));
    } finally { setDecisionClient(null); }
    const direct = await ask("direct", { Common: 0.95 }, "CounterDesk Common");
    assert.deepEqual(titles(direct.data.notes.items), ["Common"]);
    assert.ok(!direct.data.notes.items[0].wiki?.via);
    const reverse = await ask("reverse", { Common: 0.95, Alpha: 0.99 }, "Common");
    assert.deepEqual(titles(reverse.data.notes.items), ["Common"]);
    assert.ok(!requests.at(-1).some(n => n.title === "Alpha"));
    // Keep the real search, source checks and budget accounting. Simulate a very large section heading.
    ports.context.noteCandidates = async (...args) => {
      const result = await collect(...args);
      result.candidates.find(c => c.hit.vaultRelativePath === beta.path).hit.sectionTitle = "大".repeat(8100);
      return result;
    };
    for (const id of ["bytes","bytes-again"]) {
      const short = await ask(id, { Beta: 0.99 });
      assert.ok(!short.data.cached);
      assert.deepEqual(short.data.notes.items, []);
      assert.equal(short.data.notes.status, "partial");
      assert.ok(short.data.notes.reasons.includes("byte_limit"));
      assert.doesNotMatch(JSON.stringify(short), /Beta|Common|West/u);
    }
    ports.context.noteCandidates = collect;
    const judge = client.judgeKnowledge;
    client.judgeKnowledge = async input => {
      await writeFile(path.join(fixture.vaultPath, alpha.path), "来源已更改");
      return judge(input);
    };
    const stale = await ask("changed", { Alpha: 0.99, Beta: 0.96 });
    assert.equal(stale.data.notes.status, "partial");
    assert.doesNotMatch(JSON.stringify(stale), /Alpha|East/u);
    assert.equal(stale.data.notes.items.find(item => item.title === "Common").wiki.via.source, beta.path);
    assert.deepEqual(titles(stale.data.notes.items).slice(0, 2), ["Beta", "Common"]);
    assert.deepEqual(stale.deliveredRanges.map(row => row.path), stale.data.notes.items.map(item => item.vaultRelativePath));
    assert.deepEqual(stale.sourceVersions.map(row => row.path), stale.data.notes.items.map(item => item.vaultRelativePath));
    console.log("PASS 主项未过线、独立资格、反向跳过、多来源去重及改绑、按来源轮流分配、字节截断不缓存");
  }, [alpha,beta,...rules], []);
  await withHost(async ({ access, tools, requests }) => {
    access.memory = false;
    const response = await tools.call("get_context", { task: "CounterDesk" }, "single-limits");
    assert.equal(requests[0].notes.length, 6);
    assert.equal(response.data.notes.items.length, 6);
    assert.equal(response.data.notes.status, "partial");
    console.log("PASS 单个来源 8 条约束最多带 5 条，超限不完整");
  }, [form("Solo","Rule",7), rules[0], ...Array.from({length:7},(_,i)=>note("Rule"+i,"限制"))], [],
  (_input, note) => note.title === "Solo" ? 0.99 : 0.01);
}

async function localConstraintLimits() {
  const docs = ["East","West"].flatMap(id => {
    const names = id === "East" ? ["East1","East2","East3","East4","East5"] : ["West1"];
    return [note(id,"NightDesk 办理申请" + block(...names.map(name=>link("约束",name)))),
      ...names.map(name=>note(name,"限额一次。"))];
  });
  for (const mode of ["off","spent"]) await withHost(async ({ access, ports, tools, fixture, index }) => {
    access.memory = false;
    const client = new DecisionClient({ state: () => ({enabled:mode !== "off"}), token: () => "mock",
      fetch: async url => {
        assert.ok(url.endsWith("/status"));
        return { status:200, json:{available:true,quota:{limit:1,remaining:0,used:1,resetAt:"2099-12-01"}} };
      } });
    if (mode === "spent") await client.refreshStatus();
    ports.context.decisions = () => client;
    for (const turn of ["first","repeat"]) {
      const {data} = await tools.call("get_context",{task:"NightDesk"},mode+turn);
      assert.equal(data.reason,mode === "off" ? "smart_judgment_off" : "quota_exhausted");
      assert.deepEqual(titles(data.notes.items),["East","East1","West1","East2","East3","East4","West"]);
      assert.equal(data.notes.selection,"unjudged");
      assert.equal(data.notes.status,"partial");
      assert.ok(data.notes.reasons.includes("incomplete_wiki") && !data.cached);
    }
    const runtime = createProductionPiKnowledgeRuntime({ vaultRootPath: fixture.vaultPath, knowledgeAgentIndex: index,
      knowledgePreferences: {}, usage: {} });
    const chat = await runtime.retrieveChat({ question:"NightDesk", conversationId:"local", explicitPaths:[],
      knowledgePickApproved:false, includeUnrefined:false });
    assert.match(chat.providerResourceText,/部分 Wiki 关系或来源不完整/u);
    console.log("PASS 本地降级",mode,"两个来源共六条约束，保留原五条顺序，MCP 和聊天均标不完整，不缓存");
  }, docs, []);
}

async function scoreProvenance() {
  const text = "服务说明。\n约束：NightDesk 每天一次。";
  await withHost(async ({access,tools,requests,scoreItem})=>{
    access.memory = false;
    const {data} = await tools.call("get_context",{task:"NightDesk"},"ordinary");
    const wire = requests[0];
    assert.deepEqual(titles(data.notes.items),["Counter"]);
    assert.ok(scoreItem(wire,wire.notes[0]) > 0.9);
  }, [note("Counter",text)], []);
  await withHost(async ({access,tools,requests,scoreItem})=>{
    access.memory = false;
    await tools.call("get_context",{task:"Portal"},"managed");
    const wire = requests[0], candidate = wire.notes.find(n=>n.title === "Counter");
    assert.ok(candidate.excerpt.includes(text) && candidate.excerpt.endsWith("约束：Portal 每天一次。"));
    assert.ok(scoreItem(wire,candidate) < 0.1);
    assert.ok(scoreItem({...wire,text:"NightDesk"},candidate) > 0.9);
    console.log("PASS 假评分保留普通正文与邻页正文中的约束行，只忽略程序追加的关系理由");
  }, [note("Portal","办理申请。" + block(link("约束","Counter","Portal 每天一次。"))),note("Counter",text)], []);
}

async function decisionExcerpts() {
  const full = "Cobalt 申请步骤\n\n## 复核\n".padEnd(995, "甲") + "末尾的说明";
  const long = ("前".repeat(2490) + "\n## 流程\nCobalt 申请\n## 例外\n" + "后".repeat(550) + "隔节关键句").padEnd(5000, "尾");
  const source = note("Process", "---\n领域: 办理\n何时需要: 申请时\n何时不需要: 查询时\n---\n" +
    long + block(link("约束", "Rules", "提交前核对期限")));
  const rule = note("Rules", "---\n类型待确认: true\n---\n开头的要求\n\n## 步骤\n" + "规".repeat(2600));
  const alias = { ...note("Handbook", "---\n内部字段: PRIVATE_HEADER\n---\n起始内容\n\n## 后续\n" + "例".repeat(2400), "raw"), aliases: ["Cobalt"] };
  const plain = (id, content) => ({ id, path: id + ".md", content, aliases: [] });
  // Credentials and local paths straddle both ends of the centred window.
  const masked = (value) => "文".repeat(1400) + value.padEnd(200, "X") + "\n" + "甲".repeat(899)
    + "Cobalt" + "乙".repeat(900) + " " + value.padEnd(200, "Y") + "\n" + "文".repeat(1400);
  const opening = note("Opening", "---\n作者: PRIVATE_AUTHOR\n---\n" + "字".repeat(2120) + "Cobalt\n## 补充\n跨节说明" + "尾".repeat(2600));
  const pages = [plain("Short", full), plain("Long", long), source, rule, alias, opening,
    plain("Secret", masked("sk-PRIVATE_CREDENTIAL_")), plain("Path", masked("/Users/PRIVATE_NAME/file/"))];
  await withHost(async ({ access, tools, requests, body, index, fixture, ports }) => {
    access.memory = false;
    Object.defineProperty(body, "contradictionsFor", { value: async () => [{ paths: [source.path, rule.path],
      revisions: { [source.path]: digest(source.content), [rule.path]: digest(rule.content) } }] });
    const runtime = createProductionPiKnowledgeRuntime({ vaultRootPath: fixture.vaultPath, knowledgeAgentIndex: index,
      knowledgePreferences: {}, usage: {} });
    setDecisionClient(ports.context.decisions());
    try {
      const result = await tools.call("get_context", { task: "Cobalt" }, "wire");
      assert.equal(result.ok, true);
      const request = { question: "Cobalt", conversationId: "c", decisionTurnId: "wire-chat", explicitPaths: [],
        includeUnrefined: false, knowledgePickApproved: true };
      await runtime.retrieveChat({ ...request, candidates: runtime.collectChatCandidates(request) });
      assert.equal(requests.length, 2);
      for (const { notes } of requests) {
        const excerpts = Object.fromEntries(notes.map(item => [item.title, item.excerpt]));
        console.log("knowledge wire", Object.fromEntries(notes.map(item => [item.title, item.excerpt.length])),
          "cross-section", excerpts.Long?.includes("隔节关键句"), excerpts.Process?.includes("隔节关键句"));
        assert.equal(notes.length, pages.length);
        noLeak(notes);
        assert.doesNotMatch(JSON.stringify(notes), /X{8}|Y{8}/u);
        assert.ok(notes.every(item => item.excerpt.length <= 2000));
        assert.equal(excerpts.Short.length, 1000);
        assert.equal(excerpts.Short, full);
        for (const title of ["Long", "Process", "Rules", "Handbook", "Secret", "Path"]) {
          assert.equal(excerpts[title].length, 2000, title);
        }
        for (const title of ["Long", "Process"]) {
          assert.match(excerpts[title], /Cobalt[^]*## 例外[^]*隔节关键句/u);
          assert.ok(Math.abs(excerpts[title].indexOf("Cobalt") - 1000) < 50);
        }
        assert.match(excerpts.Process, /^领域：办理\n何时需要：申请时\n何时不需要：查询时\n/u);
        assert.match(excerpts.Opening, /Cobalt\n## 补充\n跨节说明/u);
        assert.ok(excerpts.Handbook.startsWith("起始内容\n\n## 后续"));
        assert.ok(excerpts.Rules.startsWith("开头的要求\n\n## 步骤"));
        assert.ok(excerpts.Rules.endsWith("约束：提交前核对期限\n类型待确认 内容矛盾，尚未处理"));
      }
      assert.ok(result.data.notes.reasons.includes("excerpt_truncated"));
    } finally { setDecisionClient(null); }
  }, pages, [], () => 0);
  await withHost(async ({ access, tools }) => {
    access.memory = false;
    const { data } = await tools.call("get_context", { task: "Cobalt" }, "whole-miss");
    assert.equal(data.notes.status, "complete");
    assert.ok(!data.notes.reasons.includes("excerpt_truncated"));
  }, [plain("Short", full)], [], () => 0);
  console.log("PASS chat + MCP sent full short note, centred long notes, linked lead and warnings, no secrets or paths");
}

async function judgedNoteLimits() {
  const checkBudget = result => {
    assert.ok(Buffer.byteLength(JSON.stringify(result)) <= 24000);
    const { items } = result.data.notes;
    const bytes = items.reduce((total, item, i) => total +
      Buffer.byteLength(JSON.stringify([item, result.deliveredRanges[i], result.sourceVersions[i]])), 0);
    assert.ok(bytes <= 24000);
    assert.deepEqual(result.deliveredRanges.map(row => row.path), items.map(item => item.vaultRelativePath));
    assert.deepEqual(result.sourceVersions.map(row => row.path), items.map(item => item.vaultRelativePath));
    return bytes;
  };
  const counts = [];
  for (const n of [20, 21]) {
    const pages = Array.from({ length: n }, (_, i) => note("Brief" + i, "Copper 说明" + i));
    await withHost(async ({ access, tools, ports, fixture, index }) => {
      access.memory = false;
      const result = await tools.call("get_context", { task: "Copper" }, "short-" + n);
      const { items, total, remaining, reasons } = result.data.notes;
      console.log("MCP short", n, "delivered", items.length, "bytes", checkBudget(result), "remaining", remaining, reasons);
      counts.push([total, items.length, remaining, reasons.includes("selection_limit")]);
      if (n === 21) {
        const runtime = createProductionPiKnowledgeRuntime({ vaultRootPath: fixture.vaultPath, knowledgeAgentIndex: index,
          knowledgePreferences: {}, usage: {} });
        setDecisionClient(ports.context.decisions());
        try {
          const request = { question: "Copper", conversationId: "c", decisionTurnId: "chat-limit", explicitPaths: [],
            includeUnrefined: false, knowledgePickApproved: true };
          const chat = await runtime.retrieveChat({ ...request, candidates: runtime.collectChatCandidates(request) });
          assert.equal(chat.references.length, 10);
          console.log("PASS chat short", n, "delivered", chat.references.length);
        } finally { setDecisionClient(null); }
      }
    }, pages, [], () => 0.95);
  }
  const pages = Array.from({ length: 8 }, (_, i) => note("Long" + i, "Jasper 申请" + "文".repeat(1500)
    + (i < 2 ? block(link("约束", "Shared", "来源" + i)) : "")));
  await withHost(async ({ access, tools }) => {
    access.memory = false;
    const result = await tools.call("get_context", { task: "Jasper" }, "long");
    const { items, total, reasons } = result.data.notes;
    console.log("MCP long", total, titles(items), "bytes", checkBudget(result), reasons);
    assert.equal(total, 9);
    assert.ok(reasons.includes("byte_limit"));
    assert.equal(items[0].excerpt.length, 1200);
    assert.deepEqual(titles(items).slice(0, 2), ["Long0", "Shared"]);
    assert.equal(items[1].wiki.via.source, pages[0].path);
    assert.equal(titles(items).filter(t => t === "Shared").length, 1);
  }, [...pages, note("Shared", "审批须知")], [], (_, { title }) => title === "Shared" ? 0.01 : title === "Long0" ? 0.99 : 0.8);
  assert.deepEqual(counts, [[20, 20, 0, false], [21, 20, 1, true]]);
}

export async function maskedMatch() {
  for (const [count, padding] of [[1, 1982], [100, 1500]]) {
    const content = "token=x\n".repeat(count) + "字".repeat(padding) + " Galena";
    await withHost(async ({ access, tools, requests }) => {
      access.memory = false;
      const result = await tools.call("get_context", { task: "Galena" }, "mask-first");
      const again = await tools.call("get_context", { task: "Galena" }, "mask-again");
      const { excerpt } = requests[0].notes[0];
      const { status, reasons } = result.data.notes;
      console.log("Galena", { input: content.length, length: excerpt.length, match: excerpt.indexOf("Galena"),
        status, reasons, cached: !!again.data.cached });
      assert.equal(excerpt.length, Math.min(content.length, 2000));
      assert.ok(excerpt.endsWith(" Galena"));
      assert.doesNotMatch(excerpt, /token=x/u);
      if (content.length > 2000) {
        assert.equal(status, "partial");
        assert.ok(reasons.includes("excerpt_truncated"));
        assert.ok(!again.data.cached);
        assert.equal(requests.length, 2);
      } else {
        assert.equal(excerpt, content.replaceAll("token=x", "token=*"));
        assert.equal(status, "complete");
        assert.ok(!reasons.includes("excerpt_truncated"));
      }
    }, [note("Masked", content)], [], () => 0.1);
  }
}

export async function nestedConstraints() {
  const pages = [note("Alpha", "Topaz 申请" + block(link("约束", "Beta"))),
    note("Beta", "Topaz 说明" + block(link("约束", "Rule"))), note("Rule", "限制"),
    ...Array.from({ length: 18 }, (_, i) => note("Other" + i, "Topaz 补充"))];
  const score = (_, { title }) => ({ Alpha: 0.99, Beta: 0.8, Rule: 0.1 })[title] ?? 0.9;
  for (const cycle of [false, true]) {
    if (cycle) pages[1].content = "Topaz 说明" + block(link("约束", "Alpha"), link("约束", "Rule"));
    await withHost(async ({ access, tools }) => {
      access.memory = false;
      const { data } = await tools.call("get_context", { task: "Topaz" }, "nested");
      const { items, remaining, reasons } = data.notes;
      console.log("nested", { cycle, first: titles(items).slice(0, 3), count: items.length, remaining, reasons });
      assert.deepEqual(titles(items).slice(0, 3), ["Alpha", "Beta", "Rule"]);
      assert.equal(items[2].wiki.via.source, pages[1].path);
      assert.equal(items.length, 20);
      assert.equal(new Set(titles(items)).size, 20);
      assert.equal(remaining, 1);
      assert.ok(reasons.includes("selection_limit"));
    }, pages, [], score);
  }
}

export async function completeContextBudget() {
  const pages = Array.from({ length: 20 }, (_, i) => note("Brief" + i, "Copper " + "字".repeat(256)));
  await withHost(async ({ access, tools }) => {
    access.memory = false;
    const result = await tools.call("get_context", { task: "Copper" }, "qa");
    const { items, remaining, reasons, status } = result.data.notes;
    const full = Buffer.byteLength(JSON.stringify(result));
    console.log("Copper", { full, count: items.length, remaining, status, reasons });
    assert.ok(full <= 24000, `complete envelope is ${full} bytes`);
    assert.equal(items.length, 19);
    assert.equal(remaining, 1);
    assert.equal(status, "partial");
    assert.ok(result.truncated && reasons.includes("byte_limit"));
    for (const list of [result.sourceVersions, result.deliveredRanges])
      assert.deepEqual(list.map(entry => entry.path), items.map(item => item.vaultRelativePath));
  }, pages, [], () => 0.95);
}

export async function runWikiRecallTests() {
  await maskedMatch();
  await nestedConstraints();
  await completeContextBudget();
  await judgedNoteLimits();
  await decisionExcerpts();
  await scoreProvenance();
  await localConstraintLimits();
  await governedDelivery();
  for (const mode of ["on","off","spent"]) await matrix(mode);
  await clippedMiss();
  await withdrawals();
  await provenance();
  await evidence();
  console.log("PASS Wiki 25+5, version/scope withdrawal, raw provenance, coexistence, malformed and untyped relations");
}
