import { TFolder, TFile, type EventRef } from "obsidian";
import type CodexForObsidianPlugin from "../../main";
import { LifeHeatmap } from "./heatmap";
import { lifeIdleSlice } from "./idle";
import { HomeWorkbenchDataService } from "../home-workbench-data";
import { calendarOrdinal, localOrdinal } from "./calendar";
import { journalStats, type JournalEntry } from "../journal-stats";
import { isFootprintNote, type JournalActivity } from "./activity";
import { localTodoDate } from "../todo-completions";
import { isHomeNotePath } from "../home-note-visibility";
import { countNoteWordsInSlices } from "./word-count";
import { lifeCopy, lifeHeading, type DesktopSnapshot, type LifeCopy } from "./controls";
import { lifeSegments } from "./segments";
import type { LifeSettings } from "./settings";

const FILTERS = [{ value: "all", zh: "全部", en: "All" }, { value: "journals", zh: "日记", en: "Journal" }, { value: "todos", zh: "待办", en: "To-dos" }] as const;
type Filter = (typeof FILTERS)[number]["value"];
type LifeFootprint = DesktopSnapshot["footprint"];

export class LifeActivityView {
  private readonly t: LifeCopy;
  private readonly journalReader?: HomeWorkbenchDataService;
  private entries: JournalEntry[] = [];
  private readonly wordCache = new Map<TFile, { mtime: number; count: number }>();
  private observer?: IntersectionObserver;
  private visibleFootprint = false;
  private summaryDirty = true;
  private summaryLoading = false;
  private summaryWork?: AbortController;
  private projection?: AbortController;
  private projecting = false;
  private summary: { words: number | null; year: number } | null = null;
  private captionKey = "";
  private autoOnly = new Set<string>();
  private lastAnnual?: LifeFootprint;
  private readonly readout: HTMLElement;
  private hoverDate = "";
  private readonly graph: HTMLElement;
  private readonly footer: HTMLElement;
  private readonly legend: HTMLElement;
  private readonly releases: EventRef[] = [];
  private journal: JournalActivity | null = null;
  private mode: Filter = "all";
  private active = false;
  private needsJournal = true;
  private disposed = false;
  private journalRevision = 0;
  private journalKey = "";
  private graphKey = "";
  private chart?: LifeHeatmap;
  private settings?: LifeSettings;

  constructor(private readonly footprint: HTMLElement,
    private readonly plugin: Pick<CodexForObsidianPlugin, "app"> & { settings: Pick<CodexForObsidianPlugin["settings"], "settingsLanguage" | "journalDirectory" | "knowledgeBase" | "englishDiary"> },
    private readonly skipWords = false) {
    this.t = lifeCopy(plugin.settings.settingsLanguage);
    const head = lifeHeading(footprint, this.t("年度足迹", "Yearly activity"), "calendar");
    const filter = lifeSegments(head, this.t("足迹筛选", "Activity filter"), FILTERS.map(item => ({ value: item.value, label: this.t(item.zh, item.en) })), this.mode, value => {
      this.mode = value; filter.update(value); this.renderFootprint();
    });
    this.graph = footprint.createDiv();
    this.readout = footprint.createDiv({ cls: "wb-secondary echoink-life-readout" });
    const showDay = (event: Event) => {
      const target = event.target as HTMLElement;
      if (target.dataset.date) { this.hoverDate = target.dataset.date; this.readout.setText(target.getAttribute("aria-label") ?? ""); }
    };
    this.graph.onmouseover = showDay;
    this.graph.addEventListener("focusin", showDay);
    this.graph.onmouseleave = () => { this.hoverDate = ""; this.showDay(); };
    const foot = footprint.createDiv({ cls: "echoink-life-heat-footer" });
    this.footer = foot.createDiv({ cls: "echoink-life-footprint-caption" });
    this.legend = foot.createDiv({ cls: "echoink-life-heat-legend" });
    if (skipWords) return;
    this.journalReader = new HomeWorkbenchDataService(plugin.app, () => plugin.settings.journalDirectory, undefined, undefined, () => plugin.settings.knowledgeBase?.folderBindings);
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
  }

  update(data: LifeFootprint, autoOnlyPaths: readonly string[] = []) {
    if (this.autoOnly.size !== autoOnlyPaths.length || autoOnlyPaths.some(path => !this.autoOnly.has(path))) {
      this.autoOnly = new Set(autoOnlyPaths);
      this.invalidateSummary();
    }
    if (!this.skipWords && this.lastAnnual?.year !== data.year) this.invalidateSummary();
    this.lastAnnual = data;
    this.renderFootprint();
  }

  show(active: boolean, settings: LifeSettings): void {
    this.active = active;
    this.settings = settings;
    this.chart?.show(active && settings.sections.footprint);
    if (this.skipWords) return;
    if (!active || !settings.sections.footprint) { this.projection?.abort(); this.summaryWork?.abort(); return; }
    const key = JSON.stringify([this.plugin.settings.journalDirectory, this.plugin.settings.knowledgeBase?.folderBindings?.roles.journal]);
    if (key !== this.journalKey) {
      this.journalKey = key; this.needsJournal = true; this.journalRevision++;
      this.invalidateSummary();
    }
    this.schedule();
  }

  dispose(): void {
    this.active = false; this.disposed = true;
    this.projection?.abort(); this.summaryWork?.abort();
    this.chart?.dispose();
    this.observer?.disconnect();
    this.wordCache.clear();
    for (const ref of this.releases) this.plugin.app.vault.offref(ref);
  }

  private schedule(): void {
    const win = this.footprint.ownerDocument.defaultView;
    if (!this.active || !win || this.projecting || this.disposed || !this.settings?.sections.footprint || !this.visibleFootprint) return;
    if (!this.needsJournal) { this.scheduleSummary(); return; }
    const controller = this.projection = new AbortController();
    this.projecting = true;
    const signal = controller.signal;
    const nextSlice = () => lifeIdleSlice(win, signal);
    void nextSlice().then(() => this.readJournal(nextSlice, signal)).catch(error => {
      if (!signal.aborted) console.error("EchoInk: Life activity projection failed", error);
    }).finally(() => {
      this.projecting = false;
      this.projection = undefined;
      if (signal.aborted || this.needsJournal) this.schedule();
      else this.scheduleSummary();
    });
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
      let sum = 0, complete = this.journal?.state === "ready";
      for (const file of vault.getMarkdownFiles()) {
        if (!hasTime()) hasTime = await nextSlice();
        if (this.autoOnly.has(file.path) || !isFootprintNote(file.path)) continue;
        const diary = journals.get(file.path);
        if (!(diary ? diary.startsWith(prefix) : isHomeNotePath(file.path, this.plugin.settings.englishDiary)
          && new Date(file.stat.ctime).getFullYear() === year)) continue;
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
      this.summary = { words: complete ? sum : null, year };
    } catch {
      if (signal.aborted) return;
      this.summary = { words: null, year };
    }
    this.renderCaption();
  }

  private async readJournal(nextSlice: () => Promise<() => boolean>, signal: AbortSignal): Promise<void> {
    const revision = this.journalRevision;
    try {
      const { settings, records } = await this.journalReader!.buildJournalRecords(nextSlice);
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

  private showDay() {
    const day = this.hoverDate || localTodoDate(new Date());
    const cell = this.graph.querySelector(`[data-date="${day}"]`);
    this.readout.setText(cell?.getAttribute("aria-label") ?? "");
  }

  private renderFootprint(): void {
    const data = this.lastAnnual;
    if (!data) return;
    const today = localTodoDate(new Date());
    const key = JSON.stringify([this.mode, today, data.year, data.days]);
    if (key === this.graphKey) { this.renderCaption(); return; }
    this.graphKey = key;
    this.captionKey = "";
    if (this.chart?.year !== data.year) {
      this.chart?.dispose();
      this.chart = new LifeHeatmap(this.graph, this.legend, data.year, today, this.t("年度足迹", "Yearly activity"), this.plugin.settings.settingsLanguage !== "en");
    }
    const days = new Map(data.days.map(day => [day.date, day]));
    const mode = this.mode;
    this.chart.update(mode === "all" ? data.days : data.days.map(day => ({ date: day.date, count: day[mode] })), (date, count) => {
      const label = date === today ? this.t("今天", "Today") : date;
      if (date > today) return label;
      if (!count) return label + this.t(" · 无记录", " · No activity");
      if (mode !== "all") return label + " · " + (mode === "todos" ? this.t(`待办 ${count}`, `To-dos ${count}`) : this.t(`日记 ${count}`, `Journals ${count}`));
      const day = days.get(date)!;
      return [label, day.conversations && this.t(`对话 ${day.conversations}`, `Chats ${day.conversations}`),
        day.jots && this.t(`随记 ${day.jots}`, `Jots ${day.jots}`), day.todos && this.t(`待办 ${day.todos}`, `To-dos ${day.todos}`),
        day.journals && this.t(`日记 ${day.journals}`, `Journals ${day.journals}`), day.notes && this.t(`笔记 ${day.notes}`, `Notes ${day.notes}`)].filter(Boolean).join(" · ");
    });
    this.chart.show(this.active);
    this.showDay();
    this.renderCaption();
  }

  private renderCaption(): void {
    const data = this.lastAnnual;
    if (!data) return;
    const summary = this.summary?.year === data.year ? this.summary : null;
    const key = JSON.stringify([summary, data.activeDaysThisYear, data.completedTodosThisYear, data.partial, data.recordedDays, data.completionRate]);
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
    const completed = data.completedTodosThisYear;
    if (this.mode === "all") {
      if (data.recordedDays) add(this.t("用 Echo 记录的第 ", "Day "), fmt(data.recordedDays), this.t(" 天", " with Echo"));
      if (summary?.words != null) add(this.t("今年 ", ""), fmt(summary.words), this.t(" 字", " words this year"));
      add(this.t("活跃 ", ""), fmt(data.activeDaysThisYear), this.t(" 天", " active days"));
      if (completed != null) add(this.t("已完成待办 ", ""), fmt(completed), this.t(" 项", " to-dos completed"));
    } else if (this.mode === "todos") {
      const now = new Date(), monday = localOrdinal(now) - (now.getDay() + 6) % 7;
      const week = data.days.reduce((sum, day) => sum + (calendarOrdinal(day.date) >= monday ? day.todos : 0), 0);
      if (completed != null) add(this.t("今年已完成待办 ", ""), fmt(completed), this.t(" 项", " to-dos completed this year"));
      add(this.t("本周 ", ""), fmt(week), this.t(" 项", " this week"));
      if (data.completionRate != null) add(this.t("到期完成率 ", "Due completion "), fmt(data.completionRate), "%");
    } else {
      let entries = 0, streak = 0, longest = 0, last = -Infinity;
      for (const day of data.days) if (day.journals) {
        const date = calendarOrdinal(day.date);
        entries += day.journals;
        streak = date === last + 1 ? streak + 1 : 1;
        longest = Math.max(longest, streak);
        last = date;
      }
      add(this.t("今年已写日记 ", ""), fmt(entries), this.t(" 篇", " journals this year"));
      add(this.t("连续 ", "Streak "), fmt(last >= localOrdinal(new Date()) - 1 ? streak : 0), this.t(" 天", " days"));
      add(this.t("最长连续 ", "Longest streak "), fmt(longest), this.t(" 天", " days"));
    }
    if (data.partial) counts.title = this.t("仅统计可读取的记录。", "Totals reflect available records.");
  }
}
