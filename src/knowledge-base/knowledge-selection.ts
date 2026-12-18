import type { KnowledgeJudgment } from "../membership/decision-client";
import type { ChatKnowledgeCandidate } from "./chat-knowledge-candidates";
import type { WikiRecallLabels } from "./wiki-recall";

type Source = { path: string; constraints?: ChatKnowledgeCandidate["constraints"] };
export type WikiItem = { vaultRelativePath: string; wiki?: WikiRecallLabels };

/** Rebind only through delivered direct hits. No transitive expansion, even if a rule is also a process. */
export function withDeliveredSources<T extends WikiItem>(items: T[], sources: readonly Source[]): T[] {
  if (!items.some(item => item.wiki?.via?.type === "约束")) return items;
  const direct = new Set(items.filter(item => !item.wiki?.via).map(item => item.vaultRelativePath));
  const links = new Map<string, NonNullable<WikiRecallLabels["via"]>>();
  for (const { path, constraints } of sources) {
    if (!constraints || !direct.has(path)) continue;
    for (const { targetPath, reason } of constraints) {
      if (!links.has(targetPath)) links.set(targetPath, { source: path, type: "约束", reason });
    }
  }
  return items.flatMap(item => {
    if (item.wiki?.via?.type !== "约束") return [item];
    const via = links.get(item.vaultRelativePath);
    return via ? [{ ...item, wiki: { ...item.wiki, via } }] : [];
  });
}

export function constraintSources(candidates: readonly ChatKnowledgeCandidate[]) {
  return candidates.flatMap(item => !item.wiki?.via && item.constraints?.length
    ? [{ path: item.hit.vaultRelativePath, constraints: item.constraints }] : []);
}

/** Local fallback keeps every direct hit. The five-neighbour cap may have left some rules out. */
export function missingLocalConstraints(candidates: readonly ChatKnowledgeCandidate[]): boolean {
  const sources = constraintSources(candidates);
  if (!sources.length) return false;
  const present = new Set(candidates.map(item => item.hit.vaultRelativePath));
  return sources.some(({ constraints }) => constraints.some(edge => !present.has(edge.targetPath)));
}

/** The caller applies its own count and byte limits to this ordered list. */
export function selectJudgedKnowledge(candidates: ChatKnowledgeCandidate[], judgment: KnowledgeJudgment) {
  const score = (item: ChatKnowledgeCandidate) => judgment.probabilities[item.note.id];
  const ranked = candidates.filter(item => score(item) >= judgment.threshold).sort((a, b) => score(b) - score(a));
  const selected = ranked.filter(item => !item.wiki?.via);
  const included = new Set(selected.map(item => item.hit.vaultRelativePath));
  const byPath = new Map(candidates.map(item => [item.hit.vaultRelativePath, item]));
  const queues = constraintSources(selected).map(source => ({ ...source, next: 0 }));
  let incomplete = false;
  // Skip already satisfied edges within a turn so a shared rule costs just one slot.
  let added: boolean;
  do {
    added = false;
    for (const queue of queues) {
      while (queue.next < queue.constraints.length) {
        const { targetPath, reason } = queue.constraints[queue.next++];
        if (included.has(targetPath)) continue;
        const rule = byPath.get(targetPath);
        if (!rule?.wiki) { incomplete = true; continue; }
        selected.push({ ...rule, wiki: { ...rule.wiki, via: { source: queue.path, type: "约束", reason } } });
        included.add(targetPath);
        added = true;
        break;
      }
    }
  } while (added);
  for (const item of ranked) {
    if (item.wiki?.via && item.wiki.via.type !== "约束" && !included.has(item.hit.vaultRelativePath)) selected.push(item);
  }
  return { selected, incomplete };
}
