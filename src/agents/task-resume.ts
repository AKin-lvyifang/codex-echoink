import type { TaskResumeSafetySnapshot } from "../plugin/task-resume-safety";
import type { ToolCallFailureInfo } from "./tool-call-recovery";

export const TASK_INTERRUPTION_REASONS = [
  "app_closed", "user_stopped", "plugin_disabled", "run_failed", "process_unknown", "watchdog", "tool_loop_limit"
] as const;
export type TaskInterruptionReason = typeof TASK_INTERRUPTION_REASONS[number];

/** Saved on the ProductRun. Absence on old runs means the cause was not recorded. */
export interface TaskInterruptionRecord extends ToolCallFailureInfo {
  readonly at: number;
  readonly reason: TaskInterruptionReason;
  readonly stage: string;
  readonly detail?: string;
  /** Actual SDK retry count; absent means no retry exhaustion was observed. */
  readonly retryAttempts?: number;
}
export interface TaskInterruptionSummary extends TaskInterruptionRecord {
  readonly taskId: string;
  readonly failureMessage?: string;
}
export interface TaskInterruptionInfo extends TaskInterruptionSummary {
  /** Derived from current policy, never a fifth persisted task state. */
  readonly resumeBlocked?: boolean;
  readonly uncertainOperations: readonly { readonly id: string; readonly label: string }[];
}
/** Per-run recovery facts; never reused as the next ordinary turn's policy. */
export interface TaskResumeContext {
  readonly safety: TaskResumeSafetySnapshot;
  readonly interruption: TaskInterruptionRecord;
}

export function latestTaskRun<T extends { createdAt: number; updatedAt: number }>(runs: readonly T[]): T | undefined {
  let latest: T | undefined;
  for (const run of runs) {
    if (!latest || run.createdAt > latest.createdAt || (run.createdAt === latest.createdAt && run.updatedAt > latest.updatedAt)) latest = run;
  }
  return latest;
}
