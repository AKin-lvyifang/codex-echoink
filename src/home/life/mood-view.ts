import { Notice } from "obsidian";
import { DIARY_MOODS, isDiaryMood, type DiaryMood, type DiaryMoodEvidence } from "../../diary-organizer/life-extraction";
import type CodexForObsidianPlugin from "../../main";
import { disposeOriginControls } from "../../settings/origin-controls";
import { localTodoDate } from "../todo-completions";
import { lifeButton, lifeHeading, type LifeCopy } from "./controls";
import { LifePersona } from "./persona";

type MoodRecord = DiaryMoodEvidence & { id: string; path: string; date: string };
const labels: Record<DiaryMood, readonly [string, string]> = { joy: ["愉悦", "Joy"], focus: ["专注", "Focus"], calm: ["平静", "Calm"], tired: ["疲惫", "Tired"] };

export class LifeMoodView {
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

  constructor(parent: HTMLElement, detail: HTMLElement, private readonly plugin: CodexForObsidianPlugin,
    private readonly t: LifeCopy, private readonly journal: () => void, private readonly openNote: (path: string) => void,
    openPersona: (month: string) => void, private readonly openDetail: (opened: boolean) => void) {
    const header = lifeHeading(parent, t("情绪与日记画像", "Mood and journal persona"), "book-open");
    const actions = header.createDiv({ cls: "echoink-life-mood-actions" });
    this.count = actions.createSpan({ cls: "wb-secondary" });
    this.detailsButton = lifeButton(actions, t("明细", "Details"), () => {
      this.opened = true;
      this.renderDetail();
      this.openDetail(true);
      this.title.focus();
    }, "tertiary", "chevron-right");
    this.content = parent.createDiv({ cls: "echoink-life-mood-content" });
    this.persona = new LifePersona(parent, t, openPersona);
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

  show(records: MoodRecord[], entries: number | null, now: Date, enabled: boolean): void {
    this.persona.show(this.plugin.settings.diaryPersona, now);
    const today = localTodoDate(now);
    const key = JSON.stringify([records, today, entries, enabled]);
    if (key === this.key) return;
    this.key = key;
    this.days = Array.from({ length: 30 }, (_, index) => localTodoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29 + index)));
    this.records = new Map();
    if (enabled) for (const record of records) {
      if (!this.records.has(record.date) || record.corrected) this.records.set(record.date, record);
    }
    const hasMatrix = enabled && entries !== null && entries >= 7;
    if (!this.days.includes(this.selected)) this.selected = [...this.records.keys()].sort().at(-1) ?? today;
    this.count.setText(!enabled || entries === null ? "" : hasMatrix
      ? this.t(`近 30 天 ${this.records.size} 篇`, `${this.records.size} journals in 30 days`)
      : this.t(`已有 ${entries} / 7 篇`, `${entries} / 7 journals`));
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
      const message = !enabled ? this.t("开启日记整理后，自动提取日记里的情绪和依据。", "Enable journal organizing to extract moods and evidence.")
        : entries === null ? this.t("正在读取日记…", "Reading journals…") : entries < 7
        ? this.t(`写满 7 篇日记后显示。当前已有 ${entries} 篇。`, `Appears after 7 journals. ${entries} so far.`)
        : this.t("暂无情绪记录，日记整理后会在这里显示。", "Mood records appear here when journals are organized.");
      empty.createDiv({ cls: "wb-secondary", text: message });
      lifeButton(empty, enabled ? this.t("打开日记", "Open journals") : this.t("去开启", "Open settings"),
        enabled ? this.journal : () => this.plugin.openWorkbenchModuleSettings("journal"), "secondary", "arrow-right");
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
    if (record) {
      const quote = this.evidence.createEl("button", { cls: "echoink-life-mood-quote", text: record.quote, attr: { type: "button" } });
      quote.onclick = () => this.openNote(record.path);
    }
  }

  private drawMatrix(parent: HTMLElement) {
    const wrapper = parent.createDiv({ cls: "echoink-life-mood-matrix" });
    const grid = wrapper.createDiv({ cls: "echoink-life-mood-grid", attr: { role: "group", "aria-label": this.t("近 30 天日记情绪分布", "Mood distribution over 30 days") } });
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
    const focused = (this.detailBody.ownerDocument.activeElement as HTMLElement | null)?.dataset.lifeMoodFix;
    this.detailBody.empty();
    const list = [...this.records.values()].sort((a, b) => b.date.localeCompare(a.date));
    this.detailBody.createDiv({ cls: "wb-secondary", text: this.t(`近 30 天 · ${list.length} 篇日记 · ${30 - list.length} 天未记录`,
      `Last 30 days · ${list.length} journals · ${30 - list.length} unrecorded days`) });
    const panel = this.detailBody.createDiv({ cls: "echoink-life-detail-panel" });
    this.drawMatrix(panel);
    const counts = panel.createDiv({ cls: "echoink-life-mood-actions wb-secondary" });
    for (const kind of DIARY_MOODS) {
      const label = counts.createSpan({ cls: "echoink-life-mood-total" });
      label.createSpan({ cls: `echoink-life-mood-dot is-${kind}` });
      label.createSpan({ text: this.t(`${labels[kind][0]} ${list.filter(row => row.kind === kind).length} 天`, `${labels[kind][1]} ${list.filter(row => row.kind === kind).length} days`) });
    }
    lifeHeading(this.detailBody, this.t("每日依据", "Daily evidence")).createSpan({ cls: "wb-secondary", text: this.t(`${list.length} 篇`, `${list.length} entries`) });
    const rows = this.detailBody.createDiv({ cls: "echoink-life-detail-panel echoink-life-detail-rows" });
    for (const record of list) {
      const row = rows.createDiv({ cls: "echoink-life-mood-row", attr: { "data-life-mood-date": record.date } });
      row.createSpan({ cls: "wb-secondary", text: record.date.slice(5) });
      const quote = row.createEl("button", { cls: "echoink-life-mood-quote", text: `“${record.quote}”`, attr: { type: "button" } });
      quote.onclick = () => { this.select(record.date); this.openNote(record.path); };
      if (record.corrected) row.createSpan({ cls: "wb-secondary", text: this.t("已修正", "Corrected") });
      const select = row.createEl("select", { cls: "dropdown echoink-life-mood-fix", attr: {
        "aria-label": this.t(`修正 ${record.date.slice(5)} 情绪判断`, `Correct mood for ${record.date}`), "data-life-mood-fix": record.date
      } });
      for (const kind of DIARY_MOODS) select.createEl("option", { text: this.t(...labels[kind]), attr: { value: kind } });
      select.value = record.kind;
      select.onchange = async () => {
        const kind = select.value;
        const engine = this.plugin.diaryOrganizer?.engine;
        if (!isDiaryMood(kind) || !engine) { select.value = record.kind; return; }
        select.disabled = true;
        try {
          this.selected = record.date;
          await engine.correctMood(record.id, kind);
          this.records.set(record.date, { ...record, kind, corrected: true });
          this.renderDetail();
          this.detailBody.querySelector<HTMLSelectElement>(`[data-life-mood-fix="${record.date}"]`)?.focus({ preventScroll: true });
        } catch {
          select.value = record.kind;
          new Notice(this.t("情绪修正未能保存。请重试。", "Mood correction could not be saved. Try again."));
        } finally { select.disabled = false; }
      };
    }
    this.select(this.selected);
    if (focused) this.detailBody.querySelector<HTMLSelectElement>(`[data-life-mood-fix="${focused}"]`)?.focus({ preventScroll: true });
  }
}
