import type { HomeActivitySnapshot, HomeActivityTouch } from "../home-activity-core";
import { localTodoDate, todoCompletionStatistics, type TodoCompletionHistory } from "../todo-completions";
import { calendarOrdinal, localOrdinal } from "./calendar";

export function writingActivity(touches: readonly HomeActivityTouch[], now: Date) {
  const last = new Map<number, { at: number; minutes: number }>();
  const overnight = new Set<number>(), recorded = new Set<number>();
  const hours = Array<number>(24).fill(0);
  const today = localOrdinal(now), end = today - Number(now.getHours() < 4);
  const previousFirst = localOrdinal(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const previousEnd = localOrdinal(new Date(now.getFullYear(), now.getMonth(), 1));
  for (const touch of touches) {
    if (touch.at > now.getTime()) continue;
    const ordinal = calendarOrdinal(touch.date);
    if (!Number.isFinite(ordinal)) continue;
    const early = touch.hour < 4, bucket = ordinal - Number(early);
    if (ordinal >= today - 29 && ordinal <= today) {
      recorded.add(ordinal);
      hours[touch.hour]++;
      if (early) overnight.add(ordinal);
    }
    if ((last.get(bucket)?.at ?? -Infinity) < touch.at) {
      last.set(bucket, { at: touch.at, minutes: (touch.hour + (early ? 24 : 0)) * 60 + new Date(touch.at).getMinutes() });
    }
  }
  const current: number[] = [], previous: number[] = [];
  for (const [day, { minutes }] of last) {
    if (day >= end - 13 && day <= end) current.push(minutes);
    if (day >= previousFirst && day < previousEnd) previous.push(minutes);
  }
  const average = (times: number[]) => Math.round(times.reduce((sum, time) => sum + time, 0) / times.length);
  const total = hours.reduce((sum, value) => sum + value, 0);
  let peak = 0, peakCount = 0;
  for (let start = 0; start < 24; start++) {
    const count = hours[start] + hours[(start + 1) % 24] + hours[(start + 2) % 24];
    if (count > peakCount) { peak = start; peakCount = count; }
  }
  const ready = recorded.size >= 7;
  return { days: recorded.size, ready, hours, peak, share: total ? Math.round(100 * peakCount / total) : 0,
    overnight: overnight.size, minutes: ready && current.length ? average(current) : null,
    change: ready && current.length && previous.length ? average(current) - average(previous) : null };
}

export interface JournalActivity { days: readonly { date: string; count: number }[]; state: "ready" | "unconfigured" | "unavailable" }

export function annualActivity(journal: JournalActivity, history: TodoCompletionHistory, activity: HomeActivitySnapshot | null, now: Date) {
  const today = localTodoDate(now), first = `${now.getFullYear()}-01-01`;
  const currentYear = (date: string) => date >= first && date <= today;
  const completions = todoCompletionStatistics(history, now);
  const journals = journal.days.filter(day => currentYear(day.date));
  const todos = completions.activity.filter(day => currentYear(day.date));
  const records = activity?.error === "read" ? [] : activity?.events ?? [];
  const all = new Map<string, number>();
  const add = (date: string, count: number) => all.set(date, (all.get(date) ?? 0) + count);
  for (const day of [...journals, ...todos]) add(day.date, day.count);
  for (const event of records) if (currentYear(event.date)) add(event.date, 1);
  const started = activity?.startedAt ? localTodoDate(new Date(activity.startedAt)) : null;
  const days = [...all.keys()].sort();
  let longest = 0, streak = 0, previous = -Infinity;
  for (const date of days) {
    const ordinal = calendarOrdinal(date);
    streak = ordinal === previous + 1 ? streak + 1 : 1;
    longest = Math.max(longest, streak);
    previous = ordinal;
  }
  return { all: days.map(date => ({ date, count: all.get(date)! })), longest, journals, todos, today, year: now.getFullYear(), started,
    completed: todos.reduce((sum, day) => sum + day.count, 0), unknown: completions.unknown,
    partial: journal.state !== "ready" || !started || started > first || !!activity?.error || completions.unknown > 0 };
}
