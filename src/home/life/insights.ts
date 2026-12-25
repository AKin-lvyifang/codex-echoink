import { cloudFolderExcludedBy, cloudFolderState } from "../../sync/cloud/scope";
import type { HomeWorkbenchDataService } from "../home-workbench-data";
import { normalizeDiaryPersonaState, type DiaryPersonaState } from "../diary-persona-core";
import { redactEchoInkLocalSecretsV1 } from "../../security/local-secrets";
import { validWeek, type WeekCache } from "./conclusions";
import type { LifeCorrection } from "./corrections";
import type { DiaryShared } from "../../diary-organizer/auto-diary";
import { isDiaryMood, type DiaryLifeEvidence, type DiaryMood, type SleepEvidence } from "../../diary-organizer/life-extraction";
import { validTodoDate } from "../todo-completions";
import type { HomeActivityTouch } from "../home-activity-core";
import type { LifeBodyRecord, LifeDayFacts, Sleep } from "./contracts";
import { isBeforeLifeCutoff, lifeDayForHour, shiftDay } from "./day";
import { conversationDays, rootConversation, type LifeTurn, usableId } from "./conversations";

export interface JournalFacts { path?: string; id: string; date: string; life: DiaryLifeEvidence; updatedAt: number }
export interface DailySignal {
  day: string; sourceDay: string; id: string; updatedAt: number;
  source: "journal" | "chat" | "jot"; corrected: boolean;
  mood?: DiaryMood; sleep?: Sleep; quote?: string;
}
export interface WritingDay { date: string; hours: number[]; last: number }
export interface Insights {
  diary?: DiaryShared;
  diaryPersona?: DiaryPersonaState;
  week?: WeekCache;
  changes?: LifeCorrection[];
  bodyRecords?: LifeBodyRecord[];
  conversations: { date: string; ids: string[] }[];
  forks: [string, string][];
  writing: WritingDay[];
  signals: DailySignal[];
  partial: boolean;
}

// Weekly text and persona outlive diary extraction. At the Vault root only actual journals count.
function journalScope(source: HomeWorkbenchDataService, excluded: readonly string[], hasJots: boolean) {
  const settings = source.getJournalSettings();
  const scope = settings.folder ? cloudFolderState(settings.folder, excluded) : undefined;
  const excludedDays = new Set<string>();
  if (!settings.folder || (scope === "mixed" && hasJots)) {
    for (const { file, date } of source.journalFiles(settings)) {
      if (!cloudFolderExcludedBy(file.path, excluded)) continue;
      excludedDays.add(date);
      if (!hasJots) break;
    }
  }
  return { scope: scope ?? (excludedDays.size ? "mixed" : "true"), excludedDays };
}

export function shareableInsights(local: Insights, source: HomeWorkbenchDataService, journals: readonly JournalFacts[],
  automatic: readonly DailySignal[], excluded: readonly string[]): Insights {
  if (!excluded.length) return local;
  const { scope, excludedDays } = journalScope(source, excluded, automatic.some(s => s.source === "jot"));
  const included = scope === "false" ? [] : journals.filter(doc => doc.path && !cloudFolderExcludedBy(doc.path, excluded));
  if (scope === "true" && included.length === journals.length) return local;
  // Sleep may describe the preceding night. Only the source journal determines whether a jot is shared.
  const signals = automatic.filter(s => s.source === "chat" || (s.source === "jot" && scope !== "false" && !excludedDays.has(s.sourceDay)));
  return { ...local, week: undefined, diaryPersona: undefined, changes: undefined,
    bodyRecords: journalBodyRecords(included), signals: [...journalSignals(included), ...signals] };
}

export function sleepNight(entry: SleepEvidence, date: string): string {
  const previous = shiftDay(date, -1);
  if (/昨晚|昨夜|昨天晚上|last night/iu.test(entry.quote)) return previous;
  return entry.night === previous ? previous : date;
}

/** Only extracted values are shared. Never copy file paths, note bodies or chat/jot text. */
export function journalBodyRecords(records: readonly JournalFacts[]) {
  const body: LifeBodyRecord[] = [];
  for (const doc of records) for (const item of doc.life.body) {
    if (item.kind === "exercise") body.push({ date: doc.date, kind: item.kind, activity: item.activity });
    if (item.kind === "weight") body.push({ date: doc.date, kind: item.kind, kg: item.kg });
  }
  return body;
}
export function journalSignals(records: readonly JournalFacts[], source: DailySignal["source"] = "journal"): DailySignal[] {
  const quote = (text: string) => source === "journal" ? Array.from(redactEchoInkLocalSecretsV1(text)).slice(0, 180).join("") : undefined;
  const signals: DailySignal[] = [];
  for (const { id, date, life, updatedAt } of records) {
    const base = { sourceDay: date, id, updatedAt, source };
    if (life.mood) signals.push({ ...base, day: date, mood: life.mood.kind, quote: quote(life.mood.quote), corrected: !!life.mood.corrected });
    for (const item of life.body) if (item.kind === "sleep") {
      const night = sleepNight(item, date);
      const sleep: Sleep = item.hours === undefined ? { night, quality: item.quality } :
        { night, hours: item.hours, ...(item.quality ? { quality: item.quality } : {}) };
      signals.push({ ...base, day: night, sleep, quote: quote(item.quote), corrected: false });
    }
  }
  return signals;
}
export function writingDays(touches: readonly HomeActivityTouch[]): WritingDay[] {
  const byDay = new Map<string, WritingDay>();
  for (const touch of touches) {
    const date = lifeDayForHour(touch.date, touch.hour);
    let day = byDay.get(date);
    if (!day) { day = { date, hours: Array<number>(24).fill(0), last: 0 }; byDay.set(date, day); }
    day.hours[touch.hour]++;
    day.last = Math.max(day.last, (touch.hour + (isBeforeLifeCutoff(touch.hour) ? 24 : 0)) * 60 + new Date(touch.at).getMinutes());
  }
  return [...byDay.values()];
}
export function localInsights(turns: readonly LifeTurn[], partial: boolean, signals: DailySignal[], writing: WritingDay[]): Insights {
  const parents = new Map<string, string>();
  for (const turn of turns) if (turn.forkOf) parents.set(turn.conversationId, turn.forkOf);
  return { conversations: conversationDays(turns, parents), forks: [...parents], partial, signals, writing };
}

export function validInsights(value: unknown): value is Insights {
  const data = value as Insights | null;
  return !!data && typeof data.partial === "boolean" && Array.isArray(data.conversations)
    && (!data.bodyRecords || Array.isArray(data.bodyRecords) && data.bodyRecords.every(item => validTodoDate(item?.date)
      && (item.kind === "weight" ? Number.isFinite(item.kg) : item.kind === "exercise" && typeof item.activity === "string")))
    && data.conversations.every(day => validTodoDate(day?.date) && Array.isArray(day.ids) && day.ids.every(usableId))
    && Array.isArray(data.forks) && data.forks.every(pair => Array.isArray(pair) && pair.length === 2 && pair.every(usableId))
    && Array.isArray(data.writing) && data.writing.every(day => validTodoDate(day?.date) && Number.isInteger(day.last)
      && day.last >= 0 && day.last < 28 * 60 && Array.isArray(day.hours) && day.hours.length === 24
      && day.hours.every(count => Number.isSafeInteger(count) && count >= 0))
    && Array.isArray(data.signals) && data.signals.every(s => validTodoDate(s?.day) && validTodoDate(s.sourceDay)
      && (s.quote === undefined || (s.source === "journal" && typeof s.quote === "string" && s.quote.length <= 360))
      && usableId(s.id) && typeof s.corrected === "boolean" && Number.isSafeInteger(s.updatedAt)
      && ["journal", "chat", "jot"].includes(s.source) && (s.mood === undefined || isDiaryMood(s.mood))
      && (s.sleep === undefined || (s.sleep?.night === s.day
        && (s.sleep.hours === undefined || Number.isFinite(s.sleep.hours) && s.sleep.hours > 0 && s.sleep.hours <= 24)
        && (s.sleep.quality === undefined || s.sleep.quality === "poor" || s.sleep.quality === "late")
        && (s.sleep.hours !== undefined || s.sleep.quality !== undefined))));
}

export function mergeInsights(local: Insights, remote: readonly Insights[]) {
  const sources = [local, ...remote];
  const parents = new Map(sources.flatMap(data => data.forks));
  const conversations = new Map<string, Set<string>>();
  const facts = new Map<string, LifeDayFacts>();
  const forDay = (day: string) => {
    let value = facts.get(day);
    if (!value) { value = { day, corrected: false, evidence: [] }; facts.set(day, value); }
    return value;
  };
  for (const data of sources) {
    for (const { date, ids } of data.conversations) {
      let day = conversations.get(date);
      if (!day) { day = new Set(); conversations.set(date, day); }
      for (const id of ids) day.add(rootConversation(id, parents));
    }
    for (const { date, last, hours } of data.writing) {
      const day = forDay(date);
      day.lastWritingMinute = Math.max(day.lastWritingMinute ?? 0, last);
      day.writingHours = hours.map((n, i) => n + (day.writingHours?.[i] ?? 0));
    }
  }
  const rank = (s: DailySignal) => s.corrected ? 2 : s.source === "journal" ? 1 : 0;
  const quotes = new Map<string, string>();
  const seen = new Set(local.signals.map(s => s.id));
  const signals = sources.flatMap(data => data.signals).sort((a, b) =>
    rank(b) - rank(a) || b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
  const sleepRanks = new Map<string, number>();
  for (const s of signals) {
    const day = forDay(s.day);
    let used = false;
    if (!day.mood && s.mood) { day.mood = s.mood; used = true; }
    if (!day.sleep && s.sleep) {
      day.sleep = { ...s.sleep }; sleepRanks.set(s.day, rank(s)); used = true;
    } else if (day.sleep && s.sleep && sleepRanks.get(s.day) === rank(s)) {
      if (day.sleep.hours === undefined && s.sleep.hours !== undefined) { day.sleep = { ...day.sleep, hours: s.sleep.hours }; used = true; }
      if (!day.sleep.quality && s.sleep.quality) { day.sleep.quality = s.sleep.quality; used = true; }
    }
    if (used) {
      day.corrected ||= s.corrected;
      const topic = s.mood ? "mood" : "sleep";
      const id = topic + "-" + s.id;
      if (day.evidence.some(e => e.id === id)) continue;
      if (s.source === "journal" && s.quote) quotes.set(id, s.quote);
      day.evidence.push({ id, reference: s.id, day: s.sourceDay, source: s.source, topic, available: seen.has(s.id) || quotes.has(id) });
    }
  }
  const bodyRecords = [...new Map(sources.flatMap(data => data.bodyRecords ?? []).map(item => [JSON.stringify(item), item])).values()]
    .sort((a, b) => b.date.localeCompare(a.date));
  const diaryPersona: DiaryPersonaState = { results: {}, seen: [] };
  for (const source of sources) if (source.diaryPersona) {
    const { results, seen } = normalizeDiaryPersonaState(source.diaryPersona);
    for (const [month, result] of Object.entries(results)) {
      if (!diaryPersona.results[month] || result.generatedAt > diaryPersona.results[month].generatedAt) diaryPersona.results[month] = result;
    }
    diaryPersona.seen = [...new Set([...diaryPersona.seen, ...seen])];
  }
  const weeks = sources.map(source => source.week).filter(validWeek)
    .sort((a, b) => b.asOf.localeCompare(a.asOf) || JSON.stringify(a.results).localeCompare(JSON.stringify(b.results)));
  return { parents, bodyRecords, quotes, diaryPersona, weeks, days: [...facts.values()].sort((a, b) => a.day.localeCompare(b.day)), partial: sources.some(s => s.partial),
    counts: [...conversations].map(([date, set]) => ({ date, conversations: set.size, jots: 0 })) };
}
