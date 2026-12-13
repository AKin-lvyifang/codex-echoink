import { bindOwnerWindow } from "../owned-dom";

type TaskWindowRow = { kind: "task" | "group" | "section"; id?: string };
type Geometry = { height: number; top: number; bottom: number };
const ESTIMATES: Record<TaskWindowRow["kind"], Geometry> = {
  task: { height: 61, top: 0, bottom: 6 },
  group: { height: 16, top: 12, bottom: 6 },
  section: { height: 20, top: 14, bottom: 6 }
};
const OVERSCAN = 180;

export class TaskListWindow<Row extends TaskWindowRow> {
  private win: NonNullable<Document["defaultView"]>;
  private readonly canvas: HTMLElement;
  private readonly samples = new Map<Row["kind"], HTMLElement>();
  private readonly mounted = new Map<number, HTMLElement>();
  private readonly ids = new Map<string, number>();
  private readonly starts: number[] = [];
  private readonly ends: number[] = [];
  private readonly geometry = { ...ESTIMATES };
  private readonly detachWindow: () => void;
  private frame?: number;
  private sizeDirty = false;

  constructor(private readonly list: HTMLElement, private readonly rows: readonly Row[],
    private readonly createRow: (parent: HTMLElement, row: Row, measure: boolean) => HTMLElement,
    private readonly changed: () => void, scrollTop: number, focused?: string) {
    this.win = list.ownerDocument.defaultView!;
    this.canvas = list.createDiv({ cls: "echoink-task-window-canvas" });
    list.classList.add("is-windowed");
    const measurement = this.canvas.createDiv({ cls: "echoink-task-window-measure", attr: { "aria-hidden": "true" } });
    for (const [index, row] of rows.entries()) {
      if (row.id) this.ids.set(row.id, index);
      if (!this.samples.has(row.kind)) this.samples.set(row.kind, this.createRow(measurement, row, true));
    }
    this.measure();
    this.restore(scrollTop, focused);
    list.addEventListener("scroll", this.schedule, { passive: true });
    list.addEventListener("keydown", this.tab);
    this.detachWindow = bindOwnerWindow(list, win => {
      if (win !== this.win) {
        this.win = win;
        this.resize();
      }
      win.addEventListener("resize", this.resize);
      const observer = win.ResizeObserver ? new win.ResizeObserver(this.resize) : undefined;
      observer?.observe(list);
      for (const sample of this.samples.values()) observer?.observe(sample);
      return () => {
        observer?.disconnect();
        win.removeEventListener("resize", this.resize);
        if (this.frame !== undefined) win.cancelAnimationFrame(this.frame);
        this.frame = undefined;
      };
    });
  }

  restore(scrollTop: number, focused?: string): void {
    this.list.scrollTop = scrollTop;
    const index = focused === undefined ? undefined : this.ids.get(focused);
    this.render(index);
    if (index !== undefined) this.mounted.get(index)?.focus({ preventScroll: true });
  }

  dispose(): void {
    this.detachWindow();
    this.list.removeEventListener("scroll", this.schedule);
    this.list.removeEventListener("keydown", this.tab);
    this.mounted.clear();
    this.canvas.remove();
  }

  private measure(): void {
    for (const [kind, sample] of this.samples) {
      const height = sample.getBoundingClientRect().height;
      if (height <= 0) continue;
      const style = this.win.getComputedStyle(sample);
      this.geometry[kind] = { height, top: parseFloat(style.marginTop) || 0, bottom: parseFloat(style.marginBottom) || 0 };
    }
    let bottom = 0, margin = 0;
    for (const [index, row] of this.rows.entries()) {
      const size = this.geometry[row.kind];
      this.starts[index] = bottom + Math.max(margin, size.top);
      this.ends[index] = bottom = this.starts[index] + size.height;
      margin = size.bottom;
    }
    this.canvas.style.height = `${bottom + margin}px`;
    for (const [index, element] of this.mounted) this.position(index, element);
  }

  private firstAt(top: number): number {
    let left = 0, right = this.ends.length;
    while (left < right) {
      const middle = (left + right) >>> 1;
      if (this.ends[middle] <= top) left = middle + 1;
      else right = middle;
    }
    return left;
  }

  private position(index: number, element: HTMLElement): void {
    element.setCssProps({ top: `${this.starts[index] - this.geometry[this.rows[index].kind].top}px` });
  }

  private render(focusIndex?: number): void {
    const top = this.list.scrollTop;
    const first = this.firstAt(Math.max(0, top - OVERSCAN));
    const bottom = top + (this.list.clientHeight || 400) + OVERSCAN;
    const active = this.list.ownerDocument.activeElement as HTMLElement | null;
    const focused = active?.dataset.taskId;
    const keep = focusIndex ?? (focused && this.list.contains(active) ? this.ids.get(focused) : undefined);
    const indices = new Set<number>();
    for (let index = first; index < this.rows.length && this.starts[index] < bottom; index++) indices.add(index);
    if (keep !== undefined) indices.add(keep);
    let changed = false;
    for (const [index, element] of this.mounted) if (!indices.has(index)) {
      element.remove(); this.mounted.delete(index); changed = true;
    }
    let before: HTMLElement | null = null;
    for (const index of [...indices].sort((left, right) => right - left)) {
      let element = this.mounted.get(index);
      if (!element) {
        element = this.createRow(this.canvas, this.rows[index], false);
        this.position(index, element);
        this.canvas.insertBefore(element, before);
        this.mounted.set(index, element);
        changed = true;
      }
      before = element;
    }
    if (changed) this.changed();
  }

  private readonly schedule = (): void => {
    if (this.frame !== undefined) return;
    this.frame = this.win.requestAnimationFrame(() => {
      this.frame = undefined;
      if (this.sizeDirty) {
        this.sizeDirty = false;
        const anchor = this.firstAt(this.list.scrollTop);
        const offset = this.list.scrollTop - (this.starts[anchor] ?? 0);
        this.measure();
        if (this.starts[anchor] !== undefined) this.list.scrollTop = this.starts[anchor] + offset;
      }
      this.render();
    });
  };

  private readonly resize = (): void => {
    this.sizeDirty = true;
    this.schedule();
  };

  private readonly tab = (event: KeyboardEvent): void => {
    if (event.key !== "Tab" || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const button = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-task-id]");
    const index = button?.dataset.taskId && this.ids.get(button.dataset.taskId);
    if (typeof index !== "number") return;
    const step = event.shiftKey ? -1 : 1;
    let next = index + step;
    while (this.rows[next] && this.rows[next].kind !== "task") next += step;
    if (!this.rows[next] || this.mounted.has(next)) return;
    event.preventDefault();
    this.list.scrollTop = step > 0 ? this.ends[next] - this.list.clientHeight : this.starts[next];
    this.render(next);
    this.mounted.get(next)?.focus({ preventScroll: true });
  };
}
