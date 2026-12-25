import { isDiaryMood, type DiaryMood } from "../../diary-organizer/life-extraction";
import { redactEchoInkLocalSecretsV1 } from "../../security/local-secrets";
import { validTodoDate } from "../todo-completions";
import { usableId } from "./conversations";
import { lifeRevision, moodNames, type WeekCache, type Preference } from "./conclusions";
import type { LifeConclusion, LifeDayFacts, LifePort } from "./contracts";

export interface LifeMemoryReceipt { id: string; revision: number; source: string; content: string }
export interface LifeMemory {
  enabled(): boolean;
  save(id: string, content: string, explicit: boolean): Promise<LifeMemoryReceipt | null>;
  undo(receipt: LifeMemoryReceipt): Promise<void>;
}
export interface LifeCorrection {
  id: string; at: number; week: string; dates: string[]; mood?: DiaryMood; from?: DiaryMood; text: string;
  preference: string; remember: boolean; saved: boolean; undone?: number;
}
export interface LearningState {
  changes: LifeCorrection[];
  receipts: Record<string, { receipt: LifeMemoryReceipt; sources: string[] }>;
  week?: WeekCache;
}
export function emptyLearning(): LearningState { return { changes: [], receipts: {} }; }
export function validCorrection(e: LifeCorrection): boolean {
  return !!e && usableId(e.id) && Number.isSafeInteger(e.at) && /^(mood|sleep)-\d{4}-\d{2}-\d{2}$/u.test(e.week)
    && Array.isArray(e.dates) && e.dates.length <= 7 && e.dates.every(validTodoDate)
    && (!e.mood || isDiaryMood(e.mood)) && (!e.from || isDiaryMood(e.from))
    && typeof e.text === "string" && e.text.length <= 500 && typeof e.preference === "string" && e.preference.length <= 700
    && typeof e.remember === "boolean" && typeof e.saved === "boolean" && (e.undone === undefined || Number.isSafeInteger(e.undone));
}
type CorrectionInput = Parameters<NonNullable<LifePort["correctConclusion"]>>[0];
const order = (a: LifeCorrection, b: LifeCorrection) => a.at - b.at || a.id.localeCompare(b.id);
export class LifeCorrections {
  readonly state = emptyLearning();
  private queue = Promise.resolve();
  constructor(private memory: LifeMemory | undefined, private persist: () => Promise<void>, private now: () => number) {}
  private active() { return this.state.changes.filter(e => !e.undone).sort(order); }
  recent() { return this.active().slice(-20).map(edit => ({ id: edit.id, text: edit.preference })); }
  examples() { return this.recent().map(edit => edit.text); }
  merge(remote: readonly LifeCorrection[]) {
    let changed = false;
    for (const edit of remote) {
      if (!validCorrection(edit)) continue;
      const current = this.state.changes.find(e => e.id === edit.id);
      if (!current) { this.state.changes.push({ ...edit }); changed = true; }
      else if (edit.undone && !current.undone) { current.undone = edit.undone; changed = true; }
    }
    return changed;
  }
  apply(days: LifeDayFacts[], week = this.state.week) {
    const active = this.active();
    const moods = new Map<string, DiaryMood>();
    for (const edit of active) if (edit.mood) for (const day of edit.dates) moods.set(day, edit.mood);
    const conclusions: LifeConclusion[] = (week?.results ?? []).map(fact => {
      const edit = active.filter(item => item.week === fact.id).at(-1);
      if (!edit) return fact;
      return { ...fact, text: edit.text, mood: edit.mood ?? edit.from ?? fact.mood, correctionId: edit.id,
        revision: lifeRevision([fact.revision, edit.id]), learning: edit.saved ? "saved" : "reference" };
    });
    return { conclusions, days: days.map(day => moods.has(day.day) ? { ...day, mood: moods.get(day.day), corrected: true } : day) };
  }
  private enqueue(action: () => Promise<void>) {
    const next = this.queue.then(action);
    this.queue = next.catch(() => {});
    return next;
  }
  correct(input: CorrectionInput, current: () => { conclusions: LifeConclusion[]; days: LifeDayFacts[] }) {
    return this.enqueue(async () => {
      const { conclusions, days } = current();
      const fact = conclusions.find(f => f.id === input.id);
      if (!fact || input.revision !== fact.revision) throw new Error("结论已更新，请重新查看");
      if (input.mood && (fact.kind !== "mood" || !isDiaryMood(input.mood))) throw new Error("情绪分类无效");
      const custom = redactEchoInkLocalSecretsV1(input.text?.trim() ?? "");
      const mood = input.mood;
      const changed = mood && mood !== fact.mood;
      if (((!custom || custom === fact.text) && !changed && !input.remember) || custom.length > 500) throw new Error("请填写有效的修改内容");
      const text = custom || (changed ? "" : fact.text);
      const dates = changed && fact.mood
        ? days.filter(day => day.mood === fact.mood && fact.affectedDays.includes(day.day)).map(day => day.day) : [];
      const preference = !custom && mood && fact.mood && changed ? `判断类似情绪时，用户将“${moodNames[fact.mood]}”修正为“${moodNames[mood]}”。`
        : `用户对${fact.kind === "sleep" ? "睡眠" : "情绪"}的解读偏好：${text || (mood && moodNames[mood])}`;
      const edit: LifeCorrection = { id: crypto.randomUUID(), week: fact.id, dates, from: fact.mood,
        mood: changed ? mood : undefined, text, preference, at: Math.max(this.now(), (this.active().at(-1)?.at ?? 0) + 1), remember: input.remember, saved: false };
      if (this.memory?.enabled() && edit.remember) {
        const receipt = await this.memory.save(edit.id, preference, true);
        if (receipt) { this.state.receipts[edit.id] = { receipt, sources: [edit.id] }; edit.saved = true; }
      }
      this.state.changes.push(edit);
      try { await this.persist(); }
      catch {
        this.state.changes = this.state.changes.filter(e => e !== edit);
        if (this.state.receipts[edit.id]) await this.memory?.undo(this.state.receipts[edit.id].receipt);
        delete this.state.receipts[edit.id];
        throw new Error("修改未能保存");
      }
    });
  }
  async learn(preference?: Preference | null) {
    if (!this.memory?.enabled() || !preference || typeof preference.text !== "string" || !preference.text.trim()
      || preference.text.length > 500 || !Array.isArray(preference.sources)) return;
    const recent = this.active().slice(-20).filter(change => !change.remember && preference.sources.includes(change.id));
    if (recent.length < 3) return;
    const sources = recent.map(change => change.id);
    const id = "learn-" + lifeRevision(sources);
    if (this.state.receipts[id]) return;
    const receipt = await this.memory.save(id, redactEchoInkLocalSecretsV1(preference.text.trim()), false);
    if (!receipt) return;
    this.state.receipts[id] = { receipt, sources };
    for (const edit of recent) edit.saved = true;
  }
  async reconcile() {
    for (const [id, { receipt, sources }] of Object.entries(this.state.receipts)) {
      const count = this.active().filter(edit => sources.includes(edit.id)).length;
      if (count >= (sources.length === 1 ? 1 : 3) || !this.memory) continue;
      await this.memory.undo(receipt);
      delete this.state.receipts[id];
      for (const edit of this.state.changes) if (sources.includes(edit.id)) {
        edit.saved = Object.values(this.state.receipts).some(other => other.sources.includes(edit.id));
      }
    }
  }
  undo(id: string) {
    return this.enqueue(async () => {
      const edit = this.active().find(e => e.id === id);
      if (!edit) return;
      edit.undone = Math.max(this.now(), edit.at + 1);
      try { await this.reconcile(); await this.persist(); }
      catch { delete edit.undone; throw new Error("撤销未完成，请重试"); }
    });
  }
}
