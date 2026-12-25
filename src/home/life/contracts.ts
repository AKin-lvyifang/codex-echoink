import type { DiaryPersonaState } from "../diary-persona-core";
import type { DiaryMood } from "../../diary-organizer/life-extraction";
import type { LifeSettings } from "./settings";
import type { ParsedTodoRecord } from "../todo-markdown";

export type Day = string;
export type Sleep = { night: Day } & ({ hours: number; quality?: "poor" | "late" } | { hours?: never; quality: "poor" | "late" });
export interface Evidence {
  id: string;
  day: Day;
  source: "journal" | "chat" | "jot" | "writing";
  available: boolean;
  topic?: "mood" | "sleep";
  reference?: string;
}
export interface LifeDayFacts {
  day: Day;
  mood?: DiaryMood;
  sleep?: Sleep;
  corrected: boolean;
  evidence: Evidence[];
  lastWritingMinute?: number;
  writingHours?: number[];
}
export interface FootprintDay {
  date: Day;
  count: number;
  journals: number;
  todos: number;
  notes: number;
  conversations: number;
  jots: number;
}
export interface LifeFootprint {
  year: number;
  days: FootprintDay[];
  recordedDays: number;
  activeDaysThisYear: number;
  longestStreak: number;
  completionRate: number | null;
  completedTodosThisYear: number;
  partial: boolean;
}
export interface LifeTodo extends ParsedTodoRecord {
  overdue: boolean;
  sourcePath: string;
  version: string | null;
}
export type ModuleResult<T> =
  | { state: "locked" | "disabled" | "loading" | "empty" }
  | { state: "error"; message: string }
  | { state: "ready"; data: T };
export interface LifeFinanceSummary {
  mode: "today" | "month" | "latest";
  month: string;
  amountCents: number;
  monthSpentCents: number;
  expenseCount: number;
  budgetCents: number | null;
  budgetRatio: number | null;
  categories: { name: string; cents: number; share: number }[];
  months: { month: string; cents: number }[];
  previousFiveAverageCents: number;
}
export interface LifeConclusion {
  id: string;
  revision: number;
  kind: "mood" | "sleep";
  weekStart: Day;
  weekEnd: Day;
  text: string;
  mood?: DiaryMood;
  evidence: Evidence[];
  affectedDays: Day[];
  correctionId?: string;
  learning: "none" | "reference" | "saved";
}
export interface LifeWatchItem {
  reason?: string;
  id: string; title: string; why: string; summary: string; source: string; publishedAt: string; url: string;
}
export type AutoDiaryStatus =
  | { state: "off" | "idle" | "unneeded" }
  | { state: "running"; day: Day }
  | { state: "done"; day: Day; path: string }
  | { state: "failed"; day: Day; message: string };

export type LifeBodyRecord = { date: string } & ({ kind: "exercise"; activity: string } | { kind: "weight"; kg: number });
export interface LifeSnapshot {
  diaryPersona?: DiaryPersonaState;
  slices?: Record<"memory" | "english-diary" | "knowledge-base", ModuleResult<{ value: string; detail?: string }>>;
  bodyRecords?: LifeBodyRecord[];
  state: "loading" | "ready" | "error";
  settings: LifeSettings;
  days: LifeDayFacts[];
  footprint: LifeFootprint;
  upcomingTodos: LifeTodo[];
  finance: ModuleResult<LifeFinanceSummary>;
  watch: ModuleResult<LifeWatchItem[]>;
  conclusions: LifeConclusion[];
  autoDiary: AutoDiaryStatus;
  autoDiaryEnabled: boolean;
  isAutoDiaryWriter: boolean;
  autoDiaryWriterId: string | null;
  modelAvailable: boolean;
  isXiaoecho: boolean;
  autoOnlyPaths: readonly string[];
}

/** A host exposes commands only when it can perform them. */
export interface LifePort {
  read(): Promise<LifeSnapshot>;
  subscribe(changed: () => void): () => void;
  completeTodo(todo: LifeTodo): Promise<void>;
  rescheduleTodo(todo: LifeTodo, due: Day): Promise<void>;
  saveLifeSettings?(settings: LifeSettings): Promise<void>;
  saveJot?(text: string): Promise<{ path: string; day: Day }>;
  setAutoDiary?(enabled: boolean): Promise<void>;
  useThisDeviceForAutoDiary?(): Promise<void>;
  isConversationExcluded?(id: string): boolean;
  retryAutoDiary?(day: Day): Promise<void>;
  dismissAutoDiaryStatus?(): Promise<void>;
  setConversationExcluded?(id: string, excluded: boolean): Promise<void>;
  refreshInsights?(): Promise<void>;
  setWatch?(on: boolean): Promise<void>;
  correctConclusion?(input: { id: string; revision: number; text?: string; mood?: DiaryMood; remember: boolean }): Promise<void>;
  undoCorrection?(id: string): Promise<void>;
  readEvidence?(id: string): Promise<string | null>;
  openEvidence?(id: string): Promise<void>;
  saveWatchItem?(id: string): Promise<void>;
  dismissWatchItem?(id: string): Promise<void>;
}
