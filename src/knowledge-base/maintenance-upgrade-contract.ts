import type { KnowledgeBaseRawDigestState } from "./types";
import type { MaintenanceKnowledgeType } from "./maintenance-p2-contract";

export type MaintenanceCanonicalSourceStatus = "已提炼" | "未提炼" | "待重新提炼" | "提炼失败" | "待校准";
export type MaintenanceUpgradeRole = "raw" | "inbox" | "wiki";
export interface MaintenanceUpgradeFile {
  path: string;
  role: MaintenanceUpgradeRole;
  content: string;
  /** Full original file version, including the exact frontmatter. */
  revision: string;
  /** Historical body-only digest; never used to decide that a completed source is unread. */
  fingerprint?: string;
  originalFingerprint?: string;
}
export interface MaintenanceUpgradeRootAddition {
  role: "raw" | "inbox" | "wiki" | "outputs";
  path: string;
}
export interface MaintenanceUpgradeIssue {
  path?: string;
  title?: string;
  message: string;
  kind: "review" | "optional-reingest" | "unavailable";
  /** Execution failures stay distinct from issues already present in the preview. */
  executionFailure?: true;
}
export interface MaintenanceUpgradeSourceItem {
  path: string;
  title: string;
  revision: string;
  content: string;
  state: KnowledgeBaseRawDigestState;
  /** Only absent properties are proposed; existing values are never replaced. */
  addStatus?: MaintenanceCanonicalSourceStatus;
  addTargetPaths?: string[];
}
export interface MaintenanceUpgradeWikiItem {
  missingUsage?: readonly import("./maintenance-wiki-usage").WikiUsageKey[];
  confirmType?: MaintenanceKnowledgeType;
  path: string;
  title: string;
  revision: string;
  content: string;
}
export interface MaintenanceUpgradeCounts {
  sourceCount: number;
  sourceStatusCount: number;
  sourceLinkCount: number;
  backlinkCount: number;
  wikiCount: number;
  memoryCount?: number;
}
export interface KnowledgeRepairItem extends MaintenanceUpgradeWikiItem {
  after: string;
  descriptions: string[];
}
export interface KnowledgeRepairFollowup { path: string; action: "upgrade" | "maintain"; sources?: string[] }
export interface KnowledgeCheckupActionRow {
  id: string;
  kind: string;
  title: string;
  path: string;
  action: string;
  affectedPaths: string[];
  followup?: boolean;
  failure?: string;
  changes?: { path: string; before: string; after: string }[];
  merge?: {
    primary: string;
    secondary: string;
    choices: string[];
    sections: { sourceTitle: string; targetTitle: string }[];
    anchors: string[];
    omittedParagraphs?: number;
    additions?: { title: string; body: string }[];
    properties?: string[];
  };
  operationIds?: string[];
  choice?: { label: string; value: string; options: { value: string; label: string }[] };
  skipped?: { path: string; message: string }[];
}
export interface KnowledgeRepairMove {
  id: string;
  from: string;
  to: string;
  revision: string;
}
export interface KnowledgeRepairDecision {
  id: string;
  domains: [string, string];
}
export interface KnowledgeRepairExtras {
  stopOnFailure?: boolean;
  moves?: KnowledgeRepairMove[];
  decisions?: KnowledgeRepairDecision[];
}
export interface MaintenanceUpgradePlan {
  repairExtras?: KnowledgeRepairExtras;
  checkupActions?: KnowledgeCheckupActionRow[];
  followups?: KnowledgeRepairFollowup[];
  purpose?: "checkup" | "optimize-memory";
  noteRepairs?: KnowledgeRepairItem[];
  version: 1;
  id: string;
  createdAt: number;
  bindingRevision: number;
  sourceItems: MaintenanceUpgradeSourceItem[];
  wikiItems: MaintenanceUpgradeWikiItem[];
  rootAdditions: MaintenanceUpgradeRootAddition[];
  issues: MaintenanceUpgradeIssue[];
  counts: MaintenanceUpgradeCounts;
}
export interface MaintenanceUpgradePlanInput {
  files: readonly MaintenanceUpgradeFile[];
  rawRoots?: readonly string[];
  evidence?: Readonly<Record<string, import("./maintenance-source-state").MaintenanceSourceLegacyEvidence>>;
  rootAdditions?: readonly MaintenanceUpgradeRootAddition[];
  bindingRevision: number;
  now?: number;
  id?: string;
}
export interface MaintenanceUpgradeClassification {
  type: MaintenanceKnowledgeType;
  uncertain: boolean;
  reason?: string;
}
export interface MaintenanceUpgradeWrite {
  operationId: string;
  /** Persisted before a deliberate retry; successful attempts keep their identity. */
  attempt?: number;
  path: string;
  role: "source" | "wiki";
  expectedVersion: string;
  content: string;
  done?: boolean;
  readbackRevision?: string;
}
/** Only these machine-readable values may leave the local maintenance record. */
export const OPTIMIZATION_STAGES = ["wiki_read", "wiki_generate", "wiki_write", "memory_generate", "memory_write"] as const;
export const OPTIMIZATION_CODES = [
  "provider_not_configured", "provider_api_key_missing", "provider_auth_failed", "provider_oauth_missing",
  "provider_oauth_relogin_required", "provider_account_login_required", "provider_network_error",
  "provider_quota_exhausted", "POINTS_INSUFFICIENT", "provider_rate_limited", "provider_request_timeout",
  "provider_output_limit_reached", "provider_text_generation_failed", "invalid_output", "permission_changed",
  "revision_conflict", "version_conflict", "read_failed", "write_failed", "io_error", "not_found",
  "EPERM", "EBUSY", "ENOENT", "EACCES", "ENOSPC"
] as const;
export type OptimizationCode = typeof OPTIMIZATION_CODES[number];
export interface OptimizationFailure {
  stage: typeof OPTIMIZATION_STAGES[number];
  code: OptimizationCode;
  count: number;
}

/** Stored only within the existing KnowledgeMaintenanceRecord. */
export interface MaintenanceUpgradeState {
  /** Pages with no supported addition. Unlike preserved, excludes user edits. */
  insufficientWiki?: string[];
  optimizationFailures?: OptimizationFailure[];
  memoryCompleted?: number;
  repairOperations?: Record<string, { done: boolean }>;
  version: 1;
  plan: MaintenanceUpgradePlan;
  phase: "classify" | "write" | "completed";
  classifications: Record<string, MaintenanceUpgradeClassification>;
  /** Private, bounded diagnostics; never store Provider output or credentials. */
  classificationFailures?: Record<string, { reason: string; stopReason?: string }>;
  writes: Record<string, MaintenanceUpgradeWrite>;
  skipped: Record<string, string>;
  /** Existing/new user properties already satisfy the confirmed action without a write. */
  preserved?: string[];
  rootsRegistered: boolean;
  confirmedBindingRevision?: number;
}
export interface MaintenanceUpgradePreviewRow {
  path?: string;
  title: string;
  properties: string[];
  description?: string;
}
export interface MaintenanceUpgradePreview {
  checkupActions?: KnowledgeCheckupActionRow[];
  followups?: KnowledgeRepairFollowup[];
  id: string;
  createdAt: number;
  automatic: MaintenanceUpgradePreviewRow[];
  issues: MaintenanceUpgradeIssue[];
  counts: MaintenanceUpgradeCounts;
  rootAdditions: MaintenanceUpgradeRootAddition[];
}
export interface MaintenanceUpgradeSnapshot {
  checkupResults?: Array<KnowledgeCheckupActionRow & { status: "success" | "failed" | "pending"; message?: string }>;
  purpose?: "checkup" | "optimize-memory";
  status: "scanning" | "ready" | "running" | "interrupted" | "completed" | "failed";
  counts: MaintenanceUpgradeCounts;
  preview?: MaintenanceUpgradePreview;
  recordId?: string;
  taskId?: string;
  message?: string;
  completed?: { sources: number; links: number; wiki: number; memory?: number };
}
/** UI calls these actions; no caller can submit model-authored write contents. */
export interface MaintenanceUpgradeSurface {
  getUpgradeSnapshot(): Promise<MaintenanceUpgradeSnapshot>;
  previewUpgrade(paths?: readonly string[]): Promise<MaintenanceUpgradePreview>;
  confirmUpgrade(previewId: string): Promise<MaintenanceUpgradeSnapshot>;
  stopUpgrade(): Promise<void>;
  resumeUpgrade(): Promise<MaintenanceUpgradeSnapshot>;
  abandonUpgrade(): Promise<MaintenanceUpgradeSnapshot>;
}
export interface MaintenanceUpgradeActivityCounts {
  sourceTotal: number;
  sourceCompleted: number;
  linkTotal: number;
  linksCompleted: number;
  wikiTotal: number;
  wikiCompleted: number;
  memoryCompleted?: number;
}
