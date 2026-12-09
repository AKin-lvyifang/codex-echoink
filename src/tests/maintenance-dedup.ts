import assert from "node:assert/strict";
import { collectMaintenanceCandidates } from "../knowledge-base/maintenance-dedup";
import type { MaintenanceKnowledgeUnit, MaintenanceWikiCandidateSnapshot, MaintenanceWikiDocument } from "../knowledge-base/maintenance-p2-contract";
import { validateMaintenanceP2Plan } from "../knowledge-base/maintenance-p2-planning";
import { delayCandidateSearch, maintenanceCandidateLoad } from "./maintenance-candidate-load";

const unit = (id: string, title: string, aliases: string[] = [], points: string[] = []): MaintenanceKnowledgeUnit => ({
  id, title, aliases, points, domain: "计算机", type: "概念", evidence: []
});
const document = (path: string, title: string, aliases: string[] = []): MaintenanceWikiDocument => ({
  path, title, aliases, content: "合成正文", contentRevision: `sha256:${"a".repeat(64)}`
});
const find = async (units: readonly MaintenanceKnowledgeUnit[], snapshot: MaintenanceWikiCandidateSnapshot) => {
  const result = await collectMaintenanceCandidates(units, async () => snapshot);
  assert.equal(result.status, "ready");
  return result.candidates;
};
const hitsFor = (queries: readonly string[], paths: readonly string[]) => new Map(queries.map(query => [query, paths]));

export async function runMaintenanceDedupTests(): Promise<void> {
  const exact = document("个人知识/条目/attention.md", "  Self   Attention ", ["自注意力", "ATTENTION MECHANISM"]);
  const body = document("个人知识/条目/body.md", "注意力的计算方式");
  const broad = document("个人知识/条目/broad.md", "人工智能");
  const outside = document("材料/原文.md", "Self Attention");
  const calls: string[][] = [];
  const units = [
    unit("u1", "self attention", ["自注意力"], ["  对每个查询计算权重。  ", "多个头独立计算。", "   "]),
    unit("u2", "ATTENTION MECHANISM", [], ["不同于循环结构。"]),
    unit("u3", "人工智能的发展趋势", [], [])
  ];
  const result = await find(units, {
    documents: [broad, exact, body, exact],
    async searchWiki(queries) { calls.push([...queries]); return hitsFor(queries, [outside.path, body.path, exact.path, body.path]); }
  });
  assert.deepEqual(calls, [["对每个查询计算权重。", "不同于循环结构。"], ["多个头独立计算。"]]);
  assert.deepEqual(result.map(item => item.unitId), ["u1", "u2", "u3"]);
  assert.deepEqual(result[0].candidates.map(item => [item.path, item.matches]), [
    [exact.path, ["title", "alias", "body"]], [body.path, ["body"]]
  ]);
  assert.deepEqual(result[1].candidates.find(item => item.path === exact.path)?.matches, ["alias", "body"]);
  assert.equal(result[0].candidates[0].contentRevision, exact.contentRevision);
  assert.deepEqual(result[2].candidates, [], "a broad theme is not an exact title/alias match");
  assert.deepEqual(result.map(item => item.batchUnitIds), [[], [], []], "candidate aliases do not invent batch equivalence");
  assert.ok(result.every(item => item.candidates.every(candidate => candidate.path !== outside.path)), "body hits must belong to the bound Wiki enumeration");

  const batch = await find([
    unit("z", " Alpha   Beta ", ["另一个名字"]), unit("a", "其他条目", ["ALPHA BETA"]), unit("b", "另一个名字"),
    unit("c", "Alpha", [""]), unit("d", "人工智能"), unit("e", "人工智能的发展趋势")
  ], { documents: [], async searchWiki() { throw new Error("no point search expected"); } });
  assert.deepEqual(batch.map(item => item.batchUnitIds), [["a", "b"], ["z"], ["z"], [], [], []]);
  assert.deepEqual(await find([], { documents: [], async searchWiki() { return new Map(); } }), []);
  await assert.rejects(() => find([unit("dup", "A"), unit("dup", "B")], {
    documents: [], async searchWiki() { return new Map(); }
  }), /ID 重复/u);
  await assert.rejects(() => find([units[0]], {
    documents: [exact, { ...exact, contentRevision: "other" }], async searchWiki() { return new Map(); }
  }), /快照存在冲突/u);
  await assert.rejects(() => find([units[0]], {
    documents: [], async searchWiki() { throw new Error("正文索引不可用"); }
  }), /正文索引不可用/u, "search failure must not become a false no-duplicate result");
  const reordered = await find(units, {
    documents: [body, exact, broad], async searchWiki(queries) { return hitsFor(queries, [exact.path, body.path, outside.path]); }
  });
  assert.deepEqual(reordered, result, "port enumeration order cannot change candidate evidence");

  await runLoadComparison();
  await runDeadlineAndStop(exact);
  console.log("Maintenance dedup: PASS (Wiki boundary, exact names, batched recall, coverage, deadline and cancellation)");
}

async function runLoadComparison(): Promise<void> {
  const { units, wiki } = maintenanceCandidateLoad();
  const start = performance.now();
  let preparationMs = 0, searchMs = 0, searchCalls = 0;
  const seen = new Set<string>();
  const result = await collectMaintenanceCandidates(units, async () => {
    await delayCandidateSearch(35);
    preparationMs = performance.now() - start;
    return { documents: wiki, async searchWiki(queries) {
      searchCalls++;
      const started = performance.now();
      await delayCandidateSearch(40);
      for (const query of queries) {
        assert.ok(!seen.has(query), `Repeated query: ${query}`);
        if (query.startsWith("shared-")) assert.equal([...seen].filter(value => value.startsWith("keyword-")).length, 40);
        seen.add(query);
      }
      const matches = new Map(queries.map(query => [query, wiki.filter(doc => doc.content.split(" ").includes(query)).map(doc => doc.path)]));
      searchMs += performance.now() - started;
      return matches;
    } };
  }, { timeBudgetMs: 3_000 });
  assert.equal(result.status, "ready");
  assert.equal(searchCalls, 7);
  assert.equal(seen.size, 50);
  result.candidates.forEach((row, index) => {
    assert.deepEqual(row.bodyCoverage, { searched: 2, total: 4 });
    assert.ok(row.candidates.some(hit => hit.path === wiki[index].path && hit.matches.includes("title") && hit.matches.includes("body")));
  });
  console.log(JSON.stringify({ kind: "maintenance-candidate-load", units: units.length, points: 160, wiki: wiki.length, searchCalls, uniqueQueries: seen.size,
    preparationMs: Math.round(preparationMs), searchMs: Math.round(searchMs), elapsedMs: Math.round(performance.now() - start) }));
}

async function runDeadlineAndStop(exact: MaintenanceWikiDocument): Promise<void> {
  const units = Array.from({ length: 10 }, (_, index) => unit(`u${index}`, index === 9 ? exact.title : `名称${index}`, [], [`query-${index}`]));
  let resolveLate: ((hits: ReadonlyMap<string, readonly string[]>) => void) | undefined;
  const start = performance.now();
  const result = await collectMaintenanceCandidates(units, async () => ({ documents: [exact], async searchWiki(queries) {
    if (queries.includes("query-8")) return new Promise(resolve => { resolveLate = resolve; });
    return hitsFor(queries, [exact.path]);
  } }), { timeBudgetMs: 70 });
  assert.equal(result.status, "ready");
  assert.ok(resolveLate);
  assert.ok(performance.now() - start < 600, "an unresponsive search must not hold the tool");
  resolveLate(hitsFor(["query-8", "query-9"], [exact.path]));
  assert.equal(result.candidates[0].bodyCoverage?.searched, 1);
  assert.deepEqual(result.candidates[8].bodyCoverage, { searched: 0, total: 1 });
  assert.deepEqual(result.candidates[8].candidates, []);
  assert.deepEqual(result.candidates[9].candidates[0].matches, ["title"]);
  const page = { id: "p8", targetPath: "Wiki/名称8.md", sourcePaths: [], expectedTarget: { kind: "missing" as const },
    knowledge: { unitIds: [units[8].id], decision: { kind: "new" as const, reason: "空候选" } } };
  assert.throws(() => validateMaintenanceP2Plan([page], [units[8]], [result.candidates[8]]), /正文查重未完成/u);
  assert.doesNotThrow(() => validateMaintenanceP2Plan([{ ...page, knowledge: { ...page.knowledge,
    decision: { kind: "uncertain", reason: "按条目名补查后仍无法确认同一知识点。" } } }], [units[8]], [result.candidates[8]]));

  const metadata = await collectMaintenanceCandidates(units, async () => new Promise(() => {}), { timeBudgetMs: 30 });
  assert.deepEqual(metadata, { status: "metadata_timeout" });
  const controller = new AbortController();
  let started!: () => void;
  const searching = new Promise<void>(resolve => { started = resolve; });
  const pending = collectMaintenanceCandidates(units, async () => ({ documents: [exact], async searchWiki(_queries, signal) {
    signal.addEventListener("abort", () => { assert.ok(signal.aborted); }, { once: true });
    started();
    return new Promise(() => {});
  } }), { signal: controller.signal });
  await searching;
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
}
