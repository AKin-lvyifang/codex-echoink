import type { AgentModuleId } from "../agents/types";
import type { TaskEntry } from "../agents/task-presentation";
import type { ParsedTodoRecord } from "./todo-markdown";

export type WorkbenchSignalId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 13 | 14 | 15;

/** Local intent carried with an unsent draft; never a task or model-generated guess. */
export interface WorkbenchTaskSource {
  version: 1;
  signalId: WorkbenchSignalId;
  businessKey: string;
  moduleId: AgentModuleId;
  objects: string[];
  versions?: Record<string, string>;
  prompt: string;
  capturedAt: number;
}

export interface WorkbenchSignal {
  id: WorkbenchSignalId;
  key: string;
  moduleId: AgentModuleId;
  icon: string;
  description: string;
  prompt: string;
  source: WorkbenchTaskSource;
  dismissalBasis?: import("./workbench-dismissals").WorkbenchDismissalBasis;
}

export interface WorkbenchSnapshot {
  generatedAt: number;
  dismissedCount?: number;
  signals: WorkbenchSignal[];
  todayTodos: readonly ParsedTodoRecord[];
  upcomingTodos?: readonly ParsedTodoRecord[];
  /** Frozen source identity and bytes corresponding to todayTodos. */
  todoSource?: { path: string; version: string | null };
  modules: AgentModuleId[];
  /** Visible enabled modules whose data and actions still require PRO. */
  lockedModules?: AgentModuleId[];
  issues: string[];
  nextRefreshAt?: number;
}

export interface WorkbenchDataPort {
  load(now?: number, tasks?: Promise<readonly TaskEntry[]>, onTodos?: (todos: WorkbenchSnapshot["todayTodos"]) => void): Promise<WorkbenchSnapshot>;
  subscribe(listener: () => void): () => void;
  recordTaskAccepted(taskId: string, source: WorkbenchTaskSource): Promise<void>;
  recordTaskCompleted(taskId: string): Promise<void>;
  recordTaskEnded?(taskId: string): Promise<void>;
  dispose(): void;
}
