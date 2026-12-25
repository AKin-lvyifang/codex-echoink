import { localTodoDate } from "../todo-completions";

/** Shift calendar dates, not elapsed milliseconds (a local day can span 23 or 25 hours). */
export function shiftDay(day: string, offset: number): string {
  const date = new Date(day + "T12:00:00");
  date.setDate(date.getDate() + offset);
  return localTodoDate(date);
}

export function lifeDay(at: number | Date): string {
  const date = new Date(at);
  return lifeDayForHour(localTodoDate(date), date.getHours());
}

export function isBeforeLifeCutoff(hour: number): boolean { return hour < 4; }

export function lifeDayForHour(date: string, hour: number): string {
  return isBeforeLifeCutoff(hour) ? shiftDay(date, -1) : date;
}
