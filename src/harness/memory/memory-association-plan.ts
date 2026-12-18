import { PersonalMemoryAccessError } from './personal-memory-error';
import { normalizeRelatedIds, patchMemoryHeader, recallUnlessFields } from './personal-memory-core';
import { parseDreamState, DREAM_STATE_RELATIVE_PATH, type DreamState } from './dream-state-core';
import { correctionCheckKey, emptyDreamCorrectionState, mergeCorrectionState } from './dream-correction-core';
import { cognitiveJsonText as jsonText } from './cognitive-text';
import type { PersonalMemoryRecord } from './personal-memory-contracts';
import type { DreamPlanFile } from './dream-mutation-plan';
export async function planMemoryAssociations(records: PersonalMemoryRecord[], associationUpdates: readonly {id:string;expectedRevision:number;relatedIds:readonly string[];recallUnless?:string}[] | undefined, revision:number, extra:DreamPlanFile[], readText:(file:string)=>Promise<string>) {
    for (const update of associationUpdates ?? []) {
      const position = records.findIndex(record => record.id === update.id && record.status === "current");
      if (position < 0 || records[position].revision !== update.expectedRevision) throw new PersonalMemoryAccessError("revision_conflict", "Memory association target revision changed");
      const { related: _previous, ...record } = records[position];
      const related = normalizeRelatedIds(update.relatedIds, update.id);
      const allowed = new Set(records.filter(record => record.status === "current" && !record.pinned).map(record => record.id));
      if (related?.some(id => !allowed.has(id))) throw new PersonalMemoryAccessError("invalid_request", "Memory association target is unavailable");
      const exclusion = recallUnlessFields(record.recallUnless === undefined ? update.recallUnless : undefined);
      const updated = Object.freeze({ ...record, ...exclusion, ...(related ? { related } : {}), revision });
      records[position] = updated;
      const linksChanged = JSON.stringify(_previous ?? []) !== JSON.stringify(related ?? []);
      extra.push({ relativePath: updated.file, content: patchMemoryHeader(await readText(updated.file), revision,
        { ...exclusion, ...(linksChanged ? { related } : {}) }) });
    }
    // Relationship-only updates leave the correction's content untouched. Advance its
    // committed revision receipt so the immediately following user undo stays usable.
    if (associationUpdates?.length) {
      const position = extra.findIndex(change => change.relativePath === DREAM_STATE_RELATIVE_PATH);
      if (position >= 0 && extra[position].content) {
        const state = parseDreamState(JSON.parse(extra[position].content) as Record<string, unknown>);
        if (!state) throw new Error("dream_state_invalid");
        const changed = new Set(associationUpdates.map(update => update.id));
        const ledger = state.reconciliation ?? emptyDreamCorrectionState();
        const checks = ledger.checks.filter(check => check.phase === "original" && changed.has(check.memoryId)).map(check => ({ ...check,
          key: JSON.stringify([check.phase, check.memoryId, revision, check.source, null]), memoryRevision: revision }));
        extra[position] = { ...extra[position], content: jsonText({ ...state, reconciliation: mergeCorrectionState(ledger, { checks,
          events: ledger.events.filter(event => event.afterId && changed.has(event.afterId) && event.undoneAt === undefined).map(event => ({ ...event, afterRevision: revision })) }) }) };
      }
    }

}

/** A header-only backfill must not schedule another paid derivation or break an existing undo. */
export function advanceMemoryUsageRevision(state: DreamState, record: PersonalMemoryRecord, revision: number): DreamState {
  const ledger = state.reconciliation;
  const checks = ledger?.checks.map(check => check.memoryId === record.id && check.memoryRevision === record.revision
    ? { ...check, memoryRevision: revision, key: correctionCheckKey(check.phase, { id: record.id, revision }, check.source, check.fingerprint) }
    : check);
  const events = ledger?.events.map(event => event.afterId === record.id && event.afterRevision === record.revision && !event.undoneAt
    ? { ...event, afterRevision: revision } : event);
  const processedMemorySources = state.processedMemorySources.map(source => source.memoryId === record.id
    ? { ...source, memoryRevision: source.memoryRevision === record.revision ? revision : source.memoryRevision,
        associationRevision: source.associationRevision === record.revision ? revision : source.associationRevision }
    : source);
  if (!processedMemorySources.some((source, i) => source.memoryRevision !== state.processedMemorySources[i].memoryRevision
      || source.associationRevision !== state.processedMemorySources[i].associationRevision)
      && !checks?.some((check, i) => check !== ledger!.checks[i]) && !events?.some((event, i) => event !== ledger!.events[i])) return state;
  return { ...state, revision: state.revision + 1, processedMemorySources,
    ...(ledger && checks && events ? { reconciliation: { ...ledger, checks, events } } : {}) };
}
