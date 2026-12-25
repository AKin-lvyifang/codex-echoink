import { validTodoDate } from "../todo-completions";
import { isDiaryMood } from "../../diary-organizer/life-extraction";
import type { DiaryMood } from "../../diary-organizer/life-extraction";
import { diaryFingerprint } from "../../diary-organizer/identity";
import { parseModelJson } from "../../core/model-json";
import { redactEchoInkLocalSecretsV1 } from "../../security/local-secrets";
import type { Evidence, LifeBodyRecord, LifeConclusion, LifeDayFacts } from "./contracts";
import { shiftDay } from "./day";

export const moodNames: Record<DiaryMood, string> = {
  joy: "愉悦", focus: "专注", calm: "平静", tired: "疲惫", anxious: "焦虑", low: "低落", irritated: "烦躁"
};
export function lifeRevision(value: unknown) { return parseInt(diaryFingerprint(JSON.stringify(value)).split("-")[1], 36); }
export interface WeekCache { key: string; results: LifeConclusion[]; asOf: string; edits: string }
export function validWeek(cache?: WeekCache): cache is WeekCache {
  return !!cache && validTodoDate(cache.asOf) && typeof cache.edits === "string" && typeof cache.key === "string"
    && Array.isArray(cache.results) && cache.results.length <= 2 && cache.results.every(r =>
      (r?.kind === "mood" || r?.kind === "sleep") && validTodoDate(r.weekStart) && validTodoDate(r.weekEnd)
      && r.id === r.kind + "-" + r.weekStart && Number.isSafeInteger(r.revision) && (!r.mood || isDiaryMood(r.mood))
      && typeof r.text === "string" && r.text.length <= 180 && Array.isArray(r.affectedDays) && r.affectedDays.every(validTodoDate)
      && Array.isArray(r.evidence) && r.evidence.every(e => validTodoDate(e?.day) && typeof e.id === "string"
        && ["journal", "chat", "jot", "writing"].includes(e.source)));
}
export interface Preference { text: string; sources: string[] }
export function writingTime(minute?: number) {
  if (minute === undefined) return undefined;
  return [Math.floor(minute / 60) % 24, minute % 60].map(n => String(n).padStart(2, "0")).join(":");
}

export async function weekInput(days: LifeDayFacts[], today: string, body: readonly LifeBodyRecord[],
  examples: { id: string; text: string }[], quote: (e: Evidence) => Promise<string | null>) {
  // Monday still covers the entire previous week. Today remains open until 04:00.
  const through = shiftDay(today, -1);
  const weekStart = shiftDay(through, -(new Date(through + "T12:00:00").getDay() + 6) % 7), weekEnd = shiftDay(weekStart, 6);
  const week = days.filter(d => d.day >= weekStart && d.day <= through);
  const evidence: Record<LifeConclusion["kind"], Evidence[]> = { mood: [], sleep: [] };
  const data: Record<string, unknown>[] = [];
  for (let date = weekStart; date <= through; date = shiftDay(date, 1)) {
    const d = week.find(day => day.day === date);
    const exercise = body.flatMap(item => item.date === date && item.kind === "exercise" ? [item.activity] : []).sort();
    if (!d && !exercise.length) continue;
    const original: Record<string, string[]> = { mood: [], sleep: [] };
    for (const ref of d?.evidence ?? []) {
      const topic = ref.topic;
      if (!topic) continue;
      const text = await quote(ref);
      if (text) original[topic].push(text);
      evidence[topic].push({ ...ref, available: !!text });
    }
    const lastWriting = writingTime(d?.lastWritingMinute);
    if (lastWriting) evidence.sleep.push({ day: date, id: "writing-" + date, source: "writing", available: true });
    data.push({ date, mood: d?.mood, moodQuotes: original.mood, sleep: d?.sleep, sleepQuotes: original.sleep, lastWriting, exercise });
  }
  const prompt = redactEchoInkLocalSecretsV1(JSON.stringify({ weekStart, days: data, examples }));
  const key = diaryFingerprint(prompt);
  const results = (answer: string) => {
    const raw = parseModelJson(answer) as { moodKind?: string; mood?: string; sleep?: string; preference?: Preference | null };
    if (!raw || typeof raw !== "object" || !("mood" in raw || "sleep" in raw)) throw new Error("周分析格式不正确");
    const results: LifeConclusion[] = [];
    for (const kind of ["mood", "sleep"] as const) {
      const value = raw[kind];
      if (value === null || value === undefined || value === "") continue;
      if (typeof value !== "string" || value.length > 180 || value.includes("\n") || value.includes("\r")) throw new Error("周分析格式不正确");
      const affected = week.filter(day => day[kind]);
      if (!value.trim() || !affected.length) continue;
      results.push({ id: kind + "-" + weekStart, kind, weekStart, weekEnd, text: redactEchoInkLocalSecretsV1(value.trim()),
        ...(kind === "mood" && isDiaryMood(raw.moodKind) ? { mood: raw.moodKind } : {}),
        evidence: evidence[kind], affectedDays: affected.map(d => d.day),
        revision: lifeRevision([key, kind]), learning: "none" });
    }
    return { cache: { key, results, asOf: today, edits: diaryFingerprint(JSON.stringify(examples)) }, preference: raw.preference };
  };
  return { prompt, key, results, needed: week.some(day => day.mood || day.sleep) || examples.length >= 3 };
}
