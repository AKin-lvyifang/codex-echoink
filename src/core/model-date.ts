/** A real day in canonical year-month-day form. UTC keeps validation locale-independent. */
export function validCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

/** Accept explicit, consistent year-first separators. Never infer a missing or ambiguous field. */
export function normalizeModelDate(value: string): string | null {
  const input = value.trim().replace(/^(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日$/u, "$1-$2-$3");
  const parts = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})$/u.exec(input);
  if (!parts) return null;
  const date = `${parts[1]}-${parts[3].padStart(2, "0")}-${parts[4].padStart(2, "0")}`;
  return validCalendarDate(date) ? date : null;
}
