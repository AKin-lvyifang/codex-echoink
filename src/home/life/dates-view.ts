import { Notice, setIcon } from "obsidian";
import type CodexForObsidianPlugin from "../../main";
import { createOriginCheck, createOriginInput, disposeOriginControls } from "../../settings/origin-controls";
import { setAmicroButtonPending } from "../../settings/amicro-buttons";
import { localTodoDate, validTodoDate } from "../todo-completions";
import { calendarTime, lifeAge } from "./calendar";
import { lifeButton, lifeCopy, lifeHeading, lifeAction, type LifeCopy } from "./controls";
import { importantDaysFromToday } from "./important-days";
import { lifeSegments } from "./segments";
import { normalizeLifeSettings, validExpectedAge, validRetirementAge, type ImportantDay, type LifeSettings } from "./settings";
import { saveLifeSettings } from "./save-settings";

interface LifeDatesPort {
  language: string;
  saveLifeSettings?: (settings: LifeSettings) => Promise<void>;
}

export class LifeDatesView {
  private readonly t: LifeCopy;
  private readonly age: HTMLElement;
  private readonly days: HTMLElement;
  private readonly datesForm: HTMLElement;
  private readonly rangeRows: { indicators: HTMLElement[]; value: Text; position: number }[];
  private chart?: HTMLElement;
  private meterTimer?: number;
  private active = false;
  private timer: number | undefined;
  private settings: LifeSettings | null = null;
  private today = "";
  private ageKey = "";
  private editingBirth = false;
  private curve: "calendar" | "perception" = "calendar";

  constructor(private readonly root: HTMLElement, private readonly plugin: CodexForObsidianPlugin | LifeDatesPort, private readonly dayChanged: () => void) {
    this.t = lifeCopy("language" in plugin ? plugin.language : plugin.settings.settingsLanguage);
    this.age = root.createDiv({ cls: "echoink-life-age" });
    const dates = root.createDiv({ cls: "echoink-life-periods" });
    const ranges = dates.createDiv({ cls: "echoink-life-ranges" });
    this.rangeRows = [this.t("今天", "Today"), this.t("本周", "This week"), this.t("本月", "This month")].map(label => {
      const row = ranges.createDiv({ cls: "echoink-life-range" });
      row.createSpan({ cls: "wb-secondary", text: label });
      const meter = row.createDiv({ cls: "echoink-life-meter", attr: { "aria-hidden": "true" } });
      const value = row.ownerDocument.createTextNode("");
      row.createSpan().append(value);
      return { indicators: Array.from({ length: 20 }, () => meter.createSpan()), value, position: -1 };
    });
    const important = dates.createDiv({ cls: "echoink-life-important-days" });
    const heading = lifeHeading(important, this.t("重要日子", "Important dates"));
    const add = lifeButton(heading, this.t("添加", "Add"), () => {
      if (this.datesForm.hidden) this.openDateForm(add);
      else this.closeForm(this.datesForm, add);
    }, "tertiary", "plus");
    add.hidden = !this.canEdit;
    add.setAttribute("aria-expanded", "false");
    this.days = important.createDiv({ cls: "echoink-life-day-list", attr: { "aria-live": "polite" } });
    this.datesForm = important.createDiv({ cls: "echoink-life-inline" });
    this.datesForm.hidden = true;
  }

  private get canEdit() { return !("language" in this.plugin) || !!this.plugin.saveLifeSettings; }

  private async save(change: (current: LifeSettings) => LifeSettings) {
    if ("language" in this.plugin) {
      const updated = change(this.settings!);
      await this.plugin.saveLifeSettings!(updated);
      this.settings = updated;
    } else {
      await saveLifeSettings(this.plugin, change);
      this.settings = this.plugin.settings.workbenchLife;
    }
  }

  show(active: boolean, settings: LifeSettings): void {
    const changed = active !== this.active;
    this.active = active;
    const daysChanged = this.settings?.days !== settings.days;
    this.settings = settings;
    if (!active) { this.stopClock(); return; }
    const now = new Date();
    const dayChanged = this.refreshDate(now);
    if (daysChanged && !dayChanged) this.renderImportantDays(now);
    if (changed) {
      this.refreshClockText(now);
      this.scheduleClock();
      this.refreshMeters(now);
    }
  }

  dispose(): void {
    this.active = false;
    this.stopClock();
    disposeOriginControls(this.root);
  }

  private stopClock(): void {
    const win = this.root.ownerDocument.defaultView;
    if (this.timer !== undefined) win?.clearTimeout(this.timer);
    if (this.meterTimer !== undefined) win?.clearTimeout(this.meterTimer);
    this.timer = this.meterTimer = undefined;
  }

  private scheduleClock(): void {
    this.timer = this.root.ownerDocument.defaultView?.setTimeout(() => {
      if (!this.active) return;
      const now = new Date();
      this.refreshClockText(now);
      if (this.refreshDate(now)) this.dayChanged();
      this.scheduleClock();
    }, 60_000 - (Date.now() % 60_000) + 20);
  }

  private refreshClockText(now: Date): void {
    const { hoursLeft, weekLeft, monthLeft } = calendarTime(now);
    const values = [this.t(`剩 ${hoursLeft} 小时`, `${hoursLeft} hr left`),
      this.t(`剩 ${weekLeft} 天`, `${weekLeft} d left`), this.t(`剩 ${monthLeft} 天`, `${monthLeft} d left`)];
    values.forEach((value, i) => {
      if (this.rangeRows[i].value.data !== value) this.rangeRows[i].value.data = value;
    });
  }

  // Discrete meter steps have their own boundary, independent of the minute clock.
  private refreshMeters(now: Date): void {
    const { todayProgress, weekProgress, monthProgress } = calendarTime(now);
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
    const dayLength = tomorrow - midnight;
    const monthDays = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    let next = tomorrow - now.getTime();
    [todayProgress, weekProgress, monthProgress].forEach((progress, i) => {
      const row = this.rangeRows[i], position = Math.round(progress * 20);
      if (row.position !== position) {
        row.position = position;
        row.indicators.forEach((indicator, j) => {
          indicator.classList.toggle("is-elapsed", j < position - 1);
          indicator.classList.toggle("is-current", j === position - 1);
        });
      }
      if (position < 20) next = Math.min(next, ((position + .5) / 20 - progress) * [1, 7, monthDays][i] * dayLength);
    });
    this.meterTimer = this.root.ownerDocument.defaultView?.setTimeout(() => {
      if (this.active) this.refreshMeters(new Date());
    }, Math.max(20, Math.ceil(next) + 20));
  }

  private refreshDate(now: Date): boolean {
    const today = localTodoDate(now), changed = today !== this.today;
    if (changed) { this.today = today; this.renderImportantDays(now); }
    const key = JSON.stringify([today, this.settings?.birthDate, this.settings?.expectedAge, this.settings?.retirementAge]);
    if (!this.editingBirth && key !== this.ageKey) { this.ageKey = key; this.renderAge(now); }
    return changed;
  }

  private renderAge(now: Date): void {
    disposeOriginControls(this.age); this.age.empty();
    const settings = this.settings ?? normalizeLifeSettings();
    const age = lifeAge(settings.birthDate, settings.expectedAge, now);
    if (!age) {
      lifeHeading(this.age, this.t("人生刻度", "Lifespan"));
      const empty = this.age.createDiv({ cls: "echoink-life-empty" });
      empty.createEl("strong", { text: this.t("暂无人生刻度", "No lifespan yet") });
      empty.createDiv({ cls: "wb-secondary", text: this.t("填写出生日期后显示人生刻度与余量。", "Set a birth date to show your lifespan and remaining time.") });
      if (this.canEdit) lifeButton(empty, this.t("填写出生日期", "Set birth date"), () => this.openBirthForm(), "secondary");
      return;
    }
    const top = this.age.createDiv({ cls: "echoink-life-heading echoink-life-age-heading" });
    const main = top.createDiv();
    main.createEl("strong", { cls: "echoink-life-age-number", text: this.t(`${age.years} 岁 ${age.months} 个月`, `${age.years} yr ${age.months} mo`) });
    main.createSpan({ cls: "wb-secondary", text: this.t(` 按 ${settings.expectedAge} 岁计`, ` Of ${settings.expectedAge} yr`) });
    if (age.perception !== null) {
      const tabs = lifeSegments(top, this.t("人生刻度视图", "Lifespan view"), [
        { value: "calendar", label: this.t("日历时间", "Calendar") }, { value: "perception", label: this.t("感知曲线", "Perception") }
      ] as const, this.curve, value => {
        if (value === this.curve) return;
        this.curve = value;
        tabs.update(value);
        this.renderChart(settings, age);
      });
    }
    const elapsed = this.t(`日历已过 ${(age.elapsed * 100).toFixed(1)}%`, `${(age.elapsed * 100).toFixed(1)}% elapsed`);
    const perception = age.perception !== null ? this.t(` · 时间体感约 ${Math.round(age.perception * 100)}%`, ` · Illustrative perception: ${Math.round(age.perception * 100)}%`) : "";
    main.createDiv({ cls: "wb-secondary echoink-life-age-meta", text: elapsed + perception });
    this.chart = this.age.createDiv({ cls: "echoink-life-age-chart" });
    this.renderChart(settings, age);
    if (settings.retirementAge === null && this.canEdit) this.retirementPrompt();
    const { yearProgress, yearLeft } = calendarTime(now);
    const numbers = this.age.createDiv({ cls: "echoink-life-figures" });
    const unit = this.t("天", "d");
    const figures = [
      [this.t("已走过", "Elapsed"), age.lived.toLocaleString(), unit],
      [age.remaining < 0 ? this.t("已超出预计", "Beyond estimate") : this.t("剩余约", "Remaining"), Math.abs(age.remaining).toLocaleString(), unit],
      [this.t("今年已过", "Year elapsed"), (yearProgress * 100).toFixed(1), this.t(`% · 剩 ${yearLeft} 天`, `% · ${yearLeft} d left`)]
    ];
    for (const [label, value, suffix] of figures) {
      const item = numbers.createDiv();
      item.createSpan({ cls: "wb-secondary", text: label });
      item.createEl("strong", { text: value }).createEl("small", { text: suffix });
    }
  }

  private retirementPrompt() {
    const line = this.age.createDiv({ cls: "echoink-life-inline echoink-life-retirement" });
    const label = line.createSpan({ text: this.t("退休年龄未填写", "Retirement age not set") });
    const edit = lifeButton(line, this.t("填写", "Set"), () => {
      label.hidden = edit.hidden = true;
      form.hidden = false;
      input.focus();
    }, "tertiary", "chevron-right");
    const form = line.createDiv({ cls: "echoink-life-inline" });
    form.hidden = true;
    const name = this.t("退休年龄", "Retirement age");
    form.createSpan({ text: name });
    const input = createOriginInput(form, { cls: "echoink-life-age-field", type: "number", attr: { min: 1, max: 150, step: 1, "aria-label": name } });
    input.required = true;
    const cancel = lifeButton(form, this.t("取消", "Cancel"), () => {
      form.hidden = true;
      label.hidden = edit.hidden = false;
      edit.focus();
    });
    const save = lifeButton(form, this.t("保存", "Save"), () => lifeAction(save, this.t, async () => {
      const retirementAge = input.valueAsNumber;
      if (!validRetirementAge(retirementAge)) { input.reportValidity(); return; }
      cancel.disabled = input.disabled = true;
      try {
        await this.save(state => ({ ...state, retirementAge }));
        this.refreshDate(new Date());
      } finally { cancel.disabled = input.disabled = false; }
    }), "primary");
  }

  private renderChart(settings: LifeSettings, age: NonNullable<ReturnType<typeof lifeAge>>): void {
    this.chart?.empty();
    if (this.curve === "perception" && age.perception !== null) this.renderPerception(settings.expectedAge, age, settings.retirementAge);
    else this.renderTimeline(settings.expectedAge, age, settings.retirementAge);
  }

  private createChart(width: number, height: number, label: string) {
    const ns = "http://www.w3.org/2000/svg";
    const chart = this.chart!;
    const svg = chart.ownerDocument.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", label);
    chart.append(svg);
    return (name: string, attrs: Record<string, string | number>, text?: string) => {
      const node = svg.ownerDocument.createElementNS(ns, name);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
      if (text) node.textContent = text;
      svg.append(node);
    };
  }

  private renderTimeline(length: number, age: NonNullable<ReturnType<typeof lifeAge>>, retirement: number | null): void {
    const add = this.createChart(540, 86, this.t(`人生时间线，0 到 ${length} 岁`, `Lifespan from 0 to ${length} years`));
    const current = Math.min(length, age.years), accent = "var(--echoink-theme-accent, var(--interactive-accent))";
    const xOf = (year: number) => 8 + 524 * year / length;
    for (let year = 0; year <= length; year++) {
      const x = xOf(year), decade = year % 10 === 0, here = year === current;
      add("line", { x1: x, x2: x, y1: here ? 28 : decade ? 34 : 39, y2: 62, "stroke-linecap": "round",
        stroke: here ? accent : year < current ? "var(--wb-text)" : "var(--wb-line)",
        "stroke-opacity": !here && year < current ? .78 : 1, "stroke-width": here ? 3.2 : decade ? 2.2 : 1.7 });
      if (year === length || decade && year < length - 3) add("text", { x, y: 78, "text-anchor": year === length ? "end" : year === 0 ? "start" : "middle",
        "font-size": 10, fill: "var(--wb-muted)" }, String(year));
      if (here) {
        add("circle", { cx: x, cy: 21, r: 2.8, fill: accent });
        add("text", { x, y: 12, "text-anchor": x < 60 ? "start" : x > 470 ? "end" : "middle", "font-size": 10.5,
          "font-weight": 600, fill: "var(--wb-text)" }, this.t(`此刻 ${age.years} 岁`, `Now ${age.years} yr`));
      }
    }
    if (retirement !== null) this.markRetirement(add, retirement, xOf(Math.min(length, retirement)), 27);
  }

  private renderPerception(length: number, age: NonNullable<ReturnType<typeof lifeAge>>, retirement: number | null): void {
    const add = this.createChart(540, 142, this.t("时间感知曲线", "Time perception curve"));
    const xOf = (year: number) => 34 + 490 * year / length, yOf = (part: number) => 118 - 98 * part;
    for (const part of [0, .25, .5, .75, 1]) {
      const y = yOf(part);
      add("line", { x1: 34, x2: 524, y1: y, y2: y, stroke: "var(--wb-line)" });
      if (part !== .25) add("text", { x: 28, y: y + 3, "text-anchor": "end", "font-size": 9.5, fill: "var(--wb-muted)" }, `${part * 100}%`);
    }
    for (const year of [0, 20, 40, 60, length].filter((value, index) => index === 4 || value < length - 4)) {
      add("text", { x: xOf(year), y: 136, "text-anchor": "middle", "font-size": 9.5, fill: "var(--wb-muted)" }, this.t(`${year} 岁`, `${year} yr`));
    }
    const path = Array.from({ length }, (_, index) => {
      const year = index + 1;
      return `L${xOf(year)} ${yOf(Math.log(year) / Math.log(length))}`;
    });
    const x = xOf(length * age.elapsed), p = yOf(age.perception ?? 0), c = yOf(age.elapsed);
    add("line", { x1: 34, y1: 118, x2: 524, y2: 20, stroke: "var(--wb-muted)", "stroke-width": 1.2, "stroke-dasharray": "4 3" });
    add("path", { d: `M34 118${path.join("")}`, stroke: "var(--wb-text)", fill: "none", "stroke-width": 2, "stroke-linecap": "round" });
    add("line", { x1: x, x2: x, y1: 20, y2: 118, stroke: "var(--wb-line)", "stroke-dasharray": "2 2" });
    add("circle", { cx: x, cy: p, r: 3.6, fill: "var(--echoink-theme-accent, var(--interactive-accent))", stroke: "var(--wb-text)" });
    add("circle", { cx: x, cy: c, r: 3, fill: "var(--wb-bg)", stroke: "var(--wb-muted)" });
    add("text", { x: Math.max(52, x - 6), y: p - 10, "text-anchor": x < 90 ? "start" : "end", "font-size": 10.5,
      "font-weight": 600, fill: "var(--wb-text)" }, this.t(`体感 ${Math.round((age.perception ?? 0) * 100)}%`, `Perception ${Math.round((age.perception ?? 0) * 100)}%`));
    add("text", { x: x > 470 ? x - 8 : x + 9, y: c + 13, "text-anchor": x > 470 ? "end" : "start", "font-size": 10.5,
      fill: "var(--wb-muted)" }, this.t(`日历 ${Math.round(age.elapsed * 100)}%`, `Calendar ${Math.round(age.elapsed * 100)}%`));
    if (retirement !== null) this.markRetirement(add, retirement, xOf(Math.min(length, retirement)), 129);
  }

  private markRetirement(add: ReturnType<LifeDatesView["createChart"]>, retirement: number, x: number, y: number): void {
    add("text", { x, y, "text-anchor": x > 478 ? "end" : x < 35 ? "start" : "middle", "font-size": 10, fill: "var(--wb-muted)" },
      this.t(`退休 ${retirement}`, `Retirement ${retirement}`));
  }

  private openBirthForm(): void {
    this.editingBirth = true;
    disposeOriginControls(this.age); this.age.empty();
    lifeHeading(this.age, this.t("人生刻度", "Lifespan"));
    const form = this.age.createDiv({ cls: "echoink-life-inline" });
    const name = this.t("出生日期", "Birth date");
    const date = createOriginInput(form, { type: "date", value: this.settings?.birthDate, attr: { "aria-label": name, max: localTodoDate(new Date()) } });
    const expected = createOriginInput(form, { type: "number", cls: "echoink-life-age-field", value: String(this.settings?.expectedAge ?? 80),
      attr: { "aria-label": this.t("预计年龄", "Expected lifespan"), min: 2, max: 150, step: 1 } });
    const error = form.createSpan({ cls: "echoink-life-form-error", attr: { role: "status" } });
    const close = () => { this.editingBirth = false; this.ageKey = ""; this.refreshDate(new Date()); };
    const cancel = lifeButton(form, this.t("取消", "Cancel"), close);
    const save = lifeButton(form, this.t("保存", "Save"), async () => {
      const birthDate = date.value;
      if (!validTodoDate(birthDate) || birthDate > localTodoDate(new Date())) { error.setText(this.t("请选择今天或更早的出生日期。", "Choose a birth date on or before today.")); return; }
      const expectedAge = expected.valueAsNumber;
      if (!validExpectedAge(expectedAge)) { error.setText(this.t("预计年龄请输入 2 到 150 岁。", "Enter a lifespan from 2 to 150 years.")); return; }
      save.disabled = cancel.disabled = true; setAmicroButtonPending(save, true);
      try { await this.save(state => ({ ...state, birthDate, expectedAge })); close(); }
      catch { error.setText(this.t("出生日期未能保存。请重试。", "Birth date could not be saved. Try again.")); }
      finally { save.disabled = cancel.disabled = false; setAmicroButtonPending(save, false); }
    }, "primary");
    date.focus();
  }

  private closeForm(form: HTMLElement, trigger: HTMLButtonElement): void {
    form.hidden = true;
    disposeOriginControls(form); form.empty();
    trigger.disabled = false;
    trigger.setAttribute("aria-expanded", "false");
    trigger.focus();
  }

  private openDateForm(trigger: HTMLButtonElement): void {
    const form = this.datesForm;
    form.hidden = false; trigger.setAttribute("aria-expanded", "true");
    const name = createOriginInput(form, { attr: { "aria-label": this.t("名称", "Name"), placeholder: this.t("名称，例如 体检", "Name, e.g. checkup"), maxlength: 160 } });
    const date = createOriginInput(form, { type: "date", attr: { "aria-label": this.t("日期", "Date") } });
    const label = form.createEl("label");
    const annually = createOriginCheck(label);
    label.createSpan({ text: this.t("每年重复", "Repeat yearly") });
    const error = form.createSpan({ cls: "echoink-life-form-error", attr: { role: "status" } });
    const cancel = lifeButton(form, this.t("取消", "Cancel"), () => this.closeForm(form, trigger));
    const save = lifeButton(form, this.t("添加", "Add"), async () => {
      if (!name.value.trim() || !validTodoDate(date.value)) {
        error.setText(this.t("请填写名称并选择有效日期。", "Enter a name and a valid date.")); return;
      }
      trigger.disabled = cancel.disabled = save.disabled = true; setAmicroButtonPending(save, true);
      const day = { id: crypto.randomUUID(), date: date.value, name: name.value.trim(), annually: annually.checked, updatedAt: Date.now() };
      try {
        await this.save(state => ({ ...state, days: [...state.days, day] }));
        this.renderImportantDays(new Date());
        this.closeForm(form, trigger);
      }
      catch { error.setText(this.t("重要日子未能保存。请重试。", "Important date could not be saved. Try again.")); }
      finally { trigger.disabled = cancel.disabled = save.disabled = false; setAmicroButtonPending(save, false); }
    }, "primary");
    name.focus();
  }

  private renderImportantDays(now: Date): void {
    this.days.empty();
    const records = (this.settings?.days ?? []).filter((day): day is ImportantDay => !("deleted" in day));
    const upcoming = importantDaysFromToday(records, now);
    if (!upcoming.length) this.days.setText(this.t("暂无重要日子", "No important dates"));
    for (const day of upcoming) {
      const row = this.days.createDiv({ cls: "echoink-life-day" });
      setIcon(row.createSpan({ cls: "echoink-life-title-icon", attr: { "aria-hidden": "true" } }), day.offset < 0 ? "flame" : "calendar-days");
      row.createSpan({ cls: "echoink-life-day-name", text: day.name, attr: { title: day.name } });
      row.createEl("time", { cls: "wb-secondary", text: day.next.slice(5), attr: { datetime: day.next, "aria-label": day.next } });
      row.createEl("strong", { cls: day.offset < 0 ? "is-past" : "", text: day.offset === 0 ? this.t("今天", "Today") : day.offset < 0
        ? this.t(`已 ${-day.offset} 天`, `${-day.offset} d ago`) : this.t(`${day.offset} 天后`, `In ${day.offset} d`) });
      if ("language" in this.plugin) continue;
      const remove = row.createEl("button", { cls: "clickable-icon echoink-life-day-remove", attr: { type: "button", "aria-label": this.t(`删除${day.name}`, `Remove ${day.name}`) } });
      setIcon(remove, "trash-2");
      remove.onclick = async () => {
        remove.disabled = true;
        try {
          await this.save(state => ({ ...state, days: state.days.map(entry => entry.id === day.id
            ? { id: entry.id, updatedAt: Math.max(Date.now(), entry.updatedAt + 1), deleted: true } : entry) }));
          this.renderImportantDays(new Date());
        } catch {
          new Notice(this.t("重要日子未能删除。请重试。", "Important date could not be removed. Try again."));
          remove.disabled = false;
        }
      };
    }
  }
}
