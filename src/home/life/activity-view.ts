import { TFolder, TFile, type EventRef } from "obsidian";
import type CodexForObsidianPlugin from "../../main";
import { LifeHeatmap } from "./heatmap";
import { lifeIdleSlice } from "./idle";
import { HomeWorkbenchDataService } from "../home-workbench-data";
import type { HomeActivitySnapshot } from "../home-activity-core";
import { journalStats, type JournalEntry } from "../journal-stats";
import { annualActivity, type JournalActivity } from "./activity";
import { localTodoDate, validTodoDate } from "../todo-completions";
import { isHomeNotePath } from "../home-note-visibility";
import { countNoteWordsInSlices } from "./word-count";
import type { LifeRhythmView } from "./rhythm-view";
import type { LifeMoodView } from "./mood-view";
import { lifeCopy, lifeHeading, type LifeCopy } from "./controls";
import { lifeSegments } from "./segments";
import type { LifeSettings } from "./settings";

const FILTERS = [{ value: "all", zh: "全部", en: "All" }, { value: "journals", zh: "日记", en: "Journal" }, { value: "todos", zh: "待办", en: "To-dos" }] as const;
type Filter = (typeof FILTERS)[number]["value"];

export class LifeActivityView {
  private readonly t: LifeCopy;
  private readonly journalReader: HomeWorkbenchDataService;
  private entries: JournalEntry[] = [];
  private readonly wordCache = new Map<TFile, { mtime: number; count: number }>();
  private observer?: IntersectionObserver;
  private visibleFootprint = false;
  private summaryDirty = true;
  private summaryLoading = false;
  private summaryWork?: AbortController;
  private projection?: AbortController;
  private projecting = false;
  private summary: { notes: number | null; words: number | null; rate: number | null; year: number } | null = null;
  private captionKey = "";
  private annualDate = "";
  private annualJournal?: JournalActivity;
  private annualActivity?: HomeActivitySnapshot | null;
  private annualCompletions?: typeof this.plugin.settings.todoCompletions;
  private todoStore?: ReturnType<CodexForObsidianPlugin["getTodoStore"]>;
  private releaseTodos?: () => void;
  private pulseKey = "";
  private includesTouches = false;
  private lastAnnual: ReturnType<typeof annualActivity> | null = null;
  private readonly graph: HTMLElement;
  private readonly footer: HTMLElement;
  private readonly legend: HTMLElement;
  private readonly releases: EventRef[] = [];
  private readonly releaseActivity?: () => void;
  private activity: HomeActivitySnapshot | null = null;
  private journal: JournalActivity | null = null;
  private mode: Filter = "all";
  private active = false;
  private needsJournal = true;
  private disposed = false;
  private activityDirty = true;
  private journalRevision = 0;
  private journalKey = "";
  private graphKey = "";
  private chart?: LifeHeatmap;
  private readonly graphNotice: HTMLElement;
  private shownAnnual?: typeof this.lastAnnual;
  private settings?: LifeSettings;

  constructor(private readonly rhythm: LifeRhythmView, private readonly mood: LifeMoodView, private readonly footprint: HTMLElement,
    private readonly plugin: CodexForObsidianPlugin) {
    this.t = lifeCopy(plugin.settings.settingsLanguage);
    this.journalReader = new HomeWorkbenchDataService(plugin.app, () => plugin.settings.journalDirectory, undefined, undefined, () => plugin.settings.knowledgeBase?.folderBindings);
    const head = lifeHeading(footprint, this.t("年度足迹", "Yearly activity"), "calendar");
    const filter = lifeSegments(head, this.t("足迹筛选", "Activity filter"), FILTERS.map(item => ({ value: item.value, label: this.t(item.zh, item.en) })), this.mode, value => {
      this.mode = value; filter.update(value); this.renderFootprint();
    });
    this.graph = footprint.createDiv();
    this.graphNotice = this.graph.createDiv({ cls: "wb-secondary" });
    this.graphNotice.hidden = true;
    const foot = footprint.createDiv({ cls: "echoink-life-heat-footer" });
    this.footer = foot.createDiv({ cls: "echoink-life-footprint-caption" });
    this.legend = foot.createDiv({ cls: "echoink-life-heat-legend" });
    const vault = plugin.app.vault;
    const invalidateJournal = () => { this.needsJournal = true; this.journalRevision++; this.invalidateSummary(); };
    if (vault.on) this.releases.push(vault.on("create", invalidateJournal), vault.on("rename", invalidateJournal),
      vault.on("delete", file => {
        if (file instanceof TFile) this.wordCache.delete(file);
        else for (const cached of this.wordCache.keys()) {
          if (cached.path.startsWith(`${file.path}/`)) this.wordCache.delete(cached);
        }
        invalidateJournal();
      }), vault.on("modify", file => { if (file instanceof TFile && file.extension === "md") this.invalidateSummary(); }));
    const Observer = footprint.ownerDocument.defaultView?.IntersectionObserver;
    if (Observer) {
      this.observer = new Observer(([entry]) => { this.visibleFootprint = entry.isIntersecting;
        if (!this.visibleFootprint) this.summaryWork?.abort();
        else this.schedule(); });
      this.observer.observe(footprint);
    } else this.visibleFootprint = true;
    this.releaseActivity = plugin.homeActivity?.subscribe(() => { this.activityDirty = true; this.schedule(); });
  }

  show(active: boolean, settings: LifeSettings): void {
    this.active = active;
    this.settings = settings;
    this.chart?.show(active && settings.sections.footprint && this.graphNotice.hidden);
    if (!active) { this.projection?.abort(); this.summaryWork?.abort(); return; }
    const key = JSON.stringify([this.plugin.settings.journalDirectory, this.plugin.settings.knowledgeBase?.folderBindings?.roles.journal]);
    if (key !== this.journalKey) {
      this.journalKey = key; this.needsJournal = true; this.journalRevision++;
      this.invalidateSummary();
    }
    if (!settings.sections.footprint) this.summaryWork?.abort();
    this.schedule();
  }

  refreshDate(): void { this.schedule(); }

  dispose(): void {
    this.active = false; this.disposed = true;
    this.projection?.abort(); this.summaryWork?.abort();
    this.chart?.dispose();
    this.releaseActivity?.(); this.releaseTodos?.();
    this.observer?.disconnect();
    this.wordCache.clear();
    for (const ref of this.releases) this.plugin.app.vault.offref(ref);
  }

  private schedule(): void {
    const win = this.footprint.ownerDocument.defaultView;
    if (!this.active || !win || this.projecting || this.disposed) return;
    const controller = this.projection = new AbortController();
    this.projecting = true;
    const signal = controller.signal;
    const nextSlice = () => lifeIdleSlice(win, signal);
    void nextSlice().then(() => this.render(nextSlice, signal)).catch(error => {
      if (!signal.aborted) console.error("EchoInk: Life activity projection failed", error);
    }).finally(() => {
      this.projecting = false;
      this.projection = undefined;
      if (signal.aborted || this.needsJournal || this.activityDirty) {
        if (this.settings && (this.settings.sections.writing || this.settings.sections.persona || this.settings.sections.footprint)) this.schedule();
      } else this.scheduleSummary();
    });
  }

  private async render(nextSlice: () => Promise<() => boolean>, signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();
    const { writing, persona, footprint } = this.settings!.sections;
    if (!writing && !persona && !footprint) return;
    const now = new Date(), today = localTodoDate(now);
    if (this.activityDirty || this.pulseKey !== today || this.includesTouches !== writing) {
      this.includesTouches = writing;
      this.activityDirty = false;
      this.activity = this.plugin.homeActivity?.snapshot(writing, false) ?? null;
      this.pulseKey = "";
    }
    if (this.pulseKey !== today) {
      this.pulseKey = today;
      if (writing) this.rhythm.showWriting(this.activity?.error === "read" ? null : this.activity?.touches ?? [], now);
    }
    if (this.needsJournal) await this.readJournal(nextSlice, signal);
    signal.throwIfAborted();
    if (persona || writing) this.renderJournalEvidence(now, persona, writing);
    if (!footprint || !this.journal) return;
    const store = this.plugin.getTodoStore?.({ initialize: false });
    if (store !== this.todoStore) {
      this.releaseTodos?.();
      this.todoStore = store;
      this.releaseTodos = store?.subscribe(() => this.invalidateSummary());
      this.invalidateSummary();
    }
    const history = this.plugin.settings.todoCompletions;
    if (today !== this.annualDate || this.journal !== this.annualJournal || this.activity !== this.annualActivity || history !== this.annualCompletions) {
      await nextSlice();
      signal.throwIfAborted();
      if (today.slice(0, 4) !== this.annualDate.slice(0, 4)) this.invalidateSummary();
      this.annualDate = today; this.annualActivity = this.activity; this.annualJournal = this.journal; this.annualCompletions = history;
      this.lastAnnual = annualActivity(this.journal, history ?? {}, this.activity, now);
    }
    this.renderFootprint();
  }

  private renderJournalEvidence(now: Date, showMood: boolean, showBody: boolean) {
    const today = localTodoDate(now), from = localTodoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29));
    const entries = this.entries.filter(entry => entry.date >= from && entry.date <= today);
    const sources = new Map(entries.map(entry => [entry.path, entry.date]));
    const enabled = this.plugin.settings.diaryOrganizerEnabled;
    const records = (enabled ? this.plugin.diaryOrganizer?.engine.getLifeEvidence(from, today) ?? [] : [])
      .filter(doc => sources.get(doc.path) === doc.date).sort((a, b) => b.date.localeCompare(a.date) || a.path.localeCompare(b.path));
    if (showMood) this.mood.show(records.flatMap(doc => doc.life.mood ? [{ id: doc.id, path: doc.path, date: doc.date, ...doc.life.mood }] : []),
      this.journal ? entries.length : null, now, enabled);
    if (showBody) this.rhythm.showBody(records.flatMap(doc => doc.life.body.map(item => ({ ...item, path: doc.path, date: doc.date }))), enabled, now);
  }

  private invalidateSummary(): void {
    this.summaryDirty = true;
    this.summaryWork?.abort();
    this.schedule();
  }

  private scheduleSummary(): void {
    const win = this.footprint.ownerDocument.defaultView;
    if (!win || !this.active || this.disposed || !this.visibleFootprint || !this.settings?.sections.footprint ||
      !this.journal || this.needsJournal || !this.summaryDirty || this.summaryLoading) return;
    const controller = this.summaryWork = new AbortController();
    this.summaryLoading = true;
    this.summaryDirty = false;
    const signal = controller.signal;
    void this.readSummary(new Date(), () => lifeIdleSlice(win, signal), signal).finally(() => {
      this.summaryLoading = false;
      this.summaryWork = undefined;
      if (signal.aborted) this.summaryDirty = true;
      if (!this.projecting) this.scheduleSummary();
    });
  }

  private async readSummary(now: Date, nextSlice: () => Promise<() => boolean>, signal: AbortSignal): Promise<void> {
    const year = now.getFullYear(), prefix = `${year}-`;
    try {
      let hasTime = await nextSlice();
      const vault = this.plugin.app.vault;
      const journals = new Map(this.entries.map(entry => [entry.path, entry.date]));
      let sum = 0, notes = 0, complete = this.journal?.state === "ready";
      for (const file of vault.getMarkdownFiles()) {
        if (!hasTime()) hasTime = await nextSlice();
        const diary = journals.get(file.path);
        if (!(diary ? diary.startsWith(prefix) : isHomeNotePath(file.path, this.plugin.settings.englishDiary)
          && new Date(file.stat.ctime).getFullYear() === year)) continue;
        notes++;
        const mtime = file.stat.mtime;
        let cached = this.wordCache.get(file);
        if (cached?.mtime !== mtime) {
          try {
            const markdown = await vault.read(file);
            signal.throwIfAborted();
            const count = await countNoteWordsInSlices(markdown, nextSlice, hasTime);
            signal.throwIfAborted();
            if (file.stat.mtime !== mtime) { this.summaryDirty = true; return; }
            cached = { mtime, count };
            this.wordCache.set(file, cached);
          } catch {
            signal.throwIfAborted();
            complete = false;
            continue;
          }
        }
        sum += cached.count;
      }
      const todos = await this.todoStore?.readOnlySnapshot().catch(() => null);
      signal.throwIfAborted();
      const due = todos && !todos.warnings.length ? todos.records.filter(item => validTodoDate(item.dueDate) && item.dueDate.startsWith(prefix)) : [];
      this.summary = { notes: this.journal?.state === "ready" ? notes : null, words: complete ? sum : null,
        rate: due.length ? Math.round(due.filter(item => item.done).length / due.length * 100) : null, year };
    } catch {
      if (signal.aborted) return;
      this.summary = { notes: null, words: null, rate: null, year };
    }
    this.renderCaption();
  }

  private async readJournal(nextSlice: () => Promise<() => boolean>, signal: AbortSignal): Promise<void> {
    const revision = this.journalRevision;
    try {
      const { settings, records } = await this.journalReader.buildJournalRecords(nextSlice);
      await nextSlice();
      signal.throwIfAborted();
      if (revision !== this.journalRevision) return;
      const available = settings.available && (!settings.folder || this.plugin.app.vault.getAbstractFileByPath(settings.folder) instanceof TFolder);
      const stats = journalStats(records, settings.folder, settings.format);
      this.entries = available ? stats.entries : [];
      this.journal = { days: available ? stats.days : [], state: available ? "ready" : "unconfigured" };
    } catch {
      if (signal.aborted || revision !== this.journalRevision) return;
      this.entries = []; this.journal = { state: "unavailable", days: [] };
    }
    this.needsJournal = false;
  }

  private renderFootprint(): void {
    const data = this.lastAnnual, journal = this.journal;
    if (!data || !journal) return;
    if (data === this.shownAnnual && this.graphKey === this.mode) { this.renderCaption(); return; }
    this.shownAnnual = data;
    this.graphKey = this.mode;
    const note = journal.state === "unavailable" ? this.t("日记暂时无法读取。", "Journals are unavailable.")
      : journal.state === "unconfigured" ? this.t("日记位置未配置。", "Journal location is not configured.") : "";
    const missing = this.mode === "journals" && !!note;
    this.graphNotice.hidden = !missing;
    if (missing && this.graphNotice.textContent !== note) this.graphNotice.setText(note);
    this.legend.hidden = missing;
    if (!missing) {
      if (this.chart?.year !== data.year) {
        this.chart?.dispose();
        this.chart = new LifeHeatmap(this.graph, this.legend, data.year, data.today, this.t("年度足迹", "Yearly activity"), this.plugin.settings.settingsLanguage !== "en");
      }
      this.chart.update(data[this.mode], (date, count) => date > data.today ? date : `${date} · ${this.mode === "all"
        ? this.t(`活动 ${count} 次`, `${count} activities`) : this.mode === "todos" ? this.t(`${count} 项`, `${count} completed`) : this.t(`${count} 篇`, `${count} entries`)}`);
    }
    if (this.chart) {
      this.chart.body.hidden = missing;
      this.chart.show(this.active && !missing);
    }
    this.renderCaption();
  }

  private renderCaption(): void {
    const data = this.lastAnnual;
    if (!data) return;
    const summary = this.summary?.year === data.year ? this.summary : null;
    const state = this.journal?.state;
    const key = JSON.stringify([summary, data.all.length, data.longest, data.partial, data.unknown, data.started, state]);
    if (key === this.captionKey) return;
    this.captionKey = key;
    this.footer.empty();
    const counts = this.footer.createDiv({ cls: "echoink-life-year-stats" });
    const fmt = (value: number | null | undefined) => value?.toLocaleString() ?? "—";
    const add = (prefix: string, value: string, suffix: string) => {
      const item = counts.createSpan({ cls: "echoink-life-year-stat" });
      if (counts.children.length > 1) item.createSpan({ cls: "echoink-life-year-dot", text: "·", attr: { "aria-hidden": "true" } });
      item.append(prefix);
      item.createEl("strong", { text: value });
      item.append(suffix);
    };
    add(this.t("今年 ", ""), fmt(summary?.notes), this.t(" 篇", " notes this year"));
    add(this.t("约 ", "About "), fmt(summary?.words), this.t(" 字", " words"));
    add(this.t("活跃 ", ""), fmt(data.all.length), this.t(" 天", " active days"));
    add(this.t("最长连续 ", "Longest streak "), fmt(data.longest), this.t(" 天", " days"));
    add(this.t("完成率 ", "Completion "), fmt(summary?.rate), summary?.rate == null ? "" : "%");
    if (data.partial) counts.title = this.t("仅统计可读取的足迹，活跃天数与连续天数为已知下限。", "Activity totals and streaks reflect the available history.");

  }

}
