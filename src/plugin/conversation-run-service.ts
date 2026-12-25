import { recordDesktopTurn } from "./life-service";
import { CONVERSATION_TASK_METADATA_KEYS } from "../agents/task-metadata";
import { parseSyncForkSource } from "../sync/conversations";
import { sessionForDataSave } from "./settings-store";
import { ComposerSubmissions, submissionFailureText } from "../types/composer-submission";
import { CAUSE, errorText, joinErrorCopy, NEXT, pickErrorCopy } from "../core/error-copy";
import type { DesktopComposerDraft } from "../ui/codex-view/composer-submission";
import { emptySelectionDraft } from "../selection-ask/draft";
import type { ConversationTaskLifecycle } from "./conversation-task-lifecycle";
import type { TaskInterruptionReason, TaskResumeContext } from "../agents/task-resume";
import type { ConversationTaskMetadataPatch } from "../agents/task-metadata";
import { GENERAL_ASSISTANT_ID } from "../agents/types";
import type CodexForObsidianPlugin from "../main";
import { Notice, Platform } from "obsidian";
import { getWorkbenchDataService } from "../home/workbench-data";
import { parseWorkbenchTaskSource } from "../home/task-launcher";
import { diagnoseProviderError } from "../core/provider-diagnostics";
import { RuntimeTurnQueue, cloneQueuedTurnItem, type QueuedTurnItem } from "../ui/turn-queue";
import type { CodexViewTurnContext, QueuedTurnOutcome, QueuedTurnSource } from "../ui/codex-view/runner-context";
import { startQueuedTurnItemSafely, startQueuedTurnItem, startChatTurn } from "../ui/codex-view/turn-runner";
import { repairQueuedXiaoechoModelSelection } from "../ui/xiaoecho-selection";
import { SessionMessageStore } from "../ui/codex-view/session-message-store";
import type { ChatMessage, StoredSession } from "../settings/settings";
import { cloneEchoInkTurnInteraction, type EchoInkTurnInteraction } from "../types/conversation-turn";
import { armPausableTurnWatchdog, clearPausableTurnWatchdog, setTurnWatchdogWaiting, CHAT_TURN_WATCHDOG_MS } from "../ui/turn-watchdog";

export interface ConversationRunState {
  running: boolean;
  activeRunId: string;
  activeRunKind: "chat" | "";
  activeRunSessionId: string;
  activeTurnId: string;
  turnStartedAt: number;
  turnWatchdog: number | null;
  queueStartInProgress: boolean;
  stopReason?: TaskInterruptionReason;
  readonly controller: AbortController;
  context?: CodexViewTurnContext;
  flight?: Promise<QueuedTurnOutcome>;
}

export interface ConversationRunSubscriber {
  turnStarting?(item: Readonly<QueuedTurnItem>): void;
  refresh(taskId: string, message?: ChatMessage, shellChanged?: boolean): void;
  clearAcceptedDraft(item: Readonly<QueuedTurnItem>): void;
  isTaskVisible(taskId: string): boolean;
}

/** Plugin-owned runtime. No run host or queued item retains a View or its DOM. */
export class ConversationRunService {
  readonly composerSubmissions = new ComposerSubmissions<QueuedTurnItem, DesktopComposerDraft>();
  readonly runs = new Map<string, ConversationRunState>();
  readonly turnQueue = new RuntimeTurnQueue();
  readonly pendingInteractions = new Map<string, Readonly<EchoInkTurnInteraction>>();
  private readonly subscribers = new Set<ConversationRunSubscriber>();
  /** Told once each turn has fully settled and been saved; used by the company dispatcher. */
  private readonly settledListeners = new Set<(id: string, outcome: QueuedTurnOutcome, turnStartedAt: number) => void>();
  private readonly resumeFlights = new Map<string, Promise<QueuedTurnOutcome>>();
  // The turn stops accepting commands before the final save and the company
  // and notification readers finish consuming the displayed messages.
  private readonly bodyReaders = new Map<string, Promise<QueuedTurnOutcome>>();
  private readonly resumeControllers = new Map<string, AbortController>();
  private readonly resumeErrors = new Map<string, string>();
  private readonly resumeContexts = new Map<string, Readonly<TaskResumeContext>>();
  private readonly blockedAgents = new Set<string>();
  private readonly pendingRefreshes = new Map<string, ChatMessage | undefined>();
  private readonly pendingShellRefreshes = new Set<string>();
  private readonly persistedShellInputs = new Map<string, string>();
  private readonly runtimeShellInputs = new Map<string, string>();
  private readonly pendingInteractionWrites = new Map<string, { key: string }>();
  private refreshTimer: number | null = null;
  private saveTimer: number | null = null;
  private disposed = false;
  private disposalFlight?: Promise<void>;

  private taskLifecycle?: ConversationTaskLifecycle;
  constructor(private readonly plugin: CodexForObsidianPlugin) {}

  /** Options of the latest turn per conversation, so dispatched work runs with the router card's model and permission. */
  readonly lastTurnOptions = new Map<string, Readonly<QueuedTurnItem["turnOptions"]>>();
  onTurnSettled(listener: (id: string, outcome: QueuedTurnOutcome, turnStartedAt: number) => void): () => void {
    this.settledListeners.add(listener); return () => { this.settledListeners.delete(listener); };
  }
  isTurnActive(id: string): boolean { const state = this.runs.get(id); return !!(state?.flight || state?.running); }
  usesConversationBody(id: string): boolean {
    return this.bodyReaders.has(id) || this.isResuming(id) || !!this.runs.get(id)?.queueStartInProgress || this.turnQueue.hasQueuedItems(id)
      || this.pendingInteractions.has(id) || this.isTurnActive(id);
  }
  setTaskLifecycle(lifecycle: ConversationTaskLifecycle): void {
    this.taskLifecycle = lifecycle;
  }
  managesConversation(id: string): boolean {
    return this.taskLifecycle?.ownsConversation(id) ?? false;
  }
  async detachTask(id: string): Promise<void> {
    await this.taskLifecycle?.ready;
    if (this.taskLifecycle?.ownsConversation(id)) {
      await this.taskLifecycle.stop(id);
      await this.taskLifecycle.detach(id);
    }
  }

  subscribe(subscriber: ConversationRunSubscriber): () => void {
    if (this.disposed) throw new Error("conversation_run_service_disposed");
    this.subscribers.add(subscriber);
    return () => {
      this.subscribers.delete(subscriber);
      if (!this.subscribers.size) this.clearRefreshes();
    };
  }
  isTaskVisible(id: string): boolean { return [...this.subscribers].some(subscriber => subscriber.isTaskVisible(id)); }
  refreshTask(id: string): void { this.notify(id, undefined, true); }
  private scheduleConversationSave(id: string): boolean {
    const session = this.plugin.settings.sessions.find(session => session.id === id);
    if (!session || session.bodyAuthority !== "pi_session_only") { this.scheduleSave(); return true; }
    const input = JSON.stringify(sessionForDataSave(session));
    if (input === this.persistedShellInputs.get(id)) return false;
    this.persistedShellInputs.set(id, input);
    this.scheduleSave();
    return true;
  }
  private notify(id: string, message?: ChatMessage, forceShell = false): void {
    if (this.disposed) return;
    this.scheduleConversationSave(id);
    const session = this.plugin.settings.sessions.find(session => session.id === id);
    const visibleMetadata = session && [session.title, session.createdAt, session.updatedAt, session.tokenUsage, session.contextLedger,
      CONVERSATION_TASK_METADATA_KEYS.filter(key => key !== "taskMetadataUpdatedAt").map(key => session[key])];
    let progress: (string | undefined)[][] | undefined;
    for (let index = (session?.messages.length ?? 0) - 1; index >= 0; index--) {
      const turn = session!.messages[index].assistantTurn;
      if (!turn) continue;
      progress = turn.processNodes.filter(node => node.status === "running" || node.status === "waiting")
        .map(node => [node.nodeId, node.status, node.title, node.summary]);
      break;
    }
    const state = this.runs.get(id);
    const input = JSON.stringify([visibleMetadata, progress, this.pendingInteractions.get(id), state?.running, state?.activeRunId, state?.queueStartInProgress, !!state?.flight, this.plugin.settings.workbenchOnboardingDismissed,
      this.turnQueue.itemsForSession(id).map(item => item.id), this.turnQueue.isSessionQueuePaused(id),
      this.turnQueue.isSessionRecoveryRequired(id), this.resumeFlights.has(id), this.resumeErrors.get(id)]);
    const shellChanged = forceShell || session?.bodyAuthority !== "pi_session_only" || input !== this.runtimeShellInputs.get(id);
    this.runtimeShellInputs.set(id, input);
    if (!this.subscribers.size) return;
    if (shellChanged) this.pendingShellRefreshes.add(id);
    // A full refresh, or updates to different messages, must retain a full render.
    const previous = this.pendingRefreshes.get(id);
    this.pendingRefreshes.set(id, !this.pendingRefreshes.has(id) || previous && message && previous.id === message.id ? message : undefined);
    if (this.refreshTimer !== null) return;
    // Pi replays its buffered events in microtasks. Yield to the host event loop
    // before rendering; a microtask flush would still starve input and timers.
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      const updates = [...this.pendingRefreshes];
      const shells = new Set(this.pendingShellRefreshes);
      this.pendingRefreshes.clear();
      this.pendingShellRefreshes.clear();
      for (const [taskId, changedMessage] of updates) {
        for (const subscriber of this.subscribers) {
          try { subscriber.refresh(taskId, changedMessage, shells.has(taskId)); } catch (error) { console.error("Conversation subscriber refresh failed", error); }
        }
      }
    }, 16);
  }
  private clearRefreshes(): void {
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
    this.pendingRefreshes.clear();
    this.pendingShellRefreshes.clear();
  }
  stateFor(id: string): ConversationRunState {
    let state = this.runs.get(id);
    if (!state) {
      state = { running: false, activeRunId: "", activeRunKind: "", activeRunSessionId: "", activeTurnId: "", turnStartedAt: 0, turnWatchdog: null, queueStartInProgress: false, controller: new AbortController() };
      this.runs.set(id, state);
    }
    return state;
  }
  clearActiveRun(id: string, state = this.stateFor(id)): void {
    state.activeRunId = ""; state.activeRunKind = ""; state.activeRunSessionId = ""; state.activeTurnId = "";
    if (!state.running && !state.queueStartInProgress && !state.flight && this.runs.get(id) === state) this.runs.delete(id);
  }
  blockAgent(id: string): void { this.blockedAgents.add(id); }
  unblockAgent(id: string): void { this.blockedAgents.delete(id); }
  isAgentBlocked(id: string): boolean { return this.blockedAgents.has(id); }

  isResuming(id: string): boolean { return this.resumeFlights.has(id); }
  getResumeError(id: string): string | undefined { return this.resumeErrors.get(id); }
  get activeResumeContexts(): ReadonlyMap<string, Readonly<TaskResumeContext>> { return this.resumeContexts; }

  /** Claim this task before any IO; every entry point shares the same acceptance. */
  resumeTask(id: string, message?: string, item?: QueuedTurnItem, source: QueuedTurnSource = "composer"): Promise<QueuedTurnOutcome> {
    const existing = this.resumeFlights.get(id);
    if (existing) return existing;
    if (this.disposed) return Promise.reject(new Error("插件已停用，请重新启用后继续。"));
    if (this.runs.get(id)?.flight || this.runs.get(id)?.running) return Promise.reject(new Error(pickErrorCopy(CAUSE.busyAnswering, this.plugin.settings.settingsLanguage)));
    const submitted = item ? cloneQueuedTurnItem(item) : undefined;
    const controller = new AbortController();
    this.resumeControllers.set(id, controller);
    this.resumeErrors.delete(id);
    const flight = Promise.resolve().then(async () => {
      await this.taskLifecycle?.ready;
      if (!(Platform.isDesktopApp && (this.session(id).agentId ?? GENERAL_ASSISTANT_ID) === GENERAL_ASSISTANT_ID) && this.taskLifecycle?.ownsConversation(id) && await this.taskLifecycle.resume(id, controller.signal) === "restored") return "completed";
      if (submitted) repairQueuedXiaoechoModelSelection(this.plugin.settings, submitted);
      const prepared = await this.plugin.prepareTaskResume(id, message, submitted, controller.signal);
      if (controller.signal.aborted) return "cancelled";
      if (this.disposed) throw new Error("插件已停用，任务未继续执行。文字和附件已保留。");
      this.resumeContexts.set(id, prepared.resumeContext!);
      let accepted!: (outcome: QueuedTurnOutcome) => void;
      let wasAccepted = false;
      const acceptance = new Promise<QueuedTurnOutcome>(resolve => { accepted = resolve; });
      const completion = this.run(prepared, source, () => {
        if (source === "queue") this.turnQueue.resumeSessionQueue(id);
        wasAccepted = true; accepted("running");
      });
      void completion.catch(error => { if (wasAccepted) console.error("Resumed task could not finalize", error); });
      const outcome = await Promise.race([acceptance, completion]);
      if (outcome === "failed" && !wasAccepted) throw new Error(this.resumeErrors.get(id) ?? "任务暂时无法继续，文字和附件已保留。请检查模型和附件后重试。");
      return outcome;
    }).catch(error => {
      if (controller.signal.aborted) return "cancelled" as const;
      this.resumeErrors.set(id, error instanceof Error ? error.message : String(error));
      throw error;
    }).finally(() => {
      if (this.resumeFlights.get(id) === flight) this.resumeFlights.delete(id);
      if (this.resumeControllers.get(id) === controller) this.resumeControllers.delete(id);
      // On acceptance run() owns the context until its durable settlement.
      if (!this.runs.get(id)?.flight) this.resumeContexts.delete(id);
      this.notify(id);
      if (!this.runs.get(id)?.flight && this.turnQueue.peekNext(id)) void this.startNextQueuedTurn(id).catch(error => console.error("Resumed queue could not continue", error));
    });
    this.resumeFlights.set(id, flight);
    this.notify(id);
    return flight;
  }

  /** UI handlers release their View as soon as the durable Pi run is accepted. */
  async start(item: QueuedTurnItem, source: QueuedTurnSource): Promise<QueuedTurnOutcome> {
    let accepted!: (outcome: QueuedTurnOutcome) => void;
    let wasAccepted = false;
    const acceptance = new Promise<QueuedTurnOutcome>(resolve => { accepted = resolve; });
    const completion = this.run(item, source, () => { wasAccepted = true; accepted("running"); });
    void completion.catch(error => {
      if (!wasAccepted) return;
      console.error("Accepted conversation could not finalize", error);
      new Notice(errorText(error, ["任务结束时记录未能完整保存。请重新打开该会话核对结果。", "The task record could not be saved completely. Reopen this conversation to check the result."], this.plugin.settings.settingsLanguage));
    });
    return await Promise.race([acceptance, completion]).catch(error => {
      console.error("Conversation could not start or finalize", error);
      const message = error instanceof Error ? error.message : String(error);
      // A captured failure is shown through submissionFailureText; a bare Notice needs the same plain words.
      if (!this.composerSubmissions.captureFailure(item.id, message)) new Notice(submissionFailureText(error, this.plugin.settings.settingsLanguage));
      return "failed" as const;
    });
  }

  async run(item: QueuedTurnItem, source: QueuedTurnSource = "composer", onAccepted?: () => void): Promise<QueuedTurnOutcome> {
    const session = this.session(item.sessionId);
    if (this.disposed || this.blockedAgents.has(session.agentId ?? "sol")) return "cancelled";
    if (this.resumeFlights.has(session.id) && !item.resumeContext) throw new Error("该任务正在核对恢复信息。请稍候。");
    if (source === "queue" && session.taskStatus === "interrupted" && !item.resumeContext) throw new Error("任务已中断，排队的消息未发送。请先核对恢复信息，再点击“继续”。");
    const state = this.stateFor(session.id);
    if (state.flight || state.running) throw new Error("conversation_already_running");
    this.resumeErrors.delete(session.id);
    const frozen = cloneQueuedTurnItem(item);
    repairQueuedXiaoechoModelSelection(this.plugin.settings, frozen);
    if (source === "queue" && !this.composerSubmissions.records.has(item.id)) {
      const queued = this.composerSubmissions.begin(item.id, session.id, frozen, { text: item.composerTextSnapshot ?? item.text,
        attachments: item.attachments, selectedSkill: item.skill, annotations: { ...emptySelectionDraft(item.text), annotations: [...item.selectionAnnotations ?? []] }, noteMentions: item.noteMentions ?? [] });
      queued.queued = true;
    }
    const submission = this.composerSubmissions.records.get(item.id);
    if (submission) submission.snapshot = cloneQueuedTurnItem(frozen);
    this.lastTurnOptions.set(session.id, frozen.turnOptions);
    const notices = this.plugin.workbenchNotices;
    const cloud = frozen.turnOptions.runtimeProviderId === "xiaoecho";
    if (cloud) notices?.startCloudTurn(session.id);
    const context = this.createHost(state, frozen, onAccepted);
    state.context = context;
    const flight = Promise.resolve().then(async (): Promise<QueuedTurnOutcome> => {
      let outcome: QueuedTurnOutcome = "failed";
      try {
        const scopedTask = this.taskLifecycle;
        await scopedTask?.ready;
        const router = Platform.isDesktopApp && (session.agentId ?? GENERAL_ASSISTANT_ID) === GENERAL_ASSISTANT_ID;
        if (router) {
          await this.plugin.ensureCompanyService();
          const current = await this.plugin.readPiConversationCatalogEntry(session.id);
          if (current && current.companyRole !== "router") await this.plugin.setPiConversationTaskMetadata(session.id, { companyRole: "router" });
          // Old module context is historical data; it cannot grant the router an execution role.
          delete frozen.maintenanceScope; delete frozen.pdfTaskRequest; delete frozen.generationRequest;
          delete frozen.englishDiarySourcePath;
        }
        if (!router && scopedTask?.ownsConversation(session.id)) await scopedTask.beginTurn(session.id);
        outcome = await startQueuedTurnItemSafely(context, frozen, source);
        const lifecycle = this.taskLifecycle;
        if (frozen.piUserEntryAccepted && !router && lifecycle?.ownsConversation(session.id)) {
          await lifecycle.settle(session.id, outcome);
        } else if (frozen.piUserEntryAccepted) {
          const pending = this.pendingInteractions.get(session.id);
          const waiting = pending && (pending.status === "pending" || pending.status === "submitting");
          const maintenance = this.plugin.getKnowledgeActivitySource()?.snapshot().maintenance.filter(activity => activity.originConversationId === session.id && (activity.status !== "completed" || (activity.completedAt ?? 0) >= state.turnStartedAt)).sort((a,b) => b.updatedAt - a.updatedAt)[0];
          const businessComplete = !maintenance || maintenance.status === "completed";
          // A Provider can finish speaking while this batch still needs work.
          // Leave subsequent batches queued until the current checkpoint settles.
          if (outcome === "completed" && !waiting && maintenance && maintenance.batch.total > 1 && !businessComplete) outcome = "failed";
          const queued = this.turnQueue.itemsForSession(session.id).length > 0 && !this.turnQueue.isSessionQueuePaused(session.id);
          const continuing = outcome === "completed" && !waiting && queued;
          await this.plugin.setPiConversationTaskMetadata(session.id, continuing ? { taskStatus: "running", taskCompletedAt: undefined }
            : outcome === "completed" && !waiting && businessComplete
            ? { taskStatus: "completed", taskCompletedAt: maintenance?.completedAt ?? Date.now(), taskInterruptedAt: undefined, pendingResponse: undefined, taskStage: undefined }
            : waiting ? { taskStatus: "waiting" }
              : { taskStatus: "interrupted", taskInterruptedAt: Date.now(), taskCompletedAt: undefined });
          if (Platform.isDesktopApp && outcome === "completed" && !waiting && !queued && businessComplete && session.businessKey) {
            await getWorkbenchDataService(this.plugin).recordTaskCompleted(session.id).catch(error => {
              console.warn("EchoInk workbench could not record the task result.", error);
              new Notice(joinErrorCopy(["任务已完成，但工作台事项尚未更新。", "The task finished, but the workbench item was not updated."], NEXT.retryLater, this.plugin.settings.settingsLanguage));
            });
          }
        } else if (source === "queue" && frozen.maintenanceScope?.mode === "batch" && outcome === "failed") {
          await this.plugin.setPiConversationTaskMetadata(session.id, { taskStatus: "interrupted", taskInterruptedAt: Date.now(), taskCompletedAt: undefined });
        }
        return outcome;
      } catch (error) {
        outcome = "failed";
        this.resumeErrors.set(session.id, error instanceof Error ? error.message : String(error));
        throw error;
      } finally {
        item.piUserEntryAccepted = frozen.piUserEntryAccepted;
        item.piUserEntryId = frozen.piUserEntryId;
        item.piProductRunId = frozen.piProductRunId;
        if (submission) submission.snapshot = cloneQueuedTurnItem(frozen);
        if (frozen.piUserEntryAccepted) this.composerSubmissions.accept(item.id, { userEntryId: frozen.piUserEntryId, turnId: frozen.piProductRunId });
        else if (outcome === "failed") this.composerSubmissions.fail(item.id, this.resumeErrors.get(session.id) ?? joinErrorCopy(["消息未能发送。", "The message could not be sent."], NEXT.resendOrTest, this.plugin.settings.settingsLanguage));
        if (source === "queue" && !frozen.piUserEntryAccepted) this.composerSubmissions.remove(item.id);
        state.running = false; state.queueStartInProgress = false;
        const settledTurnStartedAt = state.turnStartedAt;
        state.flight = undefined;
        state.context = undefined;
        this.resumeContexts.delete(session.id);
        this.clearWatchdog(state);
        this.clearActiveRun(session.id, state);
        const next = this.turnQueue.settleSessionQueue(session.id, outcome === "completed");
        const pending = this.pendingInteractions.get(session.id);
        const waiting = pending && (pending.status === "pending" || pending.status === "submitting");
        if (Platform.isDesktopApp && frozen.piUserEntryAccepted && session.businessKey && !waiting && next !== "continue"
          && !this.disposed && state.stopReason !== "app_closed" && state.stopReason !== "plugin_disabled") {
          await Promise.resolve().then(() => getWorkbenchDataService(this.plugin).recordTaskEnded?.(session.id)).catch(error => {
            console.warn("Workbench handoff could not settle", error);
            new Notice(joinErrorCopy(["任务已结束，但提醒状态未能保存。", "The task ended, but its reminder status was not saved."], NEXT.retryLater, this.plugin.settings.settingsLanguage));
          });
        }
        if (cloud) void notices?.finishCloudTurn(session.id);
        await this.flushSave();
        if (outcome === "failed") notices?.recordTurnError();
        if (outcome === "completed" && !waiting && !frozen.turnOptions.companyProgrammatic && frozen.piProductRunId && notices) {
          const messages = session.messages.filter(message => message.runId === frozen.piProductRunId || message.turnId === frozen.piProductRunId);
          const answered = messages.some(message => message.role === "assistant" && !!message.text.trim());
          const produced = messages.some(message => !!message.savedNotePath || !!message.workspaceArtifact || message.generationResult?.writeState === "verified");
          notices.recordCompletion(frozen.piProductRunId, session.id, answered, produced);
        }
        this.notify(session.id);
        if (frozen.piUserEntryAccepted && !this.disposed) for (const listener of this.settledListeners) {
          try { listener(session.id, outcome, settledTurnStartedAt); } catch (error) { console.error("Turn settlement listener failed", error); }
        }
        if (next === "continue" && !this.disposed && !this.blockedAgents.has(session.agentId ?? "sol")) {
          void this.startNextQueuedTurn(session.id).catch(error => console.error("Conversation queue failed", error));
        }
      }
    });
    state.flight = flight;
    this.bodyReaders.set(session.id, flight);
    if (source === "queue") for (const subscriber of this.subscribers) {
      try { subscriber.turnStarting?.(frozen); } catch (error) { console.error("Queued turn scroll failed", error); }
    }
    try { return await flight; }
    finally { if (this.bodyReaders.get(session.id) === flight) this.bodyReaders.delete(session.id); }
  }
  async startNextQueuedTurn(id: string): Promise<void> {
    const state = this.runs.get(id);
    if (this.disposed || this.resumeFlights.has(id) || state?.flight || state?.running || state?.queueStartInProgress) return;
    const item = this.turnQueue.peekNext(id);
    if (item) await this.run(item, "queue");
  }
  async resumeQueuedTurns(id: string): Promise<void> {
    if (this.turnQueue.isSessionRecoveryRequired(id)) throw new Error("当前任务记录需要先恢复，队列已保留。请检查中断信息后点击“继续”。");
    if (this.session(id).taskStatus === "interrupted") {
      this.turnQueue.pauseSessionQueue(id);
      const head = this.turnQueue.itemsForSession(id)[0];
      if (head) await this.resumeTask(id, head.text, head, "queue");
      return;
    }
    this.turnQueue.resumeSessionQueue(id);
    await this.startNextQueuedTurn(id);
  }
  async stopTask(id: string, reason: TaskInterruptionReason = "user_stopped"): Promise<void> {
    const resumeFlight = this.resumeFlights.get(id);
    this.resumeControllers.get(id)?.abort();
    const state = this.runs.get(id);
    const flight = state?.flight;
    this.turnQueue.pauseSessionQueue(id);
    await this.plugin.recordTaskInterruption?.(id, reason).catch(error => console.error("Task interruption cause could not be saved", error));
    if (state) { state.stopReason = reason; state.controller.abort(); this.clearWatchdog(state); }
    await this.plugin.abortPiConversation(id);
    if (flight) await flight;
    if (resumeFlight) await resumeFlight.catch(() => undefined);
    if (this.taskLifecycle?.ownsConversation(id)) await this.taskLifecycle.stop(id);
    await this.flushSave();
  }
  dispose(reason: TaskInterruptionReason = "plugin_disabled"): Promise<void> {
    if (this.disposalFlight) return this.disposalFlight;
    this.disposed = true;
    this.subscribers.clear();
    this.clearRefreshes();
    const flight = Promise.resolve().then(async () => {
      await Promise.all([...new Set([...this.runs.keys(), ...this.resumeFlights.keys()])].map(id => this.stopTask(id, reason)));
      await this.flushSave();
      this.runs.clear();
      this.pendingInteractions.clear();
      this.pendingInteractionWrites.clear();
      this.persistedShellInputs.clear();
      this.runtimeShellInputs.clear();
    });
    this.disposalFlight = flight;
    return flight;
  }
  private session(id: string): StoredSession {
    const session = this.plugin.settings.sessions.find(session => session.id === id);
    if (!session) throw new Error(`Conversation ${id} not found`);
    return session;
  }
  scheduleSave(): void {
    if (this.disposed || this.saveTimer) return;
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      void this.plugin.saveSettings(true).catch(error => { this.persistedShellInputs.clear(); console.error("Conversation projection save failed", error); });
    }, 500);
  }
  async flushSave(): Promise<void> {
    if (this.saveTimer) { window.clearTimeout(this.saveTimer); this.saveTimer = null; }
    try {
      await this.plugin.saveSettings(true);
    } catch (error) {
      // Only the settings projection is best-effort. Catalog and task metadata
      // writes retain their existing failure handling at their call sites.
      this.persistedShellInputs.clear();
      console.error("Conversation projection save failed", error);
    }
  }
  private clearWatchdog(state: ConversationRunState): void {
    clearPausableTurnWatchdog(state);
  }
  private createHost(state: ConversationRunState, item: QueuedTurnItem, onAccepted?: () => void): CodexViewTurnContext {
    const plugin = this.plugin;
    const id = item.sessionId;
    const refresh = (message?: ChatMessage) => this.notify(id, message);
    const store = new SessionMessageStore({
      getActiveRunId: () => state.activeRunId, getActiveTurnId: () => state.activeTurnId,
      getVaultPath: () => plugin.getVaultPath(), getSettingsLanguage: () => plugin.settings.settingsLanguage,
      externalizeMessageText: (message, text) => plugin.externalizeMessageText(message, text),
      renderMessagesIfActive: (_session, message) => refresh(message), scheduleSessionSave: () => { this.scheduleConversationSave(id); }
    });
    const context: CodexViewTurnContext = {
      onPreparationStage: update => this.composerSubmissions.stage(item.id, update),
      onPiUserEntryAccepted: accepted => {
        this.composerSubmissions.accept(item.id, { userEntryId: accepted.piUserEntryId, turnId: accepted.piProductRunId });
        recordDesktopTurn(plugin, accepted);
      },
      onComposerTransferError: (_id, message) => { this.resumeErrors.set(id, message); },
      onPiRunAccepted: async () => {
        if (!plugin.settings.workbenchOnboardingDismissed) {
          plugin.settings.workbenchOnboardingDismissed = true;
          await this.flushSave();
          this.notify(id);
        }
        void plugin.onWorkbenchMessageAccepted?.(item).catch(() => undefined);
        const fork = parseSyncForkSource(item.prefillSource);
        if (fork) void plugin.setPiConversationTaskMetadata(id, { syncForkOf: `${fork.deviceId}:${fork.conversationId}` }).catch(error => console.warn("EchoInk fork origin could not be saved", error));
        const origin = Platform.isDesktopApp ? parseWorkbenchTaskSource(item.prefillSource) : null;
        if (origin) {
          try {
            const results = await Promise.allSettled([
              getWorkbenchDataService(plugin).recordTaskAccepted(id, origin),
              plugin.setPiConversationTaskMetadata(id, { businessKey: origin.businessKey })
            ]);
            const failures = results.filter(result => result.status === "rejected");
            if (failures.length) throw new AggregateError(failures.map((result): unknown => result.reason), "workbench_task_source_save_failed");
          } catch (error) {
            console.warn("EchoInk accepted task could not save its workbench source.", error);
            new Notice("任务已开始，但提醒来源记录未能保存。请勿重复发送。");
          }
        }
        onAccepted?.();
      },
      onPiRunFailure: message => { this.resumeErrors.set(id, message); return this.composerSubmissions.captureFailure(item.id, message); },
      get lifecycleSignal() { return state.controller.signal; }, get app() { return plugin.app; }, plugin,
      get running() { return state.running; }, set running(value) { state.running = value; },
      get activeRunId() { return state.activeRunId; }, set activeRunId(value) { state.activeRunId = value; },
      get activeRunKind() { return state.activeRunKind; }, set activeRunKind(value) { state.activeRunKind = value; },
      get activeRunSessionId() { return state.activeRunSessionId; }, set activeRunSessionId(value) { state.activeRunSessionId = value; },
      get activeTurnId() { return state.activeTurnId; }, set activeTurnId(value) { state.activeTurnId = value; },
      get queueStartInProgress() { return state.queueStartInProgress; }, set queueStartInProgress(value) { state.queueStartInProgress = value; },
      get turnStartedAt() { return state.turnStartedAt; }, set turnStartedAt(value) { state.turnStartedAt = value; },
      turnQueue: this.turnQueue,
      get inputEl(): HTMLTextAreaElement { throw new Error("Run host has no Composer DOM"); },
      attachments: item.attachments, selectedSkill: item.skill, selectedProviderSettingsId: item.turnOptions.providerSettingsId ?? "", selectedModel: item.turnOptions.model,
      messagesBottomFollowPaused: false,
      applyStatus: () => refresh(), renderToolbar: () => refresh(), renderQueue: () => refresh(), renderTabs: () => refresh(), renderMessages: () => refresh(),
      renderMessagesIfActive: (_session, message) => refresh(message),
      clearActiveRun: () => { store.clearActiveRun(); this.clearActiveRun(id, state); },
      armTurnWatchdog: (timeout = CHAT_TURN_WATCHDOG_MS) => {
        armPausableTurnWatchdog(state, () => {
          if (!state.running) return;
          void this.stopTask(id, "watchdog").catch(error => console.error("Conversation timeout cancellation failed", error));
        }, timeout);
      }, clearTurnWatchdog: () => this.clearWatchdog(state),
      diagnoseCodexFailure: (error, model) => diagnoseProviderError(error, { model: model ?? item.turnOptions.model }),
      ensureSession: () => this.session(id), sessionById: taskId => plugin.settings.sessions.find(session => session.id === taskId) ?? null,
      composerStateForSession: () => ({}) as never,
      enqueueComposerDraft: async () => { throw new Error("Run host cannot read a Composer draft"); },
      createQueuedTurnFromComposer: async () => { throw new Error("Run host requires a frozen queued item"); },
      clearComposerDraft: () => undefined,
      clearAcceptedComposerDraft: frozen => {
        for (const subscriber of this.subscribers) {
          try { subscriber.clearAcceptedDraft(frozen); }
          catch (error) { console.error("Accepted Composer draft could not refresh", error); }
        }
      },
      ensureChatWorkspaceSelected: async () => true, currentTurnOptions: () => item.turnOptions,
      startQueuedTurnItem: (frozen, source) => startQueuedTurnItem(context, frozen, source),
      startQueuedTurnItemSafely: (frozen, source) => startQueuedTurnItemSafely(context, frozen, source),
      startChatTurn: (session, frozen, source) => startChatTurn(context, session, frozen, source),
      resumeQueuedTurns: taskId => this.resumeQueuedTurns(taskId), startNextQueuedTurn: taskId => this.startNextQueuedTurn(taskId),
      afterTurnSettled: async () => undefined, stopTurn: () => this.stopTask(id), pauseQueueForSession: taskId => this.turnQueue.pauseSessionQueue(taskId),
      setPendingInteraction: (taskId, interaction, expectedTurnId) => {
        const current = this.pendingInteractions.get(taskId);
        const task = this.session(taskId);
        const taskState = this.runs.get(taskId);
        const terminal = task.taskStatus === "completed" || task.taskStatus === "interrupted";
        if ((interaction && interaction.conversationId !== taskId)
          || (!interaction && expectedTurnId && current && current.turnId !== expectedTurnId)
          || (interaction && terminal && !taskState?.activeTurnId)) return;
        const changed = JSON.stringify(current ?? null) !== JSON.stringify(interaction);
        if (changed) {
          if (interaction) this.pendingInteractions.set(taskId, cloneEchoInkTurnInteraction(interaction));
          else this.pendingInteractions.delete(taskId);
        }
        const pending = this.pendingInteractions.get(taskId);
        const waiting = pending && (pending.status === "pending" || pending.status === "submitting");
        if (taskState) setTurnWatchdogWaiting(taskState, !!waiting && pending.turnId === taskState.activeTurnId);
        const patch: ConversationTaskMetadataPatch = waiting
          ? { taskStatus: "waiting", pendingResponse: { runId: pending.turnId,
              questionId: pending.kind === "question" ? pending.questions[pending.activeQuestionIndex ?? 0]?.questionId ?? pending.interactionId : pending.interactionId,
              kind: pending.kind } }
          : { ...(taskState?.running && !terminal ? { taskStatus: "running" as const } : {}), pendingResponse: undefined };
        const key = JSON.stringify([pending ?? null, patch]);
        const metadataMatches = (!patch.taskStatus || task.taskStatus === patch.taskStatus)
          && JSON.stringify(task.pendingResponse) === JSON.stringify(patch.pendingResponse);
        if (changed || (!metadataMatches && this.pendingInteractionWrites.get(taskId)?.key !== key)) {
          const write = { key };
          this.pendingInteractionWrites.set(taskId, write);
          void plugin.setPiConversationTaskMetadata(taskId, patch).catch(error => console.error("Conversation interaction state save failed", error)).finally(() => {
            if (this.pendingInteractionWrites.get(taskId) === write) this.pendingInteractionWrites.delete(taskId);
          });
        }
        if (changed || !metadataMatches) this.notify(taskId);
      },
      ensureThinkingMessage: (session, title, text) => store.ensureThinkingMessage(session, title, text),
      dismissThinkingMessage: session => store.dismissThinkingMessage(session),
      attachTurnIdToRun: (session, turnId) => { for (const message of session.messages) if (message.runId === state.activeRunId) message.turnId = turnId; },
      finishThinkingMessage: (session, status) => store.finishThinkingMessage(session, status),
      finishRunningProcessMessages: (session, status) => store.finishRunningProcessMessages(session, status),
      finishPlanMessage: session => store.finishPlanMessage(session), addMessageToSession: (session, message) => store.addMessageToSession(session, message),
      moveMessageToEnd: (session, messageId) => store.moveMessageToEnd(session, messageId), fillKnowledgeBaseCommand: () => undefined
    };
    return context;
  }
}
