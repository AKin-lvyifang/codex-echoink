import { VisibleCards } from "../visible-cards";
import { updateTaskCardSummary } from "./task-list";

export type TaskPreviewRequest = { key: string; read(): Promise<string> };
const MAX_IN_FLIGHT = 2;
const MAX_CACHED = 120;

export class TaskPreviews {
  private readonly cache = new Map<string, { key: string; summary?: string }>();
  private readonly inFlight = new Set<string>();
  private cards?: VisibleCards;
  private scope?: number;
  private generation = 0;
  private requests = new Map<string, TaskPreviewRequest>();

  get(id: string, key: string): string | undefined {
    const value = this.cache.get(id);
    return value?.key === key ? value.summary : undefined;
  }

  observe(list: HTMLElement, scope: number, requests: Map<string, TaskPreviewRequest>): void {
    if (this.scope !== scope) for (const [id, value] of this.cache) if (value.summary === undefined) this.cache.delete(id);
    this.cards?.dispose();
    this.cards = undefined;
    this.scope = scope;
    this.requests = requests;
    const win = list.ownerDocument.defaultView;
    if (!win || !requests.size) return;
    const cards = Array.from(list.querySelectorAll<HTMLElement>("[data-task-id]")).filter(card => requests.has(card.dataset.taskId ?? ""));
    this.cards = new VisibleCards(list, "[data-task-id]", cards, () => this.pump());
  }

  pause(): void {
    this.cards?.dispose();
    this.cards = undefined;
    this.scope = undefined;
    this.generation++;
    this.requests = new Map();
  }

  dispose(): void {
    this.pause();
    this.cache.clear();
  }

  private pump(): void {
    const { cards, scope } = this;
    if (!cards || scope === undefined) return;
    for (const card of cards.current()) {
      const id = card.dataset.taskId;
      const request = id && this.requests.get(id);
      if (!id || !request) continue;
      const previous = this.cache.get(id);
      if (previous?.key === request.key) {
        if (previous.summary !== undefined) updateTaskCardSummary(card, previous.summary);
        continue;
      }
      if (this.inFlight.size >= MAX_IN_FLIGHT || this.inFlight.has(id)) continue;
      this.inFlight.add(id);
      void this.load(id, request, scope, this.generation);
    }
  }

  private async load(id: string, request: TaskPreviewRequest, scope: number, generation: number): Promise<void> {
    let summary: string | undefined;
    try { summary = await request.read(); }
    catch { /* Leave the existing catalog summary; opening the task still shows its read error. */ }
    finally {
      this.inFlight.delete(id);
      if (this.generation === generation && this.scope === scope && this.cards?.active && this.requests.get(id)?.key === request.key) {
        this.cache.delete(id);
        this.cache.set(id, { key: request.key, summary });
        const oldest = this.cache.keys().next();
        if (this.cache.size > MAX_CACHED && !oldest.done) this.cache.delete(oldest.value);
      }
      this.pump();
    }
  }
}
