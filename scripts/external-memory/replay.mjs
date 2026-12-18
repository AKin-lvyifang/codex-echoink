import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { classes, questions, memories, documents } from "./synthetic.mjs";
import { labelA } from "./labels-a.mjs";
import { delay, withHost } from "./host.mjs";

const targets = [...documents, ...memories].map(item => item.id);
const judge = createHash("sha256").update(readFileSync("scripts/external-memory/fake-judge.mjs")).digest("hex");
const grants = ["memory", "knowledge"];
const snapshot = { questions, documents, memories, grants };
const identify = data => createHash("sha256").update(JSON.stringify(data)).digest("hex").slice(0,16);
const suite = identify(snapshot);
// Old B sheets included the original fake judge and transport delay in their ID.
// Recompute that ID from the current corpus so any change to a question or note still fails closed.
const legacySuite = identify({ questions, documents, memories, delay: 8,
  judge: "96630638327e8e7ffacf94352f74aa6d1a71b32fbf2ca2bcc07b5efa624e60b3", grants });
const ratio = (a,b) => `${a}/${b} (${b ? (100*a/b).toFixed(2)+"%" : "不适用"})`;
function median(series) {
  const values = [...series].sort((a,b) => a-b), i = Math.floor(values.length/2);
  return (values[i]+values[values.length-1-i])/2;
}
function labels(b) {
  if (b) assert.ok(b.suite === suite || b.suite === legacySuite, "B 卷与当前题目资料不一致");
  let conflicts = 0, missing = 0;
  const key = new Map();
  for (const q of questions) {
    const a = labelA(q, targets), other = b ? b.labels[q.id] : a;
    const must = new Map(), forbid = new Set();
    if (other) {
      const all = [...other.must, ...other.forbid];
      assert.ok(all.every(id => targets.includes(id)) && new Set(all).size === all.length, q.id);
    }
    for (const id of targets) {
      if (!other || (!other.must.includes(id) && !other.forbid.includes(id))) { missing++; continue; }
      if (a.must.includes(id) && other.must.includes(id) && a.quotes[id] === other.quotes?.[id]) must.set(id, a.quotes[id]);
      else if (a.forbid.includes(id) && other.forbid.includes(id)) forbid.add(id);
      else conflicts++;
    }
    key.set(q.id, { must, forbid });
  }
  return { key, conflicts, missing };
}
function score(rows, key, subset) {
  const metrics = { required: 0, hit: 0, wrong: 0, delivered: 0, emptyErrors: 0, missingWiki: 0 };
  for (const q of subset) {
    const { must, forbid } = key.get(q.id);
    const { items, candidates } = rows[q.id];
    metrics.required += must.size;
    if ([...must.keys()].some(id => documents.some(doc => doc.id === id && doc.path.startsWith("wiki/")) && !candidates.includes(id))) metrics.missingWiki++;
    const delivered = new Map(items.map(item => [item.id, item.text]));
    if (q.group === "空题" && [...delivered.keys()].some(id => forbid.has(id))) metrics.emptyErrors++;
    for (const [id, text] of delivered) {
      if (forbid.has(id)) metrics.wrong++;
      if (must.has(id) || forbid.has(id)) metrics.delivered++;
      if (must.has(id) && (!must.get(id) || text.includes(must.get(id)))) metrics.hit++;
    }
  }
  return metrics;
}
function report(raw, key, base) {
  const errors = [];
  for (const split of ["调参","验收","合计"]) {
    const subset = questions.filter(q => split === "合计" || q.split === split);
    console.log(split, subset.length, "题");
    for (const group of [...classes, "总计"]) {
      const part = subset.filter(q => group === "总计" || q.group === group);
      const m = score(raw.rows, key, part), old = base && score(base.rows, key, part);
      console.log(group, "带上", ratio(m.hit,m.required), "带错", ratio(m.wrong,m.delivered),
        "空题误带", m.emptyErrors, "必带Wiki未入候选题数", m.missingWiki, old ? `原带上 ${old.hit}/${old.required} 原误带 ${old.wrong}/${old.delivered}` : "");
      if (old && (m.hit < old.hit || m.wrong > old.wrong || m.emptyErrors ||
          group === "靠后" && m.hit !== m.required || group === "总计" && m.wrong > m.delivered * 0.05)) errors.push(split+group);
    }
  }
  console.log("冷中位数 ms", raw.cold, "热中位数 ms", raw.hot, "三轮模拟请求", raw.requests, "模拟扣次", raw.charges,
    "热缓存新增请求", raw.extra, "外网请求 0 真实扣次 0");
  if (base) {
    console.log("同轮逐题配对", base.version, "冷中位数 ms", base.cold, "热中位数 ms", base.hot);
    if (raw.expandRelations && !base.expandRelations) {
      const flows = questions.filter(q => q.group === "约束");
      const old = score(base.rows, key, flows);
      if (old.hit < old.required && score(raw.rows, key, flows).hit <= old.hit) errors.push("约束无新增");
    }
    if (raw.cold > base.cold) errors.push("中位数");
    assert.deepEqual(errors, [], "对照未过线");
  }
}
function runner({ tools, ids, requests, candidates }, expand) {
  const rows = {}, cold = [], hot = [];
  let extra = 0;
  const invoke = async (q, turn) => {
    const start = performance.now();
    const result = await tools.call("get_context", { task: q.task, ...(q.recent ? { recent: q.recent } : {}) }, turn);
    const ms = performance.now() - start;
    assert.ok(result.ok, JSON.stringify(result.error));
    assert.equal(result.data.mode, "judged", q.id);
    return { data: result.data, ms };
  };
  async function warmup() {
    await invoke(questions[0], "warmup");
    requests.length = 0;
  }
  async function measure(q, round) {
    tools.invalidateContext();
    const turn = `r${round}-${q.id}`, start = requests.length;
    const { data, ms } = await invoke(q, turn);
    cold.push(ms);
    assert.ok(!data.cached && requests.length > start && requests.slice(start).every(input => input.turnId === turn));
    const selected = [...data.notes.items.map(note => ({ id: ids.get(note.vaultRelativePath), text: note.excerpt })),
      ...data.memories.items.map(item => ({ id: ids.get(item.id), text: item.excerpt ?? item.summary ?? "" }))];
    assert.ok(selected.every(row => row.id));
    const row = { candidates: candidates.get(q.task), items: selected };
    if (q.group === "约束") {
      const rule = "L" + q.id.slice(q.group.length);
      assert.equal(row.candidates.includes(rule), expand, q.id + " 规则页必须且只能沿关系进入候选");
    }
    if (q.group === "空题") {
      const expected = "N" + q.id.slice(q.group.length);
      assert.ok(row.candidates.includes(expected), q.id + " 缺少同名干扰候选");
      assert.ok(requests.slice(start).some(input => input.notes?.some(note =>
        q.task.includes(note.title) && note.title.length >= 2)), q.id + " 未送判断");
    }
    if (round === 1) rows[q.id] = row;
    else assert.deepEqual(row, rows[q.id]);
    const before = requests.length;
    const repeat = await invoke(q, turn+"-hot");
    assert.ok(repeat.data.cached);
    hot.push(repeat.ms);
    extra += requests.length-before;
  }
  function result() {
    assert.equal(extra, 0);
    return { rows, cold: median(cold), hot: median(hot), extra, requests: requests.length,
      charges: new Set(requests.map(input => input.turnId)).size, samples: { cold, hot } };
  }
  return { warmup, measure, result };
}

async function measure(current, previous) {
  await previous?.warmup();
  await current.warmup();
  // Same process, same question, separate fixtures. Alternate AB and BA to balance order effects.
  for (let round = 1; round <= 3; round++) for (const [i, q] of questions.entries()) {
    const oldFirst = (round + i) % 2 === 1;
    if (oldFirst) await previous?.measure(q, round);
    await current.measure(q, round);
    if (!oldFirst) await previous?.measure(q, round);
  }
  return { ...current.result(), paired: previous?.result() };
}

export async function run(root, options, loadHost) {
  const save = (name, data) => writeFile(path.join(root, name+".json"), JSON.stringify(data,null,2)+"\n");
  const load = async name => JSON.parse(await readFile(path.join(root, name+".json"), "utf8"));
  assert.equal(questions.length, 50);
  assert.equal(new Set(questions.map(q => q.id)).size, 50);
  for (const group of classes) assert.deepEqual(["调参","验收"].map(s => questions.filter(q => q.group===group && q.split===s).length), [4,6]);
  const b = options["labels-b"] && await load(options["labels-b"]);
  const base = options.compare && await load(options.compare);
  if (base) {
    assert.equal(base.suite, suite, "Snapshot mismatch");
    assert.equal(base.judge, judge, "评分器版本不同，请另存新基线");
    assert.equal(base.delay, delay, "模拟延迟不同");
  }
  const { key, conflicts, missing } = labels(b);
  await save("synthetic", { suite, ...snapshot });
  await save("labels-a", { suite, labels: Object.fromEntries(questions.map(q => [q.id, labelA(q, targets)])) });
  await save("blank-b", { suite, labels: Object.fromEntries(questions.map(q => [q.id, { must: [], forbid: [], quotes: {} }])) });
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
  const status = options.source ? "" : git("status", "--porcelain", "--", "src");
  const version = git("rev-parse", "--short=12", options.source || "HEAD") + (status ? "+local" : "");
  // A staged merge has no commit ID yet. Record its exact source tree for verification after the commit.
  const sourceTree = !status ? git("rev-parse", (options.source || "HEAD") + ":src")
    : !status.includes("??") && !git("diff", "--name-only", "--", "src") ? git("write-tree", "--prefix=src/") : undefined;
  console.log("版本", version, "源码", sourceTree ?? "未暂存", "题集", suite, "评分器", judge.slice(0,16), b ? "A+B" : "仅 A 卷暂定", "分歧", b ? conflicts : "未比对（B 卷待标）", "B 卷未标", b ? missing : targets.length * questions.length);
  // The pre-fix integration build already expands Wiki neighbours, unlike earlier snapshots.
  const expandRelations = (!options.source || options.source === "53f1eec2") && !options["no-relations"];
  const runCurrent = previous => withHost(host => measure(runner(host, expandRelations), previous),
    documents, memories, undefined, expandRelations);
  let result;
  if (base) {
    // A stored run identifies the source and expected selections, never the timing threshold.
    const source = sourceTree && base.sourceTree === sourceTree ? options.source : base.version.slice(0, 8);
    const previousHost = await loadHost(source);
    result = await previousHost(host => runCurrent(runner(host, base.expandRelations)),
      documents, memories, undefined, base.expandRelations);
    assert.deepEqual(result.paired.rows, base.rows, "对照版本未复现原选择");
    result.paired.version = base.version;
    result.paired.sourceTree = base.sourceTree;
    result.paired.expandRelations = base.expandRelations;
  } else result = await runCurrent();
  const raw = { version, sourceTree, suite, judge, delay, expandRelations, ...result };
  console.log("空题干扰候选且送判断 10/10，约束题规则页进入候选", expandRelations ? "10/10" : "0/10", "每题三轮");
  if (options.save) await save(options.save, raw);
  report(raw, key, raw.paired);
}

export { suite, judge, score, labels };
