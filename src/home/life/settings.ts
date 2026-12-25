import { validTodoDate } from "../todo-completions";

export type LifeMode = "work" | "life";
export const LIFE_SECTIONS = ["watch", "followups", "persona", "writing", "finance", "footprint", "slices"] as const;
export type LifeSection = (typeof LIFE_SECTIONS)[number];
export type LifeProfileKey = "birthDate" | "expectedAge" | "retirementAge";
export type ImportantDay = { id: string; date: string; name: string; annually: boolean; updatedAt: number };
export type LifeDay = ImportantDay | { id: string; updatedAt: number; deleted: true };
export const LIFE_PROFILE_KEYS = ["birthDate", "expectedAge", "retirementAge"] as const;
export interface LifeSettings {
  defaultMode: LifeMode;
  watchEnabled: boolean;
  birthDate: string;
  expectedAge: number;
  retirementAge: number | null;
  profileUpdatedAt: Record<LifeProfileKey, number>;
  days: LifeDay[];
  sections: Record<LifeSection, boolean>;
}

export function validExpectedAge(age: number): boolean {
  return Number.isInteger(age) && age >= 2 && age <= 150;
}

export function validRetirementAge(age: number): boolean { return Number.isInteger(age) && age > 0 && age <= 150; }

export function validLifeStamp(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function lifeDays(input: unknown): LifeDay[] {
  if (!Array.isArray(input)) return [];
  const days: LifeDay[] = [];
  for (const item of input as Array<Partial<ImportantDay> & { deleted?: unknown } | null>) {
    if (!item || typeof item.id !== "string" || !/^[\w-]{1,128}$/u.test(item.id) || !validLifeStamp(item.updatedAt)) continue;
    if (item.deleted === true) { days.push({ id: item.id, updatedAt: item.updatedAt, deleted: true }); continue; }
    if (typeof item.name !== "string" || !item.name.trim() || item.name.length > 160 || /[\r\n]/u.test(item.name)
      || !validTodoDate(item.date) || typeof item.annually !== "boolean") continue;
    days.push({ id: item.id, updatedAt: item.updatedAt, date: item.date, name: item.name.trim(), annually: item.annually });
  }
  return days;
}

export function normalizeRetirementAge(age: unknown, stamp: number): number | null {
  return typeof age === "number" && validRetirementAge(age) && (age !== 65 || stamp > 0) ? age : null;
}

export function normalizeLifeSettings(input?: unknown): LifeSettings {
  const stored = (input ?? {}) as Partial<LifeSettings>;
  const stamp = (key: LifeProfileKey) => validLifeStamp(stored.profileUpdatedAt?.[key]) ? stored.profileUpdatedAt[key] : 0;
  return {
    defaultMode: stored.defaultMode === "life" ? "life" : "work",
    watchEnabled: stored.watchEnabled === true,
    birthDate: validTodoDate(stored.birthDate) ? stored.birthDate : "",
    expectedAge: validExpectedAge(stored.expectedAge ?? NaN) ? stored.expectedAge! : 80,
    retirementAge: normalizeRetirementAge(stored.retirementAge, stamp("retirementAge")),
    profileUpdatedAt: { birthDate: stamp("birthDate"), expectedAge: stamp("expectedAge"), retirementAge: stamp("retirementAge") },
    days: lifeDays(stored.days),
    sections: {
      watch: stored.sections?.watch !== false,
      finance: stored.sections?.finance !== false,
      followups: stored.sections?.followups !== false,
      persona: stored.sections?.persona !== false,
      writing: stored.sections?.writing !== false,
      footprint: stored.sections?.footprint !== false,
      slices: stored.sections?.slices !== false
    }
  };
}
