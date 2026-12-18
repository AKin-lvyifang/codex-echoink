import assert from "node:assert/strict";
import { withHost } from "./host.mjs";
import { buildStandingMemory } from "../../src/mcp-server/standing-memory";

const own = "a".repeat(64), other = "FictionalBoundaryValue", folder = "/Users/synthetic/hidden";
const config = `token=${own} token = "${other}" ${folder}/draft.md C:\\Synthetic\\Private\\doc.txt`;
const leaks = data => {
  const serialized = JSON.stringify(data);
  return [own, "Fictional", "synthetic/hidden", "Synthetic\\\\"].some(word => serialized.includes(word));
};
const note = { id: "NL", path: "wiki/巡检记录.md", aliases: [], content: "记录".repeat(800) + "Oriole " + config + "\n仍可阅读" };
let sequence = 0;
async function get(tools, name, args = {}) {
  const result = await tools.call(name, args, "qa-" + ++sequence);
  assert.ok(result.ok, name + " " + result.error?.code);
  return result.data;
}
async function windowCase() {
  await withHost(async ({ tools, ports, requests, fixture }) => {
    ports.token = () => own;
    await fixture.repository.write({ operation: "create", kind: "fact", title: "Oriole " + config, recallWhen: config,
      content: "Oriole " + config, basis: "explicit" }, fixture.runtime());
    const context = await get(tools, "get_context", { task: "Oriole 原句" });
    const judged = requests.find(r => r.notes)?.notes[0];
    assert.ok(judged?.excerpt.includes("Oriole") && requests.some(r => r.memories));
    const hit = context.notes.items[0];
    assert.ok(hit?.excerpt.includes("Oriole") && hit.vaultRelativePath === note.path);
    const ref = { vaultRelativePath: note.path, expectedContentRevision: hit.contentRevision };
    const results = {
      context, note: await get(tools, "read_note", ref),
      range: await get(tools, "read_note", { ...ref, lineStart: 1, lineCount: 1, columnStart: note.content.indexOf(other), columnEnd: note.content.indexOf(other) + other.length }),
      search: await get(tools, "search_knowledge", { query: "Oriole" }),
      memory: await get(tools, "search_memory", { query: "Oriole" }),
      concept: await get(tools, "explore_concept", { name: "巡检记录" })
    };
    assert.ok(results.concept.status === "available" && results.search.hits.length && results.memory.items.length);
    assert.ok(results.range.excerpt.length > 0 && results.note.excerpt.includes("Oriole"));
    const leaked = Object.keys(results).filter(key => leaks(results[key]));
    console.log("窗口命中", true, "判断泄露", leaks(requests), "回包泄露", leaked);
    assert.ok(!leaks(requests) && !leaked.length);
  }, [note], [], () => 0.99);
}
async function standingCase() {
  await withHost(async ({ ports, fixture, tools }) => {
    ports.token = () => own;
    const saved = await fixture.repository.write({ operation: "create", pinned: true, kind: "fact",
      title: "固定 " + config, content: "配置 " + config, basis: "explicit" }, fixture.runtime({ explicitlyAuthorized: true }));
    const profile = `# USER\n## 用户明确确认\n- 合作 ${config}\n## 系统观察\n- 观察 ${config}`;
    const snapshot = await fixture.repository.loadStandingSnapshot();
    fixture.repository.loadStandingSnapshot = async () => ({ ...snapshot, user: profile });
    const original = fixture.repository.loadFixedContext.bind(fixture.repository);
    fixture.repository.loadFixedContext = async input => ({ ...await original(input), user: profile });
    const handshake = await tools.collaborationNotes();
    const user = await get(tools, "get_user_profile");
    const standing = await get(tools, "get_standing_memory");
    const context = await get(tools, "get_context", { task: "配置" });
    const read = await get(tools, "read_memory", { id: saved.record.id });
    const version = buildStandingMemory({ ...snapshot, user: profile.replaceAll(other,"changed"),
      pinned: snapshot.pinned.map(p => ({ ...p, title: p.title.replaceAll(other,"changed"), content: p.content.replaceAll(other,"changed") })) }, own).version;
    assert.ok(standing.block.includes("合作") && standing.block.includes("观察") && context.pinned[0].content.includes("配置"));
    console.log("常驻泄露", leaks(standing), "按需泄露", leaks(context), "续取泄露", leaks(read), "只改令牌版本相同", version === standing.version);
    assert.ok(handshake.text.includes("合作") && user.profile.includes("观察"));
    assert.ok(!leaks([standing, context, read, handshake, user]) && standing.version === version);
  }, [], []);
}
async function topicCase() {
  const task = "这个怎么办？", topic = "刚才在问发票开错";
  await withHost(async ({ requests, tools, candidates, access, ports }) => {
    access.memory = false;
    let ok = true;
    for (const n of [50,600]) {
      const recent = "甲".repeat(n) + topic;
      const data = await get(tools, "get_context", { task, recent });
      const seen = requests.at(-1)?.recent.at(-1);
      const again = await get(tools, "get_context", { task, recent });
      console.log("前文", recent.length, "候选", candidates.get(task), "判断有主题", seen?.endsWith(topic), "返回", data.notes.items.length, "缓存", !!again.cached);
      ok &&= candidates.get(task)?.includes("A2") && seen === recent.slice(-240) && data.notes.items.length === 1 && again.cached;
    }
    const rejected = { task: "发票开错", recent: "甲".repeat(608) };
    const clipped = await get(tools, "get_context", rejected);
    const retry = await get(tools, "get_context", rejected);
    console.log("前文截断且判断空", clipped.notes.status, "缓存", !!retry.cached);
    ok &&= clipped.notes.status === "partial" && !retry.cached;
    const complete = { task: "发票开错", recent: "短前文" };
    const empty = await get(tools, "get_context", complete);
    const hit = await get(tools, "get_context", complete);
    console.log("查全且判断空", empty.notes.status, "缓存", !!hit.cached);
    ok &&= empty.notes.status === "complete" && !empty.notes.items.length && hit.cached;
    const original = ports.context.noteCandidates;
    ports.context.noteCandidates = async (...args) => ({ ...await original(...args), stopReason: "scan_budget" });
    const query = { task: "发票开错" };
    const partial = await get(tools, "get_context", query);
    const repeat = await get(tools, "get_context", query);
    console.log("未查全且判断空", partial.notes.status, "缓存", !!repeat.cached);
    assert.ok(ok && partial.notes.status === "partial" && !partial.notes.items.length && !repeat.cached);
  }, [{ id: "A2", path: "wiki/票据重开.md", aliases: ["发票开错"], content: "---\naliases: [发票开错]\n---\n先冲红再开票。" }],
    [], input => input.recent.at(-1)?.endsWith(topic) ? 0.99 : 0.01);
}
export async function run(_root, options) {
  const failures = [];
  console.log("QA source", options?.source ?? "workspace");
  for (const [name, check] of [["T2 窗口及回包",windowCase],["T3 常驻及续取",standingCase],["T2 前文及空缓存",topicCase]]) {
    try { await check(); console.log(name, "PASS"); }
    catch (error) { console.log(name, "FAIL", error.message); failures.push(name); }
  }
  assert.deepEqual(failures, []);
}
