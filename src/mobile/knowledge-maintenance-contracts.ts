export const MOBILE_MAINTENANCE_LIMIT = 3;

export interface MobileMaintenanceProgress {
  stage: "reading" | "planning" | "writing" | "finalizing";
  completed: number;
  total: number;
}

export interface MobileMaintenanceSelection {
  initialized: boolean;
  hasBatch: boolean;
  files: { path: string; title: string }[];
  hasMore: boolean;
}

export type MobileMaintenanceOutcome =
  | { status: "completed"; sources: number; pages: number }
  | { status: "noop" | "paused" }
  | { status: "review"; path?: string }
  | { status: "failed" };

export interface MobileMaintenancePort {
  select(query: string, page: number, signal?: AbortSignal): Promise<MobileMaintenanceSelection>;
  run(paths: readonly string[], onProgress: (progress: MobileMaintenanceProgress) => void, signal: AbortSignal): Promise<MobileMaintenanceOutcome>;
}
