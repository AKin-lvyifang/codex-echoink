import { SYNC_ROOT } from "../../sync/types";
import type { FootprintDay, LifeTodo } from "./contracts";
import type { TodoReadSnapshot } from "../todo-store";
import { isBeforeLifeCutoff, shiftDay } from "./day";
import type { HomeActivitySnapshot, HomeActivityTouch } from "../home-activity-core";
import { localTodoDate, validTodoDate, todoCompletionStatistics, type TodoCompletionHistory } from "../todo-completions";
import { calendarOrdinal, localOrdinal } from "./calendar";

export function writingActivity(touches: readonly HomeActivityTouch[], now: Date) {
  const last = new Map<number, { at: number; minutes: number }>();
  const overnight = new Set<number>(), recorded = new Set<number>();
  const hours = Array<number>(24).fill(0);
  const today = localOrdinal(now), end = today - Number(isBeforeLifeCutoff(now.getHours()));
  const previousFirst = localOrdinal(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const previousEnd = localOrdinal(new Date(now.getFullYear(), now.getMonth(), 1));
  for (const touch of touches) {
    if (touch.at > now.getTime()) continue;
    const ordinal = calendarOrdinal(touch.date);
    if (!Number.isFinite(ordinal)) continue;
    const early = isBeforeLifeCutoff(touch.hour), bucket = ordinal - Number(early);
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

export function upcomingTodos(records: Readonly<TodoReadSnapshot["records"]>, today: string) {
  const through = shiftDay(today, 7);
  return records.filter(todo => !todo.done && validTodoDate(todo.dueDate) && todo.dueDate <= through)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (a.dueTime || "24:00").localeCompare(b.dueTime || "24:00"));
}

export function lifeTodos(snapshot: TodoReadSnapshot, today: string) {
  const upcoming: LifeTodo[] = upcomingTodos(snapshot.records, today).map(todo =>
    ({ ...todo, overdue: todo.dueDate < today, sourcePath: snapshot.sourcePath, version: snapshot.contentVersion }));
  let due = 0, done = 0;
  for (const todo of snapshot.records) {
    if (!validTodoDate(todo.dueDate)) continue;
    if (todo.dueDate <= today && todo.dueDate.slice(0, 4) === today.slice(0, 4)) {
      due++;
      if (todo.done) done++;
    }
  }
  return { upcomingTodos: upcoming, completionRate: due && !snapshot.warnings.length ? Math.round(100 * done / due) : null };
}

export function isFootprintNote(path: string) { return !path.startsWith(SYNC_ROOT + "/"); }

export interface LifeCounts { date: string; conversations: number; jots: number }
export function annualActivity(journal: JournalActivity, history: TodoCompletionHistory, activity: HomeActivitySnapshot | null,
  now: Date, extras: readonly LifeCounts[] = []) {
  const today = localTodoDate(now), first = `${now.getFullYear()}-01-01`;
  const currentYear = (date: string) => date >= first && date <= today;
  const completions = todoCompletionStatistics(history, now);
  const journals = journal.days.filter(day => currentYear(day.date));
  const todos = completions.activity.filter(day => currentYear(day.date));
  const records = activity?.error === "read" ? [] : activity?.events ?? [];
  const all = new Map<string, FootprintDay>();
  const add = (date: string, kind: Exclude<keyof FootprintDay, "date" | "count">, count: number) => {
    if (!count || date > today) return;
    let day = all.get(date);
    if (!day) { day = { date, count: 0, journals: 0, todos: 0, notes: 0, conversations: 0, jots: 0 }; all.set(date, day); }
    day[kind] += count;
    day.count += count;
  };
  for (const day of journal.days) add(day.date, "journals", day.count);
  for (const day of completions.activity) add(day.date, "todos", day.count);
  for (const event of records) if (isFootprintNote(event.path)) add(event.date, "notes", 1);
  for (const day of extras) { add(day.date, "conversations", day.conversations); add(day.date, "jots", day.jots); }
  const started = activity?.startedAt ? localTodoDate(new Date(activity.startedAt)) : null;
  const days = [...all.keys()].filter(currentYear).sort();
  let longest = 0, streak = 0, previous = -Infinity;
  for (const date of days) {
    const ordinal = calendarOrdinal(date);
    streak = ordinal === previous + 1 ? streak + 1 : 1;
    longest = Math.max(longest, streak);
    previous = ordinal;
  }
  return { all: days.map(date => all.get(date)!), recordedDays: all.size, longest, journals, todos, today, year: now.getFullYear(), started,
    completed: todos.reduce((sum, day) => sum + day.count, 0), unknown: completions.unknown,
    partial: journal.state !== "ready" || !started || started > first || !!activity?.error || completions.unknown > 0 };
}
