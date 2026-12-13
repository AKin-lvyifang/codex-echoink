import { localTodoDate, validTodoDate } from "../todo-completions";

const DAY = 86_400_000;
export const calendarOrdinal = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY;
export const localOrdinal = (date: Date) => calendarOrdinal(localTodoDate(date));
const pad = (value: number) => String(value).padStart(2, "0");

export function dateInMonth(year: number, month: number, day: number): string {
  const last = new Date(year, month, 0).getDate();
  return `${String(year).padStart(4, "0")}-${pad(month)}-${pad(Math.min(last, day))}`;
}

export function lifeAge(birthDate: string, expectedAge: number, now: Date) {
  const today = localTodoDate(now);
  if (!validTodoDate(birthDate) || birthDate > today) return null;
  const [year, month, day] = birthDate.split("-").map(Number);
  let months = (now.getFullYear() - year) * 12 + now.getMonth() + 1 - month;
  if (today < dateInMonth(now.getFullYear(), now.getMonth() + 1, day)) months--;
  const lived = calendarOrdinal(today) - calendarOrdinal(birthDate);
  const remaining = Math.round(expectedAge * 365.2425) - lived;
  const age = lived / 365.2425;
  return { years: Math.floor(months / 12), months: months % 12, lived, remaining,
    elapsed: Math.min(1, age / expectedAge), perception: months < 12 ? null : Math.min(1, Math.max(0, Math.log(age) / Math.log(expectedAge))) };
}

export function calendarTime(now: Date) {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const today = localOrdinal(now);
  const todayProgress = (now.getTime() - midnight.getTime()) / (tomorrow.getTime() - midnight.getTime());
  const weekDay = (now.getDay() + 6) % 7;
  const monthDays = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const first = localOrdinal(new Date(now.getFullYear(), 0, 1));
  const next = localOrdinal(new Date(now.getFullYear() + 1, 0, 1));
  return { today, todayProgress, hoursLeft: Math.ceil((tomorrow.getTime() - now.getTime()) / 3_600_000),
    weekProgress: (weekDay + todayProgress) / 7, weekLeft: 6 - weekDay,
    monthProgress: (now.getDate() - 1 + todayProgress) / monthDays, monthLeft: monthDays - now.getDate(),
    yearProgress: (today - first + 1) / (next - first), yearLeft: next - today - 1 };
}
