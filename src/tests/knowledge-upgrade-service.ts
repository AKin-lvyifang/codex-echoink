import { withPersonalMemoryFixture } from "./personal-memory-fixture";
import { createPersonalMemoryOptimization } from "../plugin/personal-memory-optimization";
import assert from "node:assert/strict";
import { mock } from "node:test";
import { Platform } from "obsidian";
import { getDesktopFsPromises } from "../platform/desktop-filesystem";
import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { KnowledgeUpgradeService, createProductionKnowledgeUpgradeService, type KnowledgeUpgradeHost } from "../plugin/knowledge-upgrade-service";
import { emptyKnowledgeFolderBindings, registerKnowledgeFolderBindings, registerKnowledgePrivateRoot, knowledgePathRole } from "../knowledge-base/root-paths";
import { projectMaintenanceActivity, maintenanceCompletionText, maintenanceTaskStateLabel, maintenanceTaskStatus } from "../knowledge-base/maintenance-activity";
import { appendGeneratedWikiUsage } from "../knowledge-base/maintenance-memory-optimization";
import { FileApprovalTicketStore } from "../harness/pi-native/tool-authorization";
import { FileDomainReceiptStore } from "../harness/pi-native/domain-receipt-store";
import { FileConversationCatalog } from "../harness/pi-native/file-conversation-catalog";
import { FileProductRunStore } from "../harness/pi-native/file-product-run-store";
import { collectDesktopRunReport } from "../run-reports/desktop-collector";
import { freezeReport } from "../run-reports/report";
import { readPrivateMaintenanceRecords } from "../plugin/pi-knowledge-maintenance-production";
import type { KnowledgeMaintenanceRecord } from "../knowledge-base/maintenance-record";
import { nativeJournalFixture } from "./native-journal-fixture";
import { KnowledgeUpgradeClassificationError } from "../plugin/pi-production-runtime-composition";
import { backgroundMaintenancePageWrite, maintenancePageIsHeld, releaseMaintenancePages } from "../knowledge-base/maintenance-page-lock";

const sha = (text: string) => createHash("sha256").update(text).digest("hex");
async function settle(service: KnowledgeUpgradeService) {
  for (let i = 0; i < 2000 && service.running; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(service.running, false, "upgrade must settle");
  return service.getUpgradeSnapshot();
}
async function put(root: string, file: string, content: string) { await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true }); await fs.writeFile(path.join(root, file), content); }

export async function runKnowledgeUpgradeServiceTests(root: string): Promise<void> {
  await fs.mkdir(root, { recursive: true });
  const report: string[] = [];
  {
    const vault = path.join(root, "generic");
    await put(vault, "Raw/source.md", "---\n已处理: true\n---\n# 来源\n正文  \n");
    await put(vault, "Raw/linked.md", "---\n提炼状态: 已提炼\n---\n# 已有状态\n");
    await put(vault, "Wiki/map.md", "# 地图\n[[Raw/source.md|来源]] [[Raw/linked.md]]\n");
    let bindings = emptyKnowledgeFolderBindings(), stored: KnowledgeMaintenanceRecord[] = [], classified = 0, tasks = 0;
    let blocked = true, failWiki = true, failClassification = false;
    let enteredClassification!: () => void;
    const classificationStarted = new Promise<void>(resolve => { enteredClassification = resolve; });
    const changed: KnowledgeMaintenanceRecord[] = [], writes: string[] = [], notices: string[] = [], statuses: string[] = [];
    const interruptedSnapshots: Array<ReturnType<KnowledgeUpgradeService["getUpgradeSnapshot"]>> = [];
    const host: KnowledgeUpgradeHost = {
      vaultRoot: vault, bindings: () => bindings, records: async () => structuredClone(stored),
      save: async record => { stored = [structuredClone(record)]; }, createTask: async () => { tasks++; return "upgrade-task"; },
      taskStatus: async (_id, status) => { statuses.push(status); },
      registerRoots: async (roots, expected) => {
        const missing = roots.filter(item => !bindings.roles[item.role].readPaths.includes(item.path));
        if (!missing.length) return bindings.revision;
        assert.equal(bindings.revision, expected);
        for (const item of missing) bindings.roles[item.role].readPaths.push(item.path);
        return ++bindings.revision;
      },
      classify: async (_item, _record, signal) => {
        classified++;
        enteredClassification();
        if (blocked) await new Promise<void>(resolve => signal.addEventListener("abort", () => resolve(), { once: true }));
        if (signal.aborted) throw new Error("aborted");
        if (failClassification) throw new KnowledgeUpgradeClassificationError("未能获取该页的完整类型判断结果，原文件已保留。请点击“继续”重试。", "invalid-json", "length");
        return { type: "趋势 / 主题", uncertain: true };
      },
      write: async write => {
        if (failWiki && write.role === "wiki") return { done: false, reason: "这页暂时没写成，请继续重试。" };
        assert.equal(sha(await fs.readFile(path.join(vault, write.path), "utf8")), write.expectedVersion);
        writes.push(write.path); await fs.writeFile(path.join(vault, write.path), write.content); return { done: true, revision: sha(write.content) };
      },
      changed: record => {
        changed.push(structuredClone(record));
        if (record.progress?.status === "interrupted")
          interruptedSnapshots.push(service.getUpgradeSnapshot());
      },
      notice: message => notices.push(message)
    };
    const service = new KnowledgeUpgradeService(host); await service.ready;
    const preview = await service.previewUpgrade();
    assert.equal(classified, 0); assert.equal(tasks, 0); assert.equal(writes.length, 0); assert.equal(stored.length, 0);
    assert.equal(preview.counts.sourceStatusCount, 1); assert.equal(preview.counts.wikiCount, 1, "ordinary Wiki classification remains in scope");
    assert.ok(preview.rootAdditions.some(item => item.path === "Raw"));
    await assert.rejects(service.confirmUpgrade("stale"), /预览/);
    const live = await service.confirmUpgrade(preview.id); assert.equal(live.status, "running");
    await classificationStarted;
    let backgroundWrites = 0;
    const backgroundController = new AbortController();
    const background = backgroundMaintenancePageWrite(vault, "Wiki/map.md", async () => { backgroundWrites++; await fs.appendFile(path.join(vault, "Wiki/map.md"), "后台关联。\n"); }, backgroundController.signal);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(maintenancePageIsHeld(vault, "Wiki/map.md"), true);
    assert.equal(backgroundWrites, 0, "confirmed upgrade defers the actual shared background write gate");
    await service.stopUpgrade(); assert.equal((await service.getUpgradeSnapshot()).status, "interrupted");
    assert.ok(interruptedSnapshots.length);
    assert.ok(
      (await Promise.all(interruptedSnapshots)).every(snapshot => snapshot.status === "interrupted"),
      "An interrupted notification must not present a still-running repair to subscribers",
    );
    assert.equal(writes.length, 0, "stop during classify never writes");
    assert.equal(maintenancePageIsHeld(vault, "Wiki/map.md"), true, "stop retains the P1 page hold");
    blocked = false; failClassification = true; await service.resumeUpgrade();
    const partial = await settle(service);
    assert.equal(stored[0].upgrade?.classificationFailures?.["Wiki/map.md"].stopReason, "length");
    assert.ok(partial.preview?.issues.some(item => item.message.includes("未能获取该页的完整类型判断结果")));
    assert.equal(partial.status, "interrupted"); assert.equal(partial.completed?.sources, 1, "link-only sources are excluded from status count");
    assert.equal(partial.completed?.links, 2); assert.equal(partial.completed?.wiki, 0);
    assert.equal(stored[0].progress?.completedAt, undefined); assert.equal(stored[0].result.status, "partial");
    assert.equal(statuses.at(-1), "interrupted"); assert.equal(notices.length, 0);
    const date = new Date(stored[0].at); assert.equal(stored[0].date, `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`, "task date is local calendar day");
    assert.ok(partial.preview?.issues.some(item => item.path === "Wiki/map.md" && item.executionFailure === true), "confirmed failures remain distinct from static preview reviews");
    assert.equal(backgroundWrites, 0, "partial upgrade keeps background linking deferred");
    backgroundController.abort(); await background;
    const originalWrites = [...writes];
    // Simulate losing this process's in-memory gate while preserving its record.
    releaseMaintenancePages(stored[0].recordId);
    assert.equal(maintenancePageIsHeld(vault, "Wiki/map.md"), false);
    stored[0].progress!.status = "running"; stored[0].progress!.elapsedMs.scan = 900; stored[0].progress!.updatedAt -= 86_400_000;
    const cold = new KnowledgeUpgradeService(host); await cold.ready;
    assert.equal(maintenancePageIsHeld(vault, "Wiki/map.md"), true, "cold scan restores the same persisted P1 hold");
    const afterRestart = backgroundMaintenancePageWrite(vault, "Wiki/map.md", async () => { backgroundWrites++; await fs.appendFile(path.join(vault, "Wiki/map.md"), "后台关联。\n"); }, new AbortController().signal);
    await new Promise(resolve => setTimeout(resolve, 0)); assert.equal(backgroundWrites, 0);
    assert.equal((await cold.getUpgradeSnapshot()).status, "interrupted");
    assert.equal(changed.at(-1)?.progress?.status, "interrupted");
    assert.equal(changed.at(-1)?.progress?.elapsedMs.scan, 900, "cold recovery never counts offline time");
    failWiki = false; failClassification = false; await cold.resumeUpgrade(); const finished = await settle(cold);
    assert.equal(stored[0].upgrade?.classificationFailures?.["Wiki/map.md"], undefined, "successful retry clears stale failure diagnostics");
    assert.equal(finished.status, "completed"); assert.equal(tasks, 1, "resume keeps one real task");
    for (const file of originalWrites) assert.equal(writes.filter(item => item === file).length, 1, "successful notes never rewrite");
    assert.equal(finished.completed?.wiki, 1); assert.match(await fs.readFile(path.join(vault, "Wiki/map.md"), "utf8"), /类型待确认: true/);
    await afterRestart;
    assert.equal(backgroundWrites, 1, "completion releases the shared gate and the deferred filesystem write runs once");
    assert.equal(maintenancePageIsHeld(vault, "Wiki/map.md"), false);
    const activity = projectMaintenanceActivity(stored[0])!;
    assert.match(maintenanceCompletionText(activity), /1 篇资料状态.*2 条链接.*1 页/);
    const recheck = await cold.previewUpgrade(); assert.equal(recheck.automatic.length, 1, "Uncertain type has an explicit confirmation action on recheck"); assert.equal(writes.length, 3);
    report.push("read-only-confirm-stop-partial-cold-resume-counts-recheck", "shared-background-hold-stop-cold-restore-release");
  }
  {
    const vault = path.join(root, "new-user-type"); await put(vault, "Wiki/user.md", "# 用户页\n正文\n");
    let stored: KnowledgeMaintenanceRecord[] = [], release!: () => void, entered!: () => void;
    const active = new Promise<void>(resolve => { entered = resolve; });
    const service = new KnowledgeUpgradeService({ vaultRoot: vault, bindings: () => emptyKnowledgeFolderBindings(), records: async () => stored,
      save: async record => { stored = [structuredClone(record)]; }, createTask: async () => "new-type-task", taskStatus: async () => {}, registerRoots: async () => 0,
      classify: async () => { entered(); await new Promise<void>(resolve => { release = resolve; }); return { type: "概念", uncertain: false }; },
      write: async () => { throw new Error("must not overwrite new type"); }, changed: () => {}, notice: () => {} });
    await service.ready; const preview = await service.previewUpgrade(); await service.confirmUpgrade(preview.id); await active;
    const user = "---\n类型: 工具 / 产品\n---\n# 用户页\n正文\n手写保留\n";
    await put(vault, "Wiki/user.md", user); release(); assert.equal((await settle(service)).status, "completed");
    assert.equal(await fs.readFile(path.join(vault, "Wiki/user.md"), "utf8"), user);
    assert.equal((await service.getUpgradeSnapshot()).completed?.wiki, 0);
    report.push("new-user-type-preserved-without-write");
  }
  {
    const vault = path.join(root, "checkup-repairs"), original = "---\ntags: [用户标签] # 保留\ncustom: 0021\n---\n正文。\n";
    await put(vault, "Wiki/a.md", original); await put(vault, "Wiki/b.md", original);
    let records: KnowledgeMaintenanceRecord[] = [], calls: string[] = [], stopOnce = true;
    let service: KnowledgeUpgradeService;
    const bindings = emptyKnowledgeFolderBindings(); bindings.roles.wiki = { enabled: true, searchEnabled: true, readPaths: ["Wiki"], writePath: "Wiki", allowedSubdirectories: [] };
    const host: KnowledgeUpgradeHost = {
      vaultRoot: vault, bindings: () => bindings, records: async () => structuredClone(records),
      save: async record => { records = [structuredClone(record)]; }, createTask: async () => "checkup-task",
      taskStatus: async () => {}, registerRoots: async () => bindings.revision,
      classify: async () => { throw new Error("Prepared deterministic repairs never call a model"); },
      write: async write => {
        calls.push(write.path); assert.equal(sha(await fs.readFile(path.join(vault, write.path), "utf8")), write.expectedVersion);
        await fs.writeFile(path.join(vault, write.path), write.content);
        if (stopOnce) { stopOnce = false; void service.stopUpgrade(); }
        return { done: true, revision: sha(write.content) };
      }, changed: () => {}, notice: () => {},
    };
    service = new KnowledgeUpgradeService(host); await service.ready;
    const items = ["Wiki/a.md", "Wiki/b.md"].map(file => ({ path: file, title: file, content: original, revision: sha(original), after: original + "修复。\n", descriptions: ["已选修复"] }));
    const preview = await service.prepareRepairs(items);
    assert.equal((await service.getUpgradeSnapshot()).preview?.automatic.length, 2, "A pending repair restores the exact visible preview");
    assert.equal(calls.length, 0); assert.equal(records.length, 0, "Preview is read-only for notes and task records");
    await assert.rejects(service.confirmUpgrade("stale"), /预览/u);
    await service.confirmUpgrade(preview.id); assert.equal((await settle(service)).status, "interrupted");
    releaseMaintenancePages(records[0].recordId);
    service = new KnowledgeUpgradeService(host); await service.ready; await service.resumeUpgrade();
    assert.equal((await settle(service)).status, "completed");
    assert.deepEqual(calls, ["Wiki/a.md", "Wiki/b.md"], "Cold resume only writes remaining notes");
    assert.equal((await service.getUpgradeSnapshot()).purpose, "checkup");
    assert.equal(maintenanceCompletionText(projectMaintenanceActivity(records[0])!), "已更新 2 篇知识笔记");
    for (const item of items) assert.equal(await fs.readFile(path.join(vault, item.path), "utf8"), item.after);
    report.push("checkup-reuses-upgrade-preview-confirm-stop-cold-resume-byte-preservation");
  }
  await productionDurability(path.join(root, "production"), report);
  await wikiOptimization(path.join(root, "optimization"), report);
  singleMissingWikiUsage();
  await insufficientWikiUsage(path.join(root, "insufficient"));
  for (const restart of [false, true]) {
    for (const edit of ["keep", "remove", "none"] as const) await manifestRollback(edit, restart);
  }
  for (const scenario of ["memory", "both", "resume", "reported"] as const) await combinedOptimization(scenario, report);
  await optimizationConflicts(path.join(root, "conflicts"), report);
  await retryChangedUpgrade(path.join(root, "changed-upgrade"));
  report.push("changed-snapshot-model-retry-and-abandon-after-partial-write");
  await fs.writeFile(path.join(root, "service-result.json"), JSON.stringify({ passed: true, scenarios: report }, null, 2));
}

function singleMissingWikiUsage() {
  for (const missing of ["何时需要", "何时不需要"] as const) {
    const existing = missing === "何时需要" ? "何时不需要" : "何时需要";
    const content = `---\n${existing}: "原值" # 手填注释\n---\n# 会议\n手写正文  \r\n`;
    const item = { path: "Wiki/会议.md", title: "会议", revision: sha(content), content, missingUsage: [missing] };
    const expected = content.replace("\n---\n#", `\n${missing}: "本次补写"\n---\n#`);
    assert.equal(appendGeneratedWikiUsage(item, { [missing]: "本次补写", [existing]: "模型建议" }), expected);
    assert.equal(appendGeneratedWikiUsage(item, { [missing]: null, [existing]: "模型建议" }), content);
    assert.throws(() => appendGeneratedWikiUsage(item, { [existing]: "未回答缺项" }));
    assert.throws(() => appendGeneratedWikiUsage(item, { [missing]: "本次补写", 未知属性: "拒绝" }));
  }
  console.log("PASS Wiki single missing key in either direction: both known keys, null, missing and unknown");
}

async function insufficientWikiUsage(vault: string) {
  const bindings = emptyKnowledgeFolderBindings();
  Object.assign(bindings.roles.wiki, { enabled: true, writePath: "Wiki", readPaths: ["Wiki"] });
  const original = "\uFEFF# 手写内容\r\n保留空格  \n";
  for (const name of ["blank", "partial", "none", "ok"]) await put(vault, "Wiki/" + name + ".md", original);
  const records: KnowledgeMaintenanceRecord[] = [], generated: string[] = [], writes: string[] = [];
  let legacy = false;
  const host: KnowledgeUpgradeHost = {
    vaultRoot: vault, bindings: () => bindings, records: async () => structuredClone(records),
    save: async record => { records[0] = structuredClone(record); },
    createTask: async () => "knowledge-upgrade-null", taskStatus: async () => {}, changed() {}, notice() {},
    registerRoots: async () => 0, classify: async () => assert.fail(),
    generateUsage: async item => {
      generated.push(item.path);
      if (item.path === "Wiki/blank.md") return legacy ? { wrong: 1 } : null;
      if (item.path === "Wiki/none.md") return { 何时需要: null, 何时不需要: null };
      return { 何时需要: "查资料时", 何时不需要: item.path === "Wiki/partial.md" ? null : "查询时间时" };
    },
    write: async write => { writes.push(write.path); await put(vault, write.path, write.content); return { done: true }; },
  };
  const open = async () => { const service = new KnowledgeUpgradeService(host); await service.ready; return service; };
  let service = await open();
  await service.optimizeMemory();
  const result = await settle(service);
  assert.equal(result.status, "completed");
  assert.equal(result.completed?.wiki, 2);
  for (const step of projectMaintenanceActivity(records[0])!.steps) assert.equal(step.completed, step.total, step.stage);
  for (const name of ["blank", "none"]) assert.deepEqual(await fs.readFile(path.join(vault, "Wiki", name + ".md")), Buffer.from(original));
  const partial = await fs.readFile(path.join(vault, "Wiki/partial.md"), "utf8");
  assert.match(partial, /何时需要: "查资料时"/u);
  assert.doesNotMatch(partial, /何时不需要/u);
  service = await open();
  assert.equal(service.memoryOptimizationTodo, null);
  assert.equal((await service.optimizeMemory()).counts.wikiCount, 0);
  assert.equal(generated.length, 4);
  assert.equal(writes.length, 2);
  await put(vault, "Wiki/blank.md", original + "补充内容");
  service = await open();
  assert.equal(service.memoryOptimizationTodo?.wiki, 1);
  console.log("PASS Wiki null and partial null: 2/4 writes, byte preservation, cold rescan +0, edit re-enters");

  // Rebuild a v1 interrupted record with an already committed page and a failed generation.
  records.length = 0;
  await put(vault, "Wiki/partial.md", await fs.readFile(path.join(vault, "Wiki/ok.md"), "utf8"));
  await put(vault, "Wiki/ok.md", original);
  legacy = true;
  service = await open();
  await service.optimizeMemory();
  assert.equal((await settle(service)).status, "interrupted");
  assert.ok(records[0].upgrade!.writes["Wiki/ok.md"].done);
  assert.equal(records[0].upgrade!.optimizationFailures?.[0].stage, "wiki_generate");
  const upgrade = records[0].upgrade!;
  delete upgrade.optimizationFailures;
  delete upgrade.insufficientWiki;
  upgrade.preserved = [];
  upgrade.skipped["Wiki/none.md"] = "未能生成有效的使用场景";
  releaseMaintenancePages(records[0].recordId);
  generated.length = writes.length = 0;
  legacy = false;
  service = await open();
  await service.resumeUpgrade();
  assert.equal((await settle(service)).status, "completed");
  assert.deepEqual(generated.sort(), ["Wiki/blank.md", "Wiki/none.md"]);
  assert.equal(writes.length, 0);
  assert.ok(!records[0].upgrade!.optimizationFailures?.length);
  console.log("PASS legacy v1 interrupted null resumed, completed page not regenerated or rewritten");
}

async function manifestRollback(edit: "keep" | "remove" | "none", restart: boolean) {
  await withPersonalMemoryFixture(async f => {
    let repo = f.repository;
    const row = (await repo.write({ operation: "create", kind: "fact", title: "用车", basis: "explicit",
      content: "原始内容", recallWhen: "出差" }, f.runtime())).record!;
    const file = path.join(repo.layout.root, row.file);
    const original = await fs.readFile(file, "utf8");
    const records: KnowledgeMaintenanceRecord[] = [], inputs: string[] = [];
    const personal = createPersonalMemoryOptimization({ repository: () => repo, canOptimize: () => true,
      generate: async (_, user) => {
        inputs.push(JSON.parse(user).content);
        return JSON.stringify({ recallUnless: inputs.length === 1 ? "代订时" : "自驾时" });
      } });
    const host: KnowledgeUpgradeHost = {
      vaultRoot: f.vaultPath, bindings: emptyKnowledgeFolderBindings, personalMemoryOptimization: personal,
      records: async () => structuredClone(records), save: async record => { records[0] = structuredClone(record); },
      createTask: async () => "knowledge-upgrade-locked", taskStatus: async () => {}, changed() {}, notice() {},
      registerRoots: async () => 0, classify: async () => assert.fail(), write: async () => assert.fail(),
    };
    let service = new KnowledgeUpgradeService(host);
    await service.ready;
    const disk = getDesktopFsPromises(), rename = disk.rename;
    const platform = mock.getter(Platform, "isWin", () => true);
    let attempts = 0, manual = original;
    const fault = mock.method(disk, "rename", async (from, to) => {
      if (String(to) !== repo.layout.manifest) return rename(from, to);
      if (++attempts === 1 && edit !== "none") {
        const published = await fs.readFile(file, "utf8");
        assert.match(published, /recall_unless: "代订时"/u);
        manual = published.replace("原始内容", "用户修改  \r\n第二行  ");
        if (edit === "remove") manual = manual.replace(/^recall_unless: .*\n/mu, "");
        await fs.writeFile(file, manual);
      }
      throw Object.assign(new Error("manifest locked"), { code: "EBUSY" });
    });
    try {
      await service.optimizeMemory();
      assert.equal((await settle(service)).status, "interrupted");
      assert.equal(attempts, 4);
    } finally {
      fault.mock.restore();
      platform.mock.restore();
    }
    assert.equal(await fs.readFile(file, "utf8"), manual, "rollback must preserve the latest edit");
    const recordId = records[0].recordId;
    const expected = edit === "none" ? row.content : "用户修改  \n第二行";
    if (restart) {
      releaseMaintenancePages(recordId);
      repo = await f.reopen();
      service = new KnowledgeUpgradeService(host);
      await service.ready;
      assert.equal((await repo.read(row.id, f.runtime())).record.content, expected);
      assert.equal((await repo.missingRecallUnless()).length, edit === "keep" ? 0 : 1);
    }
    await service.resumeUpgrade();
    const result = await settle(service);
    assert.equal(result.recordId, recordId);
    assert.equal(result.status, "completed", result.message);
    assert.equal(personal.pending(), 0);
    assert.deepEqual(await repo.missingRecallUnless(), []);
    assert.deepEqual(inputs, edit === "remove" ? [row.content, expected] : [row.content]);
    const saved = (await repo.read(row.id, f.runtime())).record;
    assert.equal(saved.content, expected);
    assert.equal(saved.recallUnless, edit === "remove" ? "自驾时" : "代订时");
    const persisted = await (await f.reopen()).read(row.id, f.runtime());
    assert.deepEqual(persisted.record, saved);
    console.log("PASS Windows manifest rollback", edit, restart ? "cold" : "warm", "resume completed, generations", inputs.length);
  }, { watchExternalChanges: false });
}

async function retryChangedUpgrade(vault: string) {
  const wikiPath = "Wiki/待分类.md", pendingPath = "Wiki/待确认.md", rawPath = "raw/资料.md";
  await put(vault, wikiPath, "# 修改前\n");
  await put(vault, pendingPath, "---\n类型: 概念\n类型待确认: true\n---\n# 待确认\n");
  await put(vault, rawPath, "# 已写资料\n");
  const indexPath = "Wiki/index.md", legacyIssue = { path: indexPath, kind: "review" as const,
    message: "没有找到来源“raw/index”对应的资料，原链接先保留，请你核对。" };
  await put(vault, indexPath, "# Wiki 知识索引\n\n<!-- echoink-onboarding-kb-init:start -->\n- 原始资料：[[raw/index|Raw 索引]]\n<!-- echoink-onboarding-kb-init:end -->\n");
  const records = new Map<string, KnowledgeMaintenanceRecord>(), statuses: string[] = [], classified: string[] = [];
  let tasks = 0, failModel = false, editBeforeWork = true;
  const editedWiki = "# 修改后\n", editedPending = "---\n类型: 工具 / 产品\n类型待确认: true\n---\n# 用户修改的待确认页\n";
  const host: KnowledgeUpgradeHost = {
    vaultRoot: vault, bindings: () => emptyKnowledgeFolderBindings(), records: async () => [...records.values()],
    save: async record => { records.set(record.recordId, record); },
    createTask: async () => `task-${++tasks}`,
    taskStatus: async (_id, status) => { statuses.push(status); },
    registerRoots: async () => {
      if (editBeforeWork) {
        editBeforeWork = false;
        await put(vault, wikiPath, editedWiki);
        await put(vault, pendingPath, editedPending);
      }
      return 0;
    },
    classify: async item => {
      classified.push(item.content);
      if (failModel) throw new KnowledgeUpgradeClassificationError("类型判断失败", "invalid-json", "length");
      return { type: "概念", uncertain: false };
    },
    write: async write => {
      assert.equal(sha(await fs.readFile(path.join(vault, write.path), "utf8")), write.expectedVersion);
      await put(vault, write.path, write.content);
      return { done: true, revision: sha(write.content) };
    },
    changed() {}, notice() {},
  };
  let service = new KnowledgeUpgradeService(host);
  const preview = await service.previewUpgrade();
  await service.confirmUpgrade(preview.id);
  const first = await settle(service);
  assert.equal(first.status, "interrupted");
  assert.deepEqual(first.completed, { sources: 1, links: 0, wiki: 0 });
  const firstRecord = records.get(first.recordId!)!;
  assert.equal(firstRecord.upgrade?.writes[wikiPath], undefined);
  assert.match(firstRecord.upgrade!.skipped[wikiPath], /新修改/u);

  firstRecord.upgrade!.plan.issues.push(legacyIssue);
  service = new KnowledgeUpgradeService(host);
  assert.ok(!(await service.getUpgradeSnapshot()).preview?.issues.some(issue => issue.message === legacyIssue.message), "cold preview suppresses the old generated navigation warning");
  failModel = true;
  for (let n = 0; n < 2; n++) {
    await service.resumeUpgrade();
    assert.equal((await settle(service)).status, "interrupted");
    assert.equal(records.get(first.recordId!)!.upgrade?.skipped[wikiPath], "类型判断失败");
  }
  assert.deepEqual(classified, [editedWiki, editedWiki], "each retry classifies the current text");
  assert.equal(await fs.readFile(path.join(vault, pendingPath), "utf8"), editedPending);
  failModel = false;
  await service.resumeUpgrade();
  assert.equal((await settle(service)).status, "completed");
  assert.equal(tasks, 1, "retry completes on the same record");
  assert.match(await fs.readFile(path.join(vault, wikiPath), "utf8"), /类型: "概念"\n---\n# 修改后/u);

  const stoppedWiki = "Wiki/第二页.md", writtenRaw = "raw/第二篇资料.md";
  await put(vault, stoppedWiki, "# 第二页\n");
  await put(vault, writtenRaw, "# 第二篇资料\n");
  failModel = true;
  const secondPreview = await service.previewUpgrade();
  await service.confirmUpgrade(secondPreview.id);
  const second = await settle(service);
  assert.equal(second.status, "interrupted");
  const abandoned = await service.abandonUpgrade();
  assert.equal(abandoned.status, "ready");
  assert.notEqual(abandoned.preview?.id, secondPreview.id);
  const saved = records.get(second.recordId!)!;
  assert.equal(saved.cancelled, true);
  assert.equal(saved.upgrade?.phase, "completed");
  assert.equal(saved.result.status, "partial");
  assert.equal(saved.upgrade?.skipped[stoppedWiki], "类型判断失败");
  assert.ok(saved.upgrade?.writes[writtenRaw].done);
  assert.equal(maintenancePageIsHeld(vault, stoppedWiki), false);
  assert.equal(statuses.at(-1), "completed");
  assert.equal(service.ownsTask(second.taskId!), false);
  const activity = projectMaintenanceActivity(saved)!;
  assert.equal(maintenanceTaskStatus(activity), "completed");
  assert.equal(maintenanceTaskStateLabel(activity), "已取消");
  assert.ok(activity.steps.some(step => step.state === "pending"));
  assert.equal(activity.upgradeCounts?.sourceCompleted, 1);

  service = new KnowledgeUpgradeService(host);
  const next = await service.previewUpgrade();
  assert.equal(maintenancePageIsHeld(vault, stoppedWiki), false, "cold scan does not restore a cancelled hold");
  failModel = false;
  await service.confirmUpgrade(next.id);
  assert.equal((await settle(service)).status, "completed");
  assert.equal(tasks, 3);
}

async function productionDurability(root: string, report: string[]) {
  for (const mode of ["failed-retry", "receipt-gap", "wiki-receipt-gap"] as const) {
    const vault = path.join(root, mode), f = await nativeJournalFixture(vault), privateRoot = path.join(vault, ".obsidian/plugins/codex-echoink/pi-agent-product-v1/knowledge"), storage = path.dirname(privateRoot);
    f.plugin.settings.agentRegistry.moduleOwners["knowledge-base"] = "generalist";
    if (mode === "wiki-receipt-gap") {
      await fs.mkdir(path.join(vault, "raw"), { recursive: true });
      await put(vault, "wiki/待确认.md", "---\n类型: 概念\n类型待确认: true\n---\n# 待确认\n");
    } else {
      await put(vault, "raw/articles/old.md", "# 普通旧来源\n保留正文  \n");
    }
    const bindings = emptyKnowledgeFolderBindings();
    bindings.roles.raw = { ...bindings.roles.raw, enabled: true, writePath: "原始资料", readPaths: ["原始资料"] };
    await fs.mkdir(path.join(vault, "原始资料"), { recursive: true });
    const releaseBindings = registerKnowledgeFolderBindings(vault, () => bindings); registerKnowledgePrivateRoot(vault, privateRoot);
    const receipts = new FileDomainReceiptStore({ storageRootPath: storage, vaultId: "upgrade-vault" });
    const approvals = new FileApprovalTicketStore({ storageRootPath: storage, vaultId: "upgrade-vault" });
    await receipts.initialize(); await approvals.initialize();
    let calls = 0, fail = true, tasks = 0, savedSettings = 0, taskRefreshes = 0;
    const process = f.app.vault.process.bind(f.app.vault);
    f.app.vault.process = async (file: any, callback: any) => { calls++; if (mode === "failed-retry" && fail) throw new Error("synthetic write error"); return process(file, callback); };
    if (mode !== "failed-retry") {
      const persist = receipts.persistReceipt.bind(receipts);
      receipts.persistReceipt = async input => { if (fail) { fail = false; throw new Error("crash before receipt"); } return persist(input); };
    }
    const local: any = { deviceScope: { vaultIdDigest: "upgrade-vault", deviceIdDigest: "upgrade-device" }, receipts, approvals,
      catalog: { get: async () => ({ conversationId: "production-upgrade", piSessionId: "upgrade-session" }) } };
    const plugin: any = { app: f.app, settings: { ...f.plugin.settings, knowledgeBase: { ...f.plugin.settings.knowledgeBase, folderBindings: bindings } },
      getVaultPath: () => vault, getPluginDataDirName: () => ".obsidian/plugins/codex-echoink", getKnowledgeUpgradeLocalData: async () => local,
      createPiConversation: async () => { tasks++; }, setPiConversationTaskMetadata: async () => {},
      saveSettings: async () => { savedSettings++; Object.assign(bindings, structuredClone(plugin.settings.knowledgeBase.folderBindings)); },
      getKnowledgeSurfaceService: () => null, getCodexView: () => ({ refreshAgentTasks() { taskRefreshes++; } }), refreshKnowledgeBaseSurfaces: () => {} };
    try {
      let service = createProductionKnowledgeUpgradeService(plugin); await service.ready;
      const preview = await service.previewUpgrade(); assert.ok(preview.rootAdditions.some(item => item.path === "raw"));
      await service.confirmUpgrade(preview.id); const first = await settle(service);
      assert.equal(savedSettings, 1); assert.equal(knowledgePathRole(vault, "raw/articles/old.md"), "raw", "existing ordinary binding resolves added root");
      assert.equal(first.status, "interrupted", "failed write or missing receipt remains unfinished until verified");
      if (mode === "failed-retry") {
        const records = await readPrivateMaintenanceRecords(privateRoot);
        // Simulate a settings commit followed by process loss before its checkpoint.
        records[0].upgrade!.rootsRegistered = false; delete records[0].upgrade!.confirmedBindingRevision;
        const { FilePhase3MaintenanceStateStore } = await import("../plugin/pi-knowledge-maintenance-production");
        await new FilePhase3MaintenanceStateStore({ storageRootPath: privateRoot, vaultRootPath: vault, vaultId: "upgrade-vault" }).saveUpgradeRecord(records[0]);
      }
      fail = false; service = createProductionKnowledgeUpgradeService(plugin); await service.ready; await service.resumeUpgrade();
      assert.equal((await settle(service)).status, "completed");
      assert.equal(calls, mode === "failed-retry" ? 2 : 1, "failed receipt retries once; a receipt gap only reads back");
      assert.equal(tasks, 1); assert.equal(savedSettings, 1); assert.ok(taskRefreshes >= 2, "task roster refreshes on start and settled state");
      const records = await readPrivateMaintenanceRecords(privateRoot); assert.equal(records.length, 1); assert.equal(records[0].upgrade?.phase, "completed");
      const write = Object.values(records[0].upgrade!.writes)[0]; assert.equal(write.done, true);
      if (mode === "failed-retry") assert.equal(write.attempt, 1, "retry identity is durable in the same record");
      if (mode === "wiki-receipt-gap") {
        assert.equal(write.role, "wiki");
        assert.match(await fs.readFile(path.join(vault, write.path), "utf8"), /类型待确认: false/u);
      }
      report.push(`production-${mode}`);
    } finally { releaseBindings(); }
  }
}

async function combinedOptimization(scenario: "memory" | "both" | "resume" | "reported", report: string[]) {
  await withPersonalMemoryFixture(async f => {
    const vault = f.vaultPath, journal = await nativeJournalFixture(vault);
    const storage = path.join(vault, ".obsidian/plugins/codex-echoink/pi-agent-product-v1");
    const privateRoot = path.join(storage, "knowledge");
    const bindings = emptyKnowledgeFolderBindings(), wiki = scenario === "memory" ? 0 : 1;
    if (wiki) {
      Object.assign(bindings.roles.wiki, { enabled: true, writePath: "Wiki", readPaths: ["Wiki"] });
      await put(vault, "Wiki/example.md", "# 申请\n先填表。");
    }
    const release = registerKnowledgeFolderBindings(vault, () => bindings);
    registerKnowledgePrivateRoot(vault, privateRoot);
    const receipts = new FileDomainReceiptStore({ storageRootPath: storage, vaultId: f.vaultId });
    const approvals = new FileApprovalTicketStore({ storageRootPath: storage, vaultId: f.vaultId });
    await receipts.initialize(); await approvals.initialize();
    for (const title of ["行程", "会议"]) await f.repository.write({ operation: "create", kind: "fact", title, basis: "explicit",
      content: title + "提前确认", recallWhen: "安排" + title }, f.runtime({ userEntryId: title }));
    let service: KnowledgeUpgradeService, localReady = false, calls = 0, wikiCalls = 0, tasks = 0, commits = 0;
    let summary = "";
    const personal = createPersonalMemoryOptimization({
      repository: () => { assert.ok(localReady, "wait for the manifest before pending()"); return f.repository; },
      canOptimize: () => true,
      generate: async () => {
        calls++;
        if (scenario === "reported" && calls === 1) return '{"recallUnless":null}';
        return '{"recallUnless":"代办时"}';
      },
      onCommitted: () => { if (++commits === 1 && scenario === "resume") void service.stopUpgrade(); }
    });
    journal.plugin.settings.agentRegistry.moduleOwners["knowledge-base"] = "generalist";
    const plugin: any = {
      app: journal.app, settings: { ...journal.plugin.settings, defaultMode: "agent", defaultPermission: "full-access",
        settingsLanguage: "zh", mcpServer: { memory: true }, knowledgeBase: { folderBindings: bindings } },
      personalMemoryOptimization: personal, getVaultPath: () => vault, getPluginDataDirName: () => ".obsidian/plugins/codex-echoink",
      getKnowledgeUpgradeLocalData: async () => {
        await f.repository.initialize();
        localReady = true;
        return { deviceScope: { vaultIdDigest: f.vaultId, deviceIdDigest: "test-device" }, receipts, approvals,
          catalog: { get: async () => ({ conversationId: "optimize", piSessionId: "test-session" }) } };
      },
      createPiConversation: async () => { tasks++; },
      setPiConversationTaskMetadata: async (_id: string, value: { resultSummary?: string }) => { summary = value.resultSummary ?? ""; },
      refreshKnowledgeBaseSurfaces() {}, getKnowledgeSurfaceService: () => null,
      generateLifestyleText: async () => { wikiCalls++; return '{"何时需要":"提交申请时","何时不需要":"仅核实日期时"}'; }
    };
    try {
      service = createProductionKnowledgeUpgradeService(plugin);
      assert.equal(service.memoryOptimizationTodo, null);
      await service.ready;
      assert.equal(service.memoryOptimizationTodo?.memory, 2);
      assert.equal(service.memoryOptimizationTodo?.wiki, wiki);
      await service.optimizeMemory();
      let result = await settle(service);
      if (scenario === "resume" || scenario === "reported") {
        assert.equal(result.status, "interrupted");
        assert.equal(result.completed?.memory, 1);
        assert.equal(personal.pending(), 1);
        if (scenario === "reported") {
          assert.match(result.message!, /行程.*1 条.*已保存/u);
          const catalog = new FileConversationCatalog({ storageRootPath: storage, vaultId: f.vaultId });
          const productRuns = new FileProductRunStore({ storageRootPath: storage, vaultId: f.vaultId, catalog });
          await catalog.initialize(); await productRuns.initialize();
          const conversationId = result.taskId!, now = Date.now();
          await catalog.upsert({ conversationId, piSessionId: "test-session", vaultId: f.vaultId, title: "优化记忆",
            status: "active", defaultMemoryMode: "no_memory", createdAt: now, updatedAt: now, taskStatus: "interrupted" });
          const snapshot = freezeReport(await collectDesktopRunReport({ catalog, productRuns, conversationId, recentErrors: [],
            environment: { pluginVersion: "test", obsidianVersion: "test", platform: "windows", surface: "desktop", language: "zh", membership: "free" },
            readMaintenanceRecords: () => readPrivateMaintenanceRecords(privateRoot, { vaultId: f.vaultId }) }));
          assert.match(snapshot.body, /memory_generate.*invalid_output/u);
          assert.doesNotMatch(snapshot.body, /example\.md|申请|先填表|行程|会议|提前确认|mem_fixture|error_text_not_persisted/u);
          console.log("PASS disk checkpoint to frozen report: memory_generate invalid_output, zero private paths/titles/content");
        }
        releaseMaintenancePages(result.recordId!);
        localReady = false;
        service = createProductionKnowledgeUpgradeService(plugin);
        await service.ready;
        assert.equal(service.memoryOptimizationTodo, null);
        await service.resumeUpgrade();
        result = await settle(service);
      }
      assert.equal(result.status, "completed", result.message);
      assert.equal(result.completed?.memory, 2);
      assert.equal(result.completed?.wiki, wiki);
      const text = wiki ? "已为 1 页 Wiki、2 条记忆补充使用场景" : "已为 2 条记忆补充使用场景";
      assert.equal(summary, text);
      const records = await readPrivateMaintenanceRecords(privateRoot);
      assert.equal(maintenanceCompletionText(projectMaintenanceActivity(records[0])!), text);
      assert.equal(service.memoryOptimizationTodo, null);
      await service.optimizeMemory();
      assert.deepEqual({ tasks, calls, commits, wikiCalls }, { tasks: 1, calls: scenario === "reported" ? 3 : 2, commits: 2, wikiCalls: wiki });
      console.log("PASS optimization", scenario, text, "1 task, rerun +0/+0");
      report.push("optimize-" + scenario);
    } finally { release(); }
  }, { watchExternalChanges: false });
}

async function wikiOptimization(vault: string, report: string[]) {
  const f = await nativeJournalFixture(vault), storage = path.join(vault, ".obsidian/plugins/codex-echoink/pi-agent-product-v1");
  const privateRoot = path.join(storage, "knowledge");
  const original: Record<string, string> = {
    "Wiki/a.md": "\uFEFF---\r\n# 头注释\ncustom: 0021 # 保留\r\n何时需要: '用户已写的内容' # 保留\n---\r\n# 报销\r\n\n混合换行  \n尾部没有换行",
    "Wiki/b.md": "\uFEFF# 上限\n\n手写 **正文**  \r\n😀\n\n",
    "Wiki/c.md": "---\n何时不需要: 只问住宿地点时。\r\n...\n# 交通规则\n\n先看距离。\r\n",
    "Wiki/complete.md": "---\n何时需要: 自定义\n何时不需要: 另一种场景\n---\n# 已齐",
    "Wiki/bad.md": "---\n属性: [没结束\n---\n# 损坏",
    "Wiki/duplicate.md": "---\n自定义: 1\n自定义: 2\n---\n# 重复",
    "Wiki/empty.md": "---\n何时需要: '  '\n---\n# 空值",
    "Wiki/invalid.md": "---\n何时不需要: [a, b]\n---\n# 无效",
    "Wiki/index.md": "# 索引",
    "Wiki/map.md": "<!-- echoink-domain-map:BEGIN -->\n地图",
    "Wiki/merged.md": "---\n已合并到: '[[a]]'\n---\n# 旧条目",
    "Wiki/special.md": "---\nechoink-english-diary: true\n---\n# 非普通页",
    "Wiki/Raw/source.md": "# 原始材料",
    "ReadOnly/other.md": "# 只读 Wiki",
    "raw/source.md": "# 旧资料",
  };
  for (const [file, text] of Object.entries(original)) await put(vault, file, text);
  const bindings = emptyKnowledgeFolderBindings();
  Object.assign(bindings.roles.wiki, { enabled: true, writePath: "Wiki", readPaths: ["Wiki", "ReadOnly"] });
  Object.assign(bindings.roles.raw, { enabled: true, writePath: "Wiki/Raw", readPaths: ["Wiki/Raw"] });
  const release = registerKnowledgeFolderBindings(vault, () => bindings);
  registerKnowledgePrivateRoot(vault, privateRoot);
  const vaultId = "wiki-optimization";
  const receipts = new FileDomainReceiptStore({storageRootPath: storage, vaultId});
  const approvals = new FileApprovalTicketStore({storageRootPath: storage, vaultId});
  await receipts.initialize(); await approvals.initialize();
  const local = { deviceScope: { vaultIdDigest: vaultId, deviceIdDigest: "test-device" }, receipts, approvals,
    catalog: { get: async () => ({ conversationId: "wiki-optimization", piSessionId: "wiki-session" }) } };
  const writes: string[] = [], generations: string[][] = [], tasks: string[] = [];
  const process = f.app.vault.process.bind(f.app.vault);
  f.app.vault.process = async (file: { path: string }, callback: (s: string) => string) => {
    writes.push(file.path);
    return process(file, callback);
  };
  const persist = receipts.persistReceipt.bind(receipts);
  let stopAfterGeneration = true, stopAfterWrite = true, recovered = 0;
  receipts.persistReceipt = async input => {
    if (stopAfterWrite) { stopAfterWrite = false; throw new Error("forced loss after write, before receipt"); }
    return persist(input);
  };
  const recover = receipts.recoverMissingReceipt.bind(receipts);
  receipts.recoverMissingReceipt = async (...args) => { recovered++; return recover(...args); };
  let service: KnowledgeUpgradeService;
  f.plugin.settings.agentRegistry.moduleOwners["knowledge-base"] = "generalist";
  const usage = { 何时需要: "准备报销时。", 何时不需要: "只问行程时。" };
  const plugin: any = { app: f.app, settings: { ...f.plugin.settings, knowledgeBase: { folderBindings: bindings } },
    getVaultPath: () => vault, getPluginDataDirName: () => ".obsidian/plugins/codex-echoink", getKnowledgeUpgradeLocalData: async () => local,
    createPiConversation: async (task: { title: string }) => { tasks.push(task.title); },
    setPiConversationTaskMetadata: async () => {}, refreshKnowledgeBaseSurfaces() {},
    getKnowledgeSurfaceService: () => ({ activity: { update(record: KnowledgeMaintenanceRecord) {
      if (stopAfterGeneration && Object.keys(record.upgrade!.writes).length) {
        stopAfterGeneration = false;
        void service.stopUpgrade();
      }
    } } }),
    generateLifestyleText: async (_system: string, input: string) => {
      const { missing } = JSON.parse(input) as { missing: (keyof typeof usage)[] };
      generations.push(missing);
      return JSON.stringify(Object.fromEntries(missing.map(key => [key, usage[key]])));
    },
  };
  plugin.settings.mcpServer = { memory: false };
  plugin.personalMemoryOptimization = {
    pending: () => assert.fail("sharing off: do not count memories"),
    run: async () => assert.fail("sharing off: do not process memories"),
  };
  try {
    service = createProductionKnowledgeUpgradeService(plugin); await service.ready;
    assert.equal(service.memoryOptimizationTodo?.memory, 0);
    assert.equal(service.memoryOptimizationTodo?.wiki, 3);
    await Promise.all([service.optimizeMemory(), service.optimizeMemory()]);
    const first = await settle(service);
    assert.equal(first.status, "interrupted"); assert.equal(first.purpose, "optimize-memory");
    assert.equal(generations.length, 1); assert.equal(writes.length, 0);
    const checkpoint = (await readPrivateMaintenanceRecords(privateRoot))[0];
    const draft = Object.values(checkpoint.upgrade!.writes)[0];
    assert.equal(draft.expectedVersion, sha(original[draft.path]));
    assert.match(draft.content, /何时需要: .+/u); assert.match(draft.content, /何时不需要: .+/u);
    releaseMaintenancePages(checkpoint.recordId);
    service = createProductionKnowledgeUpgradeService(plugin); await service.ready;
    assert.equal(service.memoryOptimizationTodo, null, "continue the existing task instead of creating another");
    await service.resumeUpgrade();
    const afterWrite = await settle(service);
    assert.equal(afterWrite.status, "interrupted"); assert.equal(generations.length, 3);
    assert.equal(writes.length, 3);
    const beforeResume = await readPrivateMaintenanceRecords(privateRoot);
    assert.equal(beforeResume[0].upgrade!.writes[writes[0]].done, undefined);
    releaseMaintenancePages(checkpoint.recordId);
    service = createProductionKnowledgeUpgradeService(plugin); await service.ready; await service.resumeUpgrade();
    const complete = await settle(service);
    assert.equal(complete.status, "completed"); assert.equal(complete.completed?.wiki, 3);
    assert.equal(recovered, 1, "read-only receipt recovery");
    assert.deepEqual(tasks, ["优化记忆"]);
    assert.equal(service.memoryOptimizationTodo, null);
    assert.deepEqual(complete.preview?.issues.map(issue => issue.path).sort(), ["Wiki/bad.md","Wiki/duplicate.md","Wiki/empty.md","Wiki/invalid.md"]);
    assert.deepEqual(generations.map(keys => keys.join(",")).sort(), ["何时不需要","何时需要","何时需要,何时不需要"].sort());
    assert.deepEqual(writes.slice().sort(), ["Wiki/a.md","Wiki/b.md","Wiki/c.md"]);
    for (const [file, text] of Object.entries(original)) {
      let expected = text;
      if (file === "Wiki/a.md") expected = text.replace("\n---\r\n#", '\n何时不需要: "只问行程时。"\r\n---\r\n#');
      if (file === "Wiki/b.md") expected = '\uFEFF---\n何时需要: "准备报销时。"\n何时不需要: "只问行程时。"\n---\n' + text.slice(1);
      if (file === "Wiki/c.md") expected = text.replace("...\n#", '何时需要: "准备报销时。"\n...\n#');
      assert.deepEqual(await fs.readFile(path.join(vault, file)), Buffer.from(expected), file);
    }
    const records = await readPrivateMaintenanceRecords(privateRoot);
    assert.equal(records.length, 1);
    assert.equal(maintenanceCompletionText(projectMaintenanceActivity(records[0])!), "已为 3 页 Wiki 补充使用场景");
    service = createProductionKnowledgeUpgradeService(plugin); await service.ready;
    assert.equal(service.memoryOptimizationTodo, null);
    assert.equal((await service.optimizeMemory()).counts.wikiCount, 0);
    assert.equal(generations.length, 3); assert.equal(writes.length, 3); assert.equal(tasks.length, 1);
    assert.deepEqual(await readPrivateMaintenanceRecords(privateRoot), records);
    report.push("optimize-memory-three-pages-byte-exact-two-cold-restarts-no-duplicate-generation-or-write");
    console.log("PASS Wiki optimization: 3 eligible, 4 review, 3 generations, 3 writes, 2 interruptions, rerun +0/+0");
  } finally { release(); }
}

async function optimizationConflicts(vault: string, report: string[]) {
  const file = "Wiki/流程.md", content = "# 流程\n手写原文  \n";
  await put(vault, file, content);
  const bindings = emptyKnowledgeFolderBindings();
  Object.assign(bindings.roles.wiki, { enabled: true, writePath: "Wiki", readPaths: ["Wiki"] });
  let calls = 0, writes = 0, allowed = true, records: KnowledgeMaintenanceRecord[] = [];
  const host: KnowledgeUpgradeHost = {
    vaultRoot: vault, bindings: () => bindings, canOptimize: () => allowed,
    records: async () => structuredClone(records), save: async record => { records = [structuredClone(record)]; },
    createTask: async () => "optimize", taskStatus: async () => {}, changed() {}, notice() {},
    registerRoots: async () => { throw Error("must not register roots"); }, classify: async () => { throw Error("must not classify"); },
    generateUsage: async () => {
      calls++;
      if (calls === 1) return { 何时需要: "缺少另一项" };
      allowed = false;
      return { 何时需要: "准备提交时。", 何时不需要: "只查看时。" };
    },
    write: async () => { writes++; return { done: false }; },
  };
  const invalid = "---\n类型: 概念\n何时需要: ''\n何时不需要: 只查看时。\n---\n# 流程";
  await put(vault, file, invalid);
  const service = new KnowledgeUpgradeService(host); await service.ready;
  assert.equal(service.memoryOptimizationTodo, null);
  const preview = await service.previewUpgrade();
  assert.equal(preview.automatic.length, 0);
  assert.ok(preview.issues.some(issue => issue.path === file && issue.message.includes("何时需要")));
  assert.equal(await fs.readFile(path.join(vault, file), "utf8"), invalid);
  assert.equal(calls, 0); assert.equal(writes, 0);
  await put(vault, file, content);
  await service.optimizeMemory();
  assert.equal((await settle(service)).status, "interrupted", "incomplete output must be retryable");
  await service.resumeUpgrade();
  const revoked = await settle(service);
  assert.equal(revoked.status, "interrupted"); assert.ok(revoked.preview?.issues.some(issue => issue.message.includes("权限")));
  assert.equal(await fs.readFile(path.join(vault,file),"utf8"), content);
  allowed = true;
  const edited = content + "\r\n刚刚手改。";
  await put(vault, file, edited);
  await service.resumeUpgrade();
  const stopped = await settle(service);
  assert.equal(stopped.status, "completed"); assert.equal(stopped.completed?.wiki, 0);
  assert.ok(stopped.preview?.issues.some(issue => issue.path === file && issue.message.includes("新修改")));
  assert.equal(calls, 2); assert.equal(writes, 0);
  assert.equal(await fs.readFile(path.join(vault,file),"utf8"), edited);
  report.push("optimize-memory-invalid-output-retry-revocation-and-conflicting-edit");
}
