import { isUnknownArray } from "../utils/unknown-array";
import { readMaintenanceFrontmatterProperty, type MaintenanceFrontmatterPropertyReader } from "./maintenance-source-frontmatter";
import { throwMaintenanceDiagnostics } from "./maintenance-diagnostics";
import { appendMaintenanceBlock, appendMaintenanceManagedBlock, createMaintenanceSectionSnapshot } from "./maintenance-section-patch";
import type { MaintenanceWritingItem } from "./maintenance-p1-contract";
import type { MaintenanceKnowledgeType, MaintenanceKnowledgeUnit, MaintenanceRelatedEntry, MaintenanceUnitCandidates } from "./maintenance-p2-contract";
import { MAINTENANCE_KNOWLEDGE_TYPES } from "./maintenance-knowledge-types";
export const MAINTENANCE_RELATION_TYPES = ["上位", "下位", "原因", "结果", "对比", "应用", "方法", "约束", "受约束"] as const;
export const MAINTENANCE_REVERSE_RELATION = { 上位: "下位", 下位: "上位", 原因: "结果", 结果: "原因", 对比: "对比", 应用: "方法", 方法: "应用", 约束: "受约束", 受约束: "约束" } as const;
import { assertMaintenanceShortTarget } from "./maintenance-title";

/** Current unambiguous, valid visible properties win field by field. */
export function maintenanceVisibleClassification(content: string, readProperty: MaintenanceFrontmatterPropertyReader = key => readMaintenanceFrontmatterProperty(content, key)): { type?: MaintenanceKnowledgeType; domain?: string; typePresent?: boolean; domainPresent?: boolean; issues?: string[] } {
  const type = readProperty("类型"), domain = readProperty("领域");
  const validType = !type.error && MAINTENANCE_KNOWLEDGE_TYPES.includes(type.value as never);
  const validDomain = !domain.error && typeof domain.value === "string" && !!domain.value.trim();
  const issues = [type.present && !validType ? "类型属性不兼容，保留原值" : "", domain.present && !validDomain ? "领域属性不兼容，保留原值" : ""].filter(Boolean);
  return { typePresent: type.present, domainPresent: domain.present, issues, ...(validType ? { type: type.value as MaintenanceKnowledgeType } : {}), ...(validDomain ? { domain: (domain.value as string).trim() } : {}) };
}

export function validateMaintenanceP2Plan(plan: readonly MaintenanceWritingItem[], units: readonly MaintenanceKnowledgeUnit[], candidates: readonly MaintenanceUnitCandidates[]): void {
  const byId = new Map(units.map(unit => [unit.id, unit]));
  const used = new Set<string>();
  const pageByUnit = new Map<string, MaintenanceWritingItem>();
  const errors: string[] = [];
  for (const [index,item] of plan.entries()) { try {
    const fields = item.knowledge;
    if (!fields || !isUnknownArray(fields.unitIds) || !fields.unitIds.length || new Set(fields.unitIds).size !== fields.unitIds.length || !fields.decision || !["new", "same_point", "uncertain"].includes(fields.decision.kind) || typeof fields.decision.reason !== "string" || !fields.decision.reason.trim()) throw new Error("P2清单必须声明knowledge.unitIds与同知识点判断decision及理由。");
    const own: MaintenanceKnowledgeUnit[] = [];
    for (const id of fields.unitIds) {
      const unit = byId.get(id);
      if (!unit || used.has(id)) throw new Error(`知识点必须且只能安排一次：${id}`);
      own.push(unit); used.add(id); pageByUnit.set(id, item);
    }
    if ((fields.type !== undefined && !MAINTENANCE_KNOWLEDGE_TYPES.includes(fields.type)) || (fields.domain !== undefined && (typeof fields.domain !== "string" || !fields.domain.trim()))) throw new Error("最终类型与领域无效。");
    if ((new Set(own.map(unit => unit.domain)).size !== 1 && !fields.domain) || (new Set(own.map(unit => unit.type)).size !== 1 && !fields.type)) throw new Error("暂分类不一致时，在knowledge.type/domain明确同知识点的最终分类；原句证据保持。");
    const sources = new Set(own.flatMap(unit => unit.evidence.map(evidence => evidence.sourcePath)));
    if (item.sourcePaths.length !== sources.size || item.sourcePaths.some(source => !sources.has(source))) throw new Error(`清单来源须与知识点原句证据逐一对应：${item.targetPath}`);
    const relevant = candidates.filter(candidate => fields.unitIds.includes(candidate.unitId));
    const recalled = relevant.flatMap(candidate => candidate.candidates);
    if (item.expectedTarget.kind === "file") {
      if (fields.decision.kind !== "same_point" || fields.decision.candidatePath !== item.targetPath || !recalled.some(candidate => candidate.path === item.targetPath)) throw new Error("已有页仅在候选中确认为同知识点后更新；不能合并两张旧页。");
    } else {
      assertMaintenanceShortTarget(item.targetPath);
      if (fields.decision.kind === "same_point") throw new Error("same_point必须指向已读过的现有Wiki。");
      const exact = recalled.filter(candidate => candidate.matches.some(match => match === "title" || match === "alias"));
      if (exact.length && fields.decision.kind !== "uncertain") throw new Error("标题或别名已有候选；确认同知识点更新原页，拿不准新建并解释相关关系。");
      const uncheckedEmpty = relevant.some(row => row.candidates.length === 0 && row.bodyCoverage && row.bodyCoverage.searched < row.bodyCoverage.total);
      if (uncheckedEmpty && fields.decision.kind === "new") throw new Error("正文查重未完成且未找到候选；请核对已有资料。仍不确定时用 uncertain 说明依据。");
      const needsRelated = !uncheckedEmpty || recalled.length > 0 || !!fields.decision.candidatePath;
      if (fields.decision.kind === "uncertain" && ((needsRelated && !fields.related?.length) || (fields.decision.candidatePath && !fields.related?.some(relation => relation.targetPath === fields.decision.candidatePath)))) throw new Error("不确定新建须声明相关条目及关系说明，程序会补互链。");
    }
    for (const relation of fields.related ?? []) if (!relation || typeof relation.targetPath !== "string" || relation.targetPath === item.targetPath || typeof relation.reason !== "string" || !relation.reason.trim() || /[\r\n[\]<>]/u.test(relation.reason)) throw new Error("相关条目需有效目标与单行关系说明，不能是自链或指令。");
    for (const relation of fields.related ?? []) if (typeof relation.reverseReason !== "string" || !relation.reverseReason.trim() || /[\r\n[\]<>]/u.test(relation.reverseReason)) throw new Error("所有相关条目必须声明reverseReason，须为非空单行关系说明，不能含[]<>。");
    for (const relation of fields.related ?? []) if (!MAINTENANCE_RELATION_TYPES.includes(relation.type as never)) throw new Error("新相关条目必须声明上位/下位、原因/结果、对比、应用/方法、约束/受约束之一。旧自由文本保留。");
  } catch(error) { errors.push(`writingPlan[${index}]: ${error instanceof Error ? error.message : String(error)}`); } }
  for (const unit of units) if (!used.has(unit.id)) errors.push(`知识点未安排：${unit.id}`);
  for (const candidate of candidates) for (const other of candidate.batchUnitIds) {
    const a = pageByUnit.get(candidate.unitId), b = pageByUnit.get(other);
    if (a && b && a !== b && (!a.knowledge?.related?.some(relation => relation.targetPath === b.targetPath) || !b.knowledge?.related?.some(relation => relation.targetPath === a.targetPath) || a.knowledge.decision.kind !== "uncertain" || b.knowledge.decision.kind !== "uncertain")) errors.push("批内标题/别名重合应聚合为一页；不确定分开时双方须声明关系和uncertain理由。");
  }
  throwMaintenanceDiagnostics(errors, "候选与知识点判断");
}

export function maintenancePlanRelations(plan: readonly MaintenanceWritingItem[]): Map<string, MaintenanceRelatedEntry[]> {
  const relations = new Map<string, MaintenanceRelatedEntry[]>();
  const add = (from: string, to: string, reason: string, type?: MaintenanceRelatedEntry["type"]) => {
    const list = relations.get(from) ?? [];
    const prior = list.find(relation => relation.targetPath === to);
    if (prior?.type && type && prior.type !== type) throw new Error("同一对条目的关系类型互相矛盾，请按反向规则统一后重试。");
    if (!prior) list.push({ targetPath: to, reason, ...(type ? { type } : {}) });
    relations.set(from, list);
  };
  for (const item of plan) for (const relation of item.knowledge?.related ?? []) {
    add(item.targetPath, relation.targetPath, relation.reason, relation.type);
    // Explicit reverse prose requests both directions, independently of merge judgment.
    if (typeof relation.reverseReason === "string" && relation.reverseReason.trim()) add(relation.targetPath, item.targetPath, relation.reverseReason, relation.type ? MAINTENANCE_REVERSE_RELATION[relation.type] : undefined);
  }
  return relations;
}

const BEGIN = "<!-- echoink-related:BEGIN -->", END = "<!-- echoink-related:END -->";
/** Only the single managed block in the related section counts. Legacy rows stay untyped. */
export function readMaintenanceRelatedBlock(text: string) {
  const start = text.indexOf(BEGIN), end = text.indexOf(END);
  if (start < 0 && end < 0) return null;
  const section = createMaintenanceSectionSnapshot(text).regions.find(region => region.kind === "related");
  if (!section || start < section.contentStart || end < start || end + END.length > section.end || text.indexOf(BEGIN, start + BEGIN.length) >= 0 || text.indexOf(END, end + END.length) >= 0)
    throw new Error("相关条目受管块不在独立相关区或标记损坏，保留当前内容。");
  const entries: (MaintenanceRelatedEntry & { line: string })[] = [];
  for (const line of text.slice(start + BEGIN.length, end).split(/\r?\n/u)) {
    if (!line.trim()) continue;
    const match = line.match(/^- (?:([^：[\]\r\n]+)：)?\[\[([^\]|\r\n]+)(?:\|[^\]\r\n]*)?\]\] — (.+)$/u);
    const type = MAINTENANCE_RELATION_TYPES.find(type => type === match?.[1]);
    if (!match || (match[1] && !type) || !match[3].trim() || entries.some(entry => entry.targetPath === match[2]))
      throw new Error("相关条目受管块含无法识别的手写内容，保留当前内容。");
    entries.push({ targetPath: match[2], reason: match[3], ...(type ? { type } : {}), line });
  }
  return { start, end, entries };
}

/** Program-managed relationship block is inserted only after ordinary link defer. */
export function applyMaintenanceRelatedEntries(content: string, relations: readonly MaintenanceRelatedEntry[], baseline?: string): string {
  const snapshot = createMaintenanceSectionSnapshot(content), related = snapshot.regions.find(region => region.kind === "related");
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  if (baseline === undefined && related) {
    // New-page relationships come exclusively from the declared plan. Also drop
    // prose placeholders such as “暂无”; old handwritten sections are retained.
    const level = content.slice(related.start, related.contentStart).match(/^#+/u)?.[0].length ?? 6;
    let end = related.end;
    for (const next of snapshot.regions.filter(region => region.start >= related.end)) {
      const nextLevel = content.slice(next.start, next.contentStart).match(/^#+/u)?.[0].length ?? 0;
      if (nextLevel <= level) break;
      end = next.end;
    }
    return applyMaintenanceRelatedEntries(content.slice(0, related.start) + content.slice(end), relations, baseline);
  }
  if (!relations.length && !baseline?.includes(BEGIN)) {
    return content;
  }
  const retained = new Map<string, string>();
  const readBlock = (text: string) => {
    const block = readMaintenanceRelatedBlock(text);
    for (const entry of block?.entries ?? []) retained.set(entry.targetPath, entry.line);
    return block;
  };
  if (baseline !== undefined) readBlock(baseline);
  const range = readBlock(content);
  for (const relation of relations) retained.set(relation.targetPath, `- ${relation.type ? `${relation.type}：` : ""}[[${relation.targetPath}|${relation.targetPath.split("/").at(-1)!.replace(/\.(?:md|markdown)$/iu, "")}]] — ${relation.reason}`);
  const block = `${BEGIN}${eol}${[...retained].sort(([a],[b]) => a.localeCompare(b)).map(([,line]) => line).join(eol)}${eol}${END}`;
  if (range) return content.slice(0, range.start) + block + content.slice(range.end + END.length);
  if (!related) return appendMaintenanceManagedBlock(content, `## 相关条目${eol}${eol}${block}${eol}`,eol);
  return appendMaintenanceBlock(content.slice(0, related.end), `${block}${eol}${related.end < content.length ? eol : ""}`,eol) + content.slice(related.end);
}
