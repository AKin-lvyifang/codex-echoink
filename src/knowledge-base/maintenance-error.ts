export type Phase3MaintenanceErrorCode =
  | "invalid_input"
  | "invalid_raw_path"
  | "proposal_invalid"
  | "preview_not_found"
  | "preview_inactive"
  | "preview_stale"
  | "approval_failed"
  | "wal_conflict"
  | "write_failed"
  | "write_uncertain"
  | "recovery_blocked"
  | "record_pending";

export class Phase3MaintenanceError extends Error {
  constructor(
    readonly code: Phase3MaintenanceErrorCode,
    message: string,
    readonly relativePath?: string,
    options?: ErrorOptions
  ) {
    super(message, options);
    this.name = "Phase3MaintenanceError";
  }
}
