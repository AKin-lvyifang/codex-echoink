import { readRawDigestRegistry } from "../knowledge-base/raw-digest";
import { patchMaintenanceSourceFrontmatter } from "../knowledge-base/maintenance-source-frontmatter";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import path from "node:path";
import { TFolder } from "obsidian";
import { diskApp } from "./workbench-maintenance-chain";
import { DEFAULT_SETTINGS } from "../settings/settings";
import { emptyKnowledgeFolderBindings, preferExistingBilingualKnowledgeDefaults, registerKnowledgeFolderBindings, registerKnowledgePrivateRoot, KNOWLEDGE_ROOT_NAMES, classifyKnowledgePath } from "../knowledge-base/root-paths";
import { isKnowledgeMaintenanceSourcePath, rawDigestFingerprint, rawDigestFingerprints, writeRawDigestRegistry } from "../knowledge-base/raw-digest";
import { isInboxSourcePending, resolveMaintenanceSourceState, summarizeMaintenanceSource, type MaintenanceSourceLegacyEvidence } from "../knowledge-base/maintenance-source-state";
import { privateMaintenanceSourceScope, readPrivateMaintenanceRecords, FilePhase3MaintenanceStateStore } from "../plugin/pi-knowledge-maintenance-production";
import { createKnowledgeMaintenanceResultEnvelope } from "../knowledge-base/knowledge-maintenance-result";
import { buildKnowledgeBaseDashboardSnapshot } from "../knowledge-base/dashboard";
import { WorkbenchDataService } from "../home/workbench-data";
import { EchoInkKnowledgeSurfaceService } from "../plugin/knowledge-surface-service";
import { splitKnowledgeMaintenanceSources } from "../knowledge-base/initializer";
import { knowledgeMayCreateCategoryDirectory, knowledgeMayOrganizeMove } from "../knowledge-base/folder-organization";

export async function runWorkbenchMaintenanceSourceTests(root: string): Promise<void> {
  const vault = await fs.mkdtemp(path.join(root, "maintenance-sources-"));
  const bindings = emptyKnowledgeFolderBindings(); bindings.configured = true;
  for (const role of ["raw", "wiki", "inbox"] as const) bindings.roles[role] = { enabled: true, readPaths: [role], writePath: role, allowedSubdirectories: [] };
  bindings.collectionTargets = { web: "raw", wechat: "raw/articles" };
  const legacyDefaults = structuredClone(bindings); delete legacyDefaults.configured;
  assert.equal(preferExistingBilingualKnowledgeDefaults(bindings, Object.values(KNOWLEDGE_ROOT_NAMES)), bindings, "confirmed bindings stay literal");
  const corrected = preferExistingBilingualKnowledgeDefaults(legacyDefaults, ["raw", "wiki", "inbox", ...Object.values(KNOWLEDGE_ROOT_NAMES)]);
  assert.equal(corrected.roles.raw.writePath, KNOWLEDGE_ROOT_NAMES.raw);
  assert.deepEqual(corrected.roles.raw.readPaths, ["raw", KNOWLEDGE_ROOT_NAMES.raw]);
  assert.equal(corrected.collectionTargets?.web, KNOWLEDGE_ROOT_NAMES.raw);
  assert.equal(corrected.collectionTargets?.wechat, "raw/articles", "a custom collection destination remains literal");
  assert.equal(corrected.configured, undefined);
  const custom = structuredClone(bindings); custom.roles.raw.readPaths = ["MySources"]; custom.roles.raw.writePath = "MySources";
  assert.equal(preferExistingBilingualKnowledgeDefaults(custom, [KNOWLEDGE_ROOT_NAMES.raw]).roles.raw.writePath, "MySources");
  for (const consent of [{ autoOrganizePaths: ["raw"] }, { allowedSubdirectories: ["approved"], allowedSubdirectoryRoots: ["raw"] }]) {
    const organized = structuredClone(bindings); Object.assign(organized.roles.raw, consent);
    assert.equal(preferExistingBilingualKnowledgeDefaults(organized, [KNOWLEDGE_ROOT_NAMES.raw]).roles.raw.writePath, "raw", "root-specific organization consent is a custom setup");
  }
  const subfolders = structuredClone(bindings); subfolders.allowAgentSubfolders = true;
  assert.equal(preferExistingBilingualKnowledgeDefaults(subfolders, [KNOWLEDGE_ROOT_NAMES.wiki]).roles.wiki.writePath, "wiki");
  assert.equal(knowledgeMayCreateCategoryDirectory(corrected, "raw/new-child"), true);
  assert.equal(knowledgeMayCreateCategoryDirectory(corrected, `${KNOWLEDGE_ROOT_NAMES.raw}/new-child`), true);
  assert.equal(knowledgeMayOrganizeMove(corrected, "raw/a.md", "raw/nested/a.md"), true);
  const disabledOrganization = structuredClone(corrected); disabledOrganization.organization = { enabled: false, scope: "all", paths: [] };
  assert.equal(knowledgeMayCreateCategoryDirectory(disabledOrganization, "raw/new-child"), false);
  assert.equal(knowledgeMayOrganizeMove(disabledOrganization, "raw/a.md", "raw/nested/a.md"), false);
  for (const directory of [KNOWLEDGE_ROOT_NAMES.raw, `${KNOWLEDGE_ROOT_NAMES.raw}/Inbox`]) {
    const collision = structuredClone(bindings);
    collision.roles.inbox = { enabled: true, readPaths: [directory], writePath: directory, allowedSubdirectories: [], autoOrganizePaths: [directory] };
    // The exact canonical target can be owned by another purpose or contain a nested custom purpose.
    const result = preferExistingBilingualKnowledgeDefaults(collision, [KNOWLEDGE_ROOT_NAMES.raw]);
    assert.equal(result.roles.raw.writePath, "raw");
    assert.equal(classifyKnowledgePath(result, `${directory}/inbox.md`), "inbox");
  }
  for (const file of ["raw/index.md", "raw/data.base.md", "raw/a.assets/excerpt.md", "raw/.hidden.md", "raw/.assets/excerpt.md", "raw/report.pdf", "raw/image.png", "raw/text.txt"]) assert.equal(isKnowledgeMaintenanceSourcePath(file), false, file);
  assertSourceSummaryParity();
  const write = async (relative: string, body = "# 合成资料\n可以正式维护的Markdown内容。\n") => { await fs.mkdir(path.dirname(path.join(vault, relative)), { recursive: true }); await fs.writeFile(path.join(vault, relative), body); };
  for (let i = 0; i < 23; i++) await write(`raw/articles/来源${String(i).padStart(2, "0")}.md`);
  await write(`${KNOWLEDGE_ROOT_NAMES.raw}/中文新增.md`);
  await write("raw/index.md"); await write("raw/article.assets/caption.md"); await write("raw/article.assets/image.png"); await write("raw/report.pdf"); await write("raw/attachment.docx");
  for (const role of ["wiki", "inbox"] as const) await fs.mkdir(path.join(vault, KNOWLEDGE_ROOT_NAMES[role]), { recursive: true });
  await write(`${KNOWLEDGE_ROOT_NAMES.inbox}/独立条目.md`);
  const unbind = registerKnowledgeFolderBindings(vault, () => corrected);
  const privateRoot = path.join(vault, ".obsidian/plugins/fixture/private/knowledge");
  registerKnowledgePrivateRoot(vault, privateRoot);
  const completed = "raw/articles/来源00.md", bytes = await fs.readFile(path.join(vault, completed));
  await writeRawDigestRegistry(vault, { schemaVersion: 1, updatedAt: new Date().toISOString(), entries: { [completed]: { rawPath: completed, fingerprint: rawDigestFingerprint(completed, bytes), size: bytes.length, mtime: 1, digestedAt: 1, runId: "completed-fixture", reportPath: "", evidencePaths: [], confidence: "verified" } } });
  await write(completed, patchMaintenanceSourceFrontmatter(bytes.toString("utf8"), { status: "已提炼", summary: "合成已完成来源", targetPaths: [] }));
  const settings = structuredClone(DEFAULT_SETTINGS); settings.knowledgeBase.folderBindings = corrected;
  try {
    const read = async () => {
      const app = diskApp(vault);
      // Supply the actual Vault folder tree alongside the disk fixture's flat file index.
      for (const file of app.vault.getFiles()) {
        let entry = file;
        for (let relative = path.posix.dirname(file.path); relative !== "."; relative = path.posix.dirname(relative)) {
          const folder = app.vault.getAbstractFileByPath(relative);
          assert(folder instanceof TFolder);
          if (!folder.children.includes(entry)) folder.children.push(entry);
          entry = folder;
        }
      }
      const plugin = { settings, app, getVaultPath: () => vault, getKnowledgeSurfaceService: () => ({ getMaintenanceRecords: () => readPrivateMaintenanceRecords(privateRoot) }) };
      const service = Object.assign(Object.create(WorkbenchDataService.prototype), { plugin, sourceSummaries: new Map(), sourceReads: new Map() });
      const issues: string[] = [];
      const workbench = await service.readPendingRaw(issues);
      assert.deepEqual(issues, []);
      const formal = await privateMaintenanceSourceScope(vault, { limit: Infinity, processedSources: settings.knowledgeBase.processedSources });
      const dashboard = await buildKnowledgeBaseDashboardSnapshot(vault, settings.knowledgeBase);
      assert.deepEqual(workbench.map((entry: { path: string }) => entry.path).sort(), [...formal.sourcePaths].sort());
      assert.equal(dashboard.raw.changedCount, formal.sourcePaths.length);
      return { plugin, formal, dashboard };
    };
    const before = await read(); assert.equal(before.formal.sourcePaths.length, 24);
    assert.equal(before.dashboard.raw.fileCount, 25);
    assert.deepEqual(splitKnowledgeMaintenanceSources(before.formal.sourcePaths).map(batch => batch.length), [20, 4]);
    await write("raw/articles/旧目录新采集.md");
    const after = await read(); assert.equal(after.formal.sourcePaths.length, 25); assert.ok(after.formal.sourcePaths.includes("raw/articles/旧目录新采集.md"));
    const service = Object.assign(Object.create(EchoInkKnowledgeSurfaceService.prototype), { plugin: after.plugin });
    const source = { version: 1, signalId: 7, moduleId: "knowledge-base", businessKey: "workbench:knowledge-base:raw:fixture", objects: after.formal.sourcePaths, capturedAt: 1, prompt: "整理这些" };
    const batches = await service.prepareWorkbenchMaintenance(source, "都按你推荐的去做");
    assert.deepEqual(batches.map((batch: any) => batch.maintenanceScope.sourcePaths.length), [20, 5]);
    assert.ok(batches.every((batch: any) => batch.text.startsWith("/maintain ") && batch.maintenanceScope.folderBindingsRevision === corrected.revision));
    assert.ok(batches.some((batch: any) => batch.maintenanceScope.sourcePaths.some((relative: string) => relative.includes("inbox") || relative.includes("收件箱"))), "Inbox joins the same maintenance pipeline");
    await assert.rejects(service.prepareWorkbenchMaintenance({ ...source, signalId: 6 }), /不属于资料维护/u);
    const state = new FilePhase3MaintenanceStateStore({ storageRootPath: privateRoot, vaultId: "source-fixture" });
    await state.saveRecord({ schemaVersion: 1, recordId: `maintenance-${"f".repeat(32)}`, runId: "failed-current-version", at: 2, date: "2026-10-21", summary: "Current version failed", result: createKnowledgeMaintenanceResultEnvelope({ status: "failed" }),
      sources: [{ path: completed, fingerprint: rawDigestFingerprint(completed, bytes), status: "failed", evidencePaths: [] }] });
    const failed = await read(); assert.equal(failed.formal.sourcePaths.length, 25); assert.equal(failed.dashboard.raw.digestStatus.failed, 0);
    const compatibilityMatrix: { id: string; state: string; pending: boolean }[] = [];
    const transitionCases = [
      { id: "registry-current", registry: "current", expected: "digested" },
      { id: "registry-stale", registry: "old", expected: "digested" },
      { id: "private-current", privateStatus: "processed", privateVersion: "current", expected: "digested" },
      { id: "private-failed-over-registry", registry: "current", privateStatus: "failed", privateVersion: "current", expected: "failed" },
      { id: "private-stale-over-registry", registry: "current", privateStatus: "processed", privateVersion: "old", expected: "digested" },
      { id: "new-complete-over-stale", property: "已提炼", registry: "old", privateStatus: "failed", privateVersion: "old", expected: "digested" },
      { id: "new-pending-over-complete", property: "未提炼", registry: "current", privateStatus: "processed", privateVersion: "current", expected: "pending" },
      { id: "new-null", property: "null", registry: "current", expected: "digested" },
      { id: "new-empty-quoted", property: "''", registry: "current", expected: "digested" },
      { id: "new-empty", property: "", registry: "current", expected: "digested" },
      { id: "new-unparseable", property: "[invalid", registry: "current", expected: "digested" }
    ];
    for (const [index, item] of transitionCases.entries()) {
      const previous = await read(), relative = `raw/articles/transition-${item.id}.md`;
      const text = (item.property === undefined ? "" : `---\n提炼状态: ${item.property}\n---\n`) + `# ${item.id}\n完整合成正文，过渡兼容不改文件。\n`;
      await write(relative, text); const fingerprint = rawDigestFingerprint(relative, Buffer.from(text));
      if (item.privateStatus) await state.saveRecord({ schemaVersion: 1, recordId: `maintenance-${(index + 1).toString(16).padStart(32, "0")}`, runId: item.id, at: 100 + index, date: "2026-10-22", summary: "Synthetic transition receipt", result: createKnowledgeMaintenanceResultEnvelope({ status: item.privateStatus === "processed" ? "noop" : "failed" }), sources: [{ path: relative, fingerprint: item.privateVersion === "current" ? fingerprint : "sha256:1:" + "b".repeat(64), status: item.privateStatus as "processed" | "failed", evidencePaths: [] }] });
      if (item.registry) {
        const registry = await readRawDigestRegistry(vault, true);
        registry.entries[relative] = { rawPath: relative, fingerprint: item.registry === "current" ? fingerprint : "sha256:1:" + "c".repeat(64), size: Buffer.byteLength(text), mtime: 1, digestedAt: 1, runId: "older-registry", reportPath: "", evidencePaths: [], confidence: "verified" };
        await writeRawDigestRegistry(vault, registry);
      }
      const current = await read(), pending = item.expected !== "digested";
      assert.equal(current.formal.sourcePaths.includes(relative), pending, item.id);
      assert.equal(current.dashboard.raw.digestStatus[item.expected as keyof typeof current.dashboard.raw.digestStatus], previous.dashboard.raw.digestStatus[item.expected as keyof typeof previous.dashboard.raw.digestStatus] + 1, item.id);
      assert.equal(await fs.readFile(path.join(vault, relative), "utf8"), text, "legacy compatibility is read-only; never add state markers to make tests pass");
      compatibilityMatrix.push({ id: item.id, state: item.expected, pending });
    }
    const twenty = before.formal.sourcePaths.slice(0, 20);
    for (const relative of twenty) await write(relative, "a".repeat(25_000));
    const volumeBatches = await service.prepareWorkbenchMaintenance(
      { version: 1, signalId: 7, moduleId: "knowledge-base", businessKey: "raw-fixture", objects: twenty, capturedAt: Date.now(), prompt: "" });
    assert.deepEqual(volumeBatches.map(batch => batch.maintenanceScope.sourcePaths.length), [8, 8, 4]);
    await write(twenty[0], "大".repeat(100_000));
    const oversized = await service.prepareWorkbenchMaintenance(
      { version: 1, signalId: 7, moduleId: "knowledge-base", businessKey: "raw-fixture", objects: twenty, capturedAt: Date.now(), prompt: "" });
    assert.deepEqual(oversized[0].maintenanceScope.sourcePaths, [twenty[0]]);
    const report = { compatibilityMatrix, eligible: after.formal.sourcePaths, count: after.dashboard.raw.changedCount, batches: batches.map((batch: any) => batch.maintenanceScope), bindingsBefore: bindings, bindingsAfter: corrected, filesMoved: 0 };
    await fs.writeFile(path.join(root, "maintenance-sources.json"), JSON.stringify(report, null, 2));
    console.log("Workbench maintenance sources: PASS (configured defaults, custom preservation, legacy new source, dashboard equality, <=20 batches, Raw+Inbox scheme A)");
  } finally { unbind(); }
}

function assertSourceSummaryParity(): void {
  const relative = "inbox/parity.md";
  for (const markdown of [
    "# 正文\r\n第二行\r\n",
    "---\n提炼状态: 已提炼\n---\n# 正文\n",
    "---\n提炼状态: 未提炼\n---\n# 正文\n",
    "---\n提炼状态: 提炼失败\n---\n# 正文\n",
    "---\n提炼状态: 待校准\n---\n# 正文\n",
    "---\n提炼状态: 待重新提炼\n---\n# 正文\n",
    "---\n提炼状态: [坏格式\n---\n# 正文\n",
    "---\n已处理: true\n---\n# 正文\n",
    '---\n"已处理": processed\n---\n# 正文\n',
    `---\n提炼状态: ${"x".repeat(40_000)}\n---\n# 正文\n`
  ]) {
    const fingerprints = rawDigestFingerprints(relative, Buffer.from(markdown));
    const summary = summarizeMaintenanceSource(markdown, fingerprints);
    assert(JSON.stringify(summary).length < 512, "a long or unknown YAML value is not retained");
    const registry = { rawPath: relative, fingerprint: "old", size: 1, mtime: 1, digestedAt: 1, runId: "old", reportPath: "", evidencePaths: [], confidence: "verified" } as const;
    const evidence: MaintenanceSourceLegacyEvidence[] = [
      {}, { registry: { ...registry, evidencePaths: [] } }, { previous: { fingerprint: fingerprints[0] } },
      { maintenance: { status: "failed", fingerprint: "old" } },
      { maintenance: { status: "processed", fingerprint: "old" } },
      { maintenance: { status: "processed", fingerprint: "old", readOnly: true } },
      ...fingerprints.filter((fingerprint): fingerprint is string => typeof fingerprint === "string").map(fingerprint => ({
        maintenance: { status: "processed" as const, fingerprint, readOnly: true as const }
      }))
    ];
    for (const input of evidence) {
      assert.deepEqual(resolveMaintenanceSourceState(summary, input), resolveMaintenanceSourceState(markdown, input), "summary and original resolve to the same state and reason");
      const inbox = {
        maintenance: new Map(input.maintenance ? [[relative, { ...input.maintenance, path: relative, evidencePaths: [] }]] : []),
        registry: input.registry ? { [relative]: input.registry } : {}
      };
      assert.equal(isInboxSourcePending(relative, summary, inbox), isInboxSourcePending(relative, markdown, inbox));
    }
  }
}
