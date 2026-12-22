import assert from "node:assert/strict";
import { DecisionClient } from "../../src/membership/decision-client";
import { summarize } from "../../src/harness/memory/memory-turn-snapshot";
import { checkMasking } from "./masking.mjs";
import { run as qa } from "./qa.mjs";
import { withHost } from "./host.mjs";
import { documents, memories, questions } from "./synthetic.mjs";

const late = documents.find(doc => doc.id === "R1");
const call = (tools, id, task = "Oriole") => tools.call("get_context", { task }, id);
const results = [];
function check(name, passed, detail) {
  console.log(name, passed ? "PASS" : "FAIL", detail);
  if (!passed) results.push(name);
}
async function knowledgeDeadline() {
  const task = questions.find(q => q.id === "空题7").task;
  const distractor = documents.find(doc => doc.id === "N7");
  const flow = { id: "Q", path: "wiki/松鼠申请.md", aliases: [], content: "松鼠开通。\n\n## 相关条目\n\n" +
    "<!-- echoink-related:BEGIN -->\n- 约束：[[wiki/容量规则.md|容量规则]] — 先核对配额\n<!-- echoink-related:END -->" };
  const rule = { id: "L", path: "wiki/容量规则.md", aliases: [], content: "容量限制一百兆。" };
  await withHost(async ({ tools, ports }) => {
    let delay = 1650, calls = 0;
    const client = new DecisionClient({ state: () => ({ enabled: true }), token: () => "offline",
      fetch: async (_url, _method, input, _token, signal) => {
        assert.ok(!("timeoutMs" in input) && !("onTimeout" in input));
        if (input.notes) {
          calls++;
          assert.ok(["松鼠","松鼠申请","容量规则"].every(title => input.notes.some(note => note.title === title)));
          await new Promise((resolve, reject) => {
            const timer = setTimeout(resolve, delay);
            signal.addEventListener("abort", () => { clearTimeout(timer); reject(new Error("aborted")); }, { once:true });
          });
        }
        return { status: 200, json: { threshold: input.notes ? 0.65 : 0.9,
          probabilities: Object.fromEntries((input.notes ?? input.memories).map(item => [item.id, input.notes ? 0.0022 : 0.99])) } };
      } });
    ports.context.decisions = () => client;
    const slow = await call(tools, "slow-knowledge", task);
    assert.equal(slow.data.notes.selection, "judged");
    assert.equal(slow.data.notes.status, "complete");
    assert.deepEqual(slow.data.notes.items, []);
    assert.equal(calls, 1);
    tools.invalidateContext();
    delay = 5500;
    const start = performance.now();
    const expired = await call(tools, "expired-knowledge", task);
    const elapsed = performance.now() - start;
    assert.ok(elapsed >= 4900 && elapsed < 5500, "MCP timeout " + elapsed);
    assert.equal(calls, 2, "no automatic retry");
    assert.equal(expired.data.reason, "knowledge_judgment_timeout");
    assert.equal(expired.data.notes.selection, "unjudged");
    assert.equal(expired.data.notes.status, "partial");
    assert.deepEqual(expired.data.notes.items, []);
    assert.doesNotMatch(JSON.stringify(expired), /松鼠|压缩工具|容量规则|容量限制|核对配额/u);
    assert.equal(expired.data.memories.selection, "judged");
    assert.equal(expired.data.memories.items.length, 1);
    delay = 0;
    const retry = await call(tools, "user-retry", task);
    assert.ok(!retry.data.cached);
    assert.equal(retry.data.notes.selection, "judged");
    assert.equal(calls, 3);
    console.log("PASS MCP 1650ms 已精选不带 N7，超时", elapsed.toFixed(1), "ms，知识未精选且不交付，记忆保留，无自动重试及缓存");
  }, [distractor, flow, rule], [memories[0]]);
}

export async function run() {
  await knowledgeDeadline();
  await withHost(async ({ ports, tools, access }) => {
    access.memory = false;
    const client = ports.context.decisions();
    // Force selection even when the broken 200-character excerpt loses the term.
    client.judgeKnowledge = async () => ({ threshold: 0.65, probabilities: { n0: 0.96 } });
    const envelope = await call(tools, "line22");
    const note = envelope.data.notes.items[0];
    check("第22行", note?.excerpt.includes("Oriole：钥匙放在三号柜。"),
      `交付 ${note?.lineStart}-${note?.lineEnd} 行，原句 ${Boolean(note?.excerpt.includes("Oriole"))}`);
  }, [late], []);
  await withHost(async ({ app, tools, access }) => {
    access.memory = false;
    const read = app.vault.read;
    let attempts = 0;
    app.vault.read = async file => { attempts++; if (attempts === 1) throw new Error("synthetic read failure"); return read(file); };
    const first = await call(tools, "first");
    const next = await call(tools, "retry");
    check("读失败重试", first.data.notes.status === "failed" && !next.data.cached && next.data.notes.items.length === 1,
      `首次 ${first.data.notes.status ?? first.data.mode}，第二次 cached=${!!next.data.cached}，笔记 ${next.data.notes.items.length} 篇`);
  }, [late], []);
  const bodies = [];
  const client = new DecisionClient({ token: () => "offline", state: () => ({ enabled: true }),
    fetch: async (_url, _method, input) => {
      bodies.push(JSON.stringify(input));
      return { status: 200, json: { threshold: 0.9, probabilities: { A: 0.91, B: 0.99 } } };
    } });
  const fake = "sk-" + "synthetic".repeat(4);
  const input = { turnId: "fake", text: fake, recent: [fake] };
  const judgment = await client.judgeMemory({ ...input, memories: ["A","B"].map(id => ({ id, title: id, recallWhen: id, summary: fake })) });
  await client.judgeKnowledge({ ...input, notes: [{ id: "A", title: "title", excerpt: "text" }] });
  check("高分优先", judgment.selected.join() === "B,A", judgment.selected.join(" → "));
  const leaked = bodies.map(body => body.split(fake).length - 1);
  check("判断脱敏", leaked.every(n => !n), `记忆原值 ${leaked[0]} 处，知识原值 ${leaked[1]} 处`);
  assert.deepEqual(results, []);
  await qa();
  await checkMasking();
  await withHost(async ({ tools, ports, access, fixture }) => {
    access.knowledge = false;
    const client = ports.context.decisions();
    const prepare = fixture.repository.prepareTurnSnapshot.bind(fixture.repository);
    let preferred;
    fixture.repository.prepareTurnSnapshot = (request, runtime) => {
      if (request.preferredCandidateIds) preferred = request.preferredCandidateIds;
      return prepare(request, runtime);
    };
    client.judgeMemory = async ({ memories }) => {
      const selected = memories.map(item => item.id);
      return { selected, threshold: 0.9, probabilities: Object.fromEntries(selected.map((id,i) => [id, i === selected.length-1 ? 0.99 : 0.91])) };
    };
    const envelope = await call(tools, "capacity");
    const memory = envelope.data.memories;
    assert.equal(preferred[0], "mem_fixture_9");
    assert.equal(memory.items[0].id, preferred[0]);
    assert.ok(memory.remaining > 0 && memory.status === "partial");
    console.log("容量不足时，目录末尾的 0.99 排在筛选和交付首位 PASS");
  }, [], Array.from({ length: 10 }, (_, i) => ({ id: "M"+i, title: "方案"+i, content: "核对".repeat(115)+i })));
  await withHost(async ({ tools, requests }) => {
    const envelope = await call(tools, "long-line", "Spruce");
    const item = envelope.data.notes.items[0], range = envelope.deliveredRanges[0];
    const dto = requests.find(input => input.notes).notes[0];
    assert.ok(dto.excerpt.includes("Spruce") && dto.excerpt.length <= 2000);
    assert.ok(item.excerpt.includes("Spruce：集合点改到西门。"));
    assert.equal(documents.find(doc => doc.id === "R2").content.slice(range.columnStart,range.columnEnd), item.excerpt);
    console.log("单行第1601字符、判断窗口和交付列一致 PASS");
  }, [documents.find(doc => doc.id === "R2")], []);
  const old = "前".repeat(227) + fake.slice(0,10) + "…";
  const fresh = summarize("前".repeat(227)+fake);
  await client.judgeMemory({ ...input, memories: [{ id: "A", title: fake, recallWhen: "x "+fake, summary: old }] });
  assert.ok(!fresh.includes("sk-synt") && !bodies.at(-1).includes("sk-synt"), "redact before summary clipping and hide legacy partial credentials");
}
