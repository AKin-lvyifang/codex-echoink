import { setIcon } from "obsidian";
import type { LifeConclusion, LifeDayFacts, LifePort, Sleep } from "./contracts";
import { LifeConclusionView } from "./conclusion-view";
import { calendarOrdinal, localOrdinal } from "./calendar";
import { lifeHeading, type DesktopSnapshot, type LifeCopy } from "./controls";
import { lifeSegments } from "./segments";
import { lifeDay, shiftDay } from "./day";

type LifeBodyRecord = NonNullable<DesktopSnapshot["bodyRecords"]>[number] |
  (Sleep & { kind: "sleep"; date: string });

function writingSummary(days: LifeDayFacts[], now: Date) {
  const today = lifeDay(now);
  const first = shiftDay(today, -29), fortnight = shiftDay(today, -13);
  const lastMonth = shiftDay(today.slice(0, 7) + "-01", -1).slice(0, 7);
  const hours = Array<number>(24).fill(0), current: number[] = [], previous: number[] = [];
  let recorded = 0, overnight = 0;
  for (const day of days) {
    if (day.day > today) continue;
    if (day.lastWritingMinute !== undefined) {
      if (day.day >= fortnight) current.push(day.lastWritingMinute);
      if (day.day.startsWith(lastMonth)) previous.push(day.lastWritingMinute);
    }
    if (day.day < first || !day.writingHours?.some(Boolean)) continue;
    recorded++;
    if (day.writingHours.slice(0, 4).some(Boolean)) overnight++;
    day.writingHours.forEach((n, i) => { hours[i] += n; });
  }
  const blocks = hours.map((n, i) => n + hours[(i + 1) % 24] + hours[(i + 2) % 24]);
  const peak = Math.max(...blocks), total = hours.reduce((a, b) => a + b);
  const mean = (values: number[]) => Math.round(values.reduce((a, b) => a + b) / values.length);
  const minutes = current.length ? mean(current) : null;
  return { days: recorded, ready: recorded >= 7, hours, peak: blocks.indexOf(peak), share: total ? Math.round(100 * peak / total) : 0,
    overnight, minutes, change: minutes !== null && previous.length ? minutes - mean(previous) : null };
}
const hourLabel = (hour: number) => String(hour % 24).padStart(2, "0");
const clockLabel = (minutes: number) => `${hourLabel(Math.floor(minutes / 60))}:${String(minutes % 60).padStart(2, "0")}`;

export class LifeRhythmView {
  private readonly writing: HTMLElement;
  private readonly body: HTMLElement;
  private readonly tabs: ReturnType<typeof lifeSegments<"writing" | "health">>;
  private readonly conclusion: LifeConclusionView;
  private readonly aside: HTMLElement;
  private writingKey = "";
  private bodyKey = "";

  constructor(parent: HTMLElement, private readonly t: LifeCopy, port: LifePort | undefined, phone = false) {
    const head = lifeHeading(parent, t("作息与身体", "Writing and health"), "clock");
    this.tabs = lifeSegments(head, t("作息与身体", "Writing and health"), [
      { value: "writing", label: t("写作节律", "Writing rhythm") },
      { value: "health", label: t("身体记录", "Health records") }
    ] as const, "writing", value => this.select(value));
    const wide = parent.createDiv({ cls: "echoink-life-wide" });
    const chart = wide.createDiv({ cls: "echoink-life-chart echoink-life-rhythm" });
    this.aside = wide.createDiv({ cls: "echoink-life-aside" });
    this.conclusion = new LifeConclusionView(this.aside.createDiv({ cls: "echoink-life-conclusion" }), port, t, !phone);
    if (phone) wide.prepend(this.aside);
    this.writing = chart.createDiv({ cls: "echoink-life-rhythm-tab", attr: { "data-life-rhythm": "writing" } });
    this.body = chart.createDiv({ cls: "echoink-life-rhythm-tab", attr: { "data-life-rhythm": "health" } });
    this.select("writing");
  }

  show(days: LifeDayFacts[], body: DesktopSnapshot["bodyRecords"], now: Date, conclusion?: LifeConclusion) {
    this.aside.hidden = !conclusion;
    this.aside.parentElement!.classList.toggle("is-single", !conclusion);
    this.conclusion.show(conclusion);
    const records: LifeBodyRecord[] = [...(body ?? [])];
    for (const day of days) if (day.sleep) records.push({ ...day.sleep, kind: "sleep", date: day.sleep.night });
    this.showBody(records.sort((a, b) => b.date.localeCompare(a.date)), now);
    const data = writingSummary(days, now);
    this.writing.parentElement!.classList.toggle("has-records", data.ready || !!records.length);
    const key = JSON.stringify(data);
    if (key === this.writingKey) return;
    this.writingKey = key;
    this.writing.empty();
    if (!data.ready) this.empty(this.writing, this.t("暂无写作节律", "No writing rhythm yet"), this.t(`记录满 7 天后显示 24 小时写作活跃分布。当前已有 ${data.days} 天。`, `The hourly view appears after 7 recorded days. ${data.days} so far.`));
    else {
      const row = this.writing.createDiv({ cls: "echoink-life-clock-wrap" });
      this.drawClock(row, data);
      const stats = row.createDiv({ cls: "echoink-life-clock-stats" });
      const missing = this.t("暂无记录", "No records");
      const change = data.change === null ? this.t("暂无上月对比", "No comparison for last month")
        : data.change === 0 ? this.t("与上月相同", "Same as last month")
        : data.change > 0 ? this.t(`较上月晚 ${data.change} 分钟`, `${data.change} min later than last month`)
        : this.t(`较上月早 ${-data.change} 分钟`, `${-data.change} min earlier than last month`);
      const rows = [
        [this.t("最活跃时段", "Most active hours"), `${hourLabel(data.peak)}:00 – ${hourLabel(data.peak + 3)}:00`, this.t(`占近 30 天记录的 ${data.share}%`, `${data.share}% of the past 30 days' records`)],
        [this.t("近 14 天平均收笔", "Average finish, last 14 days"), data.minutes === null ? missing : clockLabel(data.minutes), data.minutes === null ? "" : change],
        [this.t("凌晨记录天数", "Days with late-night edits"), this.t(`${data.overnight} 天`, `${data.overnight} days`), this.t("00:00 后有编辑记录", "Edits after midnight")]
      ];
      rows.forEach(([name, value, note], index) => {
        const item = stats.createDiv();
        item.createDiv({ cls: "echoink-life-stat-label", text: name });
        item.createEl("strong", { cls: index === 2 ? "is-warn" : "", text: value });
        if (note) item.createDiv({ cls: "wb-secondary", text: note });
      });
    }
    if (!data.ready) this.source(this.writing, this.t("来源：自动统计日记与笔记修改时段", "Source: journal and note editing times"));
  }

  private showBody(records: readonly LifeBodyRecord[], now: Date): void {
    const today = localOrdinal(now);
    const key = JSON.stringify([today, records]);
    if (key === this.bodyKey) return;
    this.bodyKey = key;
    this.body.empty();
    if (!records.length) {
      this.empty(this.body, this.t("暂无身体记录", "No health records"), this.t("近期没有睡眠、运动或体重记录。", "No recent sleep, exercise or weight records."));
    } else {
      const list = this.body.createDiv({ cls: "echoink-life-health-list" });
      const sleep = records.filter(item => item.kind === "sleep"), latestSleep = sleep[0];
      const dateLabel = (day: string) => day.slice(5);
      if (latestSleep) {
        const nights = sleep.filter(item => item.hours !== undefined && calendarOrdinal(item.night) >= today - 6);
        const average = nights.length ? (nights.reduce((sum, item) => sum + item.hours!, 0) / nights.length).toFixed(1) : null;
        this.healthRow(list, "moon", this.t("睡眠", "Sleep"), latestSleep.hours !== undefined ? this.t(`${latestSleep.hours} 小时`, `${latestSleep.hours} h`)
          : latestSleep.quality === "late" ? this.t("熬夜", "Stayed up late") : this.t("没睡好", "Slept poorly"),
          dateLabel(latestSleep.date) + (average ? this.t(` · 近 7 天均值 ${average} 小时`, ` · 7-day average ${average} h`) : ""));
      }
      const weekStart = today - (now.getDay() + 6) % 7;
      const exercise = records.filter(item => item.kind === "exercise").filter(item => calendarOrdinal(item.date) >= weekStart);
      if (exercise.length) {
        const names = new Map<string, number>();
        for (const entry of exercise) names.set(entry.activity, (names.get(entry.activity) ?? 0) + 1);
        const summary = [...names].map(([name, count]) => this.t(`${name} ${count} 次`, `${name} ×${count}`)).join(" · ");
        this.healthRow(list, "activity", this.t("运动", "Exercise"), this.t(`本周 ${exercise.length} 次`, `${exercise.length} this week`),
          this.t(`日记提及${summary}`, `Journal mentions ${summary}`));
      }
      const weight = records.filter(item => item.kind === "weight"), latestWeight = weight[0];
      if (latestWeight) {
        const monthWeights = weight.filter(item => item.date.slice(0, 7) === latestWeight.date.slice(0, 7));
        const baseline = monthWeights.at(-1);
        const delta = baseline && baseline.date !== latestWeight.date ? latestWeight.kg - baseline.kg : null;
        const trend = delta === null ? "" : ` · ${this.t("较本月首次", "vs first this month")} ${delta > 0 ? "+" : ""}${delta.toFixed(1)} kg`;
        this.healthRow(list, "scale", this.t("体重", "Weight"), `${latestWeight.kg} kg`, dateLabel(latestWeight.date) + trend);
      }
      if (!list.childElementCount) this.empty(this.body, this.t("暂无身体记录", "No health records"), this.t("本周日记未提及运动。", "No journal exercise mentions this week."));
    }
    if (!records.length) this.source(this.body, this.t("来源：日记、随记与对话", "Source: journals, jots and chats"));
  }

  private select(value: "writing" | "health"): void {
    this.tabs.update(value);
    this.writing.hidden = value !== "writing";
    this.body.hidden = value !== "health";
  }

  private empty(parent: HTMLElement, title: string, note: string) {
    const empty = parent.createDiv({ cls: "echoink-life-empty" });
    empty.createEl("strong", { text: title });
    empty.createDiv({ cls: "wb-secondary", text: note });
    return empty;
  }

  private source(parent: HTMLElement, text: string) {
    parent.createDiv({ cls: "echoink-life-source", text });
  }

  private healthRow(list: HTMLElement, icon: string, name: string, value: string, summary: string) {
    const head = list.createDiv({ cls: "echoink-life-health-row" });
    setIcon(head.createSpan({ cls: "echoink-life-title-icon" }), icon);
    const copy = head.createDiv();
    copy.createDiv({ text: name });
    copy.createDiv({ cls: "wb-secondary", text: summary });
    head.createEl("strong", { text: value });
  }

  private drawClock(parent: HTMLElement, data: ReturnType<typeof writingSummary>) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = parent.ownerDocument.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 152 152");
    svg.setAttribute("class", "echoink-life-clock");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", this.t("写作规律 · 24 小时写作节律分布", "Writing patterns · 24-hour distribution"));
    const add = (name: string, attrs: Record<string, string | number>) => {
      const node = svg.ownerDocument.createElementNS(ns, name);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
      svg.append(node);
      return node;
    };
    add("title", {}).textContent = this.t("写作规律", "Writing patterns");
    add("circle", { cx: 76, cy: 76, r: 64, fill: "none", stroke: "var(--wb-line)", "stroke-dasharray": "2 3" });
    const max = Math.max(...data.hours);
    const point = (radius: number, angle: number) => `${(76 + radius * Math.cos(angle)).toFixed(1)} ${(76 + radius * Math.sin(angle)).toFixed(1)}`;
    data.hours.forEach((count, hour) => {
      const outer = 24 + Math.max(3, 40 * count / max);
      const start = (hour * 15 - 88.5) * Math.PI / 180, end = (hour * 15 - 76.5) * Math.PI / 180;
      const peak = count > 0 && (hour - data.peak + 24) % 24 < 3;
      const late = count > 0 && hour < 4;
      const sector = add("path", { d: `M${point(24, start)} L${point(outer, start)} A${outer} ${outer} 0 0 1 ${point(outer, end)} L${point(24, end)} A24 24 0 0 0 ${point(24, start)} Z`,
        fill: peak ? "var(--wb-text)" : late ? "var(--wb-warn)" : count ? "var(--wb-muted)" : "var(--wb-hover)",
        "fill-opacity": peak ? .9 : late ? .85 : count ? .32 : .8 });
      const title = svg.ownerDocument.createElementNS(ns, "title");
      title.textContent = this.t(`${hourLabel(hour)}:00 · 记录 ${count} 次`, `${hourLabel(hour)}:00 · ${count} edits`);
      sector.append(title);
    });
    add("circle", { cx: 76, cy: 76, r: 22, fill: "var(--wb-bg)" });
    for (const [x, y, value] of [[76, 10, "0"], [145, 79, "6"], [76, 149, "12"], [8, 79, "18"], [76, 79, "24 h"]] as const) {
      add("text", { x, y, "text-anchor": "middle", "font-size": 10, fill: "var(--wb-secondary)" }).textContent = value;
    }
    parent.append(svg);
  }
}
