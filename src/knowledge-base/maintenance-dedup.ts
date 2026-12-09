import type {
  MaintenanceCandidateCollection,
  MaintenanceDedupCandidate,
  MaintenanceKnowledgeUnit,
  MaintenanceWikiCandidateSnapshot,
  MaintenanceWikiIdentity
} from "./maintenance-p2-contract";
import { scheduleSearchTimeout, yieldSearchTask } from "./search/scheduling";

const CANDIDATE_BUDGET_MS = 30_000;
const QUERIES_PER_UNIT = 2;
const QUERIES_PER_SEARCH = 8;

const compare = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;
const normalizedName = (value: string): string => value.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
const namesOf = (unit: MaintenanceKnowledgeUnit): Set<string> => new Set(
  [unit.title, ...unit.aliases].map(normalizedName).filter(Boolean)
);

class CandidateDeadline extends Error {}

function cancellationError(): Error {
  return Object.assign(new Error("维护已停止，清单保留。"), { name: "AbortError" });
}

/** The waiter can stop even if an index read is still waiting on the host. */
function waitForCandidateRead<T>(read: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason instanceof Error ? signal.reason : cancellationError());
    signal.addEventListener("abort", abort, { once: true });
    void read.then(
      value => { signal.removeEventListener("abort", abort); resolve(value); },
      error => { signal.removeEventListener("abort", abort); reject(error instanceof Error ? error : new Error("Wiki 候选读取失败", { cause: error })); }
    );
    if (signal.aborted) abort();
  });
}

/** Collect evidence for later semantic judgment; a search hit never decides a merge. */
export async function collectMaintenanceCandidates(
  units: readonly MaintenanceKnowledgeUnit[],
  readSnapshot: (signal: AbortSignal) => Promise<MaintenanceWikiCandidateSnapshot>,
  options: { signal?: AbortSignal; timeBudgetMs?: number } = {}
): Promise<MaintenanceCandidateCollection> {
  if (new Set(units.map(unit => unit.id)).size !== units.length) throw new Error("知识条目 ID 重复，无法对应查重结果。");

  const caller = options.signal;
  const controller = new AbortController();
  const signal = controller.signal;
  const stop = () => controller.abort(cancellationError());
  caller?.addEventListener("abort", stop, { once: true });
  const budget = options.timeBudgetMs ?? CANDIDATE_BUDGET_MS;
  const expiresAt = performance.now() + budget;
  const expire = () => controller.abort(new CandidateDeadline("Wiki 候选查重超时"));
  const clearDeadline = scheduleSearchTimeout(expire, budget);
  const check = () => {
    if (caller?.aborted) throw cancellationError();
    if (performance.now() >= expiresAt) expire();
    if (signal.aborted) throw signal.reason instanceof Error ? signal.reason : cancellationError();
  };

  const wiki = new Map<string, MaintenanceWikiIdentity>();
  const queryMatches = new Map<string, readonly string[]>();
  const names = units.map(namesOf);
  const queries = units.map(unit => [...new Set(unit.points.map(point => normalizedName(point).slice(0, 256)).filter(Boolean))]);
  const matches = units.map(() => new Map<string, Set<MaintenanceDedupCandidate["matches"][number]>>());
  const unitsByName = new Map<string, number[]>();
  names.forEach((names, index) => {
    for (const name of names) {
      const indexes = unitsByName.get(name) ?? [];
      indexes.push(index);
      unitsByName.set(name, indexes);
    }
  });
  const addMatch = (unitIndex: number, path: string, kind: MaintenanceDedupCandidate["matches"][number]): void => {
    const kinds = matches[unitIndex].get(path) ?? new Set<MaintenanceDedupCandidate["matches"][number]>();
    kinds.add(kind);
    matches[unitIndex].set(path, kinds);
  };

  let exactComplete = false;
  let usesBodySearch = false;
  try {
    check();
    const snapshot = await waitForCandidateRead(readSnapshot(signal), signal);
    let processed = 0;
    for (const document of snapshot.documents) {
      check();
      const previous = wiki.get(document.path);
      if (previous && (previous.contentRevision !== document.contentRevision || previous.title !== document.title ||
        JSON.stringify([...previous.aliases].sort(compare)) !== JSON.stringify([...document.aliases].sort(compare)))) {
        throw new Error(`Wiki 查重快照存在冲突：${document.path}`);
      }
      wiki.set(document.path, document);
      for (const index of unitsByName.get(normalizedName(document.title)) ?? []) addMatch(index, document.path, "title");
      for (const alias of document.aliases) {
        for (const index of unitsByName.get(normalizedName(alias)) ?? []) addMatch(index, document.path, "alias");
      }
      if (++processed % 64 === 0) await yieldSearchTask(signal);
    }
    check();
    exactComplete = true;
    usesBodySearch = Boolean(snapshot.searchWiki);

    for (let round = 0; snapshot.searchWiki && round < QUERIES_PER_UNIT; round++) {
      const pending = [...new Set(queries.flatMap(points => points[round] && !queryMatches.has(points[round]) ? [points[round]] : []))];
      for (let offset = 0; offset < pending.length; offset += QUERIES_PER_SEARCH) {
        check();
        const batch = pending.slice(offset, offset + QUERIES_PER_SEARCH);
        const hits = await waitForCandidateRead(snapshot.searchWiki(batch, signal), signal);
        check();
        for (const query of batch) {
          const paths = hits.get(query);
          if (paths) queryMatches.set(query, paths);
        }
      }
    }
  } catch (error) {
    if (caller?.aborted) throw cancellationError();
    if (!(signal.reason instanceof CandidateDeadline)) throw error;
    if (!exactComplete) return { status: "metadata_timeout" };
  } finally {
    clearDeadline();
    caller?.removeEventListener("abort", stop);
  }

  return { status: "ready", candidates: units.map((unit, index) => {
    let searched = 0;
    for (const query of queries[index]) {
      const paths = queryMatches.get(query);
      if (!paths) continue;
      searched++;
      for (const path of paths) {
        if (wiki.has(path)) addMatch(index, path, "body");
      }
    }
    const batchPeers = new Set([...names[index]].flatMap(name => unitsByName.get(name) ?? []));
    batchPeers.delete(index);
    return {
      unitId: unit.id,
      batchUnitIds: [...batchPeers].map(peer => units[peer].id).sort(compare),
      ...(usesBodySearch ? { bodyCoverage: { searched, total: queries[index].length } } : {}),
      candidates: [...matches[index]].sort(([a], [b]) => compare(a, b)).map(([path, kinds]) => {
        const { title, aliases, contentRevision } = wiki.get(path)!;
        return { path, title, aliases: [...aliases].sort(compare), contentRevision,
          matches: (["title", "alias", "body"] as const).filter(kind => kinds.has(kind)) };
      })
    };
  }) };
}
