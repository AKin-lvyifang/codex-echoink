import { maintenanceVisibleClassification } from "./maintenance-p2-planning";
import { readMaintenanceFrontmatter, type MaintenanceFrontmatterPropertyReader } from "./maintenance-source-frontmatter";
import {
  isGeneralKnowledgeWiki,
  isKnowledgeMap,
  knowledgeWikiProperties,
} from "./knowledge-wiki-policy";

export interface MaintenanceDomainMembership {
  path: string;
  domain?: string;
  domainPresent?: boolean;
  general: boolean;
}

export function maintenanceDomainMembership(
  path: string,
  content: string,
  read: MaintenanceFrontmatterPropertyReader = readMaintenanceFrontmatter(content).read
): MaintenanceDomainMembership {
  const { domain, domainPresent } = maintenanceVisibleClassification(content, read);
  const general = isGeneralKnowledgeWiki(knowledgeWikiProperties(content, read)) && !isKnowledgeMap(path, content);
  return { path, domain, domainPresent, general };
}

export function maintenanceDomainCatalog(documents: readonly { path: string; content: string }[]) {
  function* memberships() {
    for (const { path, content } of documents) yield maintenanceDomainMembership(path, content);
  }
  return catalogFromDomainMemberships(memberships());
}

export function catalogFromDomainMemberships(documents: Iterable<MaintenanceDomainMembership>): {
  domains: { domain: string; count: number }[];
  incompatible: string[];
} {
  const counts = new Map<string, number>(),
    incompatible: string[] = [];
  for (const doc of documents) {
    if (!doc.general) continue;
    if (doc.domain) counts.set(doc.domain, (counts.get(doc.domain) ?? 0) + 1);
    else if (doc.domainPresent) incompatible.push(doc.path);
  }
  return {
    domains: [...counts]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([domain, count]) => ({ domain, count })),
    incompatible,
  };
}
