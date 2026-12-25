import { lifeDay } from "./day";

export interface LifeTurn {
  conversationId: string;
  entryId: string;
  at: number;
  analyze?: boolean;
  forkOf?: string;
}
export interface LifeHistory {
  turns: LifeTurn[];
  partial: boolean;
}
export interface ChatSource {
  conversationId: string;
  entryId: string;
  at: number;
  text: string;
  forkOf?: string;
  prefillSource?: string;
  automatic?: boolean;
  attachment?: boolean;
}

export function usableId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,180}$/u.test(value);
}
export function originalParent(forkOf?: string): string | undefined {
  if (!forkOf) return;
  const split = forkOf.indexOf(":");
  const id = forkOf.slice(split + 1);
  return split > 0 && usableId(id) ? id : undefined;
}
export function rootConversation(id: string, parents: ReadonlyMap<string, string>): string {
  for (let n = 0; n < parents.size && parents.has(id); n++) id = parents.get(id)!;
  return id;
}

export function acceptedTurn(input: ChatSource): LifeTurn | null {
  const { conversationId, entryId, at } = input;
  if (input.automatic || !usableId(conversationId) || !entryId || !Number.isSafeInteger(at) || at <= 0
    || !input.text.trim() && !input.attachment) return null;
  const parent = input.prefillSource?.startsWith("sync-fork:") ? input.prefillSource.slice("sync-fork:".length) : input.forkOf;
  return { conversationId, entryId, at, forkOf: originalParent(parent), analyze: !input.attachment && !input.prefillSource };
}

export function analysisText(text: string): string {
  return text.length <= 2000 ? text : Array.from(text).slice(0, 2000).join("");
}

export function conversationDays(turns: Iterable<LifeTurn>, parents: ReadonlyMap<string, string>) {
  const days = new Map<string, Set<string>>();
  for (const turn of turns) {
    const date = lifeDay(turn.at);
    let ids = days.get(date);
    if (!ids) { ids = new Set(); days.set(date, ids); }
    ids.add(rootConversation(turn.conversationId, parents));
  }
  return [...days].map(([date, ids]) => ({ date, ids: [...ids].sort() })).sort((a, b) => a.date.localeCompare(b.date));
}
