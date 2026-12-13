import { bindOwnerWindow } from "./owned-dom";

/** The sidebar and workbench request previews only for exposed or focused rows.
 * Use the list's own window, which may be an Obsidian pop-out. */
export class VisibleCards {
  private readonly visible = new Set<HTMLElement>();
  private readonly targets: Set<HTMLElement>;
  private observer?: IntersectionObserver;
  private readonly stop: () => void;
  private disposed = false;

  constructor(
    private readonly list: HTMLElement,
    private readonly selector: string,
    cards: readonly HTMLElement[],
    changed: () => void
  ) {
    this.targets = new Set(cards);
    const refresh = () => { if (!this.disposed) changed(); };
    list.addEventListener("focusin", refresh);
    const detach = bindOwnerWindow(list, win => this.bind(win, refresh));
    this.stop = () => {
      list.removeEventListener("focusin", refresh);
      detach();
    };
  }

  private bind(win: NonNullable<Document["defaultView"]>, refresh: () => void): () => void {
    const list = this.list;
    const doc = list.ownerDocument;
    this.visible.clear();
    if (win.IntersectionObserver) {
      const observer = this.observer = new win.IntersectionObserver(entries => {
        if (this.disposed || observer !== this.observer) return;
        for (const { target, isIntersecting, intersectionRatio } of entries) {
          const card = target as HTMLElement;
          if (isIntersecting && intersectionRatio > 0 && this.targets.has(card)) this.visible.add(card);
          else this.visible.delete(card);
        }
        refresh();
      });
      for (const card of this.targets) observer.observe(card);
      doc.addEventListener("visibilitychange", refresh);
      return () => {
        doc.removeEventListener("visibilitychange", refresh);
        observer.disconnect();
        this.observer = undefined;
      };
    } else {
      let frame: number | undefined;
      const measure = () => {
        if (this.disposed) return;
        frame = undefined;
        this.visible.clear();
        if (!this.active) return;
        const bounds = list.getBoundingClientRect();
        const top = Math.max(0, bounds.top), bottom = Math.min(win.innerHeight, bounds.bottom);
        for (const card of this.targets) {
          const rect = card.getBoundingClientRect();
          if (rect.height > 0 && rect.top < bottom && rect.bottom > top) this.visible.add(card);
        }
        refresh();
      };
      const schedule = () => { if (frame === undefined && !this.disposed) frame = win.requestAnimationFrame(measure); };
      doc.addEventListener("scroll", schedule, true);
      doc.addEventListener("visibilitychange", schedule);
      win.addEventListener("resize", schedule);
      const observer = win.ResizeObserver ? new win.ResizeObserver(schedule) : undefined;
      observer?.observe(list);
      schedule();
      return () => {
        doc.removeEventListener("scroll", schedule, true);
        doc.removeEventListener("visibilitychange", schedule);
        win.removeEventListener("resize", schedule);
        observer?.disconnect();
        if (frame !== undefined) win.cancelAnimationFrame(frame);
      };
    }
  }

  get active(): boolean {
    const list = this.list;
    return !this.disposed && list.isConnected && !list.closest("[hidden]") && list.ownerDocument.visibilityState !== "hidden" && list.getClientRects().length > 0;
  }

  *current(): Iterable<HTMLElement> {
    if (!this.active) return;
    const focused = this.list.ownerDocument.activeElement?.closest<HTMLElement>(this.selector);
    if (focused && this.targets.has(focused) && this.list.contains(focused)) yield focused;
    for (const card of this.visible) if (card !== focused && this.list.contains(card)) yield card;
  }

  observe(card: HTMLElement): void {
    if (this.disposed || !this.observer || this.targets.has(card)) return;
    this.targets.add(card);
    this.observer.observe(card);
  }

  forget(card: HTMLElement): void {
    this.targets.delete(card);
    this.visible.delete(card);
    this.observer?.unobserve(card);
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    this.visible.clear();
    this.targets.clear();
  }
}
