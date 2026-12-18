import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { EchoInkMcpReadTools, type McpReadPorts } from "../mcp-server/tools";
import { CognitiveSystem } from "../harness/memory/cognitive-system";
import { buildDreamProfileSources } from "../harness/memory/dream-engine";
import { DreamExperienceInboxStore } from "../harness/memory/dream-experience-inbox";
import { EXTERNAL_INBOX, parseExternalMemorySource } from "../harness/memory/external-memory";
import { reconcileExternalProposals } from "../harness/memory/external-memory-reconciler";
import { memorySourceView } from "../plugin/memory-page-service";
import { withPersonalMemoryFixture, type PersonalMemoryFixture } from "./personal-memory-fixture";

const secret = "synthetic-only-b3239", token = "b".repeat(64), evidenceOnly = "仅限详情的外部转述";
const sample = { agentName: "Agent   A", kind: "view", content: `方案优先用表格，口播除外。\r\ntoken=${secret}`,
  evidence: `${evidenceOnly}：我长期偏好表格，口播除外。/Users/fixture/hidden.md password=${secret} ${token}` };
const create = { action: "create", supported: true, kind: "view", topic: "方案", unless: "口播除外" };
type Repo = PersonalMemoryFixture["repository"];
function client(f: PersonalMemoryFixture, repository = f.repository) {
  const access = { enabled: true, memory: true, writeback: true, pro: true, knowledge: false };
  const tools = new EchoInkMcpReadTools({ access: () => access, token: () => token, dreamEnabled: () => false,
    memory: async () => ({ repository, vaultId: f.vaultId }),
    knowledge: { scopeKey: () => "no-notes" } as McpReadPorts["knowledge"] });
  const send = (values: object = {}, check?: () => void) => tools.call("propose_memory", { ...sample, ...values }, crypto.randomUUID(), check);
  return { tools, send, access };
}
function safe(value: unknown, detail = false) {
  const text = JSON.stringify(value);
  for (const credential of [secret, token, "/Users/fixture", ...detail ? [] : [evidenceOnly]]) assert.ok(!text.includes(credential));
}

async function organize(repository: Repo, answer: (request: { content: string; directory: { id: string; pinned: boolean }[] }) => unknown) {
  return reconcileExternalProposals(repository, { signal: new AbortController().signal, tokenBudget: 50_000,
    llm: () => ({ call: async () => { throw Error("unmocked"); } }),
    request: async (_, input) => JSON.stringify(await answer(JSON.parse(input.userPrompt))) });
}

export async function runExternalMemoryProposalTests() {
  await withPersonalMemoryFixture(async f => {
    const { tools, access, send } = client(f);
    const listed = () => tools.list().find(tool => tool.name === "propose_memory");
    assert.equal(listed()?.annotations.readOnlyHint, false);
    assert.ok(tools.list().every(tool => tool.name === "propose_memory" || tool.annotations.readOnlyHint));
    for (const key of ["enabled", "memory", "writeback", "pro"] as const) {
      access[key] = false;
      assert.equal(listed(), undefined);
      assert.equal((await send()).ok, false);
      access[key] = true;
    }
    for (const args of [{ content: "字".repeat(1001) }, { agentName: "A".repeat(65) }, { evidence: "🙂".repeat(1001) },
      { kind: "profile" }, { pinned: true }, { evidence: "  " }, { agentName: "" }, { content: null }])
      assert.equal((await send(args)).error?.code, "invalid_arguments");
    const revoked = await send({}, () => {
      if (readdirSync(f.repository.layout.runtime).some(name => name.startsWith(".external-memory-proposals.json."))) access.writeback = false;
    });
    assert.equal(revoked.error?.code, "permission_denied", "writeback disabled just before atomic publish");
    assert.deepEqual(await f.repository.listExternalMemoryProposals(), []);
    assert.ok(!readdirSync(f.repository.layout.runtime).some(name => name.includes("external-memory-proposals")));
    access.writeback = true;
    assert.equal((await send({ kind: null, agentName: "名".repeat(64), content: "🙂".repeat(1000), evidence: "字".repeat(1000) })).ok, true);
    console.log("T6 grants, final publish guard, limits by Unicode character: PASS");
  }, { watchExternalChanges: false });

  await withPersonalMemoryFixture(async f => {
    const { send } = client(f);
    const notes = [path.join(f.vaultPath, "笔记.md"), path.join(f.vaultPath, "Wiki", "流程.md")];
    await mkdir(path.dirname(notes[1]));
    for (const file of notes) await writeFile(file, "原文", "utf8");
    const stamps = () => Promise.all(notes.map(async file => (await stat(file, { bigint: true })).ctimeNs));
    const before = await stamps();
    const [a, b] = await Promise.all([send(), send({ agentName: "Ａgent a ", evidence: sample.evidence + "。", kind: "" })]);
    assert.ok(a.ok && b.ok);
    assert.deepEqual(a.data, b.data);
    assert.match(String(a.data?.message), /已进收件箱，尚未生效.*待整理/u);
    safe(a);
    const repo = await f.reopen();
    const page = await repo.listExternalMemoryProposals();
    assert.equal(page.length, 1);
    safe(page);
    assert.match(page[0].content, /REDACTED_SECRET/u);
    assert.equal((await repo.inspect()).records.length, 0);
    const next = client(f, repo);
    assert.deepEqual((await next.send()).data, a.data);
    const prompts: string[] = [];
    const system = await CognitiveSystem.create({ repository: repo, now: f.now, registerInterval: () => {},
      getDreamConfig: () => ({ enabled: true, runsPerDay: 3 }), llm: () => ({ call: async input => {
        prompts.push(input.userPrompt);
        return JSON.stringify(create);
      } }) });
    try {
      const result = await system.forceDreamRun();
      assert.equal(result?.error, null);
      await system.forceDreamRun();
      assert.equal(prompts.length, 1, "external proposal never enters profile or internal processing");
      assert.ok(prompts[0].includes(evidenceOnly)); safe(prompts, true);
      const state = await repo.inspect();
      assert.equal(state.records.length, 1);
      const record = state.records[0];
      assert.equal(record.pinned, false); assert.equal(record.recallUnless, "口播除外"); assert.ok(record.recallWhen.includes("方案"));
      assert.deepEqual(parseExternalMemorySource(record.source), { receiptId: a.data!.receiptId, agentName: "Agent A" });
      assert.deepEqual(memorySourceView(record.source, [], record.date), { text: `外部 Agent · Agent A（自报） · ${record.date}` });
      const evidence = await repo.externalMemoryEvidence(record.source);
      assert.ok(evidence?.includes(evidenceOnly) && evidence.includes("REDACTED_PATH")); safe(evidence, true);
      assert.deepEqual(buildDreamProfileSources([record], [], 2000), []);
      assert.deepEqual((await repo.readUserProfileControlSnapshot()).items, []);
      assert.equal((await next.send()).data?.status, "accepted");
      assert.equal(await repo.revokeExternalMemoryProposal(page[0].receiptId), false);
      for (const [name, args] of [["read_memory", { id: record.id }], ["search_memory", { query: "表格" }], ["get_standing_memory", {}]] as const) {
        const response = await next.tools.call(name, args, "read");
        assert.ok(response.ok, name);
        safe(response);
      }
      for (const file of [repo.layout.audit, repo.layout.searchIndex, repo.layout.manifest, repo.layout.sourceMap, path.join(repo.layout.root, record.file)])
        safe(await readFile(file, "utf8"));
      safe(await readFile(path.join(repo.layout.root, EXTERNAL_INBOX), "utf8"), true);
      assert.deepEqual(await stamps(), before);
      const cold = await f.reopen();
      assert.equal((await cold.inspect()).records.length, 1);
      await cold.forgetFromUserControl(record.id, "忘记", state.revision);
      assert.equal((await next.send()).data?.status, "forgotten");
      assert.equal((await cold.listExternalMemoryProposals())[0].content, "");
      assert.equal((await cold.inspect()).records.length, 0);
      console.log("T6 concurrent dedup + restart, Dream 0→1, source, masked evidence, profile isolation, forgotten replay, note/Wiki writes=0: PASS");
    } finally { await system.dispose(); }
  }, { watchExternalChanges: false });

  await withPersonalMemoryFixture(async f => {
    const { send } = client(f), repo = f.repository;
    for (const pinned of [false, true]) await repo.write({ operation: "create", kind: "fact", title: pinned ? "饮食" : "出行",
      content: pinned ? "我从不吃辣" : "我只坐高铁", basis: "explicit", pinned, contentOrigin: "user_statement" }, f.runtime({ explicitlyAuthorized: true }));
    const before = await repo.inspect();
    for (const content of ["我爱吃辣", "我只坐飞机", "某个猜测", "出行首选高铁", "我只坐高铁"]) assert.ok((await send({ content })).ok);
    const existing = before.records.find(row => !row.pinned)!;
    let calls = 0;
    await organize(repo, ({ content, directory }) => {
      assert.equal(directory.length, 2); assert.ok(directory.some(item => item.pinned)); calls++;
      if (content === "某个猜测") return { action: "insufficient" };
      if (content === "出行首选高铁") return { action: "same", memoryId: existing.id };
      return { action: "conflict", pinned: true, memoryId: existing.id };
    });
    assert.equal(calls, 4);
    const rows = await repo.listExternalMemoryProposals();
    assert.deepEqual(rows.map(row => row.status), ["needs_review", "needs_review", "needs_review", "linked", "linked"]);
    assert.ok(rows.slice(3).every(row => row.memoryId === existing.id));
    assert.deepEqual(await repo.inspect(), before);
    console.log("T6 ordinary and pinned conflicts, insufficient evidence, semantic and exact links, existing records unchanged: PASS");
  }, { watchExternalChanges: false });

  await withPersonalMemoryFixture(async f => {
    const repo = f.repository, { send } = client(f);
    const receipt = (await send()).data!;
    const before = await repo.inspect();
    await assert.rejects(organize(repo, () => { throw new Error("offline"); }), /offline/);
    await organize(repo, () => ({ action: "replace" }));
    assert.equal((await send()).data?.status, "pending");
    const waiting = (await send({ content: "排队中的另一条" })).data!;
    let sent = 0;
    await organize(repo, async () => {
      sent++;
      const control = await f.reopen();
      assert.equal(await control.revokeExternalMemoryProposal(String(waiting.receiptId)), true);
      assert.equal(await control.revokeExternalMemoryProposal(String(receipt.receiptId)), true);
      return create;
    });
    assert.equal(sent, 1, "a revoked queued receipt never reaches the model");
    assert.deepEqual(await repo.inspect(), before);
    assert.equal((await send()).data?.status, "revoked");
    assert.equal(await repo.revokeExternalMemoryProposal(String(receipt.receiptId)), false);
    await send({ content: "第二条" });
    await organize(repo, async () => {
      await (await f.reopen()).write({ operation: "create", kind: "fact", title: "用户新改", content: "新事实", basis: "explicit" }, f.runtime());
      return create;
    });
    assert.equal((await repo.listExternalMemoryProposals())[2].status, "pending");
    assert.deepEqual((await repo.inspect()).records.map(row => row.title), ["用户新改"]);
    console.log("T6 failed model, invalid action, revoke during judgment, replay and record revision races: PASS");
  }, { watchExternalChanges: false });

  let interrupt = true;
  await withPersonalMemoryFixture(async f => {
    const receipt = (await client(f).send()).data!;
    await assert.rejects(organize(f.repository, () => create), /simulated_crash/);
    interrupt = false;
    const cold = await f.reopen();
    assert.equal((await cold.inspect()).records.length, 0);
    assert.deepEqual((await client(f, cold).send()).data, receipt);
    await organize(cold, () => create);
    const again = await f.reopen();
    await organize(again, () => assert.fail("adopted proposal was retried"));
    assert.equal((await again.inspect()).records.length, 1);
    assert.equal((await client(f, again).send()).data?.status, "accepted");
    console.log("T6 interrupted after record + receipt + manifest, rollback and retry exactly once: PASS");
  }, { watchExternalChanges: false, failTransactionAfterChange: (operation, count) => interrupt && operation === "external-create" && count === 3 });

  await withPersonalMemoryFixture(async f => {
    const inbox = new DreamExperienceInboxStore(f.repository.layout.root);
    await inbox.append({ conversationId: "internal", productRunId: "run", userEntryId: "u", assistantEntryId: "a", occurredAt: f.now(),
      userText: "内部经验", assistantText: "收到", taskResult: { terminalState: "completed", successfulToolNames: [], failedToolNames: [] } });
    const internal = await readFile(inbox.filePath);
    assert.equal((await inbox.read()).entries.length, 1);
    const send = client(f).send;
    const submit = (n: number) => send({ agentName: `Agent ${n}`, content: `资料${n}` });
    for (let n = 0; n < 30; n++) {
      if (n === 5) assert.equal((await submit(500)).error?.code, "proposal_minute_limit");
      if (n && n % 5 === 0) f.advance(60_001);
      assert.equal((await submit(n)).ok, true);
    }
    f.advance(60_001);
    assert.equal((await submit(600)).error?.code, "proposal_day_limit");
    f.advance(86_400_001);
    assert.ok((await submit(30)).ok && (await submit(31)).ok);
    assert.equal((await submit(700)).error?.code, "proposal_inbox_full");
    assert.equal((await submit(0)).ok, true);
    assert.equal((await f.repository.listExternalMemoryProposals()).length, 32);
    assert.deepEqual(await readFile(inbox.filePath), internal);
    console.log("T6 vault-wide 5/min, 30/day, 32 pending, duplicate at capacity, internal inbox byte-identical: PASS");
  }, { watchExternalChanges: false });
}
