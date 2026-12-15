import { renderKnowledgeSystemBlock } from "./knowledge-system-map";
import { getDesktopCrypto } from "../platform/desktop-crypto";
import { applyDomainMapBlockPatches } from "./maintenance-tree-map";
import {
  validateKnowledgeDomainAnalysis,
  type KnowledgeAnalysisDocument,
  type KnowledgeDomainAnalysis,
} from "./knowledge-system-analysis";
import { maintenancePageOwners, onMaintenancePagesChanged, tryMaintenancePageWrite } from "./maintenance-page-lock";
import {
  KnowledgeMapHeld, KnowledgeSystemFailure, knowledgeSystemRecovery, legacySystemIssue,
  type KnowledgeSystemBlocker, type KnowledgeSystemIssue,
} from "./knowledge-system-recovery";
import type {
  KnowledgeSystemMovePlan,
  KnowledgeSystemMoveProgress,
  KnowledgeSystemOperation,
} from "./knowledge-system-move";

const { createHash, randomUUID } = getDesktopCrypto();
export const knowledgeSystemHash = (text: string) =>
  createHash("sha256").update(text, "utf8").digest("hex");
export interface KnowledgeSystemChoice {
  framework: number;
  afterBlock: string;
  operations: KnowledgeSystemOperation[];
  digest: string;
  move?: KnowledgeSystemMovePlan;
}
export interface KnowledgeSystemConfirmation {
  taskId: string;
  conversationId: string;
  proposalVersion: number;
  framework: number;
  operationsDigest: string;
  move?: true;
}
export interface KnowledgeSystemTask {
  id: string;
  conversationId: string;
  domain: string;
  agentId: string;
  mapPath: string;
  bindingRevision: number;
  phase:
    | "reading"
    | "awaiting-confirmation"
    | "writing"
    | "moving"
    | "linking"
    | "waiting-maintain"
    | "interrupted"
    | "completed"
    | "deferred";
  documents: KnowledgeAnalysisDocument[];
  block: string | null;
  declined: string[];
  coverage: Record<string, { revision: string; characters: number; through: number }>;
  proposalVersion: number;
  proposal?: {
    version: number;
    analysis: KnowledgeDomainAnalysis;
    choices: KnowledgeSystemChoice[];
  };
  approved?: KnowledgeSystemConfirmation;
  write?: { path: string; before: string | null; after: string; operationId: string };
  selected?: number;
  moveProgress?: KnowledgeSystemMoveProgress;
  moveBlocker?: { conversationId?: string; title: string };
  blockers?: KnowledgeSystemBlocker[];
  issue?: KnowledgeSystemIssue;
  lastFailure?: KnowledgeSystemIssue;
  error?: string;
  receipt?: string;
  createdAt: number;
  updatedAt: number;
}
export interface KnowledgeSystemTaskHost {
  vaultRoot: string;
  load(): Promise<KnowledgeSystemTask[]>;
  save(tasks: readonly KnowledgeSystemTask[]): Promise<void>;
  discover(
    domain: string,
  ): Promise<
    Pick<KnowledgeSystemTask, "documents" | "mapPath" | "block" | "bindingRevision" | "declined">
  >;
  createConversation(domain: string, agentId: string): Promise<string>;
  assertAccess(task: KnowledgeSystemTask, write: boolean): Promise<void>;
  read(path: string): Promise<string | null>;
  blocker?(recordId: string, readOnly?: boolean): Promise<KnowledgeSystemBlocker>;
  write(task: KnowledgeSystemTask, signal: AbortSignal): Promise<void>;
  planMove?(
    task: KnowledgeSystemTask,
    framework: import("./knowledge-system-analysis").KnowledgeFramework,
  ): Promise<KnowledgeSystemMovePlan | undefined>;
  checkMove?(
    task: KnowledgeSystemTask,
    plan: KnowledgeSystemMovePlan,
  ): Promise<{ conversationId?: string; title: string } | null>;
  move?(
    task: KnowledgeSystemTask,
    signal: AbortSignal,
    checkpoint: (phase: "moving" | "linking") => Promise<void>,
  ): Promise<void>;
  changed(task: KnowledgeSystemTask): Promise<void> | void;
}

/** Proposal/checkpoint state only. The only note writer is confirm(), after an exact UI binding. */
export class KnowledgeSystemTaskService {
  readonly ready: Promise<void>;
  private tasks: KnowledgeSystemTask[] = [];
  private saveFlight = Promise.resolve();
  private readonly starts = new Map<
    string,
    Promise<{ task: KnowledgeSystemTask; created: boolean }>
  >();
  private readonly writers = new Map<
    string,
    { controller: AbortController; flight: Promise<void> }
  >();
  private unsubscribe?: () => void;
  constructor(private readonly host: KnowledgeSystemTaskHost) {
    this.ready = host.load().then(async (tasks) => {
      this.tasks = tasks;
      this.unsubscribe = onMaintenancePagesChanged(() => this.refreshBlockers(true));
      for (const task of tasks) {
        if (task.phase === "interrupted") task.issue ??= legacySystemIssue(task.error);
        task.lastFailure ??= task.issue;
        if (task.phase === "waiting-maintain" || (task.approved && ["interrupted", "writing"].includes(task.phase)
          && !task.issue && this.owners(task).length)) {
          task.phase = "interrupted";
          await this.updateBlockers(task);
        } else if (["reading", "writing", "moving", "linking"].includes(task.phase)) {
          task.phase = "interrupted";
          task.error = "梳理已暂停，已保留当前进度。";
          await host.changed(task);
        } else if (task.phase === "awaiting-confirmation" || task.phase === "interrupted") await host.changed(task);
      }
    });
  }

  recoveryFor(id: string, en = false) {
    const task = this.forConversation(id);
    return task && knowledgeSystemRecovery(task, en);
  }

  private owners(task: KnowledgeSystemTask) {
    return maintenancePageOwners(this.host.vaultRoot, task.mapPath);
  }

  private async describeOwners(ids: string[]): Promise<KnowledgeSystemBlocker[]> {
    return Promise.all(ids.map(async recordId =>
      await this.host.blocker?.(recordId).catch(() => undefined) ?? { recordId }));
  }

  /** Release changes the available action, never starts a write. */
  refreshBlockers(ownershipChanged = false): void {
    for (const task of this.tasks) {
      if (task.phase !== "waiting-maintain" && !(ownershipChanged && task.phase === "interrupted" && task.approved && !task.issue)) continue;
      if (ownershipChanged && this.owners(task).join("\0") === (task.blockers ?? []).map(b => b.recordId).join("\0")) continue;
      void this.updateBlockers(task).catch(() => console.warn("Could not refresh knowledge maintenance status"));
    }
  }

  private async updateBlockers(task: KnowledgeSystemTask): Promise<void> {
    const ids = this.owners(task);
    const blockers = ids.length ? await this.describeOwners(ids) : [];
    if (!this.unsubscribe || !["waiting-maintain", "interrupted"].includes(task.phase) || !this.tasks.includes(task)) return;
    if (ids.join("\0") !== this.owners(task).join("\0")) return this.updateBlockers(task);
    if (blockers.length) {
      if (task.phase === "waiting-maintain" && JSON.stringify(task.blockers) === JSON.stringify(blockers)) return;
      task.phase = "waiting-maintain";
      task.blockers = blockers;
    } else {
      task.phase = "interrupted";
      delete task.blockers;
    }
    await this.persist(task);
  }

  async diagnostic(id: string) {
    const task = this.forConversation(id);
    if (!task) return;
    const ids = this.owners(task);
    const snapshot = {
      kind: "knowledge-system", phase: task.phase, approved: !!task.approved, move: !!task.approved?.move,
      error: task.lastFailure ?? legacySystemIssue(task.error) ?? null, maintenanceHeld: ids.length > 0,
    };
    const blockers = await Promise.all(ids.map(async recordId => {
      const record = await this.host.blocker?.(recordId, true).catch(() => undefined);
      return { recordId, conversationId: record?.conversationId, phase: record?.phase };
    }));
    return { ...snapshot, blockers };
  }

  list(): readonly KnowledgeSystemTask[] {
    return this.tasks;
  }
  ownsConversation(id: string): boolean {
    return this.forConversation(id) !== undefined;
  }
  hasUnfinishedMove(id: string): boolean {
    const task = this.forConversation(id);
    return !!task?.moveProgress && !["completed", "deferred"].includes(task.phase);
  }
  async prepareStatusChange(id: string, status: "active" | "archived" | "deleted"): Promise<void> {
    await this.ready;
    if (status === "active" || !this.ownsConversation(id)) return;
    await this.stop(id);
    if (status === "deleted" && this.hasUnfinishedMove(id))
      throw new Error("搬家尚未完成，请先继续或归档，进度会保留。");
  }
  async detach(id: string): Promise<void> {
    await this.ready;
    if (this.hasUnfinishedMove(id)) return;
    this.tasks = this.tasks.filter((task) => task.conversationId !== id);
    const save = this.saveFlight
      .catch(() => undefined)
      .then(() => this.host.save(structuredClone(this.tasks)));
    this.saveFlight = save;
    await save;
  }
  forConversation(id: string): KnowledgeSystemTask | undefined {
    return this.tasks.find((task) => task.conversationId === id);
  }
  get(id: string): KnowledgeSystemTask {
    const task = this.tasks.find((task) => task.id === id);
    if (!task) throw new Error("梳理任务不存在。");
    return task;
  }
  start(domain: string, agentId: string): Promise<{ task: KnowledgeSystemTask; created: boolean }> {
    const existing = this.starts.get(domain);
    if (existing) return existing;
    const flight = this.create(domain, agentId).finally(() => this.starts.delete(domain));
    this.starts.set(domain, flight);
    return flight;
  }
  private async create(domain: string, agentId: string) {
    await this.ready;
    const previous = this.tasks.find(
      (task) => task.domain === domain && !["completed", "deferred"].includes(task.phase),
    );
    if (previous) return { task: previous, created: false };
    const snapshot = await this.host.discover(domain);
    if (!snapshot.documents.length) throw new Error("这个领域还没有可梳理的知识。");
    const conversationId = await this.host.createConversation(domain, agentId),
      now = Date.now();
    const task: KnowledgeSystemTask = {
      id: `knowledge-system-${randomUUID()}`,
      conversationId,
      domain,
      agentId,
      ...snapshot,
      phase: "reading",
      coverage: {},
      proposalVersion: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.tasks.push(task);
    await this.persist(task);
    return { task, created: true };
  }
  async beginTurn(conversationId: string): Promise<void> {
    await this.ready;
    const task = this.forConversation(conversationId);
    if (!task) return;
    if (this.writers.has(task.id)) throw new Error("地图正在写入，请等待写入结束。");
    if (["completed", "deferred"].includes(task.phase))
      throw new Error("本次梳理已结束，请重新触发梳理。");
    if (task.approved?.move && (task.moveProgress?.moved.length || task.moveProgress?.currentMove))
      throw new Error("搬家尚未完成，请先继续，把剩余引用补好后再调整方案。");
    task.proposalVersion++;
    delete task.proposal;
    delete task.approved;
    delete task.write;
    delete task.moveProgress;
    delete task.moveBlocker;
    delete task.blockers;
    delete task.issue;
    const latest = await this.host.discover(task.domain);
    task.coverage = Object.fromEntries(
      Object.entries(task.coverage).filter(([path, coverage]) =>
        latest.documents.some((doc) => doc.path === path && doc.revision === coverage.revision),
      ),
    );
    Object.assign(task, latest);
    // A new user turn revokes every old confirmation before any provider request.
    task.phase = "reading";
    delete task.error;
    await this.persist(task);
  }
  async readNext(conversationId: string, path?: string, offset?: number) {
    await this.ready;
    const task = this.owned(conversationId);
    if (task.phase !== "reading") throw new Error("请在当前梳理轮次读取或提交提案。");
    await this.host.assertAccess(task, false);
    const doc = path
      ? task.documents.find((doc) => doc.path === path)
      : task.documents.find((doc) => (task.coverage[doc.path]?.through ?? 0) < doc.content.length);
    if (path && !doc) throw new Error("只能读取本领域冻结的条目。");
    if (!doc) return { complete: true, read: this.readCount(task), total: task.documents.length };
    const start = offset ?? task.coverage[doc.path]?.through ?? 0;
    if (
      !Number.isSafeInteger(start) ||
      start < 0 ||
      start > (task.coverage[doc.path]?.through ?? 0)
    )
      throw new Error("请从已经读到的位置继续，不能跳过正文。");
    const end = Math.min(start + 12000, doc.content.length),
      previous = task.coverage[doc.path]?.through ?? 0;
    task.coverage[doc.path] = {
      revision: doc.revision,
      characters: doc.content.length,
      through: Math.max(previous, end),
    };
    await this.persist(task);
    return {
      path: doc.path,
      revision: doc.revision,
      content: doc.content.slice(start, end),
      start,
      end,
      totalCharacters: doc.content.length,
      cached: start < previous,
      read: this.readCount(task),
      total: task.documents.length,
      complete: this.readCount(task) === task.documents.length,
    };
  }
  readCount(task: KnowledgeSystemTask): number {
    return task.documents.filter((doc) => task.coverage[doc.path]?.through === doc.content.length)
      .length;
  }
  async propose(conversationId: string, value: unknown): Promise<{ message: string }> {
    await this.ready;
    const task = this.owned(conversationId);
    if (task.phase !== "reading") throw new Error("请在当前梳理轮次读取或提交提案。");
    await this.host.assertAccess(task, false);
    if (this.readCount(task) !== task.documents.length)
      throw new Error("请先逐页读完本领域全部正文，再提交提案。");
    const analysis = value as KnowledgeDomainAnalysis;
    validateKnowledgeDomainAnalysis(analysis, task.documents, task.domain);
    for (const framework of analysis.frameworks)
      if (framework.gaps.some((gap) => task.declined.includes(gap.title)))
        throw new Error("用户已标记不算缺口，请按当前框架重新判断。");
    const choices = await Promise.all(
      analysis.frameworks.map(async (framework, index) => {
        const afterBlock = renderKnowledgeSystemBlock(task, framework);
        const operations: KnowledgeSystemChoice["operations"] = [
          {
            kind: "domain-map",
            path: task.mapPath,
            domain: task.domain,
            before: task.block === null ? null : knowledgeSystemHash(task.block),
            after: knowledgeSystemHash(afterBlock),
          },
        ];
        return {
          framework: index,
          afterBlock,
          operations,
          digest: knowledgeSystemHash(JSON.stringify(operations)),
          move: await this.host.planMove?.(task, framework),
        };
      }),
    );
    task.proposalVersion++;
    task.proposal = { version: task.proposalVersion, analysis: structuredClone(analysis), choices };
    delete task.approved;
    delete task.write;
    task.phase = "awaiting-confirmation";
    delete task.error;
    await this.persist(task);
    return {
      message:
        "两个方案已准备好，请在确认卡中选择。等用户操作，不要重复方案或提到程序字段、编号和版本。",
    };
  }
  confirmation(
    task: KnowledgeSystemTask,
    framework: number,
    move = false,
  ): KnowledgeSystemConfirmation {
    const choice = task.proposal?.choices[framework];
    if (!choice) throw new Error("请先选择当前方案。");
    return {
      taskId: task.id,
      conversationId: task.conversationId,
      proposalVersion: task.proposal!.version,
      framework,
      operationsDigest: move && choice.move ? choice.move.digest : choice.digest,
      ...(move && choice.move ? { move: true as const } : {}),
    };
  }
  private validateConfirmation(binding: KnowledgeSystemConfirmation): KnowledgeSystemTask {
    const task = this.get(binding.taskId);
    if (!task.proposal || task.proposalVersion !== binding.proposalVersion)
      throw new KnowledgeSystemFailure("invalid_confirmation", "这份提案已失效，请查看最新方案后确认。");
    const current = this.confirmation(task, binding.framework, binding.move === true);
    if (JSON.stringify(binding) !== JSON.stringify(current))
      throw new KnowledgeSystemFailure("invalid_confirmation", "这份提案已失效，请查看最新方案后确认。");
    return task;
  }
  async confirm(binding: KnowledgeSystemConfirmation): Promise<void> {
    await this.ready;
    const bound = this.get(binding.taskId);
    if (bound.phase === "awaiting-confirmation" && bound.conversationId === binding.conversationId &&
      bound.proposal?.version !== bound.proposalVersion) {
      await this.interrupt(bound, new KnowledgeSystemFailure("invalid_confirmation", "原方案已失效。"));
      return;
    }
    const task = this.validateConfirmation(binding);
    if (task.phase !== "awaiting-confirmation")
      throw new Error("当前提案不能确认，请继续任务后再确认。");
    try {
      await this.host.assertAccess(task, true);
      if (binding.move && !this.owners(task).length) {
        const blocker = await this.host.checkMove?.(task, task.proposal!.choices[binding.framework].move!);
        this.validateConfirmation(binding);
        if (blocker && task.phase === "awaiting-confirmation" && !this.owners(task).length) {
          task.moveBlocker = blocker;
          task.error = `知识维护「${blocker.title}」尚未完成。请先完成该任务。`;
          await this.persist(task);
          return;
        }
      }
    } catch (error) {
      if (this.forConversation(binding.conversationId)?.proposalVersion === binding.proposalVersion) {
        const reason = error instanceof KnowledgeSystemFailure ? error.reason : legacySystemIssue(error instanceof Error ? error.message : "");
        if (reason && reason !== "permission" && reason !== "write_failed") {
          await this.interrupt(task, error);
          return;
        }
        task.lastFailure = reason ?? "write_failed";
        await this.persist(task);
      }
      throw error;
    }
    this.validateConfirmation(binding);
    if (task.phase !== "awaiting-confirmation") return;
    delete task.moveBlocker;
    delete task.error;
    task.approved = structuredClone(binding);
    task.selected = binding.framework;
    return this.runWriter(task);
  }
  async stop(conversationId: string): Promise<void> {
    const task = this.forConversation(conversationId);
    if (!task || ["completed", "deferred"].includes(task.phase)) return;
    const writer = this.writers.get(task.id);
    if (!writer && ["waiting-maintain", "interrupted"].includes(task.phase)) return;
    writer?.controller.abort();
    await writer?.flight;
    if (!["completed", "waiting-maintain", "interrupted"].includes(task.phase)) {
      task.phase = "interrupted";
      task.error = "已停下，已读全文和提案已保留。";
      await this.persist(task);
    }
  }
  async resume(conversationId: string, signal?: AbortSignal): Promise<"model" | "restored"> {
    await this.ready;
    const current = this.forConversation(conversationId);
    if (current?.phase === "waiting-maintain") {
      await this.updateBlockers(current);
      if (this.owners(current).length) return "restored";
    }
    const task = this.owned(conversationId);
    if ((knowledgeSystemRecovery(task)?.kind ?? "resume") !== "resume" || signal?.aborted) return "restored";
    if (task.approved) {
      await this.runWriter(task, signal);
      return "restored";
    }
    if (task.proposal) {
      delete task.error;
      delete task.issue;
      task.phase = "awaiting-confirmation";
      await this.persist(task);
      return "restored";
    }
    return "model";
  }
  async defer(conversationId: string): Promise<void> {
    const task = this.owned(conversationId);
    if (this.writers.has(task.id)) throw new Error("请先停止写入。");
    task.phase = "deferred";
    delete task.approved;
    await this.persist(task);
  }
  async settle(conversationId: string, outcome: string): Promise<void> {
    const task = this.forConversation(conversationId);
    if (!task) return;
    if (task.phase === "reading") {
      task.phase = "interrupted";
      task.error =
        outcome === "completed"
          ? "本轮尚未提交完整提案，可以继续。"
          : "已停下，继续时复用已读全文。";
    }
    await this.persist(task);
  }
  async dispose(): Promise<void> {
    await this.ready.catch(() => undefined);
    this.unsubscribe?.();
    for (const writer of this.writers.values()) writer.controller.abort();
    await Promise.allSettled([...this.writers.values()].map((writer) => writer.flight));
    this.unsubscribe = undefined;
    await this.saveFlight;
  }
  private owned(conversationId: string): KnowledgeSystemTask {
    const task = this.forConversation(conversationId);
    if (
      !task ||
      ["completed", "deferred", "writing", "waiting-maintain", "moving", "linking"].includes(
        task.phase,
      )
    )
      throw new Error("当前会话没有可用的梳理提案任务。");
    return task;
  }
  private async interrupt(task: KnowledgeSystemTask, error: unknown, aborted = false): Promise<void> {
    task.phase = "interrupted";
    task.error = error instanceof Error ? error.message : String(error);
    if (!aborted && !task.moveBlocker) {
      task.issue = error instanceof KnowledgeSystemFailure ? error.reason : legacySystemIssue(task.error) ?? "write_failed";
      task.lastFailure = task.issue;
    }
    await this.persist(task);
  }

  private async runWriter(task: KnowledgeSystemTask, signal?: AbortSignal): Promise<void> {
    if (this.writers.has(task.id)) return this.writers.get(task.id)!.flight;
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
    const flight = Promise.resolve().then(async () => {
      try {
        delete task.issue;
        delete task.error;
        delete task.moveBlocker;
        delete task.blockers;
        if (this.owners(task).length) {
          task.phase = "interrupted";
          await this.updateBlockers(task);
          return;
        }
        task.phase = "writing";
        await this.persist(task);
        await tryMaintenancePageWrite(
          this.host.vaultRoot,
          task.mapPath,
          async () => {
            const binding = task.approved!;
            if (binding.taskId !== task.id || !task.proposal?.choices[binding.framework])
              throw new KnowledgeSystemFailure("invalid_confirmation", "这份提案已失效，请查看最新方案后确认。");
            this.validateConfirmation(binding);
            await this.host.assertAccess(task, true);
            const choice = task.proposal.choices[binding.framework];
            if (binding.move) {
              const blocker = await this.host.checkMove?.(task, choice.move!);
              if (blocker) {
                task.moveBlocker = blocker;
                throw new Error(`知识维护「${blocker.title}」尚未完成。请先完成该任务。`);
              }
              if (controller.signal.aborted || this.owners(task).length) return;
              await this.host.move!(task, controller.signal, async (phase) => {
                task.phase = phase;
                await this.persist(task);
              });
            } else {
              for (const doc of task.documents) {
                if (controller.signal.aborted || this.owners(task).length) return;
                const content = await this.host.read(doc.path);
                if (content === null || knowledgeSystemHash(content) !== doc.revision)
                  throw new KnowledgeSystemFailure("entries_changed", "条目已修改，请重新梳理后确认。");
              }
            }
            if (controller.signal.aborted) throw new Error("已停下，继续时只处理剩余步骤。");
            const prepared = task.write;
            if (!prepared) {
              const before = await this.host.read(task.mapPath);
              const after = applyDomainMapBlockPatches(before ?? "", [
                {
                  domain: task.domain,
                  before: binding.move ? choice.move!.beforeMapBlock : task.block,
                  after: binding.move ? choice.move!.afterBlock : choice.afterBlock,
                },
              ]);
              task.write = {
                path: task.mapPath,
                before,
                after,
                operationId: `${task.id}:${task.proposalVersion}:${choice.framework}`,
              };
            }
            task.phase = "writing";
            await this.persist(task);
            if (controller.signal.aborted || this.owners(task).length) {
              if (!prepared) delete task.write;
              return;
            }
            await this.host.write(task, controller.signal);
            task.phase = "completed";
            const framework = task.proposal.analysis.frameworks[binding.framework];
            const moved = task.moveProgress?.moved.length ?? 0;
            task.receipt =
              `已梳理「${task.domain}」：${task.documents.length} 条知识、` +
              `${framework.branches.length} 个分支、${framework.gaps.length} 个缺口` +
              (moved ? `，搬了 ${moved} 篇。` : "。");
            delete task.error;
            await this.persist(task);
          },
          controller.signal,
        );
        if (this.get(task.id).phase !== "completed") {
          task.phase = "interrupted";
          await this.updateBlockers(task);
        }
      } catch (error) {
        if (error instanceof KnowledgeMapHeld) {
          task.phase = "interrupted";
          await this.updateBlockers(task);
        } else await this.interrupt(task, error, controller.signal.aborted);
      } finally {
        signal?.removeEventListener("abort", abort);
        this.writers.delete(task.id);
      }
    });
    this.writers.set(task.id, { controller, flight });
    return flight;
  }
  private async persist(task: KnowledgeSystemTask): Promise<void> {
    task.updatedAt = Date.now();
    const next = this.saveFlight
      .catch(() => undefined)
      .then(() => this.host.save(structuredClone(this.tasks)));
    this.saveFlight = next;
    await next;
    await this.host.changed(task);
  }
}
