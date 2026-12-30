import { parseModelJson } from "../core/model-json";
import { checkOptimizationProvider, optimizationErrorCode, type ReportOptimizationFailure } from "./personal-memory-optimization";
import { appendGeneratedWikiUsage, buildWikiOptimizationPlan, canOptimizeWiki, WIKI_OPTIMIZATION_PROMPT } from "../knowledge-base/maintenance-memory-optimization";
import { requireModuleOwner } from "../agents/registry";
import { getDesktopCrypto } from "../platform/desktop-crypto";
import { getDesktopFsPromises } from "../platform/desktop-filesystem";
import { getDesktopPath } from "../platform/desktop-paths";

import { Notice, TFolder } from "obsidian";
import type CodexForObsidianPlugin from "../main";
import type { KnowledgeFolderBindings } from "../knowledge-base/folder-bindings";
import { emptyKnowledgeFolderBindings } from "../knowledge-base/folder-bindings";
import { knowledgePrivateRoot, knowledgeRootRole } from "../knowledge-base/root-paths";
import { isKnowledgeMaintenanceSourcePath, rawDigestFingerprints, readRawDigestRegistry } from "../knowledge-base/raw-digest";
import { latestMaintenanceSourceStates, type KnowledgeMaintenanceRecord } from "../knowledge-base/maintenance-record";
import { createKnowledgeMaintenanceResultEnvelope } from "../knowledge-base/knowledge-maintenance-result";
import { memoryOptimizationText, cancelledUpgradeSummary, newMaintenanceProgress, projectMaintenanceActivity } from "../knowledge-base/maintenance-activity";
import { buildMaintenanceUpgradePlan, isGeneratedRawIndexWarning, legacyRawIndexIssueTarget, previewMaintenanceUpgradePlan } from "../knowledge-base/maintenance-upgrade-plan";
import {
  patchKnowledgeProperties,
  patchMaintenanceUpgradeSourceFrontmatter,
  readMaintenanceFrontmatterProperty,
} from "../knowledge-base/maintenance-source-frontmatter";
import { appendMaintenancePageType } from "../knowledge-base/maintenance-page-metadata";
import { holdMaintenancePages, releaseMaintenancePages, serializeMaintenancePage, maintenancePageIsHeld } from "../knowledge-base/maintenance-page-lock";
import type {
  KnowledgeRepairItem,
  KnowledgeCheckupActionRow,
  KnowledgeRepairFollowup,
  MaintenanceUpgradeClassification,
  MaintenanceUpgradeFile,
  MaintenanceUpgradeIssue,
  MaintenanceUpgradePlan,
  MaintenanceUpgradePreview,
  MaintenanceUpgradeRootAddition,
  MaintenanceUpgradeSnapshot,
  MaintenanceUpgradeWrite,
  OptimizationFailure,
  KnowledgeRepairExtras,
} from "../knowledge-base/maintenance-upgrade-contract";
import { FilePhase3MaintenanceStateStore, readPrivateMaintenanceRecords } from "./pi-knowledge-maintenance-production";
import { pluginDataDir } from "./plugin-data-paths";
import { VaultDomainService } from "../harness/pi-native/vault-domain-service";
import { ObsidianVaultDomainAdapter } from "./obsidian-vault-domain-adapter";
import { confirmAndConsumeApprovalTicket, createOperationIdentity, type ApprovalOperationContract } from "../harness/pi-native/tool-authorization";
import { classifyKnowledgeUpgradePage, KnowledgeUpgradeClassificationError } from "./pi-production-runtime-composition";
import { isUnknownArray } from "../utils/unknown-array";
import { knowledgeMayOrganizeMove } from "../knowledge-base/folder-organization";
import { userFacingErrorText } from "../core/error-copy";

const { createHash, randomUUID } = getDesktopCrypto();

const fs = getDesktopFsPromises();
const path = getDesktopPath();

const version = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
const localDateKey = (now: number) => {
  const date = new Date(now);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const upgradeTitle = (purpose: MaintenanceUpgradePlan["purpose"]) => purpose === "optimize-memory" ? "优化记忆" : purpose === "checkup" ? "体检修复" : "升级旧知识";
const countEmpty = () => ({ sourceCount: 0, sourceStatusCount: 0, sourceLinkCount: 0, backlinkCount: 0, wikiCount: 0 });
export interface KnowledgeUpgradeHost {
  vaultRoot: string;
  bindings(): KnowledgeFolderBindings | null | undefined;
  records(): Promise<KnowledgeMaintenanceRecord[]>;
  save(record: KnowledgeMaintenanceRecord): Promise<void>;
  createTask(purpose?: MaintenanceUpgradePlan["purpose"]): Promise<string>;
  taskStatus(taskId: string, status: "running" | "interrupted" | "completed", cancelledUpgrade?: KnowledgeMaintenanceRecord): Promise<void>;
  registerRoots(roots: readonly MaintenanceUpgradeRootAddition[], expectedRevision: number): Promise<number>;
  canOptimize?(): boolean;
  generateUsage?(item: MaintenanceUpgradePlan["wikiItems"][number], signal: AbortSignal): Promise<unknown>;
  /** Integration supplies the personal-memory half, including its own per-record checkpoints. */
  initializeLocalData?(): Promise<unknown>;
  canOptimizePersonalMemory?(): boolean;
  personalMemoryOptimization?: {
    pending(): number;
    run(recordId: string, signal: AbortSignal, report?: ReportOptimizationFailure): Promise<void>;
  };
  classify(item: MaintenanceUpgradePlan["wikiItems"][number], record: KnowledgeMaintenanceRecord, signal: AbortSignal): Promise<MaintenanceUpgradeClassification>;
  write(write: MaintenanceUpgradeWrite, record: KnowledgeMaintenanceRecord, signal: AbortSignal, retry: boolean): Promise<{ done: boolean; revision?: string; reason?: string; code?: string }>;
  /** A crash can leave a completed file without its domain receipt. This hook must only read back. */
  recoverApplied?(write: MaintenanceUpgradeWrite, record: KnowledgeMaintenanceRecord, signal: AbortSignal): Promise<void>;
  changed(record: KnowledgeMaintenanceRecord): void;
  notice(message: string): void;
  historyRoots?(): Promise<readonly MaintenanceUpgradeRootAddition[]>;
  repairMove?(from: string, to: string): Promise<void>;
  repairDecision?(domains: [string, string]): Promise<void>;
  repairsCompleted?(plan: MaintenanceUpgradePlan): Promise<void>;
}

/** One upgrade task in the existing maintenance record. Scan and preview never write notes. */
export class KnowledgeUpgradeService {
  readonly ready: Promise<void>;
  private plan: MaintenanceUpgradePlan | null = null;
  private localReady = false;
  private pendingWiki?: { count: number; revision: number; signature: string };
  private starting = false;
  private optimizationFlight: Promise<MaintenanceUpgradeSnapshot> | null = null;
  private record: KnowledgeMaintenanceRecord | null = null;
  private error = "";
  private scanFlight: Promise<void> | null = null;
  private runFlight: Promise<void> | null = null;
  private abandonFlight: Promise<MaintenanceUpgradeSnapshot> | null = null;
  private hiddenLegacyIssues = new Set<MaintenanceUpgradeIssue>();
  private controller: AbortController | null = null;
  constructor(private readonly host: KnowledgeUpgradeHost) {
    this.ready = this.scan();
  }
  ownsTask(taskId: string): boolean { return this.record?.originConversationId === taskId; }
  currentPreviewId(): string | undefined { return this.record?.upgrade?.plan.id ?? this.plan?.id; }
  get running(): boolean { return this.runFlight !== null; }
  private rememberPendingWiki(plan: MaintenanceUpgradePlan): void {
    this.pendingWiki = { count: plan.wikiItems.length, revision: plan.bindingRevision,
      signature: version(JSON.stringify(plan.wikiItems.map(item => [item.path, item.missingUsage]))) };
  }
  private get personalOptimization() {
    return this.localReady && this.host.canOptimizePersonalMemory?.() !== false ? this.host.personalMemoryOptimization : undefined;
  }
  get memoryOptimizationTodo(): { wiki: number; memory: number; signature: string } | null {
    if (this.host.canOptimize?.() === false || this.running || this.record?.upgrade && this.record.upgrade.phase !== "completed") return null;
    const pending = this.pendingWiki?.revision === this.host.bindings()?.revision ? this.pendingWiki : undefined;
    const wiki = pending?.count ?? 0, memory = this.personalOptimization?.pending() ?? 0;
    return wiki || memory ? { wiki, memory, signature: `${pending?.signature ?? ""}:${memory}` } : null;
  }
  optimizeMemory(): Promise<MaintenanceUpgradeSnapshot> {
    if (this.optimizationFlight) return this.optimizationFlight;
    const flight = this.beginOptimization().finally(() => { this.optimizationFlight = null; });
    this.optimizationFlight = flight;
    return flight;
  }
  private async beginOptimization(): Promise<MaintenanceUpgradeSnapshot> {
    await this.ready;
    if (this.abandonFlight) await this.abandonFlight;
    if (this.scanFlight) await this.scanFlight;
    if (this.record?.upgrade && this.record.upgrade.phase !== "completed") {
      if (this.record.upgrade.plan.purpose === "optimize-memory") return this.resumeUpgrade();
      throw new Error("请先继续或结束当前升级或修复任务。");
    }
    if (this.host.canOptimize?.() === false) throw new Error("当前工作区只读，未优化记忆。");
    const bindings = this.host.bindings() ?? emptyKnowledgeFolderBindings();
    const { files } = await this.discover(true);
    const plan = buildWikiOptimizationPlan(files, bindings, `optimize-memory-${randomUUID()}`, await this.host.records());
    this.rememberPendingWiki(plan);
    const memory = this.personalOptimization?.pending() ?? 0;
    if (memory) plan.counts.memoryCount = memory;
    if (!plan.wikiItems.length && !memory) {
      this.host.notice(plan.issues.length ? "未找到可以安全补充的页面，请检查文件头。" : "没有需要优化的记忆。");
      return { status: "completed", purpose: plan.purpose, counts: plan.counts, preview: previewMaintenanceUpgradePlan(plan) };
    }
    if (this.running || this.record?.upgrade && this.record.upgrade.phase !== "completed")
      throw new Error("请先继续或结束当前升级或修复任务。");
    this.error = "";
    return this.beginUpgrade(plan);
  }
  async getUpgradeSnapshot(): Promise<MaintenanceUpgradeSnapshot> {
    await this.ready;
    const record = this.record,
      upgrade = record?.upgrade;
    if (upgrade) {
      const completed = upgradeCounts(record);
      return {
        purpose: upgrade.plan.purpose,
        checkupResults: upgrade.plan.checkupActions?.map(action => {
          const operations = action.operationIds ?? [];
          const failed = [...action.affectedPaths, ...operations].find(path => upgrade.skipped[path]);
          const failure = action.failure ?? (failed ? upgrade.skipped[failed] : undefined);
          return { ...action,
            status: failure ? "failed" : !action.followup && (action.affectedPaths.length > 0 || operations.length > 0) &&
              operations.every(id => upgrade.repairOperations?.[id]?.done) &&
              action.affectedPaths.every(path => upgrade.writes[path]?.done || upgrade.preserved?.includes(path))
              ? "success" : "pending",
            ...(failure ? { message: failure } : {}),
          };
        }),
        status:
          upgrade.phase === "completed" ? "completed"
            : record.progress?.status === "interrupted" ? "interrupted"
              : this.running ? "running" : "interrupted",
        counts: upgrade.plan.counts,
        preview: this.preview(upgrade.plan),
        recordId: record.recordId,
        taskId: record.originConversationId,
        completed,
        ...(record.progress?.failures[0] ? { message: record.progress.failures[0].message } : {}),
      };
    }
    return {
      purpose: this.plan?.purpose,
      status: this.error ? "failed" : this.plan ? "ready" : "scanning",
      counts: this.plan?.counts ?? countEmpty(),
      ...(this.plan ? { preview: this.preview(this.plan) } : {}),
      ...(this.error ? { message: this.error } : {}),
    };
  }
  async previewUpgrade(paths?: readonly string[]): Promise<MaintenanceUpgradePreview> {
    await this.ready;
    if (this.optimizationFlight) await this.optimizationFlight;
    if (this.abandonFlight) await this.abandonFlight;
    if (!this.record || this.record.upgrade?.phase === "completed") {
      this.record = null;
      await this.scan();
    }
    if (paths) {
      if (this.record?.upgrade && this.record.upgrade.phase !== "completed")
        throw new Error("请先继续当前升级/修复任务。");
      if (this.plan) {
        const selected = new Set(paths);
        this.plan = {
          ...this.plan,
          id: `upgrade-preview-${randomUUID()}`,
          sourceItems: [],
          wikiItems: this.plan.wikiItems.filter((item) => selected.has(item.path)),
          rootAdditions: [],
          issues: this.plan.issues.filter((issue) => !issue.path || selected.has(issue.path)),
          counts: {
            ...countEmpty(),
            wikiCount: this.plan.wikiItems.filter((item) => selected.has(item.path)).length,
          },
        };
      }
    }
    const plan = this.record?.upgrade?.plan ?? this.plan;
    if (!plan || this.error) throw new Error(this.error || "旧资料暂时无法读取，请重试。");
    return this.preview(plan);
  }
  async prepareRepairs(
    items: KnowledgeRepairItem[],
    followups: KnowledgeRepairFollowup[] = [],
    checkupActions: KnowledgeCheckupActionRow[] = [],
    repairExtras: KnowledgeRepairExtras = {},
  ): Promise<MaintenanceUpgradePreview> {
    await this.ready;
    if (this.abandonFlight) await this.abandonFlight;
    if (this.optimizationFlight || this.running || (this.record?.upgrade && this.record.upgrade.phase !== "completed"))
      throw new Error("请先继续或结束当前知识库升级/修复任务。");
    this.record = null;
    this.error = "";
    this.plan = {
      version: 1,
      purpose: "checkup",
      id: `repair-preview-${randomUUID()}`,
      createdAt: Date.now(),
      bindingRevision: this.host.bindings()?.revision ?? 0,
      sourceItems: [],
      wikiItems: [],
      rootAdditions: [],
      issues: [],
      counts: { ...countEmpty(), wikiCount: items.length },
      checkupActions: structuredClone(checkupActions),
      repairExtras: structuredClone(repairExtras),
      noteRepairs: structuredClone(items),
      followups: structuredClone(followups),
    };
    return this.preview(this.plan);
  }
  async confirmUpgrade(previewId: string): Promise<MaintenanceUpgradeSnapshot> {
    await this.ready;
    if (this.abandonFlight) await this.abandonFlight;
    if (this.optimizationFlight) throw new Error("正在启动优化记忆，请稍后再试。");
    if (this.running) return this.getUpgradeSnapshot();
    if (this.record?.upgrade?.phase !== "completed" && this.record?.upgrade)
      return this.resumeUpgrade();
    const plan = this.plan;
    if (!plan || plan.id !== previewId) throw new Error("这份预览已变化，请重新查看后确认。");
    return this.beginUpgrade(plan);
  }
  private async beginUpgrade(plan: MaintenanceUpgradePlan): Promise<MaintenanceUpgradeSnapshot> {
    if (this.starting) throw new Error("正在启动知识库任务，请稍后再试。");
    this.starting = true;
    try { return await this.createUpgrade(plan); }
    finally { this.starting = false; }
  }
  private async createUpgrade(plan: MaintenanceUpgradePlan): Promise<MaintenanceUpgradeSnapshot> {
    if ((this.host.bindings()?.revision ?? 0) !== plan.bindingRevision)
      throw new Error("知识库目录已变化，请重新查看升级预览。");
    if (plan.purpose !== "optimize-memory") for (const item of [...plan.sourceItems, ...plan.wikiItems, ...(plan.noteRepairs ?? [])])
      if (version(await this.read(item.path)) !== item.revision)
        throw new Error("预览中的资料有了新修改，请重新查看后确认。");
    for (const item of plan.purpose === "optimize-memory" ? plan.wikiItems : plan.noteRepairs ?? [])
      if (maintenancePageIsHeld(this.host.vaultRoot, item.path))
        throw new Error("涉及的笔记有未完成维护，请先继续或结束它。");
    const taskId = await this.host.createTask(plan.purpose),
      now = Date.now();
    this.record = {
      schemaVersion: 1,
      recordId: `maintenance-${randomUUID().replaceAll("-", "")}`,
      runId: `knowledge-upgrade-${randomUUID()}`,
      originConversationId: taskId,
      at: now,
      date: localDateKey(now),
      summary: upgradeTitle(plan.purpose),
      sources: [],
      result: createKnowledgeMaintenanceResultEnvelope({
        status: "partial",
        issues: [{ code: "upgrade_incomplete", message: "旧知识升级尚未完成。" }],
      }),
      progress: newMaintenanceProgress(now),
      upgrade: {
        version: 1,
        plan: structuredClone(plan),
        phase: "classify",
        classifications: {},
        writes: {},
        skipped: {},
        rootsRegistered: false,
      },
    };
    holdMaintenancePages(
      this.record.recordId,
      this.host.vaultRoot,
      [...plan.wikiItems, ...(plan.noteRepairs ?? [])].map((item) => item.path)
        .concat(plan.repairExtras?.moves?.map(move => move.to) ?? []),
    );
    await this.persist();
    this.start(false);
    return this.getUpgradeSnapshot();
  }
  async stopUpgrade(): Promise<void> {
    this.controller?.abort();
    await this.runFlight;
  }
  async resumeUpgrade(): Promise<MaintenanceUpgradeSnapshot> {
    await this.ready;
    if (this.abandonFlight) return this.abandonFlight;
    if (!this.record?.upgrade) throw new Error("没有需要继续的升级任务。");
    if (this.record.upgrade.phase === "completed" || this.running) return this.getUpgradeSnapshot();
    this.start(true); return this.getUpgradeSnapshot();
  }
  abandonUpgrade(): Promise<MaintenanceUpgradeSnapshot> {
    if (this.abandonFlight) return this.abandonFlight;
    const flight = this.finishAbandonedUpgrade().finally(() => { this.abandonFlight = null; });
    this.abandonFlight = flight;
    return flight;
  }
  private async finishAbandonedUpgrade(): Promise<MaintenanceUpgradeSnapshot> {
    await this.ready;
    const active = this.record;
    if (!active?.upgrade || active.upgrade.plan.purpose === "checkup" || active.upgrade.phase === "completed")
      return this.getUpgradeSnapshot();
    await this.stopUpgrade();
    // A writer might have finished successfully just before it received the stop.
    if (this.record?.upgrade?.phase === "completed") return this.getUpgradeSnapshot();
    const record = structuredClone(active);
    const at = Date.now();
    record.upgrade!.phase = "completed";
    record.cancelled = true;
    const progress = record.progress ??= newMaintenanceProgress(at);
    progress.status = "partial";
    progress.completedAt = progress.updatedAt = at;
    record.result = createKnowledgeMaintenanceResultEnvelope({
      status: "partial", issues: [{ code: "upgrade_cancelled", message: "用户已结束升级。" }],
    });
    await this.host.save(record);
    this.record = record;
    releaseMaintenancePages(record.recordId);
    try {
      if (record.originConversationId) await this.host.taskStatus(record.originConversationId, "completed", record);
    } finally {
      this.record = null;
      this.plan = null;
      await this.scan();
      this.host.changed(record);
    }
    return this.getUpgradeSnapshot();
  }
  async dispose(): Promise<void> { await this.stopUpgrade(); await this.abandonFlight; }
  private async scan(): Promise<void> {
    if (this.scanFlight) return this.scanFlight;
    const flight = (async () => {
      try {
        this.error = "";
        this.hiddenLegacyIssues.clear();
        // The synchronous memory count is backed by the local manifest, populated during initialization.
        if (this.host.personalMemoryOptimization && !this.localReady) {
          await this.host.initializeLocalData?.();
          this.localReady = true;
        }
        const records = await this.host.records();
        for (const record of records) if (record.upgrade && record.upgrade.phase !== "completed") {
          holdMaintenancePages(record.recordId, this.host.vaultRoot,
            [...record.upgrade.plan.wikiItems, ...record.upgrade.plan.noteRepairs ?? []].map(item => item.path)
              .concat(record.upgrade.plan.repairExtras?.moves?.map(move => move.to) ?? []));
        }
        const unfinished = [...records].filter(record => record.upgrade && record.upgrade.phase !== "completed").sort((a,b) => b.at-a.at)[0];
        if (unfinished) {
          this.record = structuredClone(unfinished);
          await this.hideLegacyNavigationIssues(this.record.upgrade!.plan);
          const progress = this.record.progress ??= newMaintenanceProgress(Date.now());
          // A persisted running state has no live worker after a restart. Do not
          // count time spent offline or project a phantom running task.
          progress.status = "interrupted";
          delete progress.completedAt;
          if (!progress.failures.length) progress.failures = [{ key: "upgrade", message: "上次任务已中断，已补全的内容已保留。请点击“继续”接着处理。", at: Date.now() }];
          this.host.changed(this.record); return;
        }
        const { files, additions } = await this.discover();
        const bindings = this.host.bindings() ?? emptyKnowledgeFolderBindings();
        const optimization = buildWikiOptimizationPlan(files, bindings, "scan", records);
        this.rememberPendingWiki(optimization);
        const registry = await readRawDigestRegistry(this.host.vaultRoot, true), latest = latestMaintenanceSourceStates(records);
        const evidence = Object.fromEntries(files.filter(file => file.role !== "wiki").map(file => [file.path, { registry: registry.entries[file.path], maintenance: latest.get(file.path), fingerprint: () => file.fingerprint ?? "" }]));
        this.plan = buildMaintenanceUpgradePlan({ files, evidence, rootAdditions: additions, rawRoots: this.rawRoots(additions), bindingRevision: this.host.bindings()?.revision ?? 0, id: `upgrade-preview-${randomUUID()}` });
        // An invalid existing value never creates an automatic task. Keep it visible for manual review.
        const listed = new Set(this.plan.issues.filter(issue => issue.kind === "unavailable").map(issue => issue.path));
        this.plan.issues.push(...optimization.issues.filter(issue => !listed.has(issue.path)));
      } catch { this.error = "旧资料检查未能完成，原有文件未改动。请重试。"; }
    })();
    this.scanFlight = flight;
    try { await flight; } finally { this.scanFlight = null; }
  }
  private async discover(wikiOnly = false): Promise<{ files: MaintenanceUpgradeFile[]; additions: MaintenanceUpgradeRootAddition[] }> {
    const bindings = this.host.bindings() ?? emptyKnowledgeFolderBindings(), roots = new Map<string, MaintenanceUpgradeRootAddition>();
    if (wikiOnly) {
      const wiki = bindings.roles.wiki;
      if (wiki.enabled && wiki.writePath && wiki.readPaths.includes(wiki.writePath))
        roots.set("wiki", { role: "wiki", path: wiki.writePath });
    } else {
      for (const role of ["raw", "inbox", "wiki", "outputs"] as const) for (const item of bindings.roles[role].readPaths) roots.set(`${role}\0${item}`, { role, path: item });
      for (const name of await fs.readdir(this.host.vaultRoot)) {
        const role = knowledgeRootRole(name);
        if (role && ["raw", "inbox", "wiki", "outputs"].includes(role)) roots.set(`${role}\0${name}`, { role: role as MaintenanceUpgradeRootAddition["role"], path: name });
      }
      for (const root of await this.host.historyRoots?.() ?? []) roots.set(`${root.role}\0${root.path}`, root);
    }
    const additions: MaintenanceUpgradeRootAddition[] = [], files = new Map<string, MaintenanceUpgradeFile>();
    const walk = async (relative: string, role: "raw" | "inbox" | "wiki") => {
      for (const entry of await fs.readdir(this.absolute(relative), { withFileTypes: true })) {
        if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
        const target = `${relative}/${entry.name}`;
        if (entry.isDirectory()) await walk(target, role);
        else if (entry.isFile() && /\.(?:md|markdown)$/iu.test(entry.name) && (role === "wiki" || isKnowledgeMaintenanceSourcePath(target))) {
          if (wikiOnly && !canOptimizeWiki(this.host.bindings(), target)) continue;
          const bytes = await fs.readFile(this.absolute(target));
          const content = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
          const fingerprints = role === "wiki" ? undefined : rawDigestFingerprints(target, bytes);
          files.set(target, { path: target, role, content, revision: version(content), ...(fingerprints ? { fingerprint: fingerprints[0], originalFingerprint: fingerprints[1] } : {}) });
        }
      }
    };
    for (const root of roots.values()) {
      const stat = await this.safeStat(root.path);
      if (!stat) continue;
      if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("旧目录不是可读取的普通目录。");
      if (!bindings.roles[root.role].readPaths.includes(root.path)) additions.push(root);
      if (root.role !== "outputs") await walk(root.path, root.role);
    }
    return { files: [...files.values()], additions };
  }
  private absolute(relative: string): string {
    if (!relative || relative.startsWith("/") || relative.includes("\\") || relative.split("/").some(part => !part || part === "." || part === "..")) throw new Error("旧资料位置无法安全读取。");
    return path.join(this.host.vaultRoot, relative);
  }
  private async read(relative: string): Promise<string> {
    if (!(await this.safeStat(relative))?.isFile()) throw new Error("旧资料文件暂时无法读取。");
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await fs.readFile(this.absolute(relative)));
  }
  private async safeStat(relative: string) {
    this.absolute(relative);
    let current = this.host.vaultRoot, result: Awaited<ReturnType<typeof fs.lstat>> | null = null;
    for (const segment of relative.split("/")) {
      current = path.join(current, segment);
      result = await fs.lstat(current).catch(error => { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; });
      if (!result) return null;
      if (result.isSymbolicLink()) throw new Error("旧资料位置包含链接，保留原文件。");
    }
    return result;
  }
  private rawRoots(additions: readonly MaintenanceUpgradeRootAddition[]): string[] {
    return ["raw", ...(this.host.bindings()?.roles.raw.readPaths ?? []), ...additions.filter(root => root.role === "raw").map(root => root.path)];
  }
  private async hideLegacyNavigationIssues(plan: MaintenanceUpgradePlan): Promise<void> {
    const rawRoots = this.rawRoots(plan.rootAdditions);
    const files = new Map<string, string | undefined>();
    for (const issue of plan.issues) {
      const target = legacyRawIndexIssueTarget(issue);
      if (!target || !issue.path) continue;
      if (!files.has(issue.path)) files.set(issue.path, await this.read(issue.path).catch(() => undefined));
      const content = files.get(issue.path);
      if (content && isGeneratedRawIndexWarning(content, target, rawRoots)) this.hiddenLegacyIssues.add(issue);
    }
  }
  private preview(plan: MaintenanceUpgradePlan): MaintenanceUpgradePreview {
    const preview = previewMaintenanceUpgradePlan({ ...plan, issues: plan.issues.filter(issue => !this.hiddenLegacyIssues.has(issue)) });
    preview.followups = plan.followups;
    preview.checkupActions = plan.checkupActions;
    if (plan.purpose === "checkup") preview.automatic = (plan.noteRepairs ?? []).map(item => ({
      path: item.path, title: item.title, properties: item.descriptions,
    }));
    for (const [file, message] of Object.entries(this.record?.upgrade?.skipped ?? {})) {
      const title = [...plan.sourceItems, ...plan.wikiItems, ...plan.noteRepairs ?? []].find(item => item.path === file)?.title;
      preview.issues.push({ path: file, title, message, kind: "review", executionFailure: true });
    }
    return preview;
  }
  private canOptimizePage(file: string): boolean {
    return this.host.canOptimize?.() !== false && canOptimizeWiki(this.host.bindings(), file);
  }
  private start(retry: boolean): void {
    if (this.runFlight) return;
    this.controller = new AbortController();
    const flight = this.run(this.controller.signal, retry);
    this.runFlight = flight;
    void flight.finally(() => { if (this.runFlight === flight) { this.runFlight = null; this.controller = null; if (this.record) this.host.changed(this.record); } }).catch(() => undefined);
  }
  private async run(signal: AbortSignal, retry: boolean): Promise<void> {
    const record = this.record!, state = record.upgrade!, progress = record.progress!;
    const optimizing = state.plan.purpose === "optimize-memory";
    if (retry) delete state.optimizationFailures;
    const report: ReportOptimizationFailure = (stage, code) => {
      const failures = state.optimizationFailures ??= [];
      const group = failures.find(entry => entry.stage === stage && entry.code === code);
      if (group) group.count++;
      else failures.push({ stage, code, count: 1 });
    };
    let tick = Date.now();
    const stage = async (value: typeof progress.stage, currentPath?: string) => {
      const now = Date.now(); progress.elapsedMs[progress.stage] = (progress.elapsedMs[progress.stage] ?? 0) + now - tick; tick = now;
      progress.stage = value; progress.currentPath = currentPath; progress.status = "running"; progress.failures = []; await this.persist();
    };
    try {
      if (retry && state.plan.repairExtras?.stopOnFailure) {
        for (const write of Object.values(state.writes).filter(write => write.done)) {
          const move = state.plan.repairExtras.moves?.find(move => move.from === write.path);
          const moved = move && (state.repairOperations?.[move.id]?.done ||
            await this.readOptional(move.from) === null && await this.readOptional(move.to) !== null);
          const currentPath = moved ? move.to : write.path;
          if (version(await this.read(currentPath)) !== version(write.content))
            throw new Error(`「${currentPath}」在中断期间被修改，已停下，原文保留。`);
        }
      }
      await this.host.taskStatus(record.originConversationId!, "running"); await stage("scan");
      if (!optimizing) state.confirmedBindingRevision = await this.host.registerRoots(state.plan.rootAdditions, state.confirmedBindingRevision ?? state.plan.bindingRevision);
      state.rootsRegistered = true; await this.persist();
      state.preserved ??= [];
      const refreshSkipped = retry && state.plan.purpose !== "checkup" ? state.skipped : {};
      if (retry) state.skipped = {};
      const fail = (file: string, message: string) => { state.skipped[file] = message; };
      const preserve = (file: string) => {
        if (!state.preserved!.includes(file)) state.preserved!.push(file);
        delete state.skipped[file];
        delete state.classificationFailures?.[file];
      };
      const changed = (file: string) => {
        preserve(file);
        state.plan.issues.push({ path: file, kind: "review", message: "这页在优化期间有了新修改，已保留现状。" });
      };
      for (const item of state.plan.wikiItems) {
        if (signal.aborted) throw new Error("stopped");
        if (state.writes[item.path]?.done || state.preserved.includes(item.path)) continue;
        if (retry && state.plan.purpose !== "checkup" && state.writes[item.path]) continue;
        await stage("decompose", item.path);
        if (optimizing) {
          let step: OptimizationFailure["stage"] = "wiki_read";
          const denied = () => {
            report(step, "permission_changed");
            fail(item.path, "该页面的整理权限已变化，未发送或写入。");
          };
          try {
            if (!this.host.generateUsage) {
              report("wiki_generate", "provider_not_configured");
              fail(item.path, "当前无法生成使用场景。");
            } else if (!this.canOptimizePage(item.path)) denied();
            else {
              const current = await this.read(item.path);
              // Permission may have changed during the read. Check again before sending.
              if (version(current) !== item.revision) changed(item.path);
              else if (!this.canOptimizePage(item.path)) denied();
              else {
                signal.throwIfAborted();
                step = "wiki_generate";
                const answer = await this.host.generateUsage(item, signal);
                const content = appendGeneratedWikiUsage(item, answer);
                if (content === item.content) {
                  preserve(item.path);
                  (state.insufficientWiki ??= []).push(item.path);
                } else {
                  // This immutable draft is also the generation checkpoint, before any write.
                  state.writes[item.path] = { operationId: `${record.recordId}:${version(item.path).slice(0, 16)}`,
                    path: item.path, role: "wiki", expectedVersion: item.revision, content };
                }
              }
            }
          } catch (error) {
            if (signal.aborted) throw new Error("stopped");
            const code = optimizationErrorCode(error, step === "wiki_read" ? "read_failed" : "invalid_output");
            report(step, code);
            checkOptimizationProvider(code);
            fail(item.path, "未能生成有效的使用场景，原文件已保留。请点击“继续”重试。");
          }
          await this.persist();
          continue;
        }
        try {
          const current = await this.read(item.path);
          const type = readMaintenanceFrontmatterProperty(current, "类型");
          if (refreshSkipped[item.path]) {
            if (item.confirmType && (type.value !== item.confirmType || readMaintenanceFrontmatterProperty(current, "类型待确认").value !== true)) {
              preserve(item.path); await this.persist(); continue;
            }
            item.content = current;
            item.revision = version(current);
            if (!item.confirmType) delete state.classifications[item.path];
          }
          if (type.present && !item.confirmType) { preserve(item.path); await this.persist(); continue; }
          if (version(current) !== item.revision) { fail(item.path, "这页有了新修改，保留现状，未补类型。"); await this.persist(); continue; }
          if (item.confirmType) state.classifications[item.path] = { type: item.confirmType, uncertain: false };
          else if (!state.classifications[item.path]) state.classifications[item.path] = await this.host.classify(item, record, signal);
          delete state.classificationFailures?.[item.path];
        } catch (error) {
          if (signal.aborted) throw new Error("stopped");
          const controlled = error instanceof KnowledgeUpgradeClassificationError;
          (state.classificationFailures ??= {})[item.path] = controlled ? { reason: error.reason, stopReason: error.stopReason } : { reason: "provider-or-settings" };
          fail(item.path, controlled ? error.message : "该页面的类型未能判断，原文件已保留。请点击“继续”重试。");
        }
        await this.persist();
      }
      state.phase = "write"; await stage("plan");
      for (const item of [...state.plan.sourceItems, ...state.plan.wikiItems, ...state.plan.noteRepairs ?? []]) {
        if (signal.aborted) throw new Error("stopped");
        if (state.plan.repairExtras?.stopOnFailure && Object.keys(state.skipped).length)
          throw new Error("部分步骤未写入，已停下，后续步骤保留。");
        if (state.writes[item.path]?.done || state.preserved.includes(item.path) || state.skipped[item.path]) continue;
        await stage("write", item.path);
        try {
          let write = state.writes[item.path];
          if (optimizing && !write) throw new Error("使用场景尚未生成。");
          if (!write) {
            const current = await this.read(item.path);
            const source = state.plan.sourceItems.find(source => source.path === item.path);
            const repair = state.plan.noteRepairs?.find(repair => repair.path === item.path);
            if (source && refreshSkipped[item.path]) {
              source.content = current;
              source.revision = version(current);
            }
            const content = repair
              ? repair.after
              : source
                ? patchMaintenanceUpgradeSourceFrontmatter(current, {
                    status: source.addStatus,
                    targetPaths: source.addTargetPaths,
                  })
                : "confirmType" in item && item.confirmType
                  ? patchKnowledgeProperties(current, { 类型待确认: false })
                  : appendMaintenancePageType(current, state.classifications[item.path]);
            if (content === current) { preserve(item.path); await this.persist(); continue; }
            if (version(current) !== item.revision) { fail(item.path, "这页在升级期间有了新修改，保留现状，请核对后继续。"); await this.persist(); continue; }
            write = state.writes[item.path] = { operationId: `${record.recordId}:${version(item.path).slice(0, 16)}`, path: item.path, role: source ? "source" : "wiki", expectedVersion: item.revision, content };
            await this.persist();
          }
          const outcome = await serializeMaintenancePage(this.host.vaultRoot, item.path, async () => {
            if (!optimizing) return this.host.write(write, record, signal, retry);
            signal.throwIfAborted();
            if (!this.canOptimizePage(item.path)) return { done: false, code: "permission_changed", reason: "整理权限已变化，未写入。" };
            const current = await this.read(item.path);
            if (current === write.content) {
              await this.host.recoverApplied?.(write, record, signal);
              return { done: true, revision: version(current) };
            }
            if (version(current) !== item.revision) return null;
            if (!this.canOptimizePage(item.path)) return { done: false, code: "permission_changed", reason: "整理权限已变化，未写入。" };
            const result = await this.host.write(write, record, signal, retry);
            if (!this.canOptimizePage(item.path)) return { done: false, code: "permission_changed", reason: "整理权限已变化，待核对写入结果。" };
            const actual = await this.read(item.path);
            if (actual === write.content) return { done: true, revision: version(actual) };
            return version(actual) !== item.revision ? null : { done: false, reason: result.reason, code: result.code };
          });
          if (!outcome) { changed(item.path); await this.persist(); continue; }
          if (outcome.done) { write.done = true; write.readbackRevision = outcome.revision; delete state.skipped[item.path]; }
          else if (optimizing) {
            report("wiki_write", optimizationErrorCode(outcome, "write_failed"));
            fail(item.path, outcome.reason || "使用场景尚未写入，请点击“继续”重试。");
          }
          else {
            // A new user property may settle the action, but it never authorizes
            // replaying an old draft over a changed file.
            const current = await this.read(item.path);
            const source = state.plan.sourceItems.find(source => source.path === item.path);
            const repair = state.plan.noteRepairs?.find(repair => repair.path === item.path);
            const missing = repair
              ? repair.after
              : source
                ? patchMaintenanceUpgradeSourceFrontmatter(current, {
                    status: source.addStatus,
                    targetPaths: source.addTargetPaths,
                  })
                : "confirmType" in item && item.confirmType
                  ? patchKnowledgeProperties(current, { 类型待确认: false })
                  : appendMaintenancePageType(current, state.classifications[item.path]);
            if (missing === current && current !== write.content) preserve(item.path);
            else fail(item.path, outcome.reason || "该页面尚未核对，已保留现状。请点击“继续”重试。");
          }
        } catch (error) {
          if (signal.aborted) throw new Error("stopped");
          if (optimizing) report("wiki_write", optimizationErrorCode(error, "write_failed"));
          fail(item.path, "该页面的属性尚未补全，原文件已保留。请点击“继续”重试。");
        }
        await this.persist();
      }
      if (signal.aborted) throw new Error("stopped");
      if (!Object.keys(state.skipped).length) {
        state.repairOperations ??= {};
        for (const move of state.plan.repairExtras?.moves ?? []) {
          if (signal.aborted) throw new Error("stopped");
          if (state.repairOperations[move.id]?.done) continue;
          await stage("write", move.from);
          try {
            const target = await this.readOptional(move.to);
            if (target === null) {
              if (version(await this.read(move.from)) !== move.revision) throw new Error("归档前笔记有新修改，原文保留。");
              if (!this.host.repairMove) throw new Error("归档操作不可用。");
              await serializeMaintenancePage(this.host.vaultRoot, move.from, () => this.host.repairMove!(move.from, move.to));
            } else if (await this.readOptional(move.from) !== null) throw new Error("归档目标已存在，原文件保留。");
            if (version(await this.read(move.to)) !== move.revision) throw new Error("归档后的文件内容与预期不一致，修复已停止。请核对该文件后点击“继续”。");
            if (target !== null) await this.host.repairMove?.(move.from, move.to);
            state.repairOperations[move.id] = { done: true };
            await this.persist();
          } catch (error) {
            fail(move.id, userFacingErrorText(error, "文件未能归档，原文件已保留。请点击“继续”重试。"));
            throw error;
          }
        }
        for (const decision of state.plan.repairExtras?.decisions ?? []) {
          if (signal.aborted) throw new Error("stopped");
          if (state.repairOperations[decision.id]?.done) continue;
          try {
            if (!this.host.repairDecision) throw new Error("领域决定暂时无法保存。请点击“继续”重试。");
            await this.host.repairDecision(decision.domains);
            state.repairOperations[decision.id] = { done: true };
            await this.persist();
          } catch (error) {
            fail(decision.id, userFacingErrorText(error, "领域决定未能保存。请点击“继续”重试。"));
            throw error;
          }
        }
      }
      if (optimizing && state.plan.counts.memoryCount) {
        const personal = this.personalOptimization;
        if (!personal) throw new Error("个人记忆权限已变化，请检查后继续。");
        try {
          await personal.run(record.recordId, signal, report);
          signal.throwIfAborted();
          if (!this.personalOptimization) throw new Error("个人记忆权限已变化，请检查后继续。");
        } finally {
          // A restarted job resumes from the manifest, not from an in-memory per-run counter.
          if (this.personalOptimization) state.memoryCompleted = Math.max(0, state.plan.counts.memoryCount - personal.pending());
        }
      }
      await stage("finalize");
      if (Object.keys(state.skipped).length) {
        progress.status = "interrupted"; delete progress.completedAt;
        progress.failures = [{ key: "upgrade", message: "部分资料尚未补全，已补全的内容已保留。请查看清单后点击“继续”重试。", at: Date.now() }];
        record.result = createKnowledgeMaintenanceResultEnvelope({ status: "partial", issues: [{ code: "upgrade_incomplete", message: "旧知识升级尚未完成。" }] });
        await this.persist(); await this.host.taskStatus(record.originConversationId!, "interrupted"); return;
      }
      if (state.plan.purpose === "checkup") await this.host.repairsCompleted?.(state.plan);
      if (optimizing) this.pendingWiki = undefined;
      state.phase = "completed"; progress.status = "completed"; progress.completedAt = Date.now();
      record.result = createKnowledgeMaintenanceResultEnvelope({ status: "noop" });
      await this.persist(); releaseMaintenancePages(record.recordId); await this.host.taskStatus(record.originConversationId!, "completed");
      if (!progress.notified.includes("upgrade-completed")) {
        progress.notified.push("upgrade-completed"); await this.persist();
        const done = upgradeCounts(record);
        this.host.notice(optimizing ? `${memoryOptimizationText(done.wiki, done.memory, true)}。${state.plan.issues.length ? `另有 ${state.plan.issues.length} 页保留原样，请查看清单。` : ""}` : state.plan.purpose === "checkup" ? "体检修复已结束。" : `已补好 ${done.sources} 篇资料状态、${done.links} 条链接，为 ${done.wiki} 页 Wiki 补好类型。`);
      }
    } catch (error) {
      const stopped = signal.aborted || (error instanceof Error && error.message === "stopped");
      progress.status = "interrupted"; delete progress.completedAt; progress.failures = [{ key: "upgrade", message: stopped ? "任务已停止，已完成的步骤已保留。请点击“继续”接着处理。" : error instanceof Error ? error.message : "任务尚未完成，已完成的步骤已保留。请点击“继续”接着处理。", at: Date.now() }];
      await this.persist(); await this.host.taskStatus(record.originConversationId!, "interrupted");
    } finally { progress.elapsedMs[progress.stage] = (progress.elapsedMs[progress.stage] ?? 0) + Date.now() - tick; await this.persist(); }
  }
  private async readOptional(relative: string): Promise<string | null> {
    return await this.safeStat(relative) === null ? null : this.read(relative);
  }
  private async persist(): Promise<void> { if (this.record) { this.record.progress!.updatedAt = Date.now(); await this.host.save(structuredClone(this.record)); this.host.changed(this.record); } }
}

export function upgradeCounts(record: KnowledgeMaintenanceRecord) {
  const state = record.upgrade!, done = Object.values(state.writes).filter(write => write.done), sources = done.filter(write => write.role === "source");
  return { ...(state.memoryCompleted ? { memory: state.memoryCompleted } : {}), sources: sources.filter(write => state.plan.sourceItems.find(item => item.path === write.path)?.addStatus !== undefined).length, links: sources.reduce((n, write) => n + (state.plan.sourceItems.find(item => item.path === write.path)?.addTargetPaths?.length ?? 0), 0), wiki: done.filter(write => write.role === "wiki").length };
}

export function createProductionKnowledgeUpgradeService(plugin: CodexForObsidianPlugin): KnowledgeUpgradeService {
  const root = plugin.getVaultPath(), privateRoot = knowledgePrivateRoot(root) ?? path.join(pluginDataDir(root, plugin.getPluginDataDirName()), "pi-agent-product-v1", "knowledge");
  let domain: VaultDomainService | undefined;
  const local = () => plugin.getKnowledgeUpgradeLocalData();
  async function performWrite(write: MaintenanceUpgradeWrite, record: KnowledgeMaintenanceRecord, signal: AbortSignal, retry: boolean, readbackOnly = false): ReturnType<KnowledgeUpgradeHost["write"]> {
    const checkOptimizationPermission = () => {
      if (record.upgrade?.plan.purpose === "optimize-memory" &&
        (plugin.settings.defaultPermission === "read-only" || plugin.settings.defaultMode !== "agent" ||
          !canOptimizeWiki(plugin.settings.knowledgeBase.folderBindings, write.path)))
        throw new Error("整理权限已变化，保留原文件。");
    };
    checkOptimizationPermission();
    if (record.upgrade?.plan.purpose === "checkup" && (plugin.settings.defaultPermission === "read-only" || plugin.settings.defaultMode !== "agent"))
      throw new Error("当前工作区只读，请允许写入后再修复。");
    const data = await local(), vaultId = data.deviceScope.vaultIdDigest, task = await data.catalog.get(record.originConversationId!);
    if (!task) throw new Error("升级任务会话暂时无法读取。");
    domain ??= new VaultDomainService(new ObsidianVaultDomainAdapter(plugin.app, vaultId, root));
    const contract: ApprovalOperationContract = { productRunId: record.runId, toolCallId: `${write.operationId}:attempt-${write.attempt ?? 0}`, conversationId: task.conversationId, piSessionId: task.piSessionId,
      userId: `local-${data.deviceScope.deviceIdDigest}`, deviceId: data.deviceScope.deviceIdDigest, vaultId, toolId: "note_update", toolVersion: "1", policyVersion: "echoink-knowledge-upgrade-v1",
      normalizedArguments: { relativePath: write.path, expectedVersion: write.expectedVersion, contentSha256: version(write.content) }, resolvedTarget: { relativePath: write.path },
      targetVersion: { beforeVersion: write.expectedVersion, expectedAfterSha256: version(write.content) }, preview: { upgradePreviewId: record.upgrade!.plan.id, relativePath: write.path } };
    const identity = createOperationIdentity(contract), inspection = await data.receipts.inspectRecovery(identity);
    if (readbackOnly && inspection.state !== "readback_required") return { done: true, revision: version(write.content) };
    if (inspection.state === "receipt_present") {
      if (inspection.receipt.status === "completed" && inspection.receipt.readback.readbackVerified) return { done: true, revision: version(write.content) };
      if (retry && (inspection.receipt.status === "failed" || inspection.receipt.status === "cancelled")) {
        const current = await domain.readback({ vaultId, relativePath: write.path });
        if (current.snapshot?.version === write.expectedVersion) {
          write.attempt = (write.attempt ?? 0) + 1;
          await new FilePhase3MaintenanceStateStore({ storageRootPath: privateRoot, vaultRootPath: root, vaultId }).saveUpgradeRecord(record);
          return performWrite(write, record, signal, false);
        }
      }
      return { done: false, reason: "这页的写入还没核对好，保留现状，请核对后继续。" };
    }
    if (inspection.state === "readback_required") {
      const receipt = await data.receipts.recoverMissingReceipt(identity, async () => {
        const readback = await domain!.readback({ vaultId, relativePath: write.path }), verified = readback.snapshot?.version === version(write.content);
        return { status: verified ? "completed" : "uncertain", safeSummary: "旧知识升级恢复核对", readback: { checkedAt: Date.now(), readbackVerified: verified, observedTargetVersion: readback.snapshot?.version ?? null, safeSummary: "只读核对，不重复写入" } };
      });
      return { done: receipt.status === "completed", revision: version(write.content), reason: "这页有了新修改，保留现状，请核对。" };
    }
    if (inspection.state === "not_found") {
      const authorization = await confirmAndConsumeApprovalTicket({ approvals: data.approvals, contract, signal,
        confirm: async () => record.upgrade!.plan.id === service.currentPreviewId() && !signal.aborted });
      await data.receipts.beginAuthorizedOperation(authorization);
    }
    const result = await domain.noteUpdate({ vaultId, operationIdentity: identity, relativePath: write.path, expectedVersion: write.expectedVersion, content: write.content, signal,
      beforeSideEffect: async () => { checkOptimizationPermission(); await data.receipts.markEffectStarted(identity); } });
    if (result.sideEffectStarted) await data.receipts.markEffectCompleted(identity);
    await data.receipts.persistReceipt({ operationIdentity: identity, status: result.status, safeSummary: "旧知识属性补写", readback: { checkedAt: Date.now(), readbackVerified: result.readbackVerified,
      observedTargetVersion: result.readback.source.snapshot?.version ?? null, safeSummary: result.status === "completed" ? "已写入并核对" : "未完成，保留现状" } });
    return { done: result.status === "completed" && result.readbackVerified, revision: version(write.content),
      code: result.error?.code ?? result.readback.source.error?.code, reason: "这页在写入前有了新修改，保留现状。" };
  }
  const service = new KnowledgeUpgradeService({
    vaultRoot: root, bindings: () => plugin.settings.knowledgeBase.folderBindings,
    records: () => readPrivateMaintenanceRecords(privateRoot),
    historyRoots: () => readUpgradeHistoryRoots(pluginDataDir(root, plugin.getPluginDataDirName())),
    save: async record => { const data = await local(); await new FilePhase3MaintenanceStateStore({ storageRootPath: privateRoot, vaultRootPath: root, vaultId: data.deviceScope.vaultIdDigest }).saveUpgradeRecord(record); },
    createTask: async purpose => { const id = `knowledge-upgrade-${randomUUID()}`; await plugin.createPiConversation({ conversationId: id, title: upgradeTitle(purpose), titleSource: "fallback", cwd: root, defaultMemoryMode: "no_memory", agentId: requireModuleOwner(plugin.settings.agentRegistry, "knowledge-base").id, taskStatus: "running", taskStartedAt: Date.now() }); return id; },
    taskStatus: async (id, status, cancelled) => {
      if (cancelled) {
        const activity = projectMaintenanceActivity(cancelled)!;
        await plugin.setPiConversationTaskMetadata(id, {
          taskStatus: "completed", taskCompletedAt: activity.completedAt, taskInterruptedAt: undefined, pendingResponse: undefined,
          resultSummary: cancelledUpgradeSummary(activity, plugin.settings.settingsLanguage === "en"),
        });
        plugin.getCodexView?.()?.refreshAgentTasks();
        return;
      }
      const snapshot = await service.getUpgradeSnapshot();
      const count = snapshot.completed?.wiki ?? 0;
      const completed = snapshot.checkupResults?.filter(item => item.status === "success").length ?? 0;
      const summary = count ? `已更新 ${count} 篇知识笔记` : completed
        ? `已完成 ${completed} 项体检修复` : snapshot.preview?.followups?.length
          ? `${snapshot.preview.followups.length} 项待继续` : "请查看体检修复结果";
      await plugin.setPiConversationTaskMetadata(id, {
        taskStatus: status,
        ...(status === "completed" ? { taskCompletedAt: Date.now() } : {}),
        ...(status === "interrupted" ? { taskInterruptedAt: Date.now() } : {}),
        ...(status === "completed" && snapshot.purpose === "checkup" ? { resultSummary: summary } : {}),
        ...(status === "completed" && snapshot.purpose === "optimize-memory"
          ? { resultSummary: memoryOptimizationText(count, snapshot.completed?.memory, true, plugin.settings.settingsLanguage === "en") } : {}),
        pendingResponse: undefined,
      });
      plugin.getCodexView?.()?.refreshAgentTasks();
    },
    registerRoots: async (roots, revision) => {
      const previous = plugin.settings.knowledgeBase.folderBindings ?? emptyKnowledgeFolderBindings();
      const missing = roots.filter(entry => !previous.roles[entry.role].enabled || !previous.roles[entry.role].readPaths.includes(entry.path));
      // Settings may have been saved just before the maintenance checkpoint
      // failed. Existing additions are already committed and must not duplicate.
      if (!missing.length) return previous.revision;
      if (previous.revision !== revision) throw new Error("知识库目录已变化。");
      const next = structuredClone(previous);
      for (const entry of missing) { next.roles[entry.role].readPaths = [...new Set([...next.roles[entry.role].readPaths, entry.path])]; next.roles[entry.role].enabled = true; }
      next.revision++; plugin.settings.knowledgeBase.folderBindings = next;
      try { await plugin.saveSettings(true); } catch (error) { plugin.settings.knowledgeBase.folderBindings = previous; throw error; }
      return next.revision;
    },
    personalMemoryOptimization: plugin.personalMemoryOptimization,
    initializeLocalData: local,
    canOptimizePersonalMemory: () => plugin.settings.mcpServer?.memory !== false && plugin.settings.memory?.useLongTermMemory !== false
      && plugin.settings.defaultPermission !== "read-only" && plugin.settings.defaultMode === "agent",
    canOptimize: () => plugin.settings.defaultPermission !== "read-only" && plugin.settings.defaultMode === "agent",
    generateUsage: async (item, signal) => parseModelJson(await plugin.generateLifestyleText(
      WIKI_OPTIMIZATION_PROMPT, JSON.stringify({ title: item.title, missing: item.missingUsage, content: item.content.slice(0, 6000) }), 800, signal)),
    classify: async (item, record, signal) => classifyKnowledgeUpgradePage(plugin, await local(), { conversationId: record.originConversationId!, runId: record.runId, path: item.path, content: item.content, signal }),
    repairMove: async (from, to) => {
      if (plugin.settings.defaultPermission === "read-only" || plugin.settings.defaultMode !== "agent")
        throw new Error("当前工作区只读，请允许写入后再修复。");
      const bindings = plugin.settings.knowledgeBase.folderBindings;
      if (!bindings || !knowledgeMayOrganizeMove(bindings, from, to)) throw new Error("知识成果目录管理权限已变化。");
      const surface = plugin.getKnowledgeSurfaceService()!;
      if (!plugin.app.vault.getFileByPath(from)) {
        await surface.syncKnowledgeSystemMove(from, to);
        return;
      }
      const directory = to.slice(0, to.lastIndexOf("/"));
      if (!plugin.app.vault.getAbstractFileByPath(directory)) await plugin.app.vault.createFolder(directory);
      else if (!(plugin.app.vault.getAbstractFileByPath(directory) instanceof TFolder)) throw new Error("归档位置不是文件夹。");
      await surface.moveKnowledgeSystemNote(from, to);
    },
    repairDecision: async domains => {
      if (plugin.settings.defaultPermission === "read-only" || plugin.settings.defaultMode !== "agent")
        throw new Error("当前工作区只读，请允许写入后再修复。");
      const previous = plugin.settings.knowledgeBase.separateDomainPairs ?? [];
      const key = [...domains].sort().join("\0");
      if (previous.some(pair => [...pair].sort().join("\0") === key)) return;
      plugin.settings.knowledgeBase.separateDomainPairs = [...previous, domains];
      try { await plugin.saveSettings(true); }
      catch (error) { plugin.settings.knowledgeBase.separateDomainPairs = previous; throw error; }
    },
    repairsCompleted: async plan => {
      if (!plan.repairExtras?.moves?.length) return;
      const index = await plugin.getKnowledgeLinkingIndex();
      index.invalidate();
      index.bodySearch?.invalidate();
    },
    write: performWrite,
    recoverApplied: async (write, record, signal) => {
      const result = await performWrite(write, record, signal, false, true);
      if (!result.done) throw new Error("写入结果尚未核对。");
    },
    changed: record => { plugin.getKnowledgeSurfaceService()?.activity.update(record); plugin.refreshKnowledgeBaseSurfaces(); },
    notice: message => new Notice(message)
  });
  void service.ready.then(() => { if (service.memoryOptimizationTodo) plugin.notifyHomeSurfacesChanged?.(); });
  return service;
}

/** Read the existing initialization directory history; never move or restore it. */
async function readUpgradeHistoryRoots(pluginRoot: string): Promise<MaintenanceUpgradeRootAddition[]> {
  const index = path.join(pluginRoot, "knowledge/initialization/original-directory-index.json");
  let value: unknown;
  try { value = JSON.parse(await fs.readFile(index, "utf8")); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
  const invalidHistory = () => new Error("暂时看不出旧文件夹的位置，原文件先保留，请重试。");
  const object = (input: unknown): Record<string, unknown> => {
    if (!input || typeof input !== "object") throw invalidHistory();
    return input as Record<string, unknown>;
  };
  const directories = (input: unknown): readonly string[] => {
    if (!isUnknownArray(input) || !input.every((entry): entry is string => typeof entry === "string")) throw invalidHistory();
    return input;
  };
  const history = object(value);
  if (history.version !== 1) throw invalidHistory();
  const roots = new Map<string, MaintenanceUpgradeRootAddition>();
  const add = (role: MaintenanceUpgradeRootAddition["role"], directory: string) => roots.set(`${role}\0${directory}`, { role, path: directory });
  for (const bindings of [history.bindings, history.appliedBindings]) if (bindings) {
    const roles = object(object(bindings).roles);
    for (const role of ["raw", "inbox", "wiki", "outputs"] as const) for (const directory of directories(object(roles[role]).readPaths)) add(role, directory);
  }
  for (const directory of [...directories(history.folders ?? []), ...directories(history.createdFolders ?? [])]) {
    const role = knowledgeRootRole(directory.split("/")[0]);
    if (role === "raw" || role === "inbox" || role === "wiki" || role === "outputs") add(role, directory.split("/")[0]);
  }
  const renames = history.folderRenames ?? [];
  if (!isUnknownArray(renames)) throw invalidHistory();
  for (const item of renames) {
    const renamed = object(item);
    if (typeof renamed.original !== "string" || typeof renamed.current !== "string") throw invalidHistory();
    const role = knowledgeRootRole(renamed.original.split("/")[0]);
    if (role === "raw" || role === "inbox" || role === "wiki" || role === "outputs") { add(role, renamed.original); add(role, renamed.current); }
  }
  return [...roots.values()];
}
