import { upcomingTodos } from "./life/activity";
import { isWorkbenchSignalDismissed, workbenchBodyFingerprint } from "./workbench-dismissals";
import { fileSummaryBatches } from "../knowledge-base/file-summary-batches";
import { KnowledgeSystemReminderReader } from "../knowledge-base/knowledge-system-reminders";
import { isInboxSourcePending, resolveMaintenanceSourceState, summarizeMaintenanceSource, type InboxMaintenanceEvidence, type MaintenanceSourceSummary } from "../knowledge-base/maintenance-source-state";
import { getDesktopFsPromises } from "../platform/desktop-filesystem";
import { getDesktopPath } from "../platform/desktop-paths";
import { subscribeVaultFileChanges } from "../platform/vault-events";

import { TFile, TFolder, type EventRef } from "obsidian";
import type CodexForObsidianPlugin from "../main";
import type { AgentModuleId } from "../agents/types";
import type { TaskEntry } from "../agents/task-presentation";
import { hasProPluginAccess } from "../membership/access";
import { classifyKnowledgePath, pathInKnowledgeDirectory, type KnowledgeFolderBindings } from "../knowledge-base/folder-bindings";
import { KnowledgeLinkHealthService, type KnowledgeLinkHealth } from "../knowledge-base/link-health";
import { isKnowledgeMaintenanceSourcePath, isMaintenanceSourceCandidate, rawDigestFingerprints, readRawDigestRegistry } from "../knowledge-base/raw-digest";

import { latestMaintenanceSourceStates } from "../knowledge-base/maintenance-record";
import type { DomainReceipt } from "../harness/pi-native/domain-receipt-store";
import type { KnowledgeActivitySource } from "../knowledge-base/maintenance-activity";
import { parseTodoMarkdown } from "./todo-markdown";
import { existingNativeJournalPath, nativeJournalPathForDate, readNativeJournalSettings, takePreparedNativeJournalTemplate } from "./native-journal";
import { journalContentLines, readWorkbenchJournalDay, recordWorkbenchJournalTemplate, type WorkbenchJournalDay } from "./workbench-journal";
import { calculateWorkbenchSignals, nextWorkbenchRefreshAt, type WorkbenchFacts, type WorkbenchSourceFile } from "./workbench-signals";
import { getWorkbenchRecordStore, localWorkbenchDate, validWorkbenchDate, workbenchFingerprint, workbenchWeekKey, type WorkbenchRecordStore, type WorkbenchRecords } from "./workbench-records";
import type { WorkbenchDataPort, WorkbenchSnapshot, WorkbenchTaskSource } from "./workbench-types";

const fsp = getDesktopFsPromises();
const path = getDesktopPath();

type WorkbenchHost = Pick<CodexForObsidianPlugin, "app" | "settings" | "manifest" | "accountService" | "lifestyle" | "pdfReading" | "getVaultPath" | "getPluginDataDirName" | "listPiConversations" | "readPiConversationCatalogEntry" | "getKnowledgeSurfaceService"> & {
  getConversationRunService?: CodexForObsidianPlugin["getConversationRunService"];
  getKnowledgeActivitySource?(): KnowledgeActivitySource | undefined;
  readWorkbenchTaskReceipts?(taskId: string): Promise<readonly DomainReceipt[]>;
};
const instances = new WeakMap<object, WorkbenchDataService>();
const visiblePath = (target: string): boolean => !target.split("/").some(part => part.startsWith("."));
const safeRelativePath = (value: unknown): value is string => typeof value === "string" && !!value && !value.startsWith("/") && !value.includes("\\") && !value.split("/").some(part => part === "." || part === ".." || !part);
const scopeKey = (roots: readonly string[]): string => workbenchFingerprint([...roots].sort().join("\n")).slice(0, 24);
const SOURCE_SUMMARY_LIMIT = 8_192;
interface SourceSummary {
  fingerprint: string;
  bodyFingerprint: string;
  maintenance?: MaintenanceSourceSummary;
}
type SourceStamp = TFile["stat"];
interface SourceRead extends SourceStamp {
  invalidated: boolean;
  result: Promise<SourceSummary>;
}
interface ScopedSource {
  path: string;
  file: TFile;
}
interface SourceInventory {
  hasRoots: boolean;
  inbox: ScopedSource[];
  maintenance: ScopedSource[];
}
interface BoundFolder {
  path: string;
  folder: TFolder;
}
interface InboxScope {
  bindings: KnowledgeFolderBindings;
  roots: readonly BoundFolder[];
  key: string;
}

export function getWorkbenchDataService(plugin: WorkbenchHost): WorkbenchDataService {
  let service = instances.get(plugin);
  if (!service) { service = new WorkbenchDataService(plugin); instances.set(plugin, service); }
  return service;
}

export class WorkbenchDataService implements WorkbenchDataPort {
  private readonly records: WorkbenchRecordStore;
  private readonly links: KnowledgeLinkHealthService;
  private readonly systemReminders: KnowledgeSystemReminderReader;
  private readonly ready: Promise<void>;
  private readonly listeners = new Set<() => void>();
  private readonly releases: Array<() => void> = [];
  private readonly subscribed = new WeakSet<object>();
  private readonly eventRefs: Array<{ offref(ref: EventRef): void; ref: EventRef }> = [];
  private initializationError: unknown;
  private eventError: string | undefined;
  private disposed = false;
  private observationQueue: Promise<unknown> = Promise.resolve();
  private readonly sourceSummaries = new Map<string, SourceStamp & { summary: SourceSummary }>();
  private readonly sourceReads = new Map<string, SourceRead>();
  constructor(private readonly plugin: WorkbenchHost) {
    this.records = getWorkbenchRecordStore(plugin.getVaultPath(), plugin.getPluginDataDirName());
    this.links = new KnowledgeLinkHealthService(plugin.app);
    this.systemReminders = new KnowledgeSystemReminderReader(plugin.app.vault);
    this.ready = this.initialize().catch(error => { this.initializationError = error; });
  }
  loadKnowledgeLinkHealth(bindings: KnowledgeFolderBindings): Promise<KnowledgeLinkHealth> { return this.links.load(bindings); }
  subscribe(listener: () => void): () => void { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  private changed = (): void => { if (!this.disposed) for (const listener of this.listeners) listener(); };
  private get bindings(): KnowledgeFolderBindings | null { return this.plugin.settings.knowledgeBase.folderBindings ?? null; }
  private boundFolders(bindings: KnowledgeFolderBindings | null, role: keyof KnowledgeFolderBindings["roles"], checked = new Map<string, TFolder | null>()): BoundFolder[] {
    const binding = bindings?.roles[role];
    if (!binding?.enabled) return [];
    const roots: BoundFolder[] = [];
    for (const path of binding.readPaths) {
      if (!checked.has(path)) {
        const entry = this.plugin.app.vault.getAbstractFileByPath(path);
        checked.set(path, entry instanceof TFolder ? entry : null);
      }
      const folder = checked.get(path);
      if (folder) roots.push({ path, folder });
    }
    return roots;
  }
  private inboxScope(bindings = this.bindings, roots = this.boundFolders(bindings, "inbox")): InboxScope | null {
    return bindings && roots.length ? { bindings, roots, key: folderScopeKey(roots) } : null;
  }
  private async fingerprint(file: TFile): Promise<string> {
    return (await this.readSourceSummary(file)).fingerprint;
  }
  private async readSourceSummary(file: TFile): Promise<SourceSummary> {
    const target = file.path;
    while (!this.disposed) {
      const { mtime, ctime, size } = file.stat;
      const stamp = { mtime, ctime, size };
      const cached = this.sourceSummaries.get(target);
      if (cached && sameSourceStamp(cached, stamp)) return cached.summary;
      this.sourceSummaries.delete(target);
      let pending = this.sourceReads.get(target);
      if (!pending || !sameSourceStamp(pending, stamp)) {
        this.invalidateSourceSummary(target);
        pending = { ...stamp, invalidated: false,
          result: Promise.resolve().then(() => this.plugin.app.vault.readBinary(file)).then(content => {
            const bytes = Buffer.from(content), markdown = bytes.toString("utf8");
            return {
              fingerprint: workbenchFingerprint(bytes),
              bodyFingerprint: workbenchBodyFingerprint(markdown, target),
              ...(isKnowledgeMaintenanceSourcePath(target) ? { maintenance: summarizeMaintenanceSource(markdown, rawDigestFingerprints(target, bytes)) } : {})
            };
          })
        };
        this.sourceReads.set(target, pending);
      }
      try {
        const summary = await pending.result;
        if (!pending.invalidated && !this.disposed && file.path === target && sameSourceStamp(file.stat, stamp)) {
          // Keep warm entries when even fixed-size summaries exceed the cap.
          if (this.sourceSummaries.size < SOURCE_SUMMARY_LIMIT) this.sourceSummaries.set(target, { ...stamp, summary });
          return summary;
        }
      } catch (error) {
        if (!pending.invalidated) throw error;
      } finally {
        if (this.sourceReads.get(target) === pending) this.sourceReads.delete(target);
      }
      if (this.disposed) break;
      const current = this.plugin.app.vault.getAbstractFileByPath(target);
      if (!(current instanceof TFile)) throw new Error("收件箱来源已移动或删除");
      file = current;
    }
    throw new Error("工作台已关闭");
  }
  private invalidateSourceSummary(target: string, subtree = false): void {
    this.sourceSummaries.delete(target);
    const pending = this.sourceReads.get(target);
    if (pending) {
      pending.invalidated = true;
      this.sourceReads.delete(target);
    }
    if (!subtree) return;
    const prefix = `${target}/`;
    for (const cached of this.sourceSummaries.keys()) if (cached.startsWith(prefix)) this.sourceSummaries.delete(cached);
    for (const path of this.sourceReads.keys()) if (path.startsWith(prefix)) this.invalidateSourceSummary(path);
  }
  private touchesInbox(path: string): boolean {
    const binding = this.bindings?.roles.inbox;
    return !!binding?.enabled && binding.readPaths.some(root => path === root || path.startsWith(`${root}/`) || root.startsWith(`${path}/`));
  }
  private async initialize(): Promise<void> {
    await this.records.snapshot();
    if (this.disposed) return;
    const vault = this.plugin.app.vault, cache = this.plugin.app.metadataCache;
    const enqueue = (work: () => Promise<void>) => {
      const run = async () => { if (!this.disposed) { await work(); this.eventError = undefined; this.changed(); } };
      this.observationQueue = this.observationQueue.then(run, run).catch(error => {
        this.eventError = `收件箱状态未能更新：${message(error)}`; this.changed();
      });
    };
    this.releases.push(subscribeVaultFileChanges(vault, event => {
      const { file, path, kind, isFile } = event;
      this.systemReminders.handleVaultChange(event);
      if (kind === "rename") this.invalidateSourceSummary(event.oldPath, !isFile);
      this.invalidateSourceSummary(path, !isFile);
      if (kind === "create") {
        const template = takePreparedNativeJournalTemplate(this.plugin.app, path);
        if (template !== undefined) enqueue(async () => {
          if (!(file instanceof TFile)) return;
          const actual = journalContentLines(await vault.read(file), true);
          for (const line of journalContentLines(template, true)) {
            const index = actual.indexOf(line);
            if (index < 0) return; // The created file did not preserve this exact template context.
            actual.splice(index, 1);
          }
          await recordWorkbenchJournalTemplate(this.plugin.app, file.path, template);
        });
      }
      const inside = this.touchesInbox(path);
      if (kind === "rename" && (inside || this.touchesInbox(event.oldPath))) {
        const observedAt = Date.now();
        enqueue(async () => {
          const scope = this.inboxScope();
          if (!scope) return;
          await this.observeInboxRename(scope, event.oldPath, path, !isFile);
          await this.observeInboxFile(scope, event.oldPath, "delete", observedAt, !isFile);
          await this.observeInboxFile(scope, path, "create", observedAt, !isFile);
        });
      } else if (kind !== "rename" && inside) {
        const observedAt = Date.now();
        enqueue(async () => {
          const scope = this.inboxScope();
          if (scope) await this.observeInboxFile(scope, path, kind, observedAt, !isFile);
        });
      } else this.changed();
    }));
    this.eventRefs.push({ offref: ref => cache.offref(ref), ref: cache.on("resolved", this.changed) });
    await this.observeInbox(Date.now());
    this.subscribeSources();
  }
  private subscribeSources(): void {
    if (this.disposed) return;
    const bind = (source: object | null | undefined, subscribe: () => () => void) => {
      if (!source || this.subscribed.has(source)) return;
      this.subscribed.add(source); this.releases.push(subscribe());
    };
    bind(this.plugin.accountService, () => this.plugin.accountService!.subscribe(this.changed));
    // Lifestyle can still be initializing when the desktop plugin constructs this service.
    bind(this.plugin.lifestyle?.store, () => this.plugin.lifestyle.store.subscribe(this.changed));
    bind(this.plugin.lifestyle?.finance, () => this.plugin.lifestyle.finance.subscribeEntries(this.changed));
    bind(this.plugin.pdfReading?.api, () => this.plugin.pdfReading!.api.subscribe(this.changed));
    const knowledge = this.plugin.getKnowledgeActivitySource?.();
    bind(knowledge, () => knowledge!.subscribe(this.changed));
  }
  private async observeInbox(now: number, scope = this.inboxScope(), candidates?: readonly ScopedSource[]): Promise<WorkbenchSourceFile[]> {
    if (!scope || !this.plugin.app.workspace.layoutReady) return [];
    const files: WorkbenchSourceFile[] = [];
    // A failed read cannot establish absence or a first-observation baseline.
    const entries = candidates ?? collectSources(scope.bindings, scope.roots, []).inbox;
    const read = async ({ file, path }: ScopedSource) => {
      if (file.path !== path) throw new Error("收件箱来源已移动或删除");
      const summary = await this.readSourceSummary(file);
      if (file.path !== path) throw new Error("收件箱来源已移动或删除");
      return { path, fingerprint: summary.fingerprint, bodyFingerprint: summary.bodyFingerprint };
    };
    for await (const batch of fileSummaryBatches(entries, read, () => !this.disposed)) files.push(...batch);
    if (this.disposed) return [];
    await this.records.update(draft => {
      const previous = draft.inbox[scope.key], initial = !previous;
      const state = previous ?? { observedAt: now, entries: {} };
      const oldPresence = new Set(Object.entries(state.entries).filter(([, item]) => item.present).map(([target]) => target));
      for (const entry of Object.values(state.entries)) entry.present = false;
      for (const file of files) {
        const old = state.entries[file.path];
        state.entries[file.path] = old && oldPresence.has(file.path)
          ? { ...old, present: true, fingerprint: file.fingerprint }
          : { fingerprint: file.fingerprint, present: true, ...(!initial ? { enteredAt: now } : {}),
            ...(old?.processed?.fingerprint === file.fingerprint ? { processed: old.processed } : {}) };
      }
      draft.inbox[scope.key] = state;
    });
    const saved = (await this.records.snapshot()).inbox[scope.key];
    return files.filter(file => saved.entries[file.path].enteredAt !== undefined && saved.entries[file.path].processed?.fingerprint !== file.fingerprint)
      .map(file => ({ ...file, enteredAt: saved.entries[file.path].enteredAt }));
  }

  private async readSourceEvidence(): Promise<InboxMaintenanceEvidence> {
    const recordsRead = this.plugin.getKnowledgeSurfaceService()?.getMaintenanceRecords() ?? Promise.resolve([]);
    const [registry, records] = await Promise.all([readRawDigestRegistry(this.plugin.getVaultPath(), true), recordsRead]);
    return { registry: registry.entries, maintenance: latestMaintenanceSourceStates(records), previous: this.plugin.settings.knowledgeBase.processedSources };
  }

  private async pendingInboxArrivals(now: number, readEvidence: () => Promise<InboxMaintenanceEvidence>, scope: InboxScope | null, candidates: readonly ScopedSource[]): Promise<WorkbenchSourceFile[]> {
    const arrivals = await this.observeInbox(now, scope, candidates);
    const guide = scope?.bindings.onboardingGuidePath;
    if (!arrivals.some(file => isMaintenanceSourceCandidate(file.path, guide))) return arrivals;
    if (!this.plugin.getKnowledgeSurfaceService()) throw new Error("收件箱读取失败");
    const evidence = await readEvidence();
    const pending: WorkbenchSourceFile[] = [];
    for (const file of arrivals) {
      if (!isMaintenanceSourceCandidate(file.path, guide)) {
        pending.push(file);
        continue;
      }
      const source = this.plugin.app.vault.getAbstractFileByPath(file.path);
      if (!(source instanceof TFile)) throw new Error("收件箱读取失败");
      const { maintenance } = await this.readSourceSummary(source);
      if (maintenance && isInboxSourcePending(file.path, maintenance, evidence)) pending.push(file);
    }
    return pending;
  }
  /** Native events touch only their file/subtree; full reconciliation runs on foreground load. */
  private async observeInboxFile(scope: InboxScope, target: string, kind: "create" | "modify" | "delete", observedAt: number, subtree: boolean): Promise<void> {
    if (!this.plugin.app.workspace.layoutReady || !this.touchesInbox(target)) return;
    if (!(await this.records.snapshot()).inbox[scope.key]) return;
    const vault = this.plugin.app.vault, file = kind === "delete" ? null : vault.getAbstractFileByPath(target);
    const affected = file instanceof TFile ? [file] : file instanceof TFolder ? folderFiles(file) : [];
    const incoming: WorkbenchSourceFile[] = [];
    for (const item of affected) if (isInboxPath(item.path, scope)) incoming.push({ path: item.path, fingerprint: await this.fingerprint(item) });
    await this.records.update(draft => {
      const state = draft.inbox[scope.key];
      if (!state) return;
      if (kind === "delete") {
        if (state.entries[target]) state.entries[target].present = false;
        if (subtree) for (const [relative, entry] of Object.entries(state.entries)) if (relative.startsWith(`${target}/`)) entry.present = false;
      }
      for (const item of incoming) {
        const previous = state.entries[item.path];
        state.entries[item.path] = { ...previous, fingerprint: item.fingerprint, present: true,
          ...(!previous?.present ? { enteredAt: observedAt } : {}) };
      }
    });
  }
  private async observeInboxRename(scope: InboxScope, oldPath: string, newPath: string, subtree: boolean): Promise<void> {
    const now = Date.now(), snapshot = await this.records.snapshot();
    const state = snapshot.inbox[scope.key];
    if (!state) return;
    const paths = subtree ? Object.keys(state.entries).filter(path => path === oldPath || path.startsWith(`${oldPath}/`)) : [oldPath];
    for (const old of paths) {
      const entry = state.entries[old];
      if (!entry?.present) continue;
      const target = newPath + old.slice(oldPath.length), file = this.plugin.app.vault.getAbstractFileByPath(target);
      if (!(file instanceof TFile) || await this.fingerprint(file) !== entry.fingerprint) continue;
      await this.records.update(draft => {
        const original = draft.inbox[scope.key]?.entries[old];
        if (!original || original.fingerprint !== entry.fingerprint) return;
        original.present = false;
        if (isInboxPath(target, scope)) draft.inbox[scope.key].entries[target] = { ...original, present: true };
        else original.processed = { fingerprint: entry.fingerprint, completedAt: now, resultPath: target };
      });
    }
  }
  async load(now = Date.now(), taskEntries?: Promise<readonly TaskEntry[]>,
    onTodos?: (todos: WorkbenchSnapshot["todayTodos"]) => void): Promise<WorkbenchSnapshot> {
    await this.ready; await this.observationQueue;
    this.subscribeSources();
    const issues: string[] = [], today = localWorkbenchDate(now), modules: AgentModuleId[] = ["todos", "review"];
    const attempt = async <T>(label: string, fallback: T, read: () => Promise<T>): Promise<T> => {
      try { return await read(); } catch (error) { issues.push(`${label}：${message(error)}`); return fallback; }
    };
    if (!this.plugin.app.workspace.layoutReady) issues.push("工作区仍在加载，部分本地数据尚未读取");
    if (this.initializationError) issues.push(`工作台记录：${message(this.initializationError)}`);
    if (this.eventError) issues.push(this.eventError);
    const records = await attempt<WorkbenchRecords | null>("本地记录读取失败", null, () => this.records.snapshot());
    const pro = this.plugin.accountService ? hasProPluginAccess(this.plugin.accountService) : false;
    const bindings = this.bindings;
    const checkedFolders = new Map<string, TFolder | null>();
    const inboxRoots = this.boundFolders(bindings, "inbox", checkedFolders);
    const rawRoots = this.boundFolders(bindings, "raw", checkedFolders);
    const wikiRoots = this.boundFolders(bindings, "wiki", checkedFolders);
    const projectRoots = this.boundFolders(bindings, "projects", checkedFolders);
    const inboxScope = this.inboxScope(bindings, inboxRoots);
    let journalAvailable = false;
    try {
      const journal = readNativeJournalSettings(this.plugin.app, this.plugin.settings.journalDirectory, bindings);
      journalAvailable = (!bindings || bindings.roles.journal.enabled) && journal.available && (!journal.folder || this.plugin.app.vault.getAbstractFileByPath(journal.folder) instanceof TFolder);
    }
    catch (error) { issues.push(`日记配置：${message(error)}`); }
    if (journalAvailable) modules.push("journal");
    if (inboxRoots.length || rawRoots.length || wikiRoots.length || projectRoots.length) modules.push("knowledge-base");
    if (this.plugin.settings.lifestyle.finance.enabled !== false) modules.push("finance");
    if (this.plugin.settings.englishDiary.enabled !== false) modules.push("english-diary");
    if (this.plugin.settings.pdfReading.enabled !== false) modules.push("pdf-reading");
    const lockedModules: AgentModuleId[] = pro ? [] : modules.filter(id => id === "finance" || id === "english-diary" || id === "pdf-reading");
    // Discoverability does not authorize a module's data reads or Agent signals.
    const authorizedModules = modules.filter(id => !lockedModules.includes(id));
    const tasks = await attempt("任务读取失败", [], async () => {
      const shared = await taskEntries?.catch(() => undefined);
      return shared ? shared.filter(task => task.status === "active") : this.plugin.listPiConversations(["active"]);
    });
    const taskFacts = tasks.map(task => {
      const businessKey = task.businessKey ?? records?.tasks[task.conversationId]?.source.businessKey;
      if (!businessKey) return task;
      const service = this.plugin.getConversationRunService?.();
      const run = service?.runs.get(task.conversationId);
      const queued = service && !service.turnQueue.isSessionQueuePaused(task.conversationId) && service.turnQueue.itemsForSession(task.conversationId).length > 0;
      let unfinished = !!(run?.running || run?.flight || run?.queueStartInProgress || queued);
      if (!unfinished && task.taskStatus === "interrupted") {
        const assignment = records?.tasks[task.conversationId];
        // Startup recovery changes running/waiting to interrupted. A live
        // terminal event releases the persisted handoff; a restart does not.
        unfinished = !assignment?.endedAt || assignment.endedAt < (task.taskStartedAt ?? 0);
      }
      return { ...task, businessKey, ...(unfinished ? { taskStatus: "running" as const } : {}) };
    });
    const readTodos = await attempt("待办读取失败", null, async () => {
      const file = this.plugin.app.vault.getAbstractFileByPath("EchoInk/待办.md");
      return file instanceof TFile ? parseTodoMarkdown(await this.plugin.app.vault.read(file)).records : [];
    });
    const todos = readTodos ?? [];
    const todayTodos = todos.filter(todo => !todo.done && todo.dueDate === today);
    if (readTodos && this.plugin.app.workspace.layoutReady) onTodos?.(todayTodos);
    const facts: WorkbenchFacts = { now, modules: authorizedModules, tasks: taskFacts, maintenance: this.plugin.getKnowledgeActivitySource?.()?.snapshot().maintenance,
      todos, journals: [], englishMissing: null, inbox: [],
      inboxScope: inboxScope?.key ?? scopeKey([]), raw: [], rawScope: folderScopeKey(rawRoots), pdfJobs: [], reviewComplete: null,
      isolated: null, knowledgeScope: folderScopeKey([...wikiRoots, ...projectRoots]), language: this.plugin.settings.settingsLanguage };
    if (authorizedModules.includes("finance") && this.plugin.app.workspace.layoutReady) facts.finance = await attempt("财务读取失败", undefined, async () => {
      // The workbench already subscribes to ledger changes. A read must not reschedule itself.
      const records = await this.plugin.lifestyle.finance.ledger.readSnapshots({ notify: false });
      const data = await this.plugin.lifestyle.store.readFresh();
      const errors = this.plugin.lifestyle.finance.ledger.issues();
      issues.push(...errors.map(error => `财务：${error.path}：${error.reason}`));
      return { entries: records.map(record => record.entry), data };
    });
    if (journalAvailable && this.plugin.app.workspace.layoutReady) {
      const dates = [0, 1, 2].map(offset => { const date = new Date(now); date.setDate(date.getDate() - offset); return date; });
      for (const date of dates) {
        const day = await attempt<WorkbenchJournalDay>("日记配置读取失败", { state: "unknown", path: "", text: "", reason: "日期配置无法读取" }, async () => {
          const targetPath = existingNativeJournalPath(this.plugin.app, date, this.plugin.settings.journalDirectory, bindings) ?? nativeJournalPathForDate(this.plugin.app, date, this.plugin.settings.journalDirectory, bindings);
          return readWorkbenchJournalDay(this.plugin.app, date, { legacyDirectory: this.plugin.settings.journalDirectory, bindings, baseline: records?.journals[targetPath] });
        });
        facts.journals = [...facts.journals, day];
        if (day.state === "unknown" && day.reason !== "旧日记缺少可核实的初始模板") issues.push(`日记：${day.reason}`);
      }
      if (new Set(facts.journals.map(day => day.path)).size !== 3) {
        facts.journals = []; issues.push("日记文件名格式无法识别日期");
      }
    }
    if (authorizedModules.includes("english-diary") && facts.journals[0]?.state === "body") facts.englishMissing = await attempt("英文日记关联读取失败", null,
      () => this.readEnglishMissing(facts.journals[0].path));
    let sourceEvidence: Promise<InboxMaintenanceEvidence> | undefined;
    const readEvidence = () => sourceEvidence ??= this.readSourceEvidence();
    const sources = collectSources(bindings, inboxRoots, rawRoots);
    const activeSources = new Set([...sources.inbox, ...sources.maintenance].map(file => file.path));
    for (const cached of this.sourceSummaries.keys()) if (!activeSources.has(cached)) this.sourceSummaries.delete(cached);
    if (modules.includes("knowledge-base") && !this.initializationError) facts.inbox = await attempt("收件箱读取失败", [], () => this.pendingInboxArrivals(now, readEvidence, inboxScope, sources.inbox));
    if (modules.includes("knowledge-base")) {
      facts.raw = await attempt("来源状态读取失败", [], () => this.readPendingRaw(issues, readEvidence, sources));
      if (bindings) {
        facts.knowledgeSystems = await attempt("知识体系提醒读取失败", [], () => this.systemReminders.load(bindings, this.plugin.app.workspace.layoutReady));
        const health = await attempt<KnowledgeLinkHealth | null>("笔记链接读取失败", null, () => this.loadKnowledgeLinkHealth(bindings));
        if (health?.state === "ready") facts.isolated = health.isolatedPaths;
        else if (health?.reason) issues.push(health.reason);
      }
    }
    if (authorizedModules.includes("pdf-reading")) facts.pdfJobs = await attempt("PDF 历史读取失败", [], async () => {
      if (!this.plugin.pdfReading) throw new Error("PDF 精读尚未就绪");
      return this.plugin.pdfReading.api.history();
    });
    if (records) facts.reviewComplete = await attempt("复盘记录读取失败", null, () => this.hasReviewThisWeek(records, now));
    return { generatedAt: now, signals: calculateWorkbenchSignals(facts).filter(signal => !isWorkbenchSignalDismissed(signal, this.plugin.settings.workbenchDismissals)),
      dismissedCount: Object.keys(this.plugin.settings.workbenchDismissals?.entries ?? {}).length, todayTodos, upcomingTodos: upcomingTodos(todos, today),
      modules, lockedModules, issues, nextRefreshAt: nextWorkbenchRefreshAt(facts) };
  }
  private async readPendingRaw(issues: string[], readEvidence = () => this.readSourceEvidence(), sources?: SourceInventory): Promise<WorkbenchSourceFile[]> {
    if (!sources) {
      const bindings = this.bindings;
      sources = collectSources(bindings, this.boundFolders(bindings, "inbox"), this.boundFolders(bindings, "raw"));
    }
    if (!sources.hasRoots) return [];
    const { registry, maintenance, previous } = await readEvidence();
    const result: WorkbenchSourceFile[] = [];
    const read = async ({ file, path }: ScopedSource): Promise<WorkbenchSourceFile | string | undefined> => {
      if (file.path !== path) return;
      try {
        const { maintenance: note, bodyFingerprint } = await this.readSourceSummary(file);
        if (!note || file.path !== path) return;
        const resolution = resolveMaintenanceSourceState(note, { registry: registry[path], maintenance: maintenance.get(path), previous: previous?.[path] });
        if (resolution.state !== "digested") return { path, bodyFingerprint, fingerprint: resolution.origin === "new" ? `stat:${file.stat.mtime}:${file.stat.size}` : note.rawFingerprints[0] };
      } catch (error) { return `来源暂不可读取：${path}：${message(error)}`; }
    };
    for await (const batch of fileSummaryBatches(sources.maintenance, read, () => !this.disposed)) {
      for (const item of batch) {
        if (typeof item === "string") issues.push(item);
        else if (item) result.push(item);
      }
    }
    return result;
  }
  private async readEnglishMissing(sourcePath: string): Promise<boolean> {
    const directory = path.join(this.plugin.getVaultPath(), this.plugin.app.vault.configDir, "plugins", this.plugin.manifest.id, "english-diary");
    let files: string[];
    try { files = await fsp.readdir(directory); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return true; throw error; }
    for (const name of files.filter(name => /^[a-f0-9]{24}\.json$/u.test(name))) {
      const saved = JSON.parse(await fsp.readFile(path.join(directory, name), "utf8")) as { schema?: number; sourcePath?: string; englishPath?: string; result?: unknown; transaction?: unknown };
      if (saved.schema !== 1 || !safeRelativePath(saved.sourcePath) || !safeRelativePath(saved.englishPath)) throw new Error("英文稿关联记录格式无效");
      if (saved.sourcePath !== sourcePath) continue;
      if (saved.transaction) throw new Error("英文稿保存正在核对");
      if (!saved.result) continue;
      let english: string;
      try { english = await fsp.readFile(path.join(this.plugin.getVaultPath(), saved.englishPath), "utf8"); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") continue; throw error; }
      if (journalContentLines(english).length) return false;
    }
    return true;
  }
  private async hasReviewThisWeek(records: WorkbenchRecords, now: number): Promise<boolean> {
    const week = workbenchWeekKey(now);
    if (records.reviews[week]) return true;
    for (const [kind, state] of [["knowledge-base", this.plugin.settings.review.reports.knowledgeBase], ["agent-chat", this.plugin.settings.review.reports.agentChat]] as const) {
      const range = /^(\d{4}-\d{2}-\d{2})-to-(\d{4}-\d{2}-\d{2})$/u.exec(state.lastRangeKey);
      if (!range || range[1] !== week || !validWorkbenchDate(range[2]) || workbenchWeekKey(new Date(`${range[2]}T12:00:00`)) !== week) continue;
      const root = this.plugin.settings.review.outputDir.trim().replace(/^\.\/$/u, "").replace(/\/$/u, "");
      const target = `${root ? `${root}/` : ""}${kind}-review-${state.lastRangeKey}.md`;
      if (!safeRelativePath(target)) throw new Error("复盘输出路径无效");
      let report: string;
      try { report = await fsp.readFile(path.join(this.plugin.getVaultPath(), target), "utf8"); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") continue; throw error; }
      if (report.trim()) {
        await this.records.update(draft => { draft.reviews[week] = { outputPath: target, completedAt: now }; });
        return true;
      }
    }
    return false;
  }
  async recordTaskAccepted(taskId: string, source: WorkbenchTaskSource): Promise<void> {
    await this.ready;
    if (!taskId || source.version !== 1) throw new Error("工作台任务来源无效");
    await this.records.update(draft => { draft.tasks[taskId] = { source: structuredClone(source), acceptedAt: source.capturedAt }; });
    this.changed();
  }
  async recordTaskEnded(taskId: string): Promise<void> {
    await this.ready;
    await this.records.update(draft => { const assignment = draft.tasks[taskId]; if (assignment) assignment.endedAt = Date.now(); });
    this.changed();
  }
  async recordTaskCompleted(taskId: string): Promise<void> {
    await this.ready; await this.observationQueue;
    const saved = (await this.records.snapshot()).tasks[taskId];
    if (!saved) return;
    const task = await this.plugin.readPiConversationCatalogEntry(taskId);
    if (task?.taskStatus !== "completed") return;
    const source = saved.source, receipts = await this.plugin.readWorkbenchTaskReceipts?.(taskId) ?? [];
    if (source.signalId === 9 && source.moduleId === "review") {
      const week = source.objects[0];
      if (validWorkbenchDate(week)) for (const receipt of receipts) {
        const target = receiptOutputPath(receipt);
        if (!target || !/\.(?:md|markdown)$/iu.test(target) || receipt.recordedAt < saved.acceptedAt) continue;
        const file = this.plugin.app.vault.getAbstractFileByPath(target);
        if (file instanceof TFile && journalContentLines(await this.plugin.app.vault.read(file)).length) {
          await this.records.update(draft => { draft.reviews[week] = { completedAt: receipt.recordedAt, outputPath: target, taskId }; });
          break;
        }
      }
    }
    if (source.signalId === 6) {
      // A task ending does not process all its inputs. Only a verified move can close each exact version.
      for (const original of source.objects) {
        const fingerprint = source.versions?.[original];
        if (!fingerprint) continue;
        const current = this.plugin.app.vault.getAbstractFileByPath(original);
        if (current instanceof TFile && await this.fingerprint(current) === fingerprint) continue;
        for (const receipt of receipts) {
          const target = receiptOutputPath(receipt, true);
          const file = target ? this.plugin.app.vault.getAbstractFileByPath(target) : null;
          if (!(file instanceof TFile) || !target || receipt.recordedAt < saved.acceptedAt || await this.fingerprint(file) !== fingerprint
            || this.bindings && classifyKnowledgePath(this.bindings, target) === "inbox") continue;
          await this.records.update(draft => {
            for (const state of Object.values(draft.inbox)) {
              const entry = state.entries[original];
              if (entry?.fingerprint === fingerprint) entry.processed = { fingerprint, completedAt: receipt.recordedAt, resultPath: target };
            }
          });
        }
      }
    }
    this.changed();
  }
  dispose(): void {
    this.disposed = true;
    this.links.dispose();
    this.systemReminders.dispose();
    this.releases.splice(0).forEach(release => release());
    this.eventRefs.splice(0).forEach(entry => entry.offref(entry.ref));
    this.listeners.clear(); instances.delete(this.plugin);
    this.sourceSummaries.clear();
    this.sourceReads.clear();
  }
}

function sameSourceStamp(left: SourceStamp, right: SourceStamp): boolean {
  return left.mtime === right.mtime && left.ctime === right.ctime && left.size === right.size;
}

function folderScopeKey(folders: readonly BoundFolder[]): string {
  return scopeKey(folders.map(folder => folder.path));
}

function isAssetPath(bindings: KnowledgeFolderBindings, target: string): boolean {
  return bindings.roles.assets.readPaths.some(root => target.startsWith(`${root}/`));
}

function isInboxPath(target: string, scope: InboxScope): boolean {
  return visiblePath(target) && !isAssetPath(scope.bindings, target)
    && scope.roots.some(root => target.startsWith(`${root.path}/`))
    && classifyKnowledgePath(scope.bindings, target) === "inbox";
}

/** Each configured subtree is walked once. Nested roles still own their files. */
function collectSources(bindings: KnowledgeFolderBindings | null, inboxRoots: readonly BoundFolder[], rawRoots: readonly BoundFolder[]): SourceInventory {
  const roots = [...rawRoots, ...inboxRoots];
  const result: SourceInventory = { hasRoots: !!roots.length, inbox: [], maintenance: [] };
  if (!bindings || !roots.length) return result;
  const visited = new Set<string>();
  const visit = (directory: TFolder): boolean => {
    const target = directory.path;
    if (visited.has(target) || !visiblePath(target) || bindings.roles.assets.readPaths.some(root => pathInKnowledgeDirectory(target, root))) return false;
    visited.add(target);
    return true;
  };
  for (const root of roots) for (const file of folderFiles(root.folder, visit)) {
    const target = file.path;
    if (!visiblePath(target) || isAssetPath(bindings, target) || !roots.some(root => target.startsWith(`${root.path}/`))) continue;
    const role = classifyKnowledgePath(bindings, target);
    if (role === "inbox" && inboxRoots.some(folder => target.startsWith(`${folder.path}/`))) result.inbox.push({ path: target, file });
    if ((role === "raw" || role === "inbox") && isKnowledgeMaintenanceSourcePath(target)) result.maintenance.push({ path: target, file });
  }
  return result;
}

function* folderFiles(folder: TFolder, visit: (folder: TFolder) => boolean = () => true): Generator<TFile, void> {
  if (!visit(folder)) return;
  for (const child of folder.children) {
    if (child instanceof TFile) yield child;
    else if (child instanceof TFolder) yield* folderFiles(child, visit);
  }
}

function message(error: unknown): string { return error instanceof Error ? error.message : String(error); }
function receiptOutputPath(receipt: DomainReceipt, allowMove = false): string | null {
  if (receipt.status !== "completed" || !receipt.readback.readbackVerified) return null;
  if (!["note_create", "note_update", "obsidian_cli", ...(allowMove ? ["note_move"] : [])].includes(receipt.toolId)) return null;
  const target = receipt.resolvedTarget as Record<string, unknown> | null;
  const observed = receipt.readback.observedTargetVersion as Record<string, unknown> | null;
  const candidates: unknown[] = [];
  if (target && typeof target === "object" && !Array.isArray(target)) {
    if (typeof target.command === "string" && !["create", "append", "prepend", "daily:append", "daily:prepend", ...(allowMove ? ["rename", "move"] : [])].includes(target.command)) return null;
    candidates.push(target.path, target.dailyPath, target.to, target.destinationPath);
  }
  if (observed && typeof observed === "object" && !Array.isArray(observed)) candidates.push(observed.path, observed.recordPath);
  return candidates.find(safeRelativePath) ?? null;
}
