import { localTodoDate } from "../todo-completions";
import { calendarOrdinal, dateInMonth } from "./calendar";
import type { LifeDay, ImportantDay } from "./settings";

export function importantDaysFromToday(days: readonly LifeDay[], now: Date) {
  const today = localTodoDate(now);
  return days.filter((day): day is ImportantDay => !("deleted" in day)).map(day => {
    let next = day.date;
    if (day.annually && day.date < today) {
      const [, month, date] = day.date.split("-").map(Number);
      const year = now.getFullYear();
      next = dateInMonth(year, month, date);
      if (next < today) next = dateInMonth(year + 1, month, date);
    }
    return { ...day, next, offset: calendarOrdinal(next) - calendarOrdinal(today) };
  }).sort((a, b) => Number(a.offset < 0) - Number(b.offset < 0) || (a.offset < 0 && b.offset < 0 ? b.offset - a.offset : a.offset - b.offset));
}
