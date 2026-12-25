import { DIARY_MOODS, type DiaryMood } from "../../diary-organizer/life-extraction";
import type { DiaryPersonaState } from "../diary-persona-core";
import { disposeOriginControls } from "../../settings/origin-controls";
import { localTodoDate } from "../todo-completions";
import { lifeButton, lifeHeading, showEvidence, type LifeCopy } from "./controls";
import { LifePersona } from "./persona";
import { LifeConclusionView, moodLabels as labels } from "./conclusion-view";
import type { Evidence, LifeConclusion, LifeDayFacts, LifePort } from "./contracts";

type MoodRecord = { kind: DiaryMood; date: string; corrected: boolean; evidence?: Evidence };

export class LifeMoodView {
  private readonly conclusion: LifeConclusionView;
  private readonly aside: HTMLElement;
  private readonly count: HTMLElement;
  private readonly detailsButton: HTMLButtonElement;
  private readonly content: HTMLElement;
  private readonly persona: LifePersona;
  private readonly title: HTMLElement;
  private readonly detailBody: HTMLElement;
  private records = new Map<string, MoodRecord>();
  private days: string[] = [];
  private key = "";
  private selected = "";
  private matrix?: HTMLElement;
  private evidence?: HTMLElement;
  private opened = false;

  constructor(parent: HTMLElement, detail: HTMLElement, private readonly plugin: { settings: { diaryPersona?: DiaryPersonaState } },
    private readonly t: LifeCopy, private readonly journal: () => void, private readonly port: LifePort | undefined,
    openPersona: (month: string) => void, private readonly openDetail: (opened: boolean) => void, private readonly phone = false) {
    const header = lifeHeading(parent, t("情绪与日记画像", "Mood and journal persona"), "book-open");
    const actions = header.createDiv({ cls: "echoink-life-mood-actions" });
    this.count = actions.createSpan({ cls: "wb-secondary" });
    this.detailsButton = lifeButton(actions, t("明细", "Details"), () => {
      this.opened = true;
      this.renderDetail();
      this.openDetail(true);
      this.title.focus();
    }, "tertiary", "chevron-right");
    const wide = parent.createDiv({ cls: "echoink-life-wide" });
    this.content = wide.createDiv({ cls: "echoink-life-chart echoink-life-mood-content" });
    this.aside = wide.createDiv({ cls: "echoink-life-aside" });
    this.conclusion = new LifeConclusionView(this.aside.createDiv({ cls: "echoink-life-conclusion" }), port, t, !phone);
    if (phone) wide.prepend(this.aside);
    this.persona = new LifePersona(phone ? wide : this.aside, t, openPersona);
    const top = lifeHeading(detail, t("情绪明细", "Mood details"));
    this.title = top.querySelector("h2")!;
    this.title.tabIndex = -1;
    const back = lifeButton(top, t("返回概览", "Back to overview"), () => this.close(), "tertiary", "arrow-left");
    top.prepend(back);
    this.detailBody = detail.createDiv({ cls: "echoink-life-mood-detail-body" });
  }

  close(): void {
    if (!this.opened) return;
    this.opened = false;
    this.openDetail(false);
    if (!this.detailsButton.hidden) this.detailsButton.focus({ preventScroll: true });
  }

  show(days: LifeDayFacts[], entries: number, now: Date, conclusion?: LifeConclusion): void {
    const today = localTodoDate(now);
    const records: MoodRecord[] = [];
    for (const day of days) {
      if (!day.mood) continue;
      const evidence = day.evidence.find(item => !("topic" in item) || item.topic === "mood");
      records.push({ date: day.day, kind: day.mood, corrected: day.corrected, evidence });
    }
    const hasMatrix = records.length > 0;
    this.conclusion.show(conclusion);
    this.persona.show(this.plugin.settings.diaryPersona, now, this.phone ? 0 : entries);
    this.aside.hidden = !conclusion && (this.phone || !this.persona.visible);
    this.aside.parentElement!.classList.toggle("is-single", this.aside.hidden);
    const key = JSON.stringify([records, today, entries]);
    if (key === this.key) return;
    this.key = key;
    this.days = Array.from({ length: 30 }, (_, index) => localTodoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29 + index)));
    this.records = new Map(records.map(item => [item.date, item]));
    if (!this.days.includes(this.selected) || !this.records.has(this.selected)) this.selected = [...this.records.keys()].sort().at(-1) ?? today;
    this.count.setText(hasMatrix ? this.t(`近 30 天 ${records.length} 天`, `${records.length} days in the last 30`)
      : entries < 7 ? this.t(`已有 ${entries} / 7 篇`, `${entries} / 7 journals`) : "");
    this.detailsButton.hidden = !hasMatrix || !this.records.size;
    if (this.detailsButton.hidden) this.close();
    disposeOriginControls(this.content);
    this.content.empty();
    if (hasMatrix && this.records.size) {
      this.matrix = this.drawMatrix(this.content);
      this.evidence = this.content.createDiv({ cls: "echoink-life-mood-evidence" });
      this.select(this.selected);
    } else {
      this.matrix = this.evidence = undefined;
      const empty = this.content.createDiv({ cls: "echoink-life-empty" });
      empty.createEl("strong", { text: this.t("暂无情绪与日记画像", "No mood or persona yet") });
      empty.createDiv({ cls: "wb-secondary", text: entries < 7
        ? this.t("记录情绪后显示分布，写满 7 篇日记后可生成日记人格。", "Recorded moods appear here. Journal persona requires 7 entries.")
        : this.t("暂无情绪记录。", "No moods recorded.") });
      lifeButton(empty, this.t("打开日记", "Open journals"), this.journal, "secondary", "arrow-right");
    }
    if (this.opened) this.renderDetail();
  }

  private select(day: string): void {
    const previous = this.selected;
    this.selected = day;
    for (const panel of [this.matrix, this.opened ? this.detailBody : undefined]) {
      if (previous && previous !== day) panel?.querySelectorAll<HTMLElement>(`[data-life-mood-date="${previous}"]`).forEach(cell => {
        cell.classList.remove("is-selected");
        if (cell.tagName === "BUTTON") cell.setAttribute("aria-pressed", "false");
      });
      panel?.querySelectorAll<HTMLElement>(`[data-life-mood-date="${day}"]`).forEach(cell => {
        cell.classList.add("is-selected");
        if (cell.tagName === "BUTTON") cell.setAttribute("aria-pressed", "true");
      });
    }
    if (!this.evidence) return;
    disposeOriginControls(this.evidence);
    this.evidence.empty();
    const record = this.records.get(day);
    this.evidence.createEl("strong", { text: `${day.slice(5)} · ${record ? this.t(...labels[record.kind]) : this.t("无记录", "No record")}` });
    if (record?.evidence && this.port) showEvidence(this.evidence, record.evidence, this.port, this.t);
  }

  private drawMatrix(parent: HTMLElement) {
    const wrapper = parent.createDiv({ cls: "echoink-life-mood-matrix" });
    const grid = wrapper.createDiv({ cls: "echoink-life-mood-grid", attr: { role: "group", "aria-label": this.t("近 30 天情绪分布", "Mood distribution over 30 days") } });
    for (const mood of DIARY_MOODS) {
      grid.createSpan({ cls: "echoink-life-mood-label", text: this.t(...labels[mood]) });
      for (const day of this.days) {
        const row = this.records.get(day), hit = row?.kind === mood;
        const label = `${day} · ${row ? this.t(...labels[row.kind]) : this.t("无记录", "No record")}`;
        const cell = grid.createEl("button", { cls: "echoink-life-mood-cell", attr: { type: "button", "aria-label": label, title: label, "aria-pressed": "false", "data-life-mood-date": day } });
        cell.tabIndex = mood === "joy" ? 0 : -1;
        cell.createSpan({ cls: `echoink-life-mood-dot ${hit ? `is-${mood}` : "is-idle"}` });
        cell.onclick = () => this.select(day);
      }
    }
    const axis = wrapper.createDiv({ cls: "echoink-life-mood-axis", attr: { "aria-hidden": "true" } });
    for (const i of [0, 14, 29]) axis.createSpan({ text: this.days[i].slice(5) });
    return wrapper;
  }

  private renderDetail(): void {
    disposeOriginControls(this.detailBody);
    this.detailBody.empty();
    const list = [...this.records.values()].sort((a, b) => b.date.localeCompare(a.date));
    this.detailBody.createDiv({ cls: "wb-secondary", text: this.t(`近 30 天 · ${list.length} 天有记录 · ${30 - list.length} 天未记录`,
      `Last 30 days · ${list.length} recorded days · ${30 - list.length} unrecorded days`) });
    const panel = this.detailBody.createDiv({ cls: "echoink-life-detail-panel" });
    this.drawMatrix(panel);
    const counts = panel.createDiv({ cls: "echoink-life-mood-actions wb-secondary" });
    for (const kind of DIARY_MOODS) {
      const label = counts.createSpan({ cls: "echoink-life-mood-total" });
      label.createSpan({ cls: `echoink-life-mood-dot is-${kind}` });
      label.createSpan({ text: this.t(`${labels[kind][0]} ${list.filter(row => row.kind === kind).length} 天`, `${labels[kind][1]} ${list.filter(row => row.kind === kind).length} days`) });
    }
    lifeHeading(this.detailBody, this.t("每日依据", "Daily evidence")).createSpan({ cls: "wb-secondary", text: this.t(`${list.length} 天`, `${list.length} days`) });
    const rows = this.detailBody.createDiv({ cls: "echoink-life-detail-panel echoink-life-detail-rows" });
    for (const record of list) {
      const row = rows.createDiv({ cls: "echoink-life-mood-row", attr: { "data-life-mood-date": record.date } });
      row.createSpan({ cls: "wb-secondary", text: record.date.slice(5) });
      const quote = row.createSpan({ cls: "echoink-life-mood-quote" });
      if (record.evidence && this.port) showEvidence(quote, record.evidence, this.port, this.t);
      else quote.setText(this.t(...labels[record.kind]));
      if (record.corrected) row.createSpan({ cls: "wb-secondary", text: this.t("已修正", "Corrected") });
    }
    this.select(this.selected);
  }
}
