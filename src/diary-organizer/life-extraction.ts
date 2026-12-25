import { validTodoDate } from "../home/todo-completions";

export const DIARY_MOODS = ["joy", "focus", "calm", "tired", "anxious", "low", "irritated"] as const;
export type DiaryMood = (typeof DIARY_MOODS)[number];
export type DiaryMoodEvidence = { kind: DiaryMood; quote: string; corrected?: boolean };
export type SleepEvidence = { kind: "sleep"; quote: string; night?: string } & (
  | { hours: number; quality?: "poor" | "late" }
  | { hours?: never; quality: "poor" | "late" }
);
export type DiaryBodyEvidence =
  | SleepEvidence
  | { kind: "exercise"; activity: string; quote: string }
  | { kind: "weight"; kg: number; quote: string };
export interface DiaryLifeEvidence { mood?: DiaryMoodEvidence; body: DiaryBodyEvidence[] }

export function isDiaryMood(value: unknown): value is DiaryMood {
  return DIARY_MOODS.some(kind => kind === value);
}

export function diaryLifeEvidence(raw: unknown, content?: string): DiaryLifeEvidence {
  const data = raw as { mood?: Partial<DiaryMoodEvidence>; body?: unknown } | null;
  const quoteIsValid = (quote: unknown): quote is string => typeof quote === "string"
    && quote === quote.trim() && quote.length > 0 && quote.length <= 600
    && (content === undefined || content.includes(quote));
  const mood = data?.mood;
  const body: DiaryBodyEvidence[] = [];
  const seen = new Set<string>();
  if (Array.isArray(data?.body)) for (const item of data.body.slice(0, 30) as Array<DiaryBodyEvidence | null>) {
    if (!item || !quoteIsValid(item.quote)) continue;
    const key = `${item.kind}\0${item.quote}`;
    if (seen.has(key)) continue;
    if (item.kind === "sleep") {
      const quality = item.quality === "poor" || item.quality === "late" ? item.quality : undefined;
      const sleep = { kind: item.kind, quote: item.quote, ...(validTodoDate(item.night) ? { night: item.night } : {}) };
      if (typeof item.hours === "number" && Number.isFinite(item.hours) && item.hours > 0 && item.hours <= 24) {
        body.push({ ...sleep, hours: item.hours, ...(quality ? { quality } : {}) });
      } else if (quality) body.push({ ...sleep, quality });
      else continue;
    } else if (item.kind === "exercise" && typeof item.activity === "string" && item.activity.trim() && item.activity.length <= 64) {
      body.push({ kind: item.kind, activity: item.activity.trim(), quote: item.quote });
    } else if (item.kind === "weight" && Number.isFinite(item.kg) && item.kg > 0 && item.kg <= 500) {
      body.push({ kind: item.kind, kg: item.kg, quote: item.quote });
    } else continue;
    seen.add(key);
  }
  return { body, ...(isDiaryMood(mood?.kind) && quoteIsValid(mood.quote)
    ? { mood: { kind: mood.kind, quote: mood.quote, ...(content === undefined && mood.corrected === true ? { corrected: true } : {}) } }
    : {}) };
}
