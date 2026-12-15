import { assertMaintenanceCopyBudget, maintenanceChangedFragments, MaintenanceCopyError } from "./maintenance-copy-guard";
import { applyDomainMapBlockPatches, domainMapBlock, applyTreePlacement, treeMapPendingCount, appendTreeMapSources } from "./maintenance-tree-map";
import { knowledgeSystemReminder, reminderProperties } from "./knowledge-system-reminders";
import { patchKnowledgeProperties, readMaintenanceFrontmatterProperty } from "./maintenance-source-frontmatter";
import type { MaintenanceTreeAnalysisResult } from "./maintenance-tree-analysis";
import type { MaintenanceTreeJob } from "./maintenance-p2-contract";
import { assertMaintenanceWikiTags } from "./maintenance-tag-policy";
import { isUnknownArray } from "../utils/unknown-array";
import { maintenanceInspection, type MaintenanceInspectionView } from "./maintenance-p2-receipt";
import { Phase3MaintenanceError } from "./maintenance-error";
import { sha256Hex as hash } from "../utils/sha256";
import type { PiKnowledgeMaintenanceToolInput, PiKnowledgeMaintenanceToolResult } from "../harness/pi-native/contracts";
import { isP1Open, hasP1PartialSettlement, maintenanceP1RetryRecord, maintenanceP1SourceProgress, SOURCE_FRONTMATTER_UNSAFE, type KnowledgeMaintenanceRecord } from "./maintenance-record";
import type { MaintenanceDecomposition, MaintenanceSourceFields, MaintenanceWritingItem } from "./maintenance-p1-contract";
import { createKnowledgeMaintenanceResultEnvelope, knowledgeMaintenanceNoteFromReadback } from "./knowledge-maintenance-result";
import { createMaintenanceSectionSnapshot, applyMaintenanceSectionPatches, appendMaintenanceBlock, appendMaintenanceManagedBlock, assertMaintenanceQuoteSectionsPreserved } from "./maintenance-section-patch";
import { appendMaintenanceAliases, maintenancePageTitle } from "./maintenance-page-metadata";
import { boundedMaintenanceMessage, throwMaintenanceDiagnostics } from "./maintenance-diagnostics";
import { patchMaintenanceSourceFrontmatter, SourceFrontmatterUnsafeError } from "./maintenance-source-frontmatter";
import { matchesRawDigest, rawDigestSha256, type RawDigestFingerprints } from "./raw-digest-core";
import { holdMaintenancePages, releaseMaintenancePages, serializeMaintenancePage } from "./maintenance-page-lock";
import { groundMaintenanceKnowledgeUnits, prepareMaintenanceNewPage, validateMaintenanceNewPage } from "./maintenance-knowledge-quality";
import { applyMaintenanceRelatedEntries, maintenancePlanRelations, maintenanceVisibleClassification, validateMaintenanceP2Plan } from "./maintenance-p2-planning";
import type { MaintenanceCandidateCollection, MaintenanceDomainMapDraft, MaintenanceDomainMapEntry, MaintenanceKnowledgeSource, MaintenanceKnowledgeUnit } from "./maintenance-p2-contract";
import { assertMaintenanceShortTitle, assertMaintenanceShortTarget, MAINTENANCE_SHORT_TITLE_POLICY } from "./maintenance-title";
import { maintenanceReceiptForRecord } from "./maintenance-activity";
import { maintenanceFailureText } from "./maintenance-user-copy";
import { addMaintenanceRange, hasMaintenanceRange } from "./maintenance-read-coverage";

const revision = (s: string) => `sha256:${hash(s)}`;
export interface MaintenanceP1Host {
  vaultRootPath: string;
  records(): Promise<KnowledgeMaintenanceRecord[]>;
  processedSources(paths: readonly string[], records: readonly KnowledgeMaintenanceRecord[]): Promise<readonly string[]>;
  save(record: KnowledgeMaintenanceRecord): Promise<void>;
  current?(input: Readonly<PiKnowledgeMaintenanceToolInput>, stage: import("./maintenance-activity").MaintenanceActivityStage, path: string): Promise<void>;
  read(path: string): Promise<string | null>;
  sourceFingerprints(path: string, content: string): RawDigestFingerprints;
  sourceMarkers(content: string): ReadonlyMap<string, string>;
  sameUnit(left: MaintenanceKnowledgeUnit, right: MaintenanceKnowledgeUnit): boolean;
  validateSource?(path: string, content: string | null): void;
  /** A source update may have succeeded before the parent checkpoint was saved. */
  committedSourceReceipt?(path: string, toolCallId: string): Promise<boolean>;
  isReadOnlySource?(input: Readonly<PiKnowledgeMaintenanceToolInput>, path: string): Promise<boolean>;
  /** Resolve/reject pending WALs before replacing the basis of an uncommitted page. */
  recoverBeforeRebase(): Promise<void>;
  /** Existing WAL/readback proof, independent of later user edits to the target. */
  committedPageReceipt(record: KnowledgeMaintenanceRecord, item: MaintenanceWritingItem, draft: { content: string; toolCallId: string }): Promise<{ path: string; contentRevision: string } | null>;
  sourcePath(path: string): string;
  targetPath(path: string): Promise<string>;
  preparePageContent?(item: MaintenanceWritingItem, content: string, baseline?: string): Promise<string>;
  candidates(units: readonly MaintenanceKnowledgeUnit[], signal?: AbortSignal): Promise<MaintenanceCandidateCollection>;
  validateTreeTargetDirectory?(targetPath: string, domain: string): Promise<void>;
  planMaps(entries: readonly MaintenanceDomainMapEntry[]): Promise<readonly MaintenanceDomainMapDraft[]>;
  placeTree?(job: MaintenanceTreeJob, input: Readonly<PiKnowledgeMaintenanceToolInput>): Promise<MaintenanceTreeAnalysisResult>;
  refresh?(): Promise<void>;
  templateNotice?(): Promise<string | undefined>;
  commit(input: Readonly<PiKnowledgeMaintenanceToolInput>, item: MaintenanceWritingItem, content: string, sourceFields?: MaintenanceSourceFields): Promise<boolean>;
  now(): number;
  date(): string;
}

/** Cold local recovery can precede creation of the model runtime. */
export function restoreP1Holds(records: readonly KnowledgeMaintenanceRecord[], vaultRoot: string): void {
  for (const record of records) if (isP1Open(record)) holdP1Pages(record, vaultRoot);
}

function holdP1Pages(record: KnowledgeMaintenanceRecord, vaultRoot: string): void {
  const state = record.p1!;
  holdMaintenancePages(record.recordId, vaultRoot, [
    ...state.writingPlan.map(item => item.targetPath),
    ...state.p2?.finalization.map(item => item.targetPath) ?? [],
    ...state.p2?.treeJobs?.map(item => item.targetPath) ?? [],
  ]);
}

/** Same tool/session, same private records and WAL; stage results are never terminal receipts. */
export class MaintenanceP1Workflow {
  constructor(private readonly host: MaintenanceP1Host) {}
  async restoreHolds(): Promise<void> {
    restoreP1Holds(await this.host.records(), this.host.vaultRootPath);
  }
  async execute(input: Readonly<PiKnowledgeMaintenanceToolInput>): Promise<Readonly<PiKnowledgeMaintenanceToolResult>> {
    try { return await this.run(input); }
    catch (error) {
      const diagnostic = boundedMaintenanceMessage(`${error instanceof Error ? error.message : String(error)}${error && typeof error === "object" && "currentSnapshot" in error ? "\n请重新sections读取完整当前目录，不猜编号。" : ""}`);
      const record = (await this.host.records().catch((): KnowledgeMaintenanceRecord[] => [])).find(record => record.originConversationId === input.conversationId && isP1Open(record));
      const currentPath = (error instanceof Phase3MaintenanceError ? error.relativePath : undefined)
        ?? input.p1?.targetPath ?? record?.p1?.writingPlan.find(item => item.id === input.p1?.pageId)?.targetPath;
      const userReceipt = { ...(record ? maintenanceReceiptForRecord(record) : { version: 1 as const }), text: maintenanceFailureText(diagnostic, currentPath) };
      const message = `${diagnostic}${record ? `\n${JSON.stringify({ userReceipt })}` : ""}`;
      return { status: "failed", ...(record ? { recordId: record.recordId } : {}), processedSourcePaths: [], errorCode: error instanceof MaintenanceCopyError ? "maintenance_copy_limit" : error instanceof Phase3MaintenanceError ? error.code : "proposal_invalid", message, userReceipt };
    }
  }
  private async run(input: Readonly<PiKnowledgeMaintenanceToolInput>): Promise<Readonly<PiKnowledgeMaintenanceToolResult>> {
    const action = input.p1;
    if (!action) throw new Error("请按 stage=decompose -> plan -> write 执行；旧candidateActions已停用。中断后用stage=resume。");
    if (input.signal?.aborted) return { status: "cancelled", message: "维护已停止，清单保留。", processedSourcePaths: [], userReceipt: { version: 1, text: maintenanceFailureText("取消") } };
    const records = await this.host.records();
    let record = records.find(r => r.originConversationId === input.conversationId && isP1Open(r));
    const selected = [...new Set((input.sourcePaths?.length ? input.sourcePaths : input.globalSourcePaths ?? []).map(p => this.host.sourcePath(p)))];
    // Explicit retries reuse the settled original job and its committed pages.
    const retry = maintenanceP1RetryRecord(records, input.conversationId, selected);
    record ??= retry;
    if (record && selected.length && (selected.some(p => !record!.sources.some(s => s.path === p)) || isP1Open(record) && record.sources.some(source => source.status !== "processed" && !selected.includes(source.path)))) throw new Error("本会话有未完清单，来源范围不同；请先继续原清单，不能静默换范围。");
    if (action.stage === "decompose" || action.stage === "skip") {
      const replayId = `maintenance-${hash(`${input.productRunId}:${input.toolCallId}:p1`).slice(0, 32)}`;
      const replay = records.find(record => record.recordId === replayId && record.originConversationId === input.conversationId && record.p1);
      if (replay && !isP1Open(replay)) return this.receipt(replay, "该调用的清单已完成，保留成功页。");
      if (record && hasP1PartialSettlement(record) && action.stage === "decompose") {
        if (record.p1!.folderBindingsRevision !== input.folderBindingsRevision) throw new Error("维护期间目录配置已变化，原清单保留，停止写入。");
        await this.assertSources(record);
        await this.finalize(input, record);
        return this.receipt(record, "沿用原成果，只核对并补来源属性回写。");
      }
      if (!selected.length || selected.length > 20) throw new Error("拆解与跳过须使用当前授权的1–20篇来源。");
      if (record && record.p1!.folderBindingsRevision !== input.folderBindingsRevision) throw new Error("维护期间目录配置已变化，原清单保留，停止写入。");
      const canReopenPlan = record?.p1?.phase === "plan" && (action.stage === "skip"
        || action.decompositions?.some(item => item?.segment?.start === 0
          && item.segment.sourceRevision !== record!.p1!.segmentedSources?.[item.sourcePath]?.sourceRevision));
      if (record && record.p1!.phase !== "decompose" && !canReopenPlan) {
        if (action.stage === "skip") throw new Error("写作清单已固定，本批已进入写入，不能再跳过来源。");
        return this.receipt(record, "已有未完成清单，使用resume继续；不会覆盖已存拆解。");
      }
      if (!record) {
        const at = this.host.now();
        record = { schemaVersion: 1, recordId: replayId, runId: `${input.productRunId}:${input.toolCallId}`, originConversationId: input.conversationId, at, date: this.host.date(),
          summary: "拆解检查点已保存，尚未提炼完成", sources: selected.map(path => ({ path, fingerprint: "", status: "unread", evidencePaths: [] })),
          result: createKnowledgeMaintenanceResultEnvelope({ status: "partial", issues: [{ code: "p1_pending", message: "维护阶段尚未完成" }] }),
          p1: { version: 1, phase: "decompose", sourceFingerprints: {}, folderBindingsRevision: input.folderBindingsRevision, decompositions: [], writingPlan: [], drafts: {}, committedPages: {}, finalizedSources: [] } };
      }
      if (action.stage === "skip") {
        const path = action.skip?.sourcePath;
        const source = path && record.sources.find(item => item.path === path && selected.includes(item.path));
        const reason = action.skip?.reason.trim();
        if (!source || !reason || reason.length > 240) throw new Error("跳过须指定本批一篇来源和简短原因。");
        if (!source.skipReason) {
          this.invalidateDecompositions(record, source.path);
          source.skipReason = reason;
          await this.host.save(record);
        }
        return await this.advanceDecomposition(input, record);
      }
      const decompositions = action.decompositions;
      if (!isUnknownArray(decompositions) || !decompositions.length || decompositions.length > selected.length
        || new Set(decompositions.map(item => item?.sourcePath)).size !== decompositions.length) throw new Error("每次decompose须提交本批至少1篇来源，同篇分段请分次提交。");
      const checkpointedSegments: NonNullable<PiKnowledgeMaintenanceToolResult["checkpointedSegments"]>[number][] = [];
      for (const d of decompositions) {
        await this.checkpointDecomposition(input, record, d);
        if (d.segment) checkpointedSegments.push({ path: d.sourcePath, ...d.segment });
      }
      return { ...await this.advanceDecomposition(input, record), ...(checkpointedSegments.length ? { checkpointedSegments } : {}) };
    }
    if (!record) {
      if ((action.stage === "inspect" || action.stage === "resume") && selected.length > 0 && selected.length <= 20) {
        if (records.some(r => isP1Open(r) && r.sources.some(source => selected.includes(source.path)))) throw new Error("这些来源有历史未完成清单；请回到原会话使用stage=resume继续，不能当作已完成。");
        const processed = new Set(await this.host.processedSources(selected, records));
        if (selected.every(relative => processed.has(relative))) return {
          status: "completed", maintenanceStage: "completed", processedSourcePaths: selected, producedPaths: [],
          maintenanceResult: createKnowledgeMaintenanceResultEnvelope({ status: "noop" }),
          userReceipt: { version: 1, text: "这批资料已整理过，没有新增或改写页面。", sourceCount: selected.length, pageCounts: { written: 0, created: 0, updated: 0 } },
          message: "当前选定来源均已提炼，无需继续维护；本次只读核对，没有新建清单或写入来源、Wiki、关系和地图。"
        };
      }
      throw new Error("没有未完成清单；先stage=decompose。");
    }
    const state = record.p1!;
    if (state.folderBindingsRevision !== input.folderBindingsRevision) throw new Error("维护期间目录配置已变化，原清单保留，停止写入。");
    if (state.phase === "decompose" || state.phase === "plan") {
      if (state.phase === "decompose" && action.stage === "resume" && this.allSourcesDecomposed(record)) {
        return await this.advanceDecomposition(input, record);
      }
      if (action.stage === "resume" || action.stage === "inspect") return this.receipt(record,
        "继续原批拆解或汇总；检查 sourceProgress 后从 nextOffset 续读，写作清单固定前不执行写入。", action.view, action.offset);
      if (state.phase === "decompose") throw new Error("全部来源校验拆完或跳过后才能提交plan。");
      if (action.stage !== "plan") throw new Error("提交 plan 后才能写入。");
    }
    await this.assertSources(record);
    if (action.stage === "inspect") return this.receipt(record, "只读分页；nextOffset不为空时继续inspect同view和offset，原文可用note_read重读。", action.view ?? "candidates", action.offset ?? 0);
    if (action.stage === "plan") {
      if (state.phase !== "plan") return this.receipt(record, "写作清单已固定，使用resume继续，不覆盖已有目标。");
      if (!isUnknownArray(action.writingPlan) || action.writingPlan.length > 100) throw new Error("需要明确的writingPlan数组。");
      const ids = new Set<string>(), targets = new Set<string>();
      const plan: MaintenanceWritingItem[] = [];
      const errors: string[] = [];
      for (const [index,item] of action.writingPlan.entries()) { try {
        if (!item || !/^[A-Za-z0-9_-]{1,80}$/u.test(item.id) || ids.has(item.id) || !isUnknownArray(item.sourcePaths) || !item.sourcePaths.length || new Set(item.sourcePaths).size !== item.sourcePaths.length || item.sourcePaths.some(p => !record.sources.some(s => s.path === p && !s.skipReason))) throw new Error("清单ID、来源或条目无效。");
        const targetPath = await this.host.targetPath(item.targetPath);
        if (targets.has(targetPath)) throw new Error("同一目标只安排一页；先聚合重复知识点。");
        const before = await this.host.read(targetPath);
        if (item.newSections?.length) {
          if (before === null) throw new Error("新页用完整content声明结构；newSections只用于已有页缺失的语义H2。");
          createMaintenanceSectionSnapshot(before, item.newSections);
        }
        const expectedTarget = item.expectedTarget?.kind === "file" ? { kind: "file" as const, contentRevision: /^[a-f0-9]{64}$/iu.test(item.expectedTarget.contentRevision) ? `sha256:${item.expectedTarget.contentRevision.toLowerCase()}` : item.expectedTarget.contentRevision } : item.expectedTarget;
        if (!expectedTarget || (expectedTarget.kind === "missing" ? before !== null : expectedTarget.kind !== "file" || before === null || revision(before) !== expectedTarget.contentRevision)) throw new Error(`目标版本已变化，请重新note_read：${targetPath}`);
        if (before !== null && input.observedTargetRevisions?.[targetPath] !== revision(before)) throw new Error(`已有页必须先note_read当前版本：${targetPath}`);
        const knowledge = item.knowledge ? { ...item.knowledge, ...(item.knowledge.decision ? { decision: { ...item.knowledge.decision, ...(item.knowledge.decision.candidatePath ? { candidatePath: await this.host.targetPath(item.knowledge.decision.candidatePath) } : {}) } } : {}), ...(item.knowledge.related ? { related: await Promise.all(item.knowledge.related.map(async relation => ({ ...relation, targetPath: await this.host.targetPath(relation.targetPath) }))) } : {}) } : undefined;
        ids.add(item.id); targets.add(targetPath); plan.push({ ...item, expectedTarget, targetPath, sourcePaths: [...item.sourcePaths], ...(knowledge ? { knowledge } : {}) });
      } catch (error) { errors.push(`writingPlan[${index}]: ${error instanceof Error ? error.message : String(error)}`); } }
      for (const d of state.decompositions) if (d.units.length && !plan.some(p => p.sourcePaths.includes(d.sourcePath))) errors.push(`有知识点的来源未安排任何页：${d.sourcePath}`);
      if (state.p2) try { validateMaintenanceP2Plan(plan, this.units(record), state.p2.candidates); } catch(error) { errors.push(error instanceof Error ? error.message : String(error)); }
      throwMaintenanceDiagnostics(errors, "写作清单");
      if (state.p2) {
        await this.planFinalization(input, record, plan);
        state.p2.titlePolicy = MAINTENANCE_SHORT_TITLE_POLICY;
      }
      state.writingPlan = plan; state.phase = "write";
      holdP1Pages(record, this.host.vaultRootPath);
      await this.host.save(record);
      if (!plan.length) await this.finalize(input, record);
      return this.receipt(record, "写作清单已持久化；按pendingPages逐页write。尚无草稿的页需继续写作。");
    }
    if (action.stage === "sections") {
      const item = state.writingPlan.find(p => p.targetPath === action.targetPath);
      if (!item) throw new Error("sections只能读取本清单内目标页。");
      if (state.committedPages[item.id]) return this.receipt(record, "这页已成功，保留原页，不重新生成草稿或写入。");
      await this.host.recoverBeforeRebase();
      return await serializeMaintenancePage(this.host.vaultRootPath, item.targetPath, async () => {
        await this.assertSources(record);
        if (await this.checkpointCommittedPage(record, item)) return this.receipt(record, "原写入已有持久日志与成功回读凭据；已补父检查点，保留用户后续修改。用resume只补剩余页与收尾。");
        const before = await this.host.read(item.targetPath);
        if (before === null) throw new Error(`目标不存在，不能刷新已有页区域：${item.targetPath}`);
        const previousDraft = state.drafts[item.id];
        if (previousDraft && before === previousDraft.content) {
          throw new Phase3MaintenanceError("recovery_blocked", `目标字节命中草稿但没有对应成功WAL/readback，不能猜测成功或废弃旧稿：${item.targetPath}`);
        }
        const changed = item.expectedTarget.kind === "missing" || item.expectedTarget.contentRevision !== revision(before);
        if (changed && input.observedTargetRevisions?.[item.targetPath] !== revision(before)) throw new Error(`目标并发变化；先完整note_read当前目标，再sections刷新区域与草稿，不能只替换版本重放旧稿：${item.targetPath}`);
        const currentTitles = changed ? new Set(createMaintenanceSectionSnapshot(before).regions.map(region => region.title.normalize("NFKC").toLowerCase())) : undefined;
        const newSections = (item.newSections ?? []).filter(title => !currentTitles?.has(title.normalize("NFKC").toLowerCase()));
        const snapshot = createMaintenanceSectionSnapshot(before, newSections);
        if (changed) {
          if (item.newSections) item.newSections = newSections;
          item.expectedTarget = { kind: "file", contentRevision: revision(before) };
          state.draftGenerations ??= {};
          state.draftGenerations[item.id] = (state.draftGenerations[item.id] ?? 0) + 1;
          delete state.drafts[item.id];
        }
        state.sectionSnapshots ??= {};
        state.sectionSnapshots[item.targetPath] = snapshot;
        await this.host.save(record);
        return { status: "completed", recordId: record.recordId, maintenanceStage: "sections", processedSourcePaths: [], userReceipt: maintenanceReceiptForRecord(record), message: JSON.stringify({ stage: "sections", targetPath: item.targetPath, snapshot, ...(changed ? { draftDiscarded: true, next: "必须按此新snapshot提交新sectionPatches；旧region与旧draft均不可重放。" } : {}), virtualRegions: { sources: `${snapshot.revision}:sources:new`, related: `${snapshot.revision}:related:new` } }) };
      });
    }
    if (action.stage === "write") {
      const item = state.writingPlan.find(p => p.id === action.pageId);
      if (!item) throw new Error("pageId不在固定清单内。");
      if (state.committedPages[item.id]) return this.receipt(record, "这页已成功，保留原页，不重复写入。");
      if (!state.drafts[item.id]) {
        let content: string;
        if (item.expectedTarget.kind === "missing") {
          if (state.p2?.titlePolicy === MAINTENANCE_SHORT_TITLE_POLICY) assertMaintenanceShortTarget(item.targetPath);
          if (typeof action.content !== "string" || !action.content.trim() || action.sectionPatches) throw new Error("新页提供content，不使用小节patch。");
          content = action.content;
        } else {
          if (action.content !== undefined || !action.sectionPatches?.length) throw new Error("已有页只允许sectionPatches，不允许整页content。");
          const snapshot = state.sectionSnapshots?.[item.targetPath];
          const before = await this.host.read(item.targetPath);
          if (!snapshot || before === null) throw new Error("先sections获取真实区域ID。");
          const virtual = action.sectionPatches.filter(p => p.regionId === `${snapshot.revision}:related:new` || p.regionId === `${snapshot.revision}:sources:new`);
          const patches = action.sectionPatches.filter(p => !virtual.includes(p));
          content = applyMaintenanceSectionPatches(before, snapshot, patches);
          for (const patch of virtual) {
            const kind = patch.regionId.endsWith(":related:new") ? "related" : "sources";
            if (snapshot.regions.some(r => r.kind === kind) || patch.operation !== "append" || /^\s*(?:#{1,6}\s|`{3}|~{3})/mu.test(patch.content)) throw new Error("受管虚拟区域只能追加不存在的来源/相关条目，不能覆盖。");
            content = appendMaintenanceManagedBlock(content, `## ${kind === "related" ? "相关条目" : "来源"}\n${patch.content}\n`, content.includes("\r\n") ? "\r\n" : "\n");
          }
        }
        const baseline = item.expectedTarget.kind === "file" ? (await this.host.read(item.targetPath)) ?? undefined : undefined;
        const own = this.units(record).filter(unit => item.knowledge?.unitIds.includes(unit.id)).map(unit => ({ ...unit, type: item.knowledge!.type ?? unit.type, domain: item.knowledge!.domain ?? unit.domain }));
        if (state.p2) content = baseline === undefined ? prepareMaintenanceNewPage(content, own, item.targetPath) : appendMaintenanceAliases(content, own.flatMap(unit => [...unit.aliases, ...([maintenancePageTitle(baseline,item.targetPath), item.targetPath.split("/").at(-1)!.replace(/\.(?:md|markdown)$/iu, "")].includes(unit.title) ? [] : [unit.title])]));
        content = await this.host.preparePageContent?.(item, content, baseline) ?? content;
        if (state.p2) {
          if (baseline === undefined) validateMaintenanceNewPage(content, own, item.targetPath, state.p2.titlePolicy);
          content = applyMaintenanceRelatedEntries(content, maintenancePlanRelations(state.writingPlan).get(item.targetPath) ?? [], baseline);
        }
        assertMaintenanceWikiTags(content, baseline);
        content = await this.withSources(content, item, record, baseline);
        assertMaintenanceQuoteSectionsPreserved(baseline, content);
        const generation = state.draftGenerations?.[item.id] ?? 0;
        state.drafts[item.id] = { content, copyFragments: baseline === undefined ? [action.content!] : maintenanceChangedFragments(baseline, content), toolCallId: `${record.recordId}:${item.id}${generation ? `:r${generation}` : ""}` };
        await this.host.save(record);
      }
      await this.writePage(input, item, record);
    } else if (action.stage === "resume") {
      for (const item of state.writingPlan) if (!state.committedPages[item.id] && state.drafts[item.id]) {
        if (input.signal?.aborted) break;
        await this.writePage(input, item, record);
      }
    }
    await this.finalize(input, record);
    return this.receipt(record, state.phase === "completed" ? record.summary : "清单保留；按pendingPages继续，成功页不重写。");
  }
  private invalidateDecompositions(record: KnowledgeMaintenanceRecord, path: string): void {
    const state = record.p1!;
    const affected = new Set([path, ...state.decompositions.filter(item =>
      item.units.some(unit => typeof unit !== "string" && unit.evidence.some(evidence => evidence.sourcePath === path)))
      .map(item => item.sourcePath)]);
    if (state.submittedUnitIds) for (const item of state.decompositions) {
      if (affected.has(item.sourcePath)) for (const unit of item.units) {
        if (typeof unit !== "string") delete state.submittedUnitIds[unit.id];
      }
    }
    state.decompositions = state.decompositions.filter(item => !affected.has(item.sourcePath));
    for (const source of record.sources) {
      if (!affected.has(source.path)) continue;
      source.status = "unread";
      source.fingerprint = "";
      delete state.sourceFingerprints[source.path];
      if (state.segmentedSources) delete state.segmentedSources[source.path];
    }
    state.phase = "decompose";
    delete state.p2;
  }

  private async checkpointDecomposition(input: Readonly<PiKnowledgeMaintenanceToolInput>, record: KnowledgeMaintenanceRecord, d: MaintenanceDecomposition): Promise<void> {
    const state = record.p1!;
    const source = record.sources.find(item => item.path === d?.sourcePath && !item.skipReason);
    if (!source || typeof d.summary !== "string" || !d.summary.trim() || !isUnknownArray(d.units)
      || d.units.some(unit => !unit || typeof unit !== "object" || !isUnknownArray(unit.evidence) || !unit.evidence.some(evidence => evidence?.sourcePath === d.sourcePath))) {
      throw new Error("拆解必须使用本批未跳过的来源、摘要与带本篇原句证据的结构化知识点。");
    }
    await this.host.current?.(input, "decompose", source.path);
    const sources: MaintenanceKnowledgeSource[] = [];
    for (const path of new Set([source.path, ...d.units.flatMap(unit => (unit as MaintenanceKnowledgeUnit).evidence.map(evidence => evidence.sourcePath))])) {
      if (!record.sources.some(item => item.path === path && !item.skipReason)) throw new Error(`拆解证据必须来自本批未跳过来源：${path}`);
      const content = await this.host.read(path);
      if (content === null) throw new Error(`来源不存在：${path}；可先跳过这篇再继续。`);
      this.host.validateSource?.(path, content);
      sources.push({ path, content, contentRevision: revision(content) });
    }
    const primary = sources[0], primaryFingerprints = this.host.sourceFingerprints(primary.path, primary.content);
    const segment = d.segment;
    const previousSegmented = state.segmentedSources?.[source.path];
    if (previousSegmented && previousSegmented.sourceRevision !== primary.contentRevision) {
      if (!segment || segment.start !== 0) throw new Error(`来源已变化，请从 offset=0 读取并重新拆解：${source.path}`);
      this.invalidateDecompositions(record, source.path);
    } else if (state.sourceFingerprints[source.path] && !matchesRawDigest(state.sourceFingerprints[source.path], ...primaryFingerprints)) {
      if (!segment || segment.start !== 0 || state.decompositions.some(item => item.sourcePath === source.path)) {
        throw new Error(`来源已变化，原检查点保留：${source.path}`);
      }
      this.invalidateDecompositions(record, source.path);
    }
    const previous = state.segmentedSources?.[source.path];
    if (previous && !segment) throw new Error("此来源已按段拆解，请继续使用 segment 提交。");
    if (segment && (segment.sourceRevision !== primary.contentRevision
      || !Number.isSafeInteger(segment.start) || !Number.isSafeInteger(segment.end)
      || segment.start < 0 || segment.end < segment.start || segment.end > primary.content.length)) throw new Error("segment 范围或版本无效，请使用本次读取返回的 segment。");
    const allowed = new Map<string, NonNullable<Readonly<PiKnowledgeMaintenanceToolInput>["sourceReadCoverage"]>[string]["ranges"]>();
    for (const item of sources) {
      const observed = input.sourceReadCoverage?.[item.path];
      const fingerprints = item === primary ? primaryFingerprints : this.host.sourceFingerprints(item.path, item.content);
      if (state.sourceFingerprints[item.path] && !matchesRawDigest(state.sourceFingerprints[item.path], ...fingerprints)) throw new Error(`来源已变化：${item.path}`);
      const ranges = observed?.sourceRevision === item.contentRevision && observed.totalLength === item.content.length ? observed.ranges : [];
      if (item.path === source.path && segment) {
        if (!hasMaintenanceRange(ranges, segment)) throw new Error(`请先读取当前版本的这段原文：${source.path}`);
        if (segment.end === segment.start && primary.content.length
          && !(d.complete === true && !d.units.length && segment.end === primary.content.length
            && hasMaintenanceRange(previous?.ranges ?? [], { start: 0, end: primary.content.length }))) {
          throw new Error("请提交实际读过的非空原文段。");
        }
        allowed.set(item.path, [segment]);
      } else if (!matchesRawDigest(input.sourceBodyFingerprints?.[item.path], ...fingerprints) && !hasMaintenanceRange(ranges, { start: 0, end: item.content.length })) {
        if (!segment || !ranges.length) throw new Error(`请先完整note_read当前来源再拆解：${item.path}`);
        allowed.set(item.path, ranges);
      }
    }

    const existing = state.decompositions.find(item => item.sourcePath === source.path);
    const usedIds = new Set(this.units(record).map(unit => unit.id));
    const units = groundMaintenanceKnowledgeUnits(d.units as MaintenanceKnowledgeUnit[], sources, (path, range) => {
      const ranges = allowed.get(path);
      return !ranges || hasMaintenanceRange(ranges, range);
    }, true);
    const savedUnits = [...existing?.units ?? []];
    for (const unit of units) {
      const replayed = savedUnits.some(old => typeof old !== "string"
        && (old.id === unit.id || (state.submittedUnitIds && Object.hasOwn(state.submittedUnitIds, old.id)
          && state.submittedUnitIds[old.id] === unit.id))
        && this.host.sameUnit(old, { ...unit, id: old.id }));
      if (replayed) continue;
      assertMaintenanceShortTitle(unit.title, `unit.id=${JSON.stringify(unit.id)}, sourcePath=${JSON.stringify(d.sourcePath)}`);
      let id = unit.id;
      if (usedIds.has(id)) {
        for (let suffix = 2; usedIds.has(id); suffix++) id = `${unit.id}-${suffix}`;
        state.submittedUnitIds = { ...state.submittedUnitIds, [id]: unit.id };
      }
      usedIds.add(id);
      savedUnits.push({ ...unit, id });
    }
    if (existing && !previous) {
      if (segment) throw new Error(`这篇已按全文拆解；后续请沿用全文拆解格式：${source.path}`);
      if (savedUnits.length === existing.units.length) return;
    }
    const ranges = segment ? addMaintenanceRange(previous?.ranges ?? [], segment) : [];
    const complete = !segment || d.complete === true || previous?.complete === true;
    if (segment && complete && !hasMaintenanceRange(ranges, { start: 0, end: primary.content.length })) {
      throw new Error(`这篇还有原文未读并提交拆解，请继续分段；最后一段才传complete=true：${source.path}`);
    }
    if (segment) {
      state.segmentedSources ??= {};
      state.segmentedSources[source.path] = { sourceRevision: primary.contentRevision, totalLength: primary.content.length, ranges, complete };
    }
    state.decompositions = [...state.decompositions.filter(item => item.sourcePath !== source.path),
      { sourcePath: source.path, summary: previous?.complete ? existing!.summary : d.summary,
        units: savedUnits }];
    // Canonical fingerprints still protect writes; partial reads are tracked separately.
    for (const item of sources) state.sourceFingerprints[item.path] = this.host.sourceFingerprints(item.path, item.content)[0];
    source.fingerprint = primaryFingerprints[0];
    source.status = "failed";
    await this.host.save(record);
  }

  private async advanceDecomposition(input: Readonly<PiKnowledgeMaintenanceToolInput>, record: KnowledgeMaintenanceRecord): Promise<PiKnowledgeMaintenanceToolResult> {
    const state = record.p1!;
    const active = record.sources.filter(source => !source.skipReason);
    if (!active.length) {
      await this.finalize(input, record);
      return this.receipt(record, "本批全部跳过，没有写入。");
    }
    if (this.allSourcesDecomposed(record)) {
      let collection: MaintenanceCandidateCollection;
      let templateNotice: string | undefined;
      const cancelled = (): PiKnowledgeMaintenanceToolResult => ({ status: "cancelled", recordId: record.recordId,
        maintenanceStage: "decompose", message: "候选查重已停止，拆解已保存。继续时将从候选查重开始。",
        processedSourcePaths: [], userReceipt: { ...maintenanceReceiptForRecord(record), text: "候选查重已停止，拆解已保存。" } });
      try {
        if (input.signal?.aborted) return cancelled();
        await this.assertSources(record);
        collection = await this.host.candidates(this.units(record), input.signal);
        if (input.signal?.aborted) return cancelled();
        if (collection.status === "metadata_timeout") return this.receipt(record,
          "Wiki 标题与别名查重未完成，拆解已保存。结束本轮，继续时用 stage=resume 补查；本轮暂不提交 plan。", "units");
        templateNotice = await this.host.templateNotice?.();
      } catch (error) {
        if (input.signal?.aborted) return cancelled();
        throw error;
      }
      if (input.signal?.aborted) return cancelled();
      state.p2 = { version: 2, candidates: collection.candidates, finalization: [], committedFinalization: {}, templateNotice };
      state.phase = "plan";
      await this.host.save(record);
      return this.receipt(record, "参与整理的来源已拆完，Wiki候选已保存；先读候选，再stage=plan。");
    }
    return this.receipt(record, "检查点已保存，按sourceProgress继续尚未拆完的来源。",
      state.submittedUnitIds && Object.keys(state.submittedUnitIds).length ? "units" : undefined);
  }

  private allSourcesDecomposed(record: KnowledgeMaintenanceRecord): boolean {
    const state = record.p1!;
    return record.sources.every(source => source.skipReason || state.decompositions.some(d => d.sourcePath === source.path)
      && state.segmentedSources?.[source.path]?.complete !== false);
  }

  private units(record: KnowledgeMaintenanceRecord): MaintenanceKnowledgeUnit[] {
    return record.p1!.decompositions.flatMap(d => d.units).filter((unit): unit is MaintenanceKnowledgeUnit => typeof unit !== "string");
  }
  private async sourceLinks(record: KnowledgeMaintenanceRecord, paths: readonly string[], eol = "\n"): Promise<string> {
    const links: string[] = [];
    for (const p of paths) {
      const raw = await this.host.read(p);
      if (raw === null) throw new Error(`来源已变化：${p}`);
      const fingerprints = this.host.sourceFingerprints(p, raw);
      if (!matchesRawDigest(record.p1!.sourceFingerprints[p], ...fingerprints)) throw new Error(`来源已变化：${p}`);
      const heading = createMaintenanceSectionSnapshot(raw).regions.map(region => raw.slice(region.start, region.contentStart)).find(heading => /^ {0,3}#\s+/u.test(heading));
      const title = heading?.replace(/^ {0,3}#\s+/u, "").trim().replace(/[ \t]+#+[ \t]*$/u, "") || p.split("/").at(-1)!.replace(/\.(?:md|markdown)$/iu, "");
      const label = title.replace(/[[\]|\r\n]/gu, " ");
      links.push(`[[${p}|${label}]]${eol}<!-- echoink-source: ${JSON.stringify({ path: p, revision: `sha256:${rawDigestSha256(fingerprints[0])}` })} -->`);
    }
    return links.join(eol);
  }
  private async planFinalization(input: Readonly<PiKnowledgeMaintenanceToolInput>, record: KnowledgeMaintenanceRecord, plan: readonly MaintenanceWritingItem[]): Promise<void> {
    const state = record.p1!, p2 = state.p2!, units = this.units(record);
    p2.treeJobs = [];
    const finalization: typeof p2.finalization[number][] = [];
    const relations = maintenancePlanRelations(plan);
    for (const item of plan) for (const relation of item.knowledge?.related ?? []) if (!plan.some(page => page.targetPath === relation.targetPath) && await this.host.read(relation.targetPath) === null) throw new Error(`相关目标不存在，也未安排新建：${relation.targetPath}`);
    for (const [targetPath, related] of relations) {
      if (plan.some(item => item.targetPath === targetPath)) continue;
      const before = await this.host.read(targetPath);
      if (before === null || input.observedTargetRevisions?.[targetPath] !== revision(before)) throw new Error(`相关旧页也须先note_read当前版本，才能补互链：${targetPath}`);
      const origins = plan.filter(item => item.knowledge?.related?.some(relation => relation.targetPath === targetPath && typeof relation.reverseReason === "string" && relation.reverseReason.trim()));
      const sourcePaths = [...new Set(origins.flatMap(item => item.sourcePaths))];
      if (!sourcePaths.length) throw new Error("相关条目缺少本批来源依据。");
      const item: MaintenanceWritingItem = { id: `relation-${hash(targetPath).slice(0,16)}`, targetPath, sourcePaths, expectedTarget: { kind: "file", contentRevision: revision(before) } };
      const content = await this.withSources(applyMaintenanceRelatedEntries(before, related, before), item, record, before);
      assertMaintenanceQuoteSectionsPreserved(before, content);
      finalization.push({ ...item, kind: "relationship", content });
    }
    const entries = await Promise.all(plan.map(async item => {
      const unit = units.find(unit => item.knowledge!.unitIds.includes(unit.id))!;
      const before = item.expectedTarget.kind === "file" ? await this.host.read(item.targetPath) ?? "" : "";
      const visible = maintenanceVisibleClassification(before);
      if (visible.issues?.length) throw new Error(`${item.targetPath}：${visible.issues.join("；")}`);
      return { path: item.targetPath, title: maintenancePageTitle(before, item.targetPath), type: visible.type ?? item.knowledge!.type ?? unit.type, domain: visible.domain ?? item.knowledge!.domain ?? unit.domain };
    }));
    for (const draft of await this.host.planMaps(entries)) {
      const targetPath = await this.host.targetPath(draft.targetPath);
      if (plan.some(item => item.targetPath === targetPath) || finalization.some(item => item.targetPath === targetPath)) throw new Error(`地图目标与正文/相关页冲突：${targetPath}`);
      const before = await this.host.read(targetPath);
      if (draft.expectedTarget.kind === "missing" ? before !== null : before === null || revision(before) !== draft.expectedTarget.contentRevision) throw new Error(`地图已并发变化：${targetPath}`);
      const sourcePathsFor = (domains: readonly string[]) => [...new Set(plan.filter(item => domains.includes(entries.find(entry => entry.path === item.targetPath)?.domain ?? "")).flatMap(item => item.sourcePaths))];
      for (const domain of draft.treeDomains ?? []) {
        for (const item of plan) {
          if (item.expectedTarget.kind === "missing" && entries.find(entry => entry.path === item.targetPath)?.domain === domain)
            await this.host.validateTreeTargetDirectory?.(item.targetPath, domain);
        }
        const block = domainMapBlock(before ?? "", domain);
        if (!block) throw new Error("知识树区块暂时无法读取，保留原文。");
        p2.treeJobs ??= [];
        const declined = readMaintenanceFrontmatterProperty(before ?? "", "不算缺口");
        if (declined.error || declined.present && (!Array.isArray(declined.value) || declined.value.some(value => typeof value !== "string"))) throw new Error("不算缺口属性必须是文本列表，保留原值。");
        p2.treeJobs.push({ targetPath, domain, block, declined: declined.value as string[] | undefined, entries: entries.filter(entry => entry.domain === domain), sourcePaths: sourcePathsFor([domain]) });
      }
      const listDomains = (draft.domains ?? [draft.domain]).filter(domain => !draft.treeDomains?.includes(domain));
      if (!listDomains.length) continue;
      const token = "<!-- echoink-domain-map:sources -->";
      if (draft.content.split(token).length !== 2) throw new Error("地图受管来源占位无效。");
      const domainPaths = sourcePathsFor(listDomains);
      const links = await this.sourceLinks(record, domainPaths, draft.content.includes("\r\n") ? "\r\n" : "\n");
      const content = draft.content.replace(token, links);
      const item: typeof finalization[number] = { id: `map-${hash(targetPath).slice(0,16)}`, kind: "map", targetPath, expectedTarget: draft.expectedTarget, sourcePaths: domainPaths, content,
        ...(draft.blockPatches ? { blockPatches: draft.blockPatches.map(patch => ({ ...patch, after: patch.after.replace(token, links) })) } : {}) };
      for (const domain of listDomains) {
        const reminder = knowledgeSystemReminder(before ?? "", domain, targetPath, "list", draft.domainCounts?.[domain] ?? entries.filter(entry => entry.domain === domain).length);
        if (reminder) { item.reminders = [...item.reminders ?? [], reminder]; item.propertyUpdates = { ...item.propertyUpdates, ...reminderProperties(reminder) }; }
      }
      if (item.propertyUpdates) {
        item.propertyExpected = Object.fromEntries(Object.keys(item.propertyUpdates).map(key => [key, readMaintenanceFrontmatterProperty(before ?? "", key)]));
        item.content = patchKnowledgeProperties(item.content, item.propertyUpdates);
      }
      finalization.push(item);
    }
    p2.finalization = finalization;
  }
  private async writeFinalization(input: Readonly<PiKnowledgeMaintenanceToolInput>, record: KnowledgeMaintenanceRecord): Promise<void> {
    const state = record.p1!, p2 = state.p2!;
    for (const job of p2.treeJobs ?? []) {
      const id = `tree-${hash(`${job.targetPath}:${job.domain}`).slice(0,16)}`;
      if (p2.finalization.some(item => item.id === id)) continue;
      if (!this.host.placeTree) throw new Error("知识树归位模型暂不可用；成功页保留，可继续收尾。");
      await this.host.current?.(input, "finalize", job.targetPath);
      const result = await this.host.placeTree(job, input);
      let after = applyTreePlacement(job, result.plan, result.entries, result.declined);
      const eol = after.includes("\r\n") ? "\r\n" : "\n";
      after = appendTreeMapSources(after, await this.sourceLinks(record, job.sourcePaths, eol));
      const before = await this.host.read(job.targetPath);
      if (before === null) throw new Error("知识树地图不存在，保留任务。");
      const item: typeof p2.finalization[number] = { id, kind: "map", targetPath: job.targetPath, domains: [job.domain], sourcePaths: job.sourcePaths,
        expectedTarget: { kind: "file", contentRevision: revision(before) }, blockPatches: [{ domain: job.domain, before: job.block, after }], content: applyDomainMapBlockPatches(before, [{ domain: job.domain, before: job.block, after }]) };
      const reminder = knowledgeSystemReminder(before, job.domain, job.targetPath, "tree", treeMapPendingCount(after));
      if (reminder) { item.reminders = [reminder]; item.propertyUpdates = reminderProperties(reminder); item.propertyExpected = Object.fromEntries(Object.keys(item.propertyUpdates).map(key => [key, readMaintenanceFrontmatterProperty(before, key)])); item.content = patchKnowledgeProperties(item.content, item.propertyUpdates); }
      job.plan = result.plan; job.coverage = result.coverage;
      p2.finalization = [...p2.finalization, item];
      await this.host.save(record);
    }
    for (const item of p2.finalization) {
      if (p2.committedFinalization[item.id]) continue;
      if (input.signal?.aborted) return;
      await this.host.current?.(input, "finalize", item.targetPath);
      await serializeMaintenancePage(this.host.vaultRootPath, item.targetPath, async () => {
        await this.assertSources(record);
        const current = await this.host.read(item.targetPath);
        const completed = await this.host.committedPageReceipt(record, item, { content: item.content, toolCallId: `${record.recordId}:${item.id}` });
        if (completed) { p2.committedFinalization[item.id] = completed; await this.host.save(record); return; }
        if (item.blockPatches && current !== item.content) {
          let content = applyDomainMapBlockPatches(current ?? "", item.blockPatches);
          for (const [key, expected] of Object.entries(item.propertyExpected ?? {})) if (JSON.stringify(readMaintenanceFrontmatterProperty(current ?? "", key)) !== JSON.stringify(expected)) throw new Error("提醒属性已变化，保留用户原值。");
          if (item.propertyUpdates) content = patchKnowledgeProperties(content, item.propertyUpdates);
          item.content = content; item.expectedTarget = current === null ? { kind: "missing" } : { kind: "file", contentRevision: revision(current) };
          await this.host.save(record);
        }
        assertMaintenanceQuoteSectionsPreserved(current ?? undefined, item.content);
        if (current !== item.content) {
          if (item.expectedTarget.kind === "missing" ? current !== null : current === null || revision(current) !== item.expectedTarget.contentRevision) throw new Error(`受管收尾并发冲突：${item.targetPath}；保留手写内容，不覆盖。`);
          if (!await this.host.commit({ ...input, p1RecordId: record.recordId, toolCallId: `${record.recordId}:${item.id}` }, item, item.content)) throw new Error(`受管收尾待恢复：${item.targetPath}；resume只补收尾，不重写成功页。`);
        }
        if (await this.host.read(item.targetPath) !== item.content) throw new Error(`受管收尾回读失败：${item.targetPath}`);
        p2.committedFinalization[item.id] = { path: item.targetPath, contentRevision: revision(item.content) };
        await this.host.save(record);
        await this.host.refresh?.();
      });
    }
  }
  private async assertSources(record: KnowledgeMaintenanceRecord): Promise<{ path: string; content: string }[]> {
    const sources: { path: string; content: string }[] = [];
    for (const source of record.sources) {
      if (source.skipReason) continue;
      const text = await this.host.read(source.path);
      const segmented = record.p1!.segmentedSources?.[source.path];
      this.host.validateSource?.(source.path, text);
      if (text === null || !matchesRawDigest(record.p1!.sourceFingerprints[source.path], ...this.host.sourceFingerprints(source.path, text))
        || segmented && (record.p1!.phase === "decompose" || record.p1!.phase === "plan") && revision(text) !== segmented.sourceRevision) throw new Error(`来源已变化，停止剩余写入：${source.path}`);
      sources.push({ path: source.path, content: text });
    }
    return sources;
  }
  private async withSources(content: string, item: MaintenanceWritingItem, record: KnowledgeMaintenanceRecord, baseline?: string): Promise<string> {
    const snapshot = createMaintenanceSectionSnapshot(content), region = snapshot.regions.find(r => r.kind === "sources");
    const eol = content.includes("\r\n") ? "\r\n" : "\n";
    const currentMarkers = this.host.sourceMarkers(content);
    const retained = [...this.host.sourceMarkers(baseline ?? "")].filter(([source]) => !item.sourcePaths.includes(source) && !currentMarkers.has(source));
    const preserved = retained.map(([source, revision]) => { const label = (baseline ?? "").split(`[[${source}|`)[1]?.split("]]", 1)[0] || source.split("/").at(-1)!.replace(/\.md$/iu, ""); return `[[${source}|${label}]]${eol}<!-- echoink-source: ${JSON.stringify({ path: source, revision })} -->`; }).join(eol);
    const links = (preserved ? preserved + eol : "") + await this.sourceLinks(record, item.sourcePaths, eol);
    if (!region) return appendMaintenanceManagedBlock(content, `## 来源${eol}${eol}${links}${eol}`, eol);
    // This is the only program-managed area; all other bytes stay verbatim.
    let sourceContent = content.slice(region.contentStart, region.end);
    sourceContent = sourceContent.replace(/^\[\[([^\r\n]+)\]\][ \t]*(?:\r\n|\n|\r)<!--\s*echoink-source\s*:\s*(\{[^\r\n]*\})\s*-->[ \t]*(?:\r\n|\n|\r|$)/gmu, (pair: string, _link: string, json: string) => { try { const marker: unknown = JSON.parse(json); return marker && typeof marker === "object" && "path" in marker && typeof marker.path === "string" && item.sourcePaths.includes(marker.path) ? "" : pair; } catch { return pair; } });
    for (const p of item.sourcePaths) sourceContent = sourceContent.replace(/<!--\s*echoink-source\s*:\s*(\{[^\r\n]*\})\s*-->/gu, (marker: string, json: string) => { try { const value: unknown = JSON.parse(json); return value && typeof value === "object" && "path" in value && value.path === p ? "" : marker; } catch { return marker; } });
    const selected = new Set(item.sourcePaths.flatMap(p => [p, p.replace(/\.(?:md|markdown)$/iu, "")]));
    sourceContent = sourceContent.replace(/\[\[([^\]|#\r\n]+)(?:\|[^\]\r\n]*)?\]\]/gu, (link, target: string) => selected.has(target) ? "" : link);
    if (sourceContent && !/^[\r\n]/u.test(sourceContent)) sourceContent = eol + sourceContent;
    return appendMaintenanceBlock(content.slice(0, region.contentStart) + sourceContent, `${links}${eol}${region.end < content.length ? eol : ""}`, eol) + content.slice(region.end);
  }
  private async writePage(input: Readonly<PiKnowledgeMaintenanceToolInput>, item: MaintenanceWritingItem, record: KnowledgeMaintenanceRecord): Promise<void> {
    const state = record.p1!, draft = state.drafts[item.id];
    if (!draft || state.committedPages[item.id]) return;
    if (item.expectedTarget.kind === "missing" && state.p2?.titlePolicy === MAINTENANCE_SHORT_TITLE_POLICY) assertMaintenanceShortTarget(item.targetPath);
    await this.host.current?.(input, "write", item.targetPath);
    await this.host.recoverBeforeRebase();
    await serializeMaintenancePage(this.host.vaultRootPath, item.targetPath, async () => {
      const sources = await this.assertSources(record);
      if (await this.checkpointCommittedPage(record, item)) return;
      const current = await this.host.read(item.targetPath);
      if (current === draft.content) throw new Phase3MaintenanceError("recovery_blocked", `目标字节命中草稿但没有对应成功WAL/readback，不能猜测成功或重复写入：${item.targetPath}`);
      if (item.expectedTarget.kind === "missing" ? current !== null : current === null || revision(current) !== item.expectedTarget.contentRevision) throw new Error(`目标并发编辑冲突：${item.targetPath}；先完整note_read，再sections获取新区域并提交新patch；保留手写，禁止重放旧draft。`);
      try {
        draft.copySummary = assertMaintenanceCopyBudget(draft.copyFragments ?? maintenanceChangedFragments(item.expectedTarget.kind === "missing" ? undefined : current ?? undefined, draft.content), sources,
          Object.keys(state.committedPages).flatMap(id => { const summary = state.drafts[id]?.copySummary; return summary ? [summary] : []; }));
        await this.host.save(record);
      } catch (error) {
        if (error instanceof MaintenanceCopyError) {
          delete state.drafts[item.id];
          (state.draftGenerations ??= {})[item.id] = (state.draftGenerations?.[item.id] ?? 0) + 1;
          await this.host.save(record);
        }
        throw error;
      }
      if (!await this.host.commit({ ...input, p1RecordId: record.recordId, toolCallId: draft.toolCallId }, item, draft.content)) throw new Error(`页写入失败：${item.targetPath}；草稿与成功页已保留，可resume。`);
      const readback = await this.host.read(item.targetPath);
      if (readback !== draft.content) throw new Error(`页回读不一致：${item.targetPath}`);
      state.committedPages[item.id] = { path: item.targetPath, contentRevision: revision(readback) };
      await this.host.save(record);
      await this.host.refresh?.();
    });
  }
  private async checkpointCommittedPage(record: KnowledgeMaintenanceRecord, item: MaintenanceWritingItem): Promise<boolean> {
    const state = record.p1!, draft = state.drafts[item.id];
    if (!draft) return false;
    const receipt = await this.host.committedPageReceipt(record, item, draft);
    if (!receipt) return false;
    state.committedPages[item.id] = receipt;
    await this.host.save(record);
    await this.host.refresh?.();
    return true;
  }
  private async finalize(input: Readonly<PiKnowledgeMaintenanceToolInput>, record: KnowledgeMaintenanceRecord): Promise<void> {
    const state = record.p1!;
    if (input.signal?.aborted) throw new DOMException("维护已取消，原清单保留。", "AbortError");
    const retryPaths = hasP1PartialSettlement(record) ? new Set(input.sourcePaths?.length ? input.sourcePaths : input.globalSourcePaths ?? record.sources.map(source => source.path)) : undefined;
    delete state.settlement;
    const pagesReady = state.writingPlan.every(page => state.committedPages[page.id]);
    if (pagesReady) { state.phase = "finalize"; await this.host.save(record); }
    if (state.p2 && pagesReady) await this.writeFinalization(input, record);
    const p2Ready = !state.p2 || (pagesReady && state.p2.finalization.every(item => state.p2!.committedFinalization[item.id]));
    for (const source of record.sources) {
      if (source.skipReason || !p2Ready || retryPaths && !retryPaths.has(source.path)) continue;
      if (state.finalizedSources.includes(source.path)) continue;
      const pages = state.writingPlan.filter(p => p.sourcePaths.includes(source.path));
      if (pages.some(p => !state.committedPages[p.id])) continue;
      const relationships = state.p2?.finalization.filter(item => item.kind === "relationship" && item.sourcePaths.includes(source.path)) ?? [];
      // A relation-only old page also acquires this Raw source. Its confirmed
      // readback is a prerequisite to the Raw's matching reverse link.
      if (relationships.some(item => !state.p2!.committedFinalization[item.id])) continue;
      const targetPaths = [...new Set([...pages.map(p => p.targetPath), ...relationships.map(item => item.targetPath)])];
      if (input.signal?.aborted) throw new DOMException("维护已取消，原清单保留。", "AbortError");
      await this.host.current?.(input, "finalize", source.path);
      await this.assertSources(record);
      const before = await this.host.read(source.path);
      if (before === null) throw new Error("原文暂不可读，反链待恢复。");
      const fingerprints = this.host.sourceFingerprints(source.path, before);
      if (!matchesRawDigest(state.sourceFingerprints[source.path], ...fingerprints)) throw new Error(`来源已变化：${source.path}`);
      if (await this.host.isReadOnlySource?.(input, source.path)) {
        if (!matchesRawDigest(source.fingerprint, ...fingerprints)) throw new Error(`来源已变化：${source.path}`);
        source.readOnly = true;
        state.finalizedSources.push(source.path);
        source.status = "processed";
        source.evidencePaths = targetPaths;
        if (state.sourceFrontmatterFailures) delete state.sourceFrontmatterFailures[source.path];
        await this.host.save(record);
        continue;
      }
      const toolCallId = `${record.recordId}:source:${hash(source.path).slice(0, 16)}`;
      if (this.host.committedSourceReceipt && await this.host.committedSourceReceipt(source.path, toolCallId)) {
        state.finalizedSources.push(source.path); source.status = "processed"; source.evidencePaths = targetPaths;
        await this.host.save(record);
        continue;
      }
      this.host.validateSource?.(source.path, before);
      const fields: MaintenanceSourceFields = { status: "已提炼", summary: state.decompositions.find(d => d.sourcePath === source.path)!.summary, targetPaths };
      let content: string;
      try { content = patchMaintenanceSourceFrontmatter(before, fields); }
      catch (error) {
        if (!(error instanceof SourceFrontmatterUnsafeError)) throw error;
        state.sourceFrontmatterFailures ??= {};
        state.sourceFrontmatterFailures[source.path] = { contentRevision: revision(before) };
        source.status = "failed";
        record.result = createKnowledgeMaintenanceResultEnvelope({ ...record.result, status: "partial", issues: [
          ...record.result.issues.filter(issue => issue.code !== SOURCE_FRONTMATTER_UNSAFE || issue.path !== source.path),
          { code: SOURCE_FRONTMATTER_UNSAFE, path: source.path, message: `${source.path}：${error.message}` }
        ] });
        await this.host.save(record);
        continue;
      }
      if (content !== before && !await this.host.commit({ ...input, p1RecordId: record.recordId, toolCallId }, { id: "source", targetPath: source.path, sourcePaths: [source.path], expectedTarget: { kind: "file", contentRevision: revision(before) } }, content, fields)) throw new Error(`知识页已保存，原文反链待恢复：${source.path}；resume只补原文。`);
      if (await this.host.read(source.path) !== content) throw new Error(`原文反链回读失败：${source.path}`);
      if (state.sourceFrontmatterFailures) delete state.sourceFrontmatterFailures[source.path];
      record.result = createKnowledgeMaintenanceResultEnvelope({ ...record.result, issues: record.result.issues.filter(issue => issue.code !== SOURCE_FRONTMATTER_UNSAFE || issue.path !== source.path) });
      state.finalizedSources.push(source.path); source.status = "processed"; source.evidencePaths = targetPaths;
      await this.host.save(record);
    }
    if (record.sources.every(s => s.skipReason || state.finalizedSources.includes(s.path))) { state.phase = "completed"; }
    else state.phase = state.writingPlan.every(p => state.committedPages[p.id]) ? "finalize" : "write";
    const formatIssues = record.result.issues.filter(issue => issue.code === SOURCE_FRONTMATTER_UNSAFE && !!issue.path && !!state.sourceFrontmatterFailures?.[issue.path]);
    const partialSettled = pagesReady && p2Ready && record.sources.every(source => source.skipReason || state.finalizedSources.includes(source.path)
      || state.sourceFrontmatterFailures?.[source.path] && formatIssues.some(issue => issue.path === source.path));
    if (state.phase !== "completed" && partialSettled) state.settlement = { version: 1, status: "partial" };
    const retainedIssues = record.result.issues.filter(issue => issue.code !== SOURCE_FRONTMATTER_UNSAFE && issue.code !== "p1_pending");
    record.result = createKnowledgeMaintenanceResultEnvelope({ ...record.result,
      status: state.phase === "completed" && !retainedIssues.length ? state.writingPlan.length ? "completed" : "noop" : "partial",
      issues: [...retainedIssues, ...formatIssues, ...(!partialSettled ? [{ code: "p1_pending", message: "维护阶段尚未完成" }] : [])],
      notes: state.writingPlan.filter(p => state.committedPages[p.id]).map(p => knowledgeMaintenanceNoteFromReadback({ operation: p.expectedTarget.kind === "missing" ? "created" : "updated", path: p.targetPath, content: state.drafts[p.id].content })) });
    record.summary = state.phase === "completed" ? retainedIssues.length ? "知识与来源已保存，仍有未完成项" : record.sources.some(source => source.readOnly) ? "知识整理已完成，只读来源的处理结果已保存在维护记录" : "知识清单与原文双链已完成" : partialSettled ? "本批部分完成，来源属性回写失败" : "清单部分完成，保留未完页与反链";
    await this.host.save(record);
    if (!isP1Open(record)) releaseMaintenancePages(record.recordId);
  }
  private receipt(record: KnowledgeMaintenanceRecord, message: string, view?: MaintenanceInspectionView, offset = 0): PiKnowledgeMaintenanceToolResult {
    const state = record.p1!;
    const inspection = maintenanceInspection(state, view ?? (state.phase === "plan" ? "candidates" : "pages"), offset);
    const managed = state.p2?.finalization.filter(item => !state.p2!.committedFinalization[item.id]) ?? [];
    const userReceipt = maintenanceReceiptForRecord(record);
    const sourceProgress = maintenanceP1SourceProgress(record);
    const summary = { sourceProgress, recordId: record.recordId, phase: state.phase, sourceCount: record.sources.length, userReceipt, unitCount: state.decompositions.reduce((count,d) => count + d.units.length,0), committedPageCount: Object.keys(state.committedPages).length, pendingPageCount: state.writingPlan.filter(page => !state.committedPages[page.id]).length, pendingFinalizationCount: record.sources.filter(source => !source.skipReason && !state.finalizedSources.includes(source.path)).length, pendingManagedFinalizationCount: managed.length, pendingManagedFinalization: managed.slice(0,3).map(item => ({ kind: item.kind, targetPath: item.targetPath })), inspection };
    const notice = state.p2?.templateNotice ? `\n${state.p2.templateNotice}` : "";
    const incomplete = inspection.view === "candidates" && state.p2?.candidates.some(item => item.bodyCoverage && item.bodyCoverage.searched < item.bodyCoverage.total);
    const coverageNotice = incomplete ? "\n部分要点的正文查重未完成，已保留核对过的候选。查看各条 bodyCoverage；未查全且没有候选时，用 uncertain 说明判断依据。" : "";
    return { status: "completed", recordId: record.recordId, maintenanceStage: state.phase, userReceipt, processedSourcePaths: record.sources.filter(s => s.status === "processed").map(s => s.path), ...(!isP1Open(record) ? { maintenanceResult: record.result, producedPaths: Object.values(state.committedPages).map(p => p.path) } : {}), message: `${hasP1PartialSettlement(record) ? "本批部分完成；部分来源属性无法安全回写，请修正属性后重试。" : !isP1Open(record) && record.result.status === "partial" ? "本批仍有未完成项，请查看具体错误。" : message}${notice}${coverageNotice}\n${JSON.stringify(summary)}${inspection.nextOffset === null ? "" : `\n还有未返回的${inspection.view}，请用stage=inspect,view=${inspection.view},offset=${inspection.nextOffset}读取下一页。`}` };
  }
}
