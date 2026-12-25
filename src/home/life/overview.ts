import type CodexForObsidianPlugin from "../../main";
import { localTodoDate } from "../todo-completions";
import { LifeActivityView } from "./activity-view";
import { lifeCopy, type DesktopSnapshot, type LifeCopy } from "./controls";
import { LifeDatesView } from "./dates-view";
import { shiftDay } from "./day";
import { LifeDiaryView } from "./diary-view";
import { LifeFollowups } from "./followups";
import { lifeIdleSlice } from "./idle";
import { LifeMoodView } from "./mood-view";
import { LifeRhythmView } from "./rhythm-view";
import { LIFE_SECTIONS, type LifeSection, type LifeSettings } from "./settings";
import { LifeSlices } from "./slices";
import type { LifeSliceId } from "./slice-data";
import { LifeSummaryView } from "./summary-view";

interface LifeActions {
  insights?(): void;
  journal: () => void;
  persona: (month: string) => void;
  slice: (id: LifeSliceId) => void;
  module(id: "todos" | "finance"): void;
}

export class LifeOverview {
  readonly dates: HTMLElement;
  readonly sections = new Map<LifeSection, HTMLElement>();
  private readonly datesView: LifeDatesView;
  private readonly diary: LifeDiaryView;
  private readonly watch: LifeSummaryView;
  private readonly finance: LifeSummaryView;
  private readonly followups: LifeFollowups;
  private readonly activity: LifeActivityView;
  private readonly mood: LifeMoodView;
  private readonly rhythm: LifeRhythmView;
  private readonly slices: LifeSlices;
  private readonly nextGrid: HTMLElement;
  private readonly annualGrid: HTMLElement;
  private readonly status: HTMLElement;
  private readonly release?: () => void;
  private readonly t: LifeCopy;
  private active = false;
  private pending?: AbortController;
  private dirty = false;
  private ready = false;
  private settings?: LifeSettings;

  constructor(readonly root: HTMLElement, private readonly plugin: CodexForObsidianPlugin, actions: LifeActions) {
    const t = this.t = lifeCopy(plugin.settings.settingsLanguage);
    root.lang = plugin.settings.settingsLanguage === "en" ? "en" : "zh-CN";
    const port = plugin.life;
    this.diary = new LifeDiaryView(root, plugin, port, t);
    const dashboard = root.createDiv({ cls: "echoink-life-dashboard" });
    const detail = root.createEl("section", { cls: "echoink-life-detail-page" });
    const scroll = root.closest<HTMLElement>(".echoink-workbench");
    let scrollTop = 0;
    detail.hidden = true;
    this.dates = dashboard.createEl("section", { cls: "echoink-life-dates" });
    this.datesView = new LifeDatesView(this.dates, plugin, () => {
      this.refresh();
      this.slices.refreshDate();
    });
    this.status = dashboard.createDiv({ cls: "wb-secondary echoink-life-status", attr: { role: "status" } });
    this.status.setText(t("正在读取记录…", "Loading activity…"));
    this.nextGrid = dashboard.createDiv({ cls: "echoink-life-grid echoink-life-next" });
    this.watch = new LifeSummaryView(this.add(this.nextGrid, "watch"), "watch", plugin, t, () => actions.module("finance"));
    this.followups = new LifeFollowups(this.add(this.nextGrid, "followups"), t, port, () => actions.module("todos"));
    this.mood = new LifeMoodView(this.add(dashboard, "persona"), detail, plugin, t, actions.journal, port, actions.persona, opened => {
      if (opened) scrollTop = scroll?.scrollTop ?? 0;
      dashboard.hidden = opened;
      detail.hidden = !opened;
      if (scroll) scroll.scrollTop = opened ? 0 : scrollTop;
    });
    this.rhythm = new LifeRhythmView(this.add(dashboard, "writing"), t, port);
    this.finance = new LifeSummaryView(this.add(dashboard, "finance"), "finance", plugin, t, () => actions.module("finance"));
    const annual = this.annualGrid = dashboard.createDiv({ cls: "echoink-life-grid echoink-life-grid-annual" });
    this.activity = new LifeActivityView(this.add(annual, "footprint"), plugin);
    this.slices = new LifeSlices(this.add(annual, "slices"), plugin, actions.slice);
    this.release = port?.subscribe(reason => {
      if (reason && this.active) actions.insights?.();
      this.refresh();
    });
  }

  show(visible: boolean, settings: LifeSettings, active: boolean): void {
    this.root.parentElement?.classList.toggle("is-life-overview", visible);
    this.root.hidden = !visible;
    this.root.inert = !visible;
    this.diary.show(visible);
    const changed = this.settings !== settings || this.active !== (visible && active);
    this.active = visible && active;
    this.layout(settings);
    if (!this.active) this.pending?.abort();
    else if (changed) this.refresh();
  }

  private layout(settings: LifeSettings) {
    this.settings = settings;
    const enabled = (id: LifeSection) => settings.sections[id] !== false;
    for (const section of LIFE_SECTIONS) this.sections.get(section)!.hidden = !enabled(section);
    this.nextGrid.hidden = !enabled("watch") && !enabled("followups");
    this.annualGrid.hidden = !enabled("footprint") && !enabled("slices");
    this.annualGrid.classList.toggle("is-single", !enabled("footprint") || !enabled("slices"));
    this.datesView.show(this.active, settings);
    this.activity.show(this.active, settings);
    this.slices.show(this.active && enabled("slices"));
    if (this.root.hidden || !enabled("persona")) this.mood.close();
  }

  dispose(): void {
    this.active = false;
    this.pending?.abort();
    this.release?.();
    this.datesView.dispose();
    this.activity.dispose();
    this.finance.dispose();
    this.slices.dispose();
  }

  private refresh(): void {
    if (!this.active) return;
    if (this.pending) { this.dirty = true; return; }
    const controller = this.pending = new AbortController();
    this.dirty = false;
    void this.read(controller.signal).catch(() => {
      if (controller.signal.aborted) return;
      this.status.hidden = false;
      this.status.setText(this.t("记录暂时无法读取。", "Activity unavailable."));
      this.followups.render("error", []);
      this.watch.render({ state: "error", message: "" });
      this.finance.render({ state: "error", message: "" });
    }).finally(() => {
      this.pending = undefined;
      if (this.dirty) this.refresh();
    });
  }

  private async read(signal: AbortSignal) {
    const port = this.plugin.life;
    if (!port) throw new Error("Life unavailable");
    const snapshot: DesktopSnapshot = await port.read();
    signal.throwIfAborted();
    if (this.dirty) return;
    if (this.settings !== snapshot.settings) this.layout(snapshot.settings);
    const { sections } = snapshot.settings;
    this.diary.render(snapshot);
    if (sections.watch !== false) this.watch.render(snapshot.watch, snapshot);
    if (sections.finance !== false) this.finance.render(snapshot.finance);
    if (sections.followups) this.followups.render(snapshot.state, snapshot.upcomingTodos);
    if (snapshot.state !== "ready") {
      this.status.hidden = this.ready && snapshot.state === "loading";
      this.status.setText(snapshot.state === "loading" ? this.t("正在读取记录…", "Loading activity…") : this.t("记录暂时无法读取。", "Activity unavailable."));
      return;
    }
    const win = this.root.ownerDocument.defaultView!;
    let hasTime = await lifeIdleSlice(win, signal);
    signal.throwIfAborted();
    if (this.dirty) return;
    const now = new Date(), today = localTodoDate(now);
    const month = shiftDay(today, -29);
    const start = [shiftDay(today.slice(0, 7) + "-01", -1).slice(0, 7) + "-01", month].sort()[0];
    const recent = snapshot.days.filter(day => day.day >= start && day.day <= today);
    if (sections.persona) {
      const entries = snapshot.footprint.days.reduce((sum, day) => sum + (day.date >= month ? day.journals : 0), 0);
      this.mood.show(recent.filter(day => day.day >= month), entries, now, snapshot.conclusions.find(item => item.kind === "mood"));
    }
    if (!hasTime()) hasTime = await lifeIdleSlice(win, signal);
    signal.throwIfAborted();
    if (sections.writing) this.rhythm.show(recent, snapshot.bodyRecords, now, snapshot.conclusions.find(item => item.kind === "sleep"));
    if (!hasTime()) await lifeIdleSlice(win, signal);
    signal.throwIfAborted();
    if (sections.footprint) this.activity.update(snapshot.footprint, snapshot.autoOnlyPaths);
    this.ready = true;
    this.status.hidden = true;
  }

  private add(parent: HTMLElement, key: LifeSection): HTMLElement {
    const section = parent.createEl("section", { cls: `echoink-life-${key}`, attr: { "data-life-section": key } });
    this.sections.set(key, section);
    return section;
  }
}
