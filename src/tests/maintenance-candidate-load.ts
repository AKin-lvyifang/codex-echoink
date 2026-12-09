import type { MaintenanceKnowledgeUnit, MaintenanceWikiDocument } from "../knowledge-base/maintenance-p2-contract";

export function maintenanceCandidateLoad(): { units: MaintenanceKnowledgeUnit[]; wiki: MaintenanceWikiDocument[] } {
  const units = Array.from({ length: 40 }, (_, index): MaintenanceKnowledgeUnit => ({
    id: `unit-${index}`, type: "概念", domain: "合成领域", title: `标题 ${index}`,
    aliases: [], evidence: [], points: [`keyword-${index}`, `shared-${index % 10}`, `detail-${index}`, `extra-${index}`]
  }));
  const wiki = Array.from({ length: 800 }, (_, index): MaintenanceWikiDocument => ({
    path: `Wiki/page-${index}.md`, title: `标题 ${index}`, aliases: [], contentRevision: `revision-${index}`,
    content: `keyword-${index % 40} shared-${index % 10} detail-${index % 40} extra-${index % 40}`
  }));
  return { units, wiki };
}

export const delayCandidateSearch = (milliseconds: number): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, milliseconds));
