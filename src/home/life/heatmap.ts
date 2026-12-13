import { localTodoDate } from "../todo-completions";

export class LifeHeatmap {
  readonly body: HTMLElement;
  private readonly scroll: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly cells: HTMLButtonElement[] = [];
  private readonly dates: string[] = [];
  private frame?: number;
  private focused: number;
  private shown = false;

  constructor(parent: HTMLElement, legend: HTMLElement, readonly year: number, today: string, title: string, zh: boolean) {
    this.body = parent.createDiv({ cls: "todo-history-body echoink-activity-heatmap" });
    const calendar = this.body.createDiv({ cls: "activity-heatmap-calendar" });
    this.scroll = calendar.createDiv({ cls: "todo-heatmap-scroll" });
    this.grid = this.scroll.createDiv({ cls: "todo-heatmap-grid", attr: { "aria-label": title } });
    const first = new Date(year, 0, 1, 12), end = new Date(year + 1, 0, 1, 12);
    const firstDay = first.getDay();
    this.focused = 0;
    let index = 0;
    for (const date = first; date < end; date.setDate(date.getDate() + 1), index++) {
      const day = localTodoDate(date);
      const column = Math.floor((index + firstDay) / 7) + 1;
      if (date.getDate() === 1) {
        const label = this.grid.createSpan({ cls: "todo-heatmap-month",
          text: zh ? `${date.getMonth() + 1} 月` : date.toLocaleString("en-US", { month: "short" }) });
        label.style.gridColumn = String(column);
      }
      const cell = this.grid.createEl("button", { cls: "todo-heatmap-cell todo-level-0",
        attr: { type: "button", "data-date": day, tabindex: -1 } });
      cell.style.gridColumn = String(column);
      cell.style.gridRow = String(date.getDay() + 2);
      this.cells.push(cell);
      this.dates.push(day);
      if (day <= today) this.focused = index;
    }
    this.grid.style.setProperty("--todo-heatmap-weeks", String(Math.ceil((index + firstDay) / 7)));
    this.cells[this.focused].tabIndex = 0;
    this.grid.addEventListener("focusin", this.onFocus);
    this.grid.onkeydown = event => {
      if (!this.cells.includes(event.target as HTMLButtonElement)) return;
      const offset = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[event.key];
      const next = event.key === "Home" ? 0 : event.key === "End" ? this.cells.length - 1
        : offset === undefined ? -1 : Math.max(0, Math.min(this.cells.length - 1, this.focused + offset));
      if (next < 0) return;
      event.preventDefault();
      this.cells[next].focus();
    };
    legend.empty();
    const scale = legend.createDiv({ cls: "heatmap-legend todo-heatmap-legend", attr: { "aria-label": title } });
    scale.createSpan({ text: zh ? "少" : "Less", attr: { "aria-hidden": "true" } });
    for (let level = 0; level <= 4; level++) scale.createSpan({ attr: { "aria-label": level === 4 ? "4+" : level } })
      .createEl("b", { cls: `todo-heatmap-swatch todo-level-${level}`, attr: { "aria-hidden": "true" } });
    scale.createSpan({ text: zh ? "多" : "More", attr: { "aria-hidden": "true" } });
  }

  private readonly onFocus = (event: FocusEvent): void => {
      const next = this.cells.indexOf(event.target as HTMLButtonElement);
      if (next < 0 || next === this.focused) return;
      this.cells[this.focused].tabIndex = -1;
      this.cells[next].tabIndex = 0;
      this.focused = next;
  };

  update(days: readonly { date: string; count: number }[], label: (date: string, count: number) => string): void {
    const counts = new Map(days.map(day => [day.date, day.count]));
    this.cells.forEach((cell, i) => {
      const date = this.dates[i], count = counts.get(date) ?? 0;
      const cls = `todo-heatmap-cell todo-level-${Math.min(4, count)}`;
      const title = label(date, count);
      if (cell.className !== cls) cell.className = cls;
      if (cell.title !== title) { cell.title = title; cell.setAttribute("aria-label", title); }
    });
  }

  show(active: boolean): void {
    const win = this.body.ownerDocument.defaultView;
    if (!active && this.frame !== undefined) { win?.cancelAnimationFrame(this.frame); this.frame = undefined; }
    if (!active || this.shown || this.frame !== undefined) return;
    this.frame = win?.requestAnimationFrame(() => {
      this.frame = undefined;
      if (!this.body.isConnected || this.body.hidden) return;
      this.shown = true;
      const width = this.scroll.clientWidth;
      const right = this.cells[this.focused].getBoundingClientRect().right - this.grid.getBoundingClientRect().left;
      this.scroll.scrollLeft = right - width + width / 7;
    });
  }

  dispose(): void {
    this.show(false);
    this.grid.removeEventListener("focusin", this.onFocus);
    this.grid.onkeydown = null;
    this.body.remove();
  }
}
