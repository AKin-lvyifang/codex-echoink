import { LIFE_SECTIONS, type LifeSection, type LifeSettings } from "./settings";
import type CodexForObsidianPlugin from "../../main";
import { LifeDatesView } from "./dates-view";
import { lifeCopy } from "./controls";
import { LifeFollowups, type FollowupActions } from "./followups";
import { LifeActivityView } from "./activity-view";
import { LifeMoodView } from "./mood-view";
import { LifeRhythmView } from "./rhythm-view";
import { Notice, TFile } from "obsidian";
import { LifeSlices } from "./slices";
import type { LifeSliceId } from "./slice-data";

/** The Life overview owns its content regions. The workbench owns which one is visible. */
export class LifeOverview {
  readonly dates: HTMLElement;
  readonly sections = new Map<LifeSection, HTMLElement>();
  readonly followups: LifeFollowups;
  private readonly datesView: LifeDatesView;
  private readonly activity: LifeActivityView;
  private readonly mood: LifeMoodView;
  private readonly slices: LifeSlices;
  private readonly activityGrid: HTMLElement;
  private readonly annualGrid: HTMLElement;

  constructor(readonly root: HTMLElement, plugin: CodexForObsidianPlugin, actions: FollowupActions & { journal: () => void; persona: (month: string) => void; slice: (id: LifeSliceId) => void }) {
    const t = lifeCopy(plugin.settings.settingsLanguage);
    const dashboard = root.createDiv({ cls: "echoink-life-dashboard" });
    const detail = root.createEl("section", { cls: "echoink-life-detail-page" });
    const scroll = root.closest<HTMLElement>(".echoink-workbench");
    let scrollTop = 0;
    detail.hidden = true;
    const openNote = (path: string) => {
      const file = plugin.app.vault.getAbstractFileByPath(path);
      const unavailable = () => new Notice(t("无法打开日记。", "Could not open the journal."));
      if (!(file instanceof TFile)) { unavailable(); return; }
      void plugin.app.workspace.getLeaf("tab").openFile(file).catch(unavailable);
    };
    this.dates = dashboard.createEl("section", { cls: "echoink-life-dates" });
    this.datesView = new LifeDatesView(this.dates, plugin, () => {
      this.activity.refreshDate();
      this.slices.refreshDate();
    });
    this.followups = new LifeFollowups(this.add(dashboard, "followups"), t, actions);
    const activity = this.activityGrid = dashboard.createDiv({ cls: "echoink-life-grid echoink-life-grid-rhythm" });
    this.mood = new LifeMoodView(this.add(activity, "persona"), detail, plugin, t, actions.journal, openNote, actions.persona, opened => {
      if (opened) scrollTop = scroll?.scrollTop ?? 0;
      dashboard.hidden = opened;
      detail.hidden = !opened;
      if (scroll) scroll.scrollTop = opened ? 0 : scrollTop;
    });
    const rhythm = new LifeRhythmView(this.add(activity, "writing"), t, actions.journal,
      () => void plugin.openWorkbenchModuleSettings("journal"), openNote);
    const annual = this.annualGrid = dashboard.createDiv({ cls: "echoink-life-grid echoink-life-grid-annual" });
    this.activity = new LifeActivityView(rhythm, this.mood, this.add(annual, "footprint"), plugin);
    this.slices = new LifeSlices(this.add(annual, "slices"), plugin, actions.slice);
  }

  show(visible: boolean, settings: LifeSettings, active: boolean): void {
    this.root.hidden = !visible;
    this.root.inert = !visible;
    for (const section of LIFE_SECTIONS) this.sections.get(section)!.hidden = !settings.sections[section];
    this.activityGrid.hidden = !settings.sections.persona && !settings.sections.writing;
    this.annualGrid.hidden = !settings.sections.footprint && !settings.sections.slices;
    this.annualGrid.classList.toggle("is-single", !settings.sections.footprint || !settings.sections.slices);
    this.datesView.show(visible && active, settings);
    this.activity.show(visible && active, settings);
    this.slices.show(visible && active && settings.sections.slices);
    if (!visible || !settings.sections.persona) this.mood.close();
  }

  dispose(): void { this.datesView.dispose(); this.activity.dispose(); this.slices.dispose(); }

  private add(parent: HTMLElement, key: LifeSection): HTMLElement {
    const section = parent.createEl("section", { cls: `echoink-life-${key}`, attr: { "data-life-section": key } });
    this.sections.set(key, section);
    return section;
  }
}
