import { matchesRawDigest, rawBodyFingerprints, rawDigestRecordFromText, type RawDigestFingerprints, type RawDigestRegistryEntry } from "./raw-digest-core";
import { sha256Hex } from "../utils/sha256";
import type { KnowledgeMaintenanceRecord } from "./maintenance-record";
import type { KnowledgeBaseRawDigestState } from "./types";
import { isMaintenanceSourceTargetPath, readMaintenanceFrontmatterProperty, readMaintenanceSourceStateProperty } from "./maintenance-source-frontmatter";
import type { MaintenanceMigrationEvidence, MaintenanceSourceMigrationPlan } from "./maintenance-p1-contract";
import type { MaintenanceCanonicalSourceStatus } from "./maintenance-upgrade-contract";

export interface MaintenanceSourceLegacyEvidence {
  /** Current body digest, computed only when the resolution needs it. */
  fingerprints?: () => RawDigestFingerprints;
  registry?: RawDigestRegistryEntry;
  maintenance?: Readonly<{ fingerprint: string; status: "processed" | "unread" | "failed"; readOnly?: true }>;
  previous?: Readonly<{ fingerprint?: string }>;
  hasTrackerHint?: boolean;
}

export interface MaintenanceSourceResolution { state: KnowledgeBaseRawDigestState; reason: string; origin: "new" | "private" | "registry" | "legacy" | "none" }

/** Fixed-size facts about a source revision. This never retains its text or YAML. */
export interface MaintenanceSourceSummary {
  readonly status?: MaintenanceCanonicalSourceStatus;
  readonly hasStatus: boolean;
  readonly statusError?: string;
  readonly legacyProcessed: boolean;
  readonly rawFingerprints: RawDigestFingerprints;
}

export function isMaintenanceCanonicalSourceStatus(value: unknown): value is MaintenanceCanonicalSourceStatus {
  return value === "已提炼" || value === "未提炼" || value === "待重新提炼" || value === "提炼失败" || value === "待校准";
}

function canonicalState(value: MaintenanceCanonicalSourceStatus): KnowledgeBaseRawDigestState {
  return value === "已提炼" ? "digested" : value === "提炼失败" ? "failed" : value === "待重新提炼" ? "changed" : value === "待校准" ? "calibration" : "pending";
}

export function summarizeMaintenanceSource(markdown: string, rawFingerprints: RawDigestFingerprints): MaintenanceSourceSummary {
  const current = readMaintenanceSourceStateProperty(markdown);
  const status = isMaintenanceCanonicalSourceStatus(current.value) ? current.value : undefined;
  return { status, hasStatus: current.present, statusError: current.error, legacyProcessed: !status && hasLegacyProcessedMarker(markdown), rawFingerprints };
}

/** Shared transition rule for maintenance, workbench and dashboard; never writes old notes. */
export function resolveMaintenanceSourceState(source: string | MaintenanceSourceSummary, evidence: MaintenanceSourceLegacyEvidence = {}): MaintenanceSourceResolution {
  const receipt = evidence.maintenance;
  if (receipt?.readOnly && receipt.status === "processed") {
    const fingerprints = evidence.fingerprints?.() ?? (typeof source === "string"
      ? rawBodyFingerprints(source, body => `sha256:${new TextEncoder().encode(body).length}:${sha256Hex(body)}`)
      : source.rawFingerprints);
    return matchesRawDigest(receipt.fingerprint, ...fingerprints)
      ? { state: "digested", origin: "private", reason: "私有记录确认已按当前版本整理" }
      : { state: "changed", origin: "private", reason: "原文在只读整理后已变化" };
  }
  const current = typeof source === "string"
    ? readMaintenanceSourceStateProperty(source) : { value: source.status, present: source.hasStatus, error: source.statusError };
  if (isMaintenanceCanonicalSourceStatus(current.value)) {
    return { state: canonicalState(current.value), origin: "new", reason: "采用当前标准提炼状态" };
  }
  const completed = (origin: MaintenanceSourceResolution["origin"]): MaintenanceSourceResolution => ({ state: "digested", origin, reason: "旧记录确认已经提炼，保留完成状态" });
  // Receipts express outcomes; a fingerprint alone only identifies bytes. The
  // caller supplies the latest private receipt, which outranks older stores.
  if (evidence.maintenance) {
    if (evidence.maintenance.status === "processed") return completed("private");
    return { state: evidence.maintenance.status === "failed" ? "failed" : "pending", origin: "private", reason: "采用最新私有维护结果，优先于registry和旧文件头" };
  }
  if (evidence.registry) return completed("registry");
  if (typeof source === "string" ? hasLegacyProcessedMarker(source) : source.legacyProcessed) return completed("legacy");
  return current.present ? { state: "pending", origin: "new", reason: current.error ?? "已有非标准提炼状态，保留原值并请人工核对" }
    : { state: "pending", origin: "none", reason: "没有明确完成记录；单有指纹或历史线索不能证明已经提炼" };
}

export interface InboxMaintenanceEvidence {
  maintenance: ReadonlyMap<string, KnowledgeMaintenanceRecord["sources"][number]>;
  registry: Readonly<Record<string, RawDigestRegistryEntry>>;
  previous?: Readonly<Record<string, { fingerprint?: string }>>;
}

/** Call for a maintenance source candidate. Works with the same receipts on every device. */
export function isInboxSourcePending(path: string, source: string | MaintenanceSourceSummary, evidence: InboxMaintenanceEvidence): boolean {
  return resolveMaintenanceSourceState(source, {
    maintenance: evidence.maintenance.get(path),
    registry: evidence.registry[path],
    previous: evidence.previous?.[path]
  }).state !== "digested";
}

export function maintenanceSourceState(markdown: string, evidence: MaintenanceSourceLegacyEvidence = {}): KnowledgeBaseRawDigestState {
  return resolveMaintenanceSourceState(markdown, evidence).state;
}
export function isMaintenanceSourceProcessed(markdown: string, evidence: MaintenanceSourceLegacyEvidence = {}): boolean {
  return maintenanceSourceState(markdown, evidence) === "digested";
}

function hasLegacyProcessedMarker(markdown: string): boolean {
  const legacyProperty = readMaintenanceFrontmatterProperty(markdown, "已处理");
  return legacyProcessedSignal(legacyProperty.value) === true || !legacyProperty.error && rawDigestRecordFromText(markdown)?.processed === true;
}

function legacyProcessedSignal(value: unknown): boolean | undefined {
  if (value === true || value === "已处理" || value === "processed") return true;
  return value === false ? false : undefined;
}

/** Pure migration preview: callers decide whether and when an existing note changes. */
export function planMaintenanceSourceMigration(evidence: MaintenanceMigrationEvidence): MaintenanceSourceMigrationPlan {
  const current = evidence.status;
  const hasCurrent = current !== undefined;
  const validCurrent = isMaintenanceCanonicalSourceStatus(current);
  const legacyProcessed = evidence.privateProcessed ?? evidence.registryProcessed ?? legacyProcessedSignal(evidence.legacyProcessed);
  // A digest identifies a version; it cannot prove that processing completed.
  const status: MaintenanceCanonicalSourceStatus = validCurrent ? current : legacyProcessed ? "已提炼" : "未提炼";
  const targets = evidence.targetPaths ?? evidence.reverseSourceTargets ?? [];
  const targetPaths = [...new Set(targets.filter(isMaintenanceSourceTargetPath))];
  return {
    status,
    targetPaths,
    needsReview: (hasCurrent && !validCurrent) || targets.some((value) => !isMaintenanceSourceTargetPath(value))
      || (status === "已提炼" && targetPaths.length === 0),
    shouldWrite: !hasCurrent || (evidence.targetPaths === undefined && targetPaths.length > 0)
  };
}
