import { userJournal } from "../diary-organizer/journal-sections";
import { TFile, TFolder, type TAbstractFile } from "obsidian";
import { getDecisionClient } from "../membership/decision-client";
import type CodexForObsidianPlugin from "../main";
import { DiaryOrganizerEngine } from "../diary-organizer/engine";
import { DiaryOrganizerScheduler } from "../diary-organizer/scheduler";
import { diaryFingerprint } from "../diary-organizer/identity";
import type { DiaryCandidate, DiaryFinanceCandidate, DiaryOrganizerOptions, DiaryOrganizerPorts, DiaryWrittenRecord, DiaryWriteInput } from "../diary-organizer/types";
import type { FinanceRecordSnapshot } from "../lifestyle/finance-operation-types";
import type { TodoDiaryRecord } from "../home/todo-store";
import { HomeWorkbenchDataService } from "../home/home-workbench-data";
import { hasProPluginAccess, unavailableCapabilityAccess } from "../membership/access";
import { atomicWriteJsonFile, readJsonFileIfPresent, serializePiNativeFileWrite } from "../harness/pi-native/file-store-utils";
import { pluginDataDir } from "./plugin-data-paths";
import { getDesktopPath } from "../platform/desktop-paths";
import { subscribeVaultFileChanges } from "../platform/vault-events";

const financeReceipt = (record: FinanceRecordSnapshot): DiaryWrittenRecord => ({
  id: record.entry.id, version: record.version,
  summary: `${record.entry.date} · ${record.entry.merchant} · ${record.entry.currency} ${(record.entry.amountCents / 100).toFixed(2)} · ${record.entry.category}`
});
const todoReceipt = ({ record, version }: TodoDiaryRecord): DiaryWrittenRecord => ({
  id: record.id, version, summary: `${record.done ? "☑" : "☐"} ${record.title}${record.dueDate ? ` · ${record.dueDate}` : ""}`
});

const HOME_REFRESH_MS = 50;
const MAX_PENDING_JOURNAL_FILES = 256;

/** Only desktop constructs this adapter. The engine itself stays independent of the host. */
export class DiaryOrganizerService {
  readonly engine: DiaryOrganizerEngine;
  private scheduler: DiaryOrganizerScheduler | null = null;
  private disposed = false;
  private readonly releaseVaultEvents: () => void;
  private readonly activeSources = new Map<string, { generation: number; writers: number }>();
  private journalAvailability: { scope: string; witness: TFile | null } | null = null;
  private readonly pendingJournalFiles = new Set<TFile>();
  private rescanJournalAvailability = false;
  private availabilityBeforeRefresh: boolean | null = null;
  private homeRefreshPending = false;
  private homeRefreshTimer: number | null = null;
  private readonly data: HomeWorkbenchDataService;
  readonly ports: DiaryOrganizerPorts;

  constructor(private readonly plugin: CodexForObsidianPlugin, options: DiaryOrganizerOptions = {}, now?: () => number) {
    const app = plugin.app;
    const file = getDesktopPath().join(pluginDataDir(plugin.getVaultPath(), plugin.getPluginDataDirName()), "diary-organizer.v1.json");
    this.data = new HomeWorkbenchDataService(app, () => plugin.settings.journalDirectory, plugin.homeActivity, undefined, () => plugin.settings.knowledgeBase.folderBindings);
    const finance = plugin.lifestyle.finance;
    const readDiary = async (path: string) => {
      const source = app.vault.getAbstractFileByPath(path);
      if (!(source instanceof TFile)) return null;
      const raw = await app.vault.read(source), content = userJournal(raw);
      return content === "" && raw !== content ? null : content;
    };
    const guard = () => this.assertEnabled();
    this.ports = {
      loadState: () => readJsonFileIfPresent(file, "日记整理进度"),
      saveState: state => serializePiNativeFileWrite(file, async () => { await atomicWriteJsonFile(file, state, "日记整理进度", value => value); }),
      listDiaries: async () => Array.from(this.data.journalFiles(), ({ file, date }) => ({ path: file.path, date, mtime: file.stat.mtime })),
      readDiary,
      isEnabled: () => !this.disposed && plugin.settings.diaryOrganizerEnabled,
      hasFinanceAccess: () => plugin.settings.lifestyle.finance.enabled && hasProPluginAccess(plugin.accountService ?? unavailableCapabilityAccess),
      isBusy: () => plugin.diaryOrganizerBusy() || !!plugin.life?.diaryBusy,
      generateText: request => plugin.generateDiaryOrganizerText(request.system, request.prompt, request.signal),
      decideDiary: async request => await getDecisionClient()?.judgeDiary(request) ?? null,
      readFinanceSnapshot: async () => {
        const snapshot = await finance.readDiarySnapshot();
        return { entries: snapshot.records.map(record => ({ ...record.entry, version: record.version })),
          categories: snapshot.categories.filter(category => category.active).map(category => ({ name: category.name })) };
      },
      readTodoSnapshot: async () => (await plugin.getTodoStore().snapshotForDiary()).records.map(record => ({
        id: record.id, text: record.title, completed: record.done, completedAt: record.completedAt
      })),
      writeFinance: input => this.withSourceGuard(input, async check => financeReceipt(await finance.writeDiaryRecord(input.extractionId, input.diaryPath, this.financeInput(input), check))),
      writeTodo: input => this.withSourceGuard(input, async check => todoReceipt(await plugin.getTodoStore().addFromDiary(input.extractionId, input.diaryPath,
        { title: input.candidate.text, dueDate: input.candidate.dueDate ?? undefined, categoryName: input.candidate.category }, check))),
      updateFinance: async (id, version, input) => {
        const after = await this.withSourceGuard(input, check => finance.updateDiaryRecord(id, version, {
          kind: input.candidate.kind, amountCents: input.candidate.amountCents, date: input.candidate.date,
          merchant: input.candidate.merchant, category: input.candidate.category, description: input.candidate.description ?? ""
        }, check));
        return financeReceipt(after);
      },
      updateTodo: (_id, version, input) => this.withSourceGuard(input, async check => todoReceipt(await plugin.getTodoStore().updateFromDiary(input.extractionId, version,
        { title: input.candidate.text, dueDate: input.candidate.dueDate ?? undefined, categoryName: input.candidate.category }, check))),
      findFinance: async extractionId => { const record = await finance.findDiaryRecord(extractionId); return record ? financeReceipt(record) : null; },
      findTodo: async extractionId => { const record = await plugin.getTodoStore().getByDiaryEntryId(extractionId); return record ? todoReceipt(record) : null; },
      undoFinance: async (id, version) => {
        guard();
        const record = (await finance.readDiarySnapshot()).records.find(record => record.entry.id === id);
        if (!record) return { deleted: true };
        if (record.version !== version) return { deleted: false, current: financeReceipt(record) };
        await finance.undoDiaryRecord(id, version, false, guard);
        return { deleted: !(await finance.readDiarySnapshot()).records.some(record => record.entry.id === id) };
      },
      undoTodo: async (id, version) => {
        guard();
        const record = (await plugin.getTodoStore().readOnlySnapshot()).records.find(record => record.id === id);
        if (!record) return { deleted: true };
        if (!record.diaryEntryId) throw new Error("这条待办缺少日记来源。");
        const current = await plugin.getTodoStore().getByDiaryEntryId(record.diaryEntryId);
        if (!current) return { deleted: true };
        if (current.version !== version) return { deleted: false, current: todoReceipt(current) };
        const result = await plugin.getTodoStore().undoFromDiary(record.diaryEntryId, version, false, guard);
        return { deleted: result.removed };
      },
      correctionExamples: () => plugin.life?.correctionExamples() ?? [],
      now, onChange: () => { this.plugin.life?.schedule(); this.requestHomeRefresh(); },
      log: (message, error) => console.warn(`EchoInk journal organizer: ${message}`, error instanceof Error ? error.message : "")
    };
    this.engine = new DiaryOrganizerEngine(this.ports, options);
    this.releaseVaultEvents = subscribeVaultFileChanges(app.vault, event => {
      if (this.disposed) return;
      const { file, path, kind, isFile } = event;
      if (kind === "rename") this.invalidateSource(file, event.oldPath);
      this.invalidateSource(file, path);
      if (kind !== "modify") this.journalAvailabilityChanged(file, kind === "delete");
      if (kind !== "rename" || !isFile || (!this.engine.mayHaveHistory && !this.engine.enabled)) return;
      void this.engine.renameDiary(event.oldPath, path).catch(error => {
        if (!this.disposed) console.warn("Journal rename could not be saved", error);
      });
    });
  }

  get running(): boolean { return this.engine.running; }

  get hasJournals(): boolean {
    if (this.disposed) return false;
    try {
      const settings = this.data.getJournalSettings();
      const scope = JSON.stringify([settings.available, settings.folder, settings.format, settings.formatHistory]);
      const previous = this.journalAvailability;
      let witness: TFile | null = null;
      if (previous?.scope !== scope) {
        witness = this.data.journalFiles(settings).next().value?.file ?? null;
      } else if (previous.witness && this.currentJournalFile(previous.witness, settings)) {
        witness = previous.witness;
      } else if (previous.witness || this.rescanJournalAvailability) {
        witness = this.data.journalFiles(settings).next().value?.file ?? null;
      } else {
        for (const file of this.pendingJournalFiles) {
          if (this.currentJournalFile(file, settings)) { witness = file; break; }
        }
      }
      this.journalAvailability = { scope, witness };
      const available = witness !== null;
      if (this.availabilityBeforeRefresh !== null && this.availabilityBeforeRefresh !== available) this.homeRefreshPending = true;
      return available;
    } catch {
      // The journal settings surface explains an invalid directory.
      this.journalAvailability = { scope: "", witness: null };
      if (this.availabilityBeforeRefresh === true) this.homeRefreshPending = true;
      return false;
    } finally {
      this.pendingJournalFiles.clear();
      this.rescanJournalAvailability = false;
    }
  }

  async initialize(): Promise<void> {
    await this.engine.initialize();
    if (this.disposed || this.scheduler) return;
    if (this.plugin.settings.diaryOrganizerEnabled) await this.engine.enable();
    if (this.disposed || this.scheduler) return;
    this.requestHomeRefresh();
    this.scheduler = new DiaryOrganizerScheduler(this.engine, { onError: error => console.warn("Journal organizer check failed", error instanceof Error ? error.message : "") });
    this.scheduler.start();
  }
  async setEnabled(enabled: boolean): Promise<void> {
    if (this.disposed) return;
    const previous = this.plugin.settings.diaryOrganizerEnabled;
    this.plugin.settings.diaryOrganizerEnabled = enabled;
    try { await this.plugin.saveSettings(); }
    catch (error) { this.plugin.settings.diaryOrganizerEnabled = previous; throw error; }
    if (this.disposed) return;
    if (enabled) await this.engine.enable();
    this.plugin.life?.schedule();
    this.requestHomeRefresh();
  }
  dispose(): void {
    this.disposed = true;
    this.releaseVaultEvents();
    this.scheduler?.stop();
    this.engine.dispose();
    if (this.homeRefreshTimer !== null) window.clearTimeout(this.homeRefreshTimer);
    this.homeRefreshTimer = null;
    this.pendingJournalFiles.clear();
    this.journalAvailability = null;
    this.activeSources.clear();
  }

  private currentJournalFile(file: TFile, settings: ReturnType<HomeWorkbenchDataService["getJournalSettings"]>): boolean {
    return file.extension === "md" && this.plugin.app.vault.getAbstractFileByPath(file.path) === file
      && Boolean(this.data.journalDateForFile(file, settings));
  }

  private journalAvailabilityChanged(file: TAbstractFile, removed = false): void {
    const { diaryOrganizerEnabled, diaryOrganizerPromptDismissed } = this.plugin.settings;
    if (this.disposed || !this.journalAvailability) return;
    if (diaryOrganizerEnabled || diaryOrganizerPromptDismissed) {
      this.journalAvailability = null;
      this.pendingJournalFiles.clear();
      return;
    }
    if (file instanceof TFolder) this.rescanJournalAvailability = true;
    else if (!removed && file instanceof TFile && file.extension === "md") {
      if (this.pendingJournalFiles.size >= MAX_PENDING_JOURNAL_FILES) this.rescanJournalAvailability = true;
      if (!this.rescanJournalAvailability) this.pendingJournalFiles.add(file);
    } else if (file !== this.journalAvailability.witness) return;
    this.availabilityBeforeRefresh ??= this.journalAvailability.witness !== null;
    this.scheduleHomeRefresh();
  }

  private requestHomeRefresh(): void {
    if (this.disposed) return;
    this.homeRefreshPending = true;
    this.scheduleHomeRefresh();
  }

  private scheduleHomeRefresh(): void {
    if (this.homeRefreshTimer !== null) return;
    this.homeRefreshTimer = window.setTimeout(() => {
      this.homeRefreshTimer = null;
      const before = this.availabilityBeforeRefresh;
      const notify = this.homeRefreshPending;
      this.availabilityBeforeRefresh = null;
      this.homeRefreshPending = false;
      if (this.disposed) return;
      const { diaryOrganizerEnabled, diaryOrganizerPromptDismissed } = this.plugin.settings;
      let availabilityChanged = false;
      if (before !== null) {
        if (diaryOrganizerEnabled || diaryOrganizerPromptDismissed) {
          this.journalAvailability = null;
          this.pendingJournalFiles.clear();
          this.rescanJournalAvailability = false;
        } else availabilityChanged = this.hasJournals !== before;
      }
      if (notify || availabilityChanged) this.plugin.notifyHomeSurfacesChanged();
    }, HOME_REFRESH_MS);
  }

  private assertEnabled(): void {
    if (this.disposed || !this.plugin.settings.diaryOrganizerEnabled) throw new Error("日记自动整理已关闭。");
  }

  private invalidateSource(file: TAbstractFile, path: string): void {
    if (!this.activeSources.size) return;
    const exact = this.activeSources.get(path);
    if (exact) exact.generation++;
    if (file instanceof TFolder) {
      for (const [sourcePath, source] of this.activeSources) {
        if (sourcePath.startsWith(`${path}/`)) source.generation++;
      }
    }
  }

  private financeInput(input: DiaryWriteInput<DiaryFinanceCandidate>) {
    const item = input.candidate;
    return { kind: item.kind, date: item.date, amountCents: item.amountCents, currency: item.currency,
      merchant: item.merchant, category: item.category, description: item.description ?? "", note: item.quote,
      account: "", status: "completed" as const, reviewedDistinct: input.reviewedDistinct };
  }
  private async withSourceGuard<T>(input: DiaryWriteInput<DiaryCandidate>, write: (check: () => void) => Promise<T>): Promise<T> {
    this.assertEnabled();
    const path = input.diaryPath;
    const vault = this.plugin.app.vault;
    const file = vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) throw new Error("日记已改变，等待重新整理。");
    // Keep mutation versions only from the source read through the target write.
    const active = this.activeSources.get(path) ?? { generation: 0, writers: 0 };
    const generation = active.generation;
    active.writers++;
    this.activeSources.set(path, active);
    const check = () => {
      this.assertEnabled();
      if (active.generation !== generation || vault.getAbstractFileByPath(path) !== file) throw new Error("日记已改变，等待重新整理。");
    };
    try {
      const source = await this.ports.readDiary(path);
      if (source === null || diaryFingerprint(source) !== input.sourceFingerprint) throw new Error("日记已改变，等待重新整理。");
      check();
      return await write(check);
    } finally {
      active.writers--;
      if (active.writers === 0) this.activeSources.delete(path);
    }
  }
}
