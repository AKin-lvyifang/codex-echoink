import type { App } from "obsidian";
import type { PiKnowledgeMaintenanceToolInput } from "../harness/pi-native/contracts";
import { MaintenanceP1Workflow } from "../knowledge-base/maintenance-p1-workflow";
import type { MaintenanceP1Action } from "../knowledge-base/maintenance-p1-contract";
import { hasP1PartialSettlement } from "../knowledge-base/maintenance-record";
import { Phase3MaintenanceError } from "../knowledge-base/maintenance-error";
import { extractMachineSourceMarkers } from "../knowledge-base/knowledge-maintenance-sources-core";
import { isMaintenanceSourceProcessed } from "../knowledge-base/maintenance-source-state";
import { rawBodyFingerprints } from "../knowledge-base/raw-digest-core";
import { sha256Hex } from "../utils/sha256";
import { redactEchoInkLocalSecretsV1 } from "../security/local-secrets";
import { mobileKnowledgeSourcesHost } from "./knowledge-page-paths";
import { MOBILE_MAINTENANCE_LIMIT, type MobileMaintenancePort, type MobileMaintenanceOutcome, type MobileMaintenanceProgress } from "./knowledge-maintenance-contracts";
import { MobileMaintenanceJournal, mobileMaintenanceJournalStore } from "./knowledge-maintenance-journal";
import { maintenanceRevision, MobileMaintenanceReview, MobileMaintenanceVault } from "./knowledge-maintenance-vault";
import { decomposeMobileSource, mobileWikiCandidates, proposeMobileWrites, type MobileMaintenanceModel } from "./knowledge-maintenance-proposal";
import type { MobileSettings } from "./settings";

const FILES_PER_PAGE = 10;
const bytes = new TextEncoder();
const fingerprints = (_path: string, content: string) => rawBodyFingerprints(content, body => `sha256:${bytes.encode(body).length}:${sha256Hex(body)}`);
function checkSignal(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("整理已暂停。", "AbortError");
}

export class MobileKnowledgeMaintenanceService implements MobileMaintenancePort {
  private active = false;

  constructor(private readonly app: App, private readonly settings: () => MobileSettings,
    private readonly model: MobileMaintenanceModel, private readonly changed: () => void,
    readonly journal = new MobileMaintenanceJournal(mobileMaintenanceJournalStore(app))) {}

  private bindings() {
    const { initialization, folderBindings } = this.settings().knowledgeBase;
    return initialization?.status === "initialized" ? folderBindings : null;
  }

  async select(query: string, page: number, signal?: AbortSignal) {
    const bindings = this.bindings(), batch = (await this.journal.read()).batch;
    const result = { initialized: !!bindings, hasBatch: !!batch, files: [] as { path: string; title: string }[], hasMore: false };
    if (batch || !bindings) return result;
    const host = new MobileMaintenanceVault(this.app, bindings), term = query.trim().toLowerCase();
    const files = this.app.vault.getFiles().filter(file => host.sourceAllowed(file.path) && file.path.toLowerCase().includes(term))
      .sort((a, b) => b.stat.mtime - a.stat.mtime || a.path.localeCompare(b.path));
    let eligible = 0;
    const skip = Math.max(0, Math.trunc(page)) * FILES_PER_PAGE;
    for (const file of files) {
      checkSignal(signal);
      if (await host.pending(file.path, isMaintenanceSourceProcessed) === null) continue;
      if (eligible++ < skip) continue;
      if (result.files.length === FILES_PER_PAGE) { result.hasMore = true; break; }
      result.files.push({ path: file.path, title: file.basename });
    }
    checkSignal(signal);
    return result;
  }

  async run(paths: readonly string[], progress: (value: MobileMaintenanceProgress) => void, signal: AbortSignal): Promise<MobileMaintenanceOutcome> {
    if (this.active) return { status: "paused" };
    this.active = true;
    let currentPath: string | undefined;
    try {
      checkSignal(signal);
      const bindings = this.bindings();
      if (!bindings) return { status: "failed" };
      const identity = JSON.stringify(bindings);
      const host = new MobileMaintenanceVault(this.app, bindings);
      const check = () => {
        checkSignal(signal);
        if (JSON.stringify(this.bindings()) !== identity) throw new MobileMaintenanceReview();
      };
      let batch = (await this.journal.read()).batch;
      if (batch) {
        if (paths.length || batch.bindings !== identity) throw new MobileMaintenanceReview();
      } else {
        if (!paths.length || paths.length > MOBILE_MAINTENANCE_LIMIT || new Set(paths).size !== paths.length) return { status: "noop" };
        const sources: Record<string, string> = {};
        progress({ stage: "reading", completed: 0, total: paths.length });
        for (const path of paths) {
          check();
          const content = await host.pending(path, isMaintenanceSourceProcessed);
          if (content === null) continue;
          const version = maintenanceRevision(content);
          sources[path] = version;
        }
        check();
        if (!Object.keys(sources).length) return { status: "noop" };
        batch = { id: crypto.randomUUID(), bindings: identity, sources, writes: {} };
        await this.journal.begin(batch);
      }
      const job = batch, pathsInBatch = Object.keys(job.sources);
      const model: MobileMaintenanceModel = (system, prompt, limit, signal) =>
        this.model(system, redactEchoInkLocalSecretsV1(prompt), limit, signal);
      const counts = (stage: MobileMaintenanceProgress["stage"]) => {
        const state = job.record?.p1;
        const completed = stage === "reading" ? state?.decompositions.length ?? 0
          : stage === "writing" ? Object.keys(state?.committedPages ?? {}).length
          : stage === "finalizing" ? state?.finalizedSources.length ?? 0 : 0;
        progress({ stage, completed, total: stage === "reading" || stage === "finalizing" ? pathsInBatch.length
          : stage === "writing" ? state?.writingPlan.length ?? 0 : 0 });
      };
      const record = () => job.record;
      const persist = () => this.journal.update(job);
      const finish = async (): Promise<MobileMaintenanceOutcome | undefined> => {
        const result = record();
        if (!result?.p1 || result.p1.phase !== "completed" && !hasP1PartialSettlement(result)) return;
        await this.journal.finish(job, result);
        return result.p1.phase !== "completed" ? { status: "review", path: result.result.issues[0]?.path }
          : { status: "completed", sources: result.p1.finalizedSources.length, pages: result.result.notes.length };
      };
      const settled = await finish();
      if (settled) return settled;
      const input: Omit<PiKnowledgeMaintenanceToolInput, "p1"> = {
        vaultId: this.app.vault.getName(), conversationId: job.id, piSessionId: job.id, productRunId: job.id, toolCallId: job.id,
        mode: "maintain", request: "", sourcePaths: pathsInBatch, folderBindingsRevision: bindings.revision, signal
      };
      const readSnapshot = async (path: string): Promise<string> => {
        check();
        const content = await host.read(path);
        check();
        if (content === null) throw new MobileMaintenanceReview(path);
        host.validateSource(job, path, content);
        return content;
      };
      const workflow = new MaintenanceP1Workflow({
        vaultRootPath: `mobile:${input.vaultId}`, records: async () => job.record ? [structuredClone(job.record)] : [],
        processedSources: async paths => {
          const processed: string[] = [];
          for (const path of paths) {
            const content = await host.read(path);
            if (content !== null && isMaintenanceSourceProcessed(content)) processed.push(path);
          }
          return processed;
        },
        save: async record => { const next = { ...job, record: structuredClone(record) }; await this.journal.update(next); job.record = next.record; },
        current: async (_input, stage, path) => {
          currentPath = path;
          check();
          counts(stage === "decompose" ? "reading" : stage === "write" ? "writing" : "finalizing");
        },
        read: path => host.read(path), sourceFingerprints: fingerprints,
        sourceMarkers: content => extractMachineSourceMarkers(content, mobileKnowledgeSourcesHost(bindings)),
        sameUnit: (left, right) => JSON.stringify(left) === JSON.stringify(right),
        validateSource: (path, content) => { check(); host.validateSource(job, path, content); },
        sourcePath: path => { if (!host.sourceAllowed(path)) throw new MobileMaintenanceReview(path); return path; },
        targetPath: path => host.target(path),
        candidates: (units, candidateSignal) => mobileWikiCandidates(host, units, check, candidateSignal),
        planMaps: async () => [],
        recoverBeforeRebase: async () => check(),
        committedPageReceipt: (_record, item, draft) => host.receipt(job, draft.toolCallId, item.targetPath,
          maintenanceRevision(draft.content), item.expectedTarget.kind === "file" ? item.expectedTarget.contentRevision : null),
        committedSourceReceipt: async (path, key) => !!await host.receipt(job, key, path),
        commit: (input, item, content, fields) => host.commit(job, this.journal, input.toolCallId, item, content, fields, check),
        now: Date.now, date: () => {
          const date = new Date();
          return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(value => String(value).padStart(2, "0")).join("-");
        }
      });
      await workflow.restoreHolds();
      const execute = async (action: MaintenanceP1Action, extra?: Partial<PiKnowledgeMaintenanceToolInput>) => {
        check();
        const result = await workflow.execute({ ...input, ...extra, p1: action });
        check();
        if (result.status !== "completed") throw new Phase3MaintenanceError(
          result.errorCode === "recovery_blocked" ? "recovery_blocked" : "proposal_invalid", result.message, action.targetPath ?? currentPath);
      };
      if (!record()?.p1 || record()?.p1?.phase === "decompose") {
        counts("reading");
        for (const path of pathsInBatch) {
          const previous = record()?.p1?.decompositions.find(item => item.sourcePath === path);
          if (previous && path !== pathsInBatch.at(-1)) continue;
          const text = await readSnapshot(path);
          const item = previous ?? await decomposeMobileSource(model, path, text, signal);
          await readSnapshot(path);
          await execute({ stage: "decompose", decompositions: [item] }, {
            sourceReadCoverage: { [path]: { sourceRevision: maintenanceRevision(text), bodyFingerprint: fingerprints(path, text)[0], totalLength: text.length, ranges: [{ start: 0, end: text.length }] } }
          });
        }
      }
      if (record()?.p1?.phase === "plan") {
        counts("planning");
        for (const path of pathsInBatch) await readSnapshot(path);
        if (!job.proposal) {
          job.proposal = await proposeMobileWrites(model, host, job, signal);
          check();
          await persist();
        }
        try {
          await execute({ stage: "plan", writingPlan: job.proposal.plan }, { observedTargetRevisions: job.proposal.targetRevisions });
        } catch (error) {
          if (error instanceof Phase3MaintenanceError && error.code === "proposal_invalid" && record()?.p1?.phase === "plan") {
            delete job.proposal;
            await persist();
          }
          throw error;
        }
      }
      const ready = await finish();
      if (ready) return ready;
      if (!job.proposal) throw new MobileMaintenanceReview();
      counts("writing");
      await execute({ stage: "resume" });
      for (const item of record()!.p1!.writingPlan) {
        if (record()?.p1?.committedPages[item.id]) continue;
        currentPath = item.targetPath;
        if (item.expectedTarget.kind === "file") {
          await execute({ stage: "sections", targetPath: item.targetPath }, { observedTargetRevisions: job.proposal.targetRevisions });
        }
        await execute({ stage: "write", pageId: item.id, ...job.proposal.drafts[item.id] });
      }
      return await finish() ?? { status: "review", path: currentPath };
    } catch (error) {
      if (signal.aborted) return { status: "paused" };
      if (error instanceof Phase3MaintenanceError && error.code === "recovery_blocked") return { status: "review", path: error.relativePath ?? currentPath };
      return { status: "failed" };
    } finally {
      this.active = false;
      this.changed();
    }
  }
}
