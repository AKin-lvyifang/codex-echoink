import { normalizeConversationTaskMetadata } from "../agents/task-metadata";
import { taskSummary } from "../agents/task-presentation";
import assert from "node:assert/strict";
import {
  KnowledgeSystemTaskService,
  knowledgeSystemHash,
  type KnowledgeSystemTask,
  type KnowledgeSystemTaskHost,
} from "../knowledge-base/knowledge-system-task";
import { KnowledgeSystemFailure } from "../knowledge-base/knowledge-system-recovery";
import { domainMapBlock } from "../knowledge-base/maintenance-tree-map";
import {
  holdMaintenancePages,
  releaseMaintenancePages,
  serializeMaintenancePage,
} from "../knowledge-base/maintenance-page-lock";
import {
  createKnowledgeSystemTools,
  knowledgeSystemInlineExtension,
} from "../harness/pi-native/pi-knowledge-system-tools";
import type { KnowledgeDomainAnalysis } from "../knowledge-base/knowledge-system-analysis";

const block = (domain: string, body: string) =>
  `<!-- echoink-domain-map:BEGIN ${encodeURIComponent(domain)} -->\n<!-- echoink-domain-map:MODE list -->\n## ${domain}\n${body}\n<!-- echoink-domain-map:END ${encodeURIComponent(domain)} -->`;
const analysis = (domain: string, paths: string[]): KnowledgeDomainAnalysis => ({
  domain,
  frameworks: ["流程", "能力"].map((title) => ({
    title,
    rationale: "按本领域实际内容组织",
    order: "grouping",
    branches: [
      {
        title: title + "分支",
        rationale: "正文支持",
        entries: paths.map((path) => ({ path, why: "依据全文归位" })),
      },
    ],
    unplaced: [],
    gaps: [],
  })),
});

export async function runKnowledgeSystemTaskTests(): Promise<void> {
  const mapPath = "wiki/共享/index.md",
    a = "wiki/A/甲.md",
    b = "wiki/B/乙.md";
  const initialA = block(
      "A",
      "### 概念\n- [甲](../A/%E7%94%B2.md) <!-- echoink-placement: {\"branch\":\"概念\"} -->\n\n用户手写树内说明。  \n\n### 来源\n[[raw/来源.md]]\n",
    ),
    initialB = block("B", "### 概念\n- [[wiki/B/乙.md]]\n");
  const prefix = "---\ncustom: 0021 # 用户属性\n---\n# 导航\n用户开头。\n\n",
    suffix = "\n用户尾部。\n";
  const files = new Map([
    [mapPath, prefix + initialA + "\n\n" + initialB + suffix],
    [a, "A领域全文" + "具体解释。".repeat(3000)],
    [b, "B领域全文"],
  ]);
  let saved: KnowledgeSystemTask[] = [],
    writes = 0,
    writable = true,
    created = 0;
  const changes: string[] = [];
  const host: KnowledgeSystemTaskHost = {
    vaultRoot: "system-task-fixture",
    load: async () => structuredClone(saved),
    save: async (tasks) => {
      saved = structuredClone([...tasks]);
    },
    discover: async (domain) => {
      const paths = domain === "A" ? [a] : [b];
      return {
        documents: paths.map((path) => ({
          path,
          content: files.get(path)!,
          revision: knowledgeSystemHash(files.get(path)!),
        })),
        mapPath,
        block: domainMapBlock(files.get(mapPath)!, domain),
        bindingRevision: 1,
        declined: [],
      };
    },
    createConversation: async (domain) => `${domain}-conversation-${++created}`,
    assertAccess: async (_task, write) => {
      if (write && !writable) throw new Error("当前只读");
    },
    read: async (path) => files.get(path) ?? null,
    write: async (task, signal) => {
      if (signal.aborted) throw new Error("stopped");
      assert.equal(files.get(task.write!.path) ?? null, task.write!.before);
      writes++;
      files.set(task.write!.path, task.write!.after);
    },
    changed: (task) => {
      changes.push(`${task.domain}:${task.phase}`);
    },
  };
  let service = new KnowledgeSystemTaskService(host);
  await service.ready;
  const [{ task: ta }, repeated] = await Promise.all([
    service.start("A", "knowledge-owner"),
    service.start("A", "knowledge-owner"),
  ]);
  assert.equal(ta.id, repeated.task.id);
  assert.equal(created, 1, "same-domain launch is deduplicated before IO");
  await service.beginTurn(ta.conversationId);
  const proposalA = analysis("A", [a]);
  await assert.rejects(service.propose(ta.conversationId, proposalA), /读完/u);
  await assert.rejects(service.readNext(ta.conversationId, b), /冻结/u);
  await assert.rejects(service.readNext(ta.conversationId, a, 12), /跳过/u);
  const first = await service.readNext(ta.conversationId);
  assert.equal(first.start, 0);
  assert.equal(first.end, 12000);
  assert.equal(service.readCount(ta), 0, "a partial article is not a completed full read");
  await service.stop(ta.conversationId);
  assert.equal(ta.phase, "interrupted");
  await service.dispose();
  service = new KnowledgeSystemTaskService(host);
  await service.ready;
  assert.equal(await service.resume(ta.conversationId), "model");
  await service.beginTurn(ta.conversationId);
  const next = await service.readNext(ta.conversationId);
  assert.equal(next.start, 12000, "cold resume continues at the saved character offset");
  while (service.readCount(service.get(ta.id)) < 1) await service.readNext(ta.conversationId);
  assert.equal(writes, 0);
  assert.equal(
    files.get(mapPath),
    prefix + initialA + "\n\n" + initialB + suffix,
    "reads/proposals never change notes",
  );
  await service.propose(ta.conversationId, proposalA);
  const beforeAdjustment = service.confirmation(service.get(ta.id), 0);
  await service.beginTurn(ta.conversationId);
  await assert.rejects(service.confirm(beforeAdjustment), /选择|失效/u);
  const adjusted = structuredClone(proposalA);
  adjusted.frameworks[0].branches[0].title = "调整后的分支";
  await service.propose(ta.conversationId, adjusted);
  await assert.rejects(service.confirm(beforeAdjustment), /失效/u);
  const taskA = service.get(ta.id),
    current = service.confirmation(taskA, 0);
  const beforeColdCard = changes.length;
  await service.dispose();
  service = new KnowledgeSystemTaskService(host);
  await service.ready;
  assert.ok(
    changes.slice(beforeColdCard).includes("A:awaiting-confirmation"),
    "a durable card restores its waiting metadata after generic runtime startup",
  );
  await service.stop(ta.conversationId);
  await service.dispose();
  service = new KnowledgeSystemTaskService(host);
  await service.ready;
  assert.equal(await service.resume(ta.conversationId), "restored");
  assert.equal(
    service.get(ta.id).proposal!.version,
    current.proposalVersion,
    "card-stage interruption keeps the exact proposal binding",
  );
  writable = false;
  await assert.rejects(service.confirm(current), /只读/u);
  assert.equal(writes, 0);
  writable = true;
  for (const patch of [
    { conversationId: "wrong" },
    { taskId: "wrong" },
    { operationsDigest: "wrong" },
    { proposalVersion: current.proposalVersion - 1 },
  ])
    await assert.rejects(service.confirm({ ...current, ...patch }));
  const { task: tb } = await service.start("B", "other-owner");
  await service.beginTurn(tb.conversationId);
  await service.readNext(tb.conversationId);
  await service.propose(tb.conversationId, analysis("B", [b]));
  holdMaintenancePages("maintain-fixture", host.vaultRoot, [mapPath]);
  const returned = await Promise.race([
    service.confirm(current).then(() => true),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 250)),
  ]);
  assert.equal(writes, 0);
  assert.equal(service.get(ta.id).phase, "waiting-maintain");
  assert.equal(returned, true, "a held map must return control with the blocking maintenance, not wait for release");
  assert.deepEqual(service.get(ta.id).approved, current);
  assert.equal(service.get(ta.id).blockers?.[0].recordId, "maintain-fixture");
  releaseMaintenancePages("maintain-fixture");
  assert.equal(writes, 0, "release alone must not resume an approved write");
  await service.resume(ta.conversationId);
  assert.equal(service.get(ta.id).phase, "completed");
  const afterA = files.get(mapPath)!;
  assert.equal(domainMapBlock(afterA, "B"), initialB);
  assert.ok(afterA.startsWith(prefix));
  assert.ok(afterA.endsWith(suffix));
  assert.ok(afterA.includes("用户手写树内说明。  "));
  assert.ok(afterA.includes("### 来源\n[[raw/来源.md]]"));
  assert.ok(afterA.includes("MODE tree"));
  assert.ok(afterA.includes("调整后的分支"));
  assert.ok(!afterA.includes("echoink-placement"), "Reorganizing consumes old pending suggestions");
  assert.ok(
    !afterA.includes("../A/%E7%94%B2.md"),
    "old managed list is replaced rather than duplicated",
  );
  assert.ok(!afterA.includes("依据全文归位"), "proposal reasons never enter maps");
  await service.confirm(service.confirmation(tb, 1));
  assert.equal(domainMapBlock(files.get(mapPath)!, "A"), domainMapBlock(afterA, "A"));
  assert.equal(service.get(tb.id).selected, 1);
  assert.equal(writes, 2, "shared-file writes preserve the other domain");
  await service.dispose();

  // The registered proposal tool has no write authority, and the inline extension refuses all other tools.
  const toolService = new KnowledgeSystemTaskService(host);
  await toolService.ready;
  const { task: tc } = await toolService.start("A", "knowledge-owner");
  const handlers = new Map<string, (event: unknown) => Promise<unknown>>();
  const extension = knowledgeSystemInlineExtension(
    toolService,
    tc.conversationId,
    async () => "真实负责人身份",
  );
  await extension.factory({
    on: (name: string, handler: (event: unknown) => Promise<unknown>) =>
      handlers.set(name, handler),
  } as never);
  const prompt = (await handlers.get("before_agent_start")!({ systemPrompt: "base" })) as {
    systemPrompt: string;
  };
  assert.ok(prompt.systemPrompt.includes("真实负责人身份"));
  assert.deepEqual(await handlers.get("tool_call")!({ toolName: "note_update" }), {
    block: true,
    reason: "梳理会话只允许读取全文和提交提案。",
  });
  assert.deepEqual(
    createKnowledgeSystemTools(toolService, tc.conversationId).map((tool) => tool.name),
    ["knowledge_system_read", "knowledge_system_propose"],
  );
  await toolService.detach(tc.conversationId);
  assert.equal(toolService.ownsConversation(tc.conversationId), false);
  const newTask = await toolService.start("A", "knowledge-owner");
  assert.notEqual(
    newTask.task.conversationId,
    tc.conversationId,
    "archived/deleted checkpoints cannot capture the next launch",
  );
  newTask.task.moveProgress = { moved: [], linked: [], currentMove: "wiki/A1.md" };
  newTask.task.phase = "interrupted";
  await assert.rejects(toolService.prepareStatusChange(newTask.task.conversationId, "deleted"), /先继续或归档/u);
  await toolService.prepareStatusChange(newTask.task.conversationId, "archived");
  await toolService.detach(newTask.task.conversationId);
  assert.equal(toolService.ownsConversation(newTask.task.conversationId), true,
    "An interrupted in-flight rename retains its checkpoint when archived");
  assert.equal((await toolService.start("A", "knowledge-owner")).task.id, newTask.task.id,
    "Relaunch resumes the same pending work rather than making a second move plan");
  newTask.task.phase = "completed";
  await toolService.detach(newTask.task.conversationId);
  assert.equal(toolService.ownsConversation(newTask.task.conversationId), false);
  const metadata = normalizeConversationTaskMetadata({
    taskStatus: "completed",
    resultSummary: "已梳理：1 条知识、1 个分支。",
  });
  assert.equal(
    taskSummary(metadata as never, {
      messages: [{ role: "assistant", text: "旧提案已准备好" } as never],
    }),
    metadata.resultSummary,
  );
  await toolService.dispose();
  await recoveryTests();
  console.log(
    "PASS knowledge system 3A: full-text chunk coverage, cold read/card resume, exact confirmation i" +
      "dentities, adjustment revocation, read-only denial, shared indexes, Maintain wait, handwritten/" +
      "provenance preservation and read/proposal-only tools.",
  );
}

async function recoveryTests() {
  const mapPath = "wiki/index.md", path = "wiki/entry.md";
  const original = block("A", "### 概念\n- [[wiki/entry.md]]\n");
  const vaultRoot = "system-recovery", synthetic = "synthetic-secret-note-body";
  const tick = () => new Promise<void>(resolve => setImmediate(resolve));
  async function fixture() {
    const files = new Map([[path, synthetic], [mapPath, original]]);
    let saved: KnowledgeSystemTask[] = [], writes = 0, generation = 0;
    const host: KnowledgeSystemTaskHost = {
      vaultRoot,
      discover: async () => ({
        documents: [{ path, content: files.get(path)!, revision: knowledgeSystemHash(files.get(path)!) }],
        block: domainMapBlock(files.get(mapPath)!, "A"), mapPath, bindingRevision: 1, declined: [],
      }),
      createConversation: async () => `recovery-${++generation}`,
      load: async () => structuredClone(saved),
      save: async tasks => { saved = structuredClone([...tasks]); },
      changed: () => {},
      assertAccess: async () => {},
      read: async key => files.get(key) ?? null,
      blocker: async recordId => {
        if (recordId === "missing") throw new Error(synthetic);
        return { recordId, phase: "finalize", title: "维护" + recordId, archived: recordId === "archived",
          conversationId: recordId === "deleted" ? undefined : "owner-" + recordId };
      },
      write: async task => { writes++; files.set(mapPath, task.write!.after); },
    };
    const service = new KnowledgeSystemTaskService(host);
    const { task } = await service.start("A", "owner");
    const id = task.conversationId;
    await service.readNext(id);
    await service.propose(id, analysis("A", [path]));
    const binding = service.confirmation(task, 1);
    return { host, service, task, id, files, binding, writes: () => writes, saved: () => structuredClone(saved) };
  }

  {
    const f = await fixture();
    for (const id of ["first", "archived", "missing", "deleted"]) holdMaintenancePages(id, vaultRoot, [mapPath]);
    await f.service.confirm(f.binding);
    assert.equal(f.service.recoveryFor(f.id)?.kind, "maintenance");
    assert.equal(f.task.blockers?.length, 4);
    const saved = f.saved();
    const diagnostic = await f.service.diagnostic(f.id);
    assert.deepEqual(f.saved(), saved, "report must not change checkpoints");
    assert.equal(diagnostic?.maintenanceHeld, true);
    assert.equal(diagnostic?.approved, true);
    assert.equal(diagnostic?.move, false);
    assert.equal(diagnostic?.blockers[0].phase, "finalize");
    assert.equal(diagnostic?.blockers[0].conversationId, "owner-first");
    assert.doesNotMatch(JSON.stringify(diagnostic), /synthetic|维护|wiki|content|proposal|framework/);
    await f.service.resume(f.id);
    await f.service.stop(f.id);
    await f.service.dispose();
    const cold = new KnowledgeSystemTaskService(f.host);
    await cold.ready;
    assert.equal(cold.get(f.task.id).phase, "waiting-maintain");
    assert.deepEqual(cold.get(f.task.id).approved, f.binding);
    releaseMaintenancePages("first");
    await tick();
    assert.equal(cold.recoveryFor(f.id)?.label, "查看归档会话");
    releaseMaintenancePages("archived");
    await tick();
    assert.equal(cold.recoveryFor(f.id)?.kind, "report");
    releaseMaintenancePages("missing");
    releaseMaintenancePages("deleted");
    await tick();
    assert.equal(cold.recoveryFor(f.id)?.kind, "resume");
    assert.equal(f.writes(), 0);
    await cold.resume(f.id);
    assert.equal(f.writes(), 1);
    assert.match(f.files.get(mapPath)!, /能力分支/);
    await cold.dispose();
  }

  for (const cause of ["entries_changed", "deleted", "map_changed", "binding_changed", "invalid_confirmation", "write_unverified", "permission"] as const) {
    const f = await fixture();
    holdMaintenancePages("edit", vaultRoot, [mapPath]);
    await f.service.confirm(f.binding);
    if (cause === "entries_changed") f.files.set(path, "编辑后的条目");
    if (cause === "deleted") f.files.delete(path);
    if (cause === "map_changed") f.files.set(mapPath, original.replace("概念", "手写的新分类"));
    if (cause === "invalid_confirmation") f.task.approved!.operationsDigest = "stale";
    if (cause === "binding_changed" || cause === "permission")
      f.host.assertAccess = async () => { throw new KnowledgeSystemFailure(cause, synthetic); };
    if (cause === "write_unverified")
      f.host.write = async () => { throw new KnowledgeSystemFailure(cause, synthetic); };
    releaseMaintenancePages("edit");
    const before = f.files.get(mapPath);
    await f.service.resume(f.id);
    await f.service.stop(f.id);
    await f.service.dispose();
    const cold = new KnowledgeSystemTaskService(f.host);
    await cold.ready;
    const expected = cause === "deleted" ? "entries_changed" : cause;
    assert.equal((await cold.diagnostic(f.id))?.error, expected);
    assert.equal(cold.recoveryFor(f.id)?.kind, cause === "permission" ? "resume" : "restart");
    assert.equal(f.files.get(mapPath), before);
    assert.equal(f.writes(), 0);
    f.host.assertAccess = async () => {};
    await cold.resume(f.id);
    assert.equal(f.writes(), cause === "permission" ? 1 : 0);
    assert.equal((await cold.diagnostic(f.id))?.error, expected);
    if (cause === "entries_changed") {
      await cold.defer(f.id);
      const next = await cold.start("A", "owner");
      assert.notEqual(next.task.id, f.task.id);
      assert.equal(next.task.documents[0].content, "编辑后的条目");
      await cold.readNext(next.task.conversationId);
      await cold.propose(next.task.conversationId, analysis("A", [path]));
      assert.equal(next.task.phase, "awaiting-confirmation");
      assert.ok(!next.task.approved);
      assert.equal(f.files.get(mapPath), before);
    }
    await cold.dispose();
  }

  for (const mode of ["stop", "dispose", "hold", "resume-abort"]) {
    const f = await fixture();
    let release!: () => void;
    const gate = serializeMaintenancePage(vaultRoot, mapPath, () => new Promise<void>(resolve => { release = resolve; }));
    const controller = new AbortController();
    if (mode === "resume-abort") {
      holdMaintenancePages("initial", vaultRoot, [mapPath]);
      await f.service.confirm(f.binding);
      releaseMaintenancePages("initial");
    }
    const pending = mode === "resume-abort" ? f.service.resume(f.id, controller.signal) : f.service.confirm(f.binding);
    await tick();
    assert.equal(f.task.phase, "writing", "an ordinary serialized write is not a maintenance hold");
    if (mode === "hold") holdMaintenancePages("late", vaultRoot, [mapPath]);
    if (mode === "resume-abort") controller.abort();
    const stopping = mode === "stop" ? f.service.stop(f.id) : mode === "dispose" ? f.service.dispose() : undefined;
    try {
      await Promise.race([Promise.all([pending, stopping]), new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`stalled ${mode}`)), 500))]);
      assert.equal(f.task.phase, mode === "hold" ? "waiting-maintain" : "interrupted");
    } finally {
      releaseMaintenancePages("late");
      release();
      await gate;
      await tick();
      await f.service.dispose();
    }
    assert.equal(f.writes(), 0, "a cancelled attempt cannot run when the queue drains");
  }
  console.log("PASS knowledge organization recovery: cold restore, multiple owners, unavailable tasks, read-only report, version conflicts, receipts, restart, permission retry, late hold, stop and disposal.");
}
