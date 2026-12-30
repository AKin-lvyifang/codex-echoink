import { disposeComposerPoints } from "./codex-view/composer-points";
import { bindPressFeedback } from "./press-feedback";
import { ACTION_FAILED, failureText, joinErrorCopy, NEXT } from "../core/error-copy";
import { requireModuleOwner } from "../agents/registry";
import { resolveAgentModelSelection, withAgentModel } from "../agents/agent-model";
import { renderComposerSubmission } from "./composer-submission-renderer";
import type { DesktopComposerDraft } from "./codex-view/composer-submission";
import type { PiConversationProjection } from "../harness/pi-native/contracts";
import { TOOL_ROUND_STOP_MESSAGE } from "../agents/tool-round-budget";
import { KnowledgeSystemConversationCard } from "./codex-view/knowledge-system-card";
import { CompanyConversationCard } from "./codex-view/company-card";
import { ConversationProposals, type ProposalDestination } from "./codex-view/conversation-proposals";
import { ProposalCards } from "./codex-view/proposal-cards";
import { companyRouterWaiting } from "../company/interaction-bridge";
import { renderExpertConversationDecorations } from "./codex-view/expert-decorations";
import { projectCounts } from "../company/logic";
import { isExpertAgent } from "../agents/persona";
import { ownedDiv, ownedEl } from "./owned-dom";
import { openTaskMenu } from "./codex-view/task-menu";
import { stopManagedTask } from "../plugin/task-management";
import { exportDesktopRunReport } from "../run-reports/desktop-ui";
import { setTurnWatchdogWaiting } from "./turn-watchdog";
import type { PdfNavigationStart } from "../pdf-reading/types";
import { GenerationModal } from "../generation/modal";
import { getGenerationService } from "../generation/service";
import { freezePdfTaskRequest } from "../pdf-reading/task-context";
import type { WorkbenchSignal } from "../home/workbench-types";
import { WorkbenchSetupRequired } from "../home/workbench-action-feedback";
import { GENERAL_ASSISTANT_ID, type AgentDefinition } from "../agents/types";
import { isUserTask, maintenanceActivityForTask, taskEntryWithMaintenance, taskState, taskSummary, taskSummaryNeedsProjection, type TaskEntry } from "../agents/task-presentation";
import { maintenanceActivityText, maintenanceTaskTitle, type MaintenanceActivity } from "../knowledge-base/maintenance-activity";
import type { MaintenanceUpgradeSurface } from "../knowledge-base/maintenance-upgrade-contract";
import { maintenanceFailureText } from "../knowledge-base/maintenance-user-copy";
import { type TaskDraft, type TaskPage } from "../agents/task-workspace";
import { applyConversationTaskMetadata } from "../agents/task-metadata";
import { consumeAcceptedTaskDraft, TaskNavigationState } from "./codex-view/task-navigation-state";
import { renderAgentRoster } from "./codex-view/agent-roster";
import { disposeAgentTaskListWindow, renderAgentTaskList, restoreAgentTaskListPosition } from "./codex-view/task-list";
import { TaskPreviews, type TaskPreviewRequest } from "./codex-view/task-previews";
import { animateTaskDetailEntry, renderTaskDetailHeader } from "./codex-view/task-detail";
import { AgentEditorController } from "./codex-view/agent-editor";
import { renderTaskInterruption } from "./codex-view/task-interruption";
import { InlineTaskDetailView, renderInlineGenerationGate, inlineTaskHost, inlineTaskState, inlineTaskStatus, inlineTaskSummary, inlineNoteName, projectInlineTaskEntries, type InlineTaskHost } from "./codex-view/inline-task";
import type { InlineRequest } from "../inline-agent/types";
import type { TaskInterruptionInfo } from "../agents/task-resume";
import { createOriginButton, disposeOriginControls } from "../settings/origin-controls";

import { copyPiImageAttachmentsForProjection, piComposerImageAttachmentsForEntry } from "./codex-view/pi-conversation-support";
import { validateTaskTurnBeforeCreation } from "./codex-view/turn-runner";
import type { ConversationRunState } from "../plugin/conversation-run-service";
export type { ConversationRunState } from "../plugin/conversation-run-service";
import { addSelectionAnnotation as appendSelectionAnnotation, composerSelectionAnnotations, selectionDraft, snapshotSelectionDraft, restoreSelectionDraft, emptySelectionDraft, type SelectionDraft } from "../selection-ask/draft";
import { cloneSelectionAnnotations, selectionAnnotationsMatch, type SelectionAnnotation, type SelectionCapture } from "../types/selection-annotations";
import { ItemView, Notice, Platform, WorkspaceLeaf, setIcon } from "obsidian";
import type CodexForObsidianPlugin from "../main";
import type { ChatMessage, StoredAttachment, StoredSession } from "../settings/settings";
import { newId, providerConnectionLabel, apiProviderHasUsableCredential, getApiProviderModel, validateApiProvider } from "../settings/settings";
import type { EchoInkResource } from "../resources/types";
import type {
  PermissionMode,
  ReasoningEffort,
  TokenUsage,
  UiMode
} from "../types/app-server";
import {
  cloneEchoInkTurnInteraction,
  type EchoInkTurnInteraction
} from "../types/conversation-turn";
import { diagnoseProviderError, type ProviderErrorDiagnostic } from "../core/provider-diagnostics";
import type { ComposerPrimaryActionState } from "./composer-state";
import { RuntimeTurnQueue, type QueuedTurnItem } from "./turn-queue";
import { CodexMessageListRenderer, type MessageListRenderedRow } from "./codex-view/message-list";
import { loadMcpPanelView } from "./codex-view/mcp-panel";
import { enabledSkillResources, mcpResourceEnablement } from "../resources/registry";
import { MessageScrollFollowController, type MessageRenderScheduleOptions } from "./codex-view/message-scroll-follow";
import { enhanceChatInput as enhanceChatInputRunner } from "./codex-view/prompt-enhancer-runner";
import {
  createQueuedTurnFromComposer as createQueuedTurnFromComposerRunner,
  enqueueComposerDraft as enqueueComposerDraftRunner,
  handlePiTaskPlanAction as handlePiTaskPlanActionRunner,
  sendMessage as sendMessageRunner,
  steerPiChatFromComposer as steerPiChatFromComposerRunner,
  resourceMatchesSkillId
} from "./codex-view/turn-runner";
import type {
  CodexViewLifecycleSnapshot,
  CodexViewPromptEnhanceContext,
  CodexViewTurnContext,
  QueuedTurnOutcome
} from "./codex-view/runner-context";
import type { SessionMessageInput } from "./codex-view/session-message-store";
import {
  addComposerNoteMentionSelection,
  clearComposerNoteMentions,
  composerNoteMentionSelections,
  type NoteMentionSelection
} from "./codex-view/note-mentions";
import {
  attachActiveFile as attachActiveFileAction,
  handleDroppedFiles as handleDroppedFilesAction,
  handlePastedFiles as handlePastedFilesAction,
  pickFiles as pickFilesAction,
  renderAttachmentsView,
  type CodexAttachmentHost
} from "./codex-view/attachments";
import {
  currentEchoInkResourceCatalog as currentEchoInkResourceCatalogAction,
  currentTurnOptions as currentTurnOptionsAction,
  effectiveModel as effectiveModelAction,
  ensureChatWorkspaceSelected as ensureChatWorkspaceSelectedAction,
  openWorkspaceMenu as openWorkspaceMenuAction,
  type CodexWorkspaceHost
} from "./codex-view/workspace-controller";
import {
  clearComposerDraft as clearComposerDraftAction,
  closeComposerMenus as closeComposerMenusAction,
  composerStateForSession as composerStateForSessionAction,
  disposeContextPopover,
  fillKnowledgeBaseCommand as fillKnowledgeBaseCommandAction,
  onInputChanged as onInputChangedAction,
  openKnowledgeCommandMenu as openKnowledgeCommandMenuAction,
  openModelMenu as openModelMenuAction,
  pauseQueueForSession as pauseQueueForSessionAction,
  requireQueueRecoveryForSession as requireQueueRecoveryForSessionAction,
  renderKnowledgeCommandMatches as renderKnowledgeCommandMatchesAction,
  renderQueue as renderQueueAction,
  renderToolbar as renderToolbarAction,
  repairComposerXiaoechoSelection,
  submitKnowledgeBaseCommand as submitKnowledgeBaseCommandAction,
  updateContextForSession as updateContextForSessionAction,
  selectComposerMode as selectComposerModeAction,
  type CodexComposerHost
} from "./codex-view/composer-controller";
import { subscribeXiaoechoCatalogChanges } from "../membership/xiaoecho-catalog-state";
import { knowledgeCommandQueryForInput } from "../knowledge-base/commands";
import {
  addContextCompactionMessage as addContextCompactionMessageAction,
  addMessageToSession as addMessageToSessionAction,
  attachTurnIdToRun as attachTurnIdToRunAction,
  clearKnowledgeBaseRunProgressTimer as clearKnowledgeBaseRunProgressTimerAction,
  clearSessionMessageActiveRun,
  dismissThinkingMessage as dismissThinkingMessageAction,
  ensureThinkingMessage as ensureThinkingMessageAction,
  finishPlanMessage as finishPlanMessageAction,
  finishRunningProcessMessages as finishRunningProcessMessagesAction,
  finishThinkingMessage as finishThinkingMessageAction,
  flushSessionSave as flushSessionSaveAction,
  handleMessagesScroll as handleMessagesScrollAction,
  isMessagesAtBottom as isMessagesAtBottomAction,
  isMessagesNearBottom as isMessagesNearBottomAction,
  jumpToLatest as jumpToLatestAction,
  moveMessageToEnd as moveMessageToEndAction,
  renderMessages as renderMessagesAction,
  renderMessagesIfActive as renderMessagesIfActiveAction,
  resetVirtualWindow as resetVirtualWindowAction,
  scheduleKnowledgeBaseRunProgress as scheduleKnowledgeBaseRunProgressAction,
  scheduleMeasureVirtualRows as scheduleMeasureVirtualRowsAction,
  scheduleRenderMessages as scheduleRenderMessagesAction,
  scheduleSessionSave as scheduleSessionSaveAction,
  settleStaleMessages as settleStaleMessagesAction,
  type CodexMessageHost
} from "./codex-view/message-controller";
import {
  applyStatus as applyStatusAction,
  openPluginSettings as openPluginSettingsAction,
  updateInputPlaceholder as updateInputPlaceholderAction,
  type CodexHeaderHost
} from "./codex-view/header-controller";
import {
  armTurnWatchdog as armTurnWatchdogAction,
  clearActiveRun as clearActiveRunAction,
  clearTurnWatchdog as clearTurnWatchdogAction,
  type CodexTurnLifecycleHost
} from "./codex-view/turn-lifecycle";
import { refreshViewShellCopy, renderViewShell, type CodexViewShellHost } from "./codex-view/view-shell";
import { TurnNavigator } from "./codex-view/turn-navigator";
import { conversationUiText } from "./codex-view/ui-i18n";
import { TaskPlanDockController } from "./codex-view/task-plan-dock";
import { InteractionDockController } from "./codex-view/interaction-dock";
import { SmartJudgmentNotice } from "./codex-view/smart-judgment-notice";
import { piEntryIdFromProjectedMessageId, piToolCallIdFromProjectedMessageId } from "../harness/pi-native/pi-chat-ui-projector";
import { updateCodexHeaderIdentity } from "./codex-view/header";
import { closeComposerParameterMenu } from "./codex-view/menus";
import {
  activateSession as activateSessionAction,
  activeRunSession as activeRunSessionAction,
  archiveSession as archiveSessionAction,
  createSession as createSessionAction,
  createPiConversationShell,
  applyPiConversationProjectionToShell,
  discardUnacceptedSession,
  deleteSession as deleteSessionAction,
  ensureInitialConversation as ensureInitialConversationAction,
  ensureSession as ensureSessionAction,
  derivePiConversationFromMessage as derivePiConversationFromMessageAction,
  refreshPiConversationShells as refreshPiConversationShellsAction,
  releaseInactiveConversationBodies,
  renderTabsView,
  renameSession as renameSessionAction,
  sessionById as sessionByIdAction,
  type CodexSessionHost,
  type CreateSessionOptions
} from "./codex-view/session-controller";

export const VIEW_TYPE_CODEX = "codex-for-obsidian-view";

export interface HomeConversationStartInput {
  readonly title: string;
  readonly message: string;
  readonly defaultSkillId?: string;
  readonly journalDirectory?: string;
}

/**
 * Composer migration snapshot for sidebar/popout moves. Runtime references
 * remain for compatibility with the window controller; their ownership stays
 * with the plugin service and importing a View never rebinds a run host.
 */
export interface CodexViewMigrationState {
  readonly runs: Array<[string, ConversationRunState]>;
  readonly turnQueue: RuntimeTurnQueue;
  readonly pendingInteractions: Array<[string, Readonly<EchoInkTurnInteraction>]>;
  readonly draftText: string;
  readonly annotationDraft?: SelectionDraft;
  readonly sessionDrafts?: Array<[string, ComposerSessionDraft]>;
  readonly draftOwner?: string;
  readonly composer: {
    drawingRequested?: boolean;
    selectedSkill: EchoInkResource | null;
    attachments: StoredAttachment[];
    noteMentions: readonly Readonly<NoteMentionSelection>[];
    selectedProviderSettingsId: string;
    selectedModel: string;
    selectedPermission: PermissionMode;
    selectedMode: UiMode;
  };
  readonly promptEnhancer: {
    running: boolean;
    runId: string;
    turnId: string;
  };
}

type ComposerSessionDraft = DesktopComposerDraft;

export class CodexView extends ItemView {
  private pressFeedbackDispose?: () => void;
  private taskUiMounted = false;
  private resolveTaskUiReady?: (ready: boolean) => void;
  private readonly taskUiReady = new Promise<boolean>(resolve => { this.resolveTaskUiReady = resolve; });
  async waitForTaskUiReady(): Promise<boolean> {
    if (Platform.isMobile || !this.plugin.settings.agentRegistry || this.viewLifecycleAbortController.signal.aborted) return false;
    return await this.taskUiReady && this.taskUiMounted && !this.viewLifecycleAbortController.signal.aborted;
  }
  private settleTaskUiReady(ready: boolean): void { this.resolveTaskUiReady?.(ready); this.resolveTaskUiReady = undefined; }
  private taskNav?: TaskNavigationState;
  private get taskNavigation(): TaskNavigationState { return this.taskNav ??= new TaskNavigationState(() => this.plugin.settings.taskWorkspace, this.plugin); }
  private taskEntries: TaskEntry[] = [];
  private localTaskRevision = 0;
  private taskMaintenanceActivities: readonly Readonly<MaintenanceActivity>[] = [];
  private taskMaintenanceDispose?: () => void;
  private taskListEl?: HTMLElement;
  private taskDetailEl?: HTMLElement;
  private taskDetailHeaderEl?: HTMLElement;
  private inlineTaskBodyEl?: HTMLElement;
  private inlineTaskDetail?: InlineTaskDetailView;
  private knowledgeSystemCard?: KnowledgeSystemConversationCard;
  private companyCard?: CompanyConversationCard;
  private proposalCards?: ProposalCards;
  private inlineTaskDispose?: () => void;
  private inlineTaskObservedHost?: InlineTaskHost;
  private inlineComposerKey = "";
  private inlineComposerComposing = false;
  private taskEditorEl?: HTMLElement;
  private taskErrorEl?: HTMLElement;
  private taskInterruptionEl?: HTMLElement;
  private smartJudgmentNotice?: SmartJudgmentNotice;
  private smartJudgmentUnsubscribe?: () => void;
  private taskInterruption?: { id: string; key: string; token: number; info?: TaskInterruptionInfo | null; error?: string };
  private taskInterruptionPresentation?: { element: HTMLElement; key: string };
  private readonly taskResumeErrors = new Map<string, string>();
  private taskEditor?: AgentEditorController;
  private taskEditorOnboarding = false;
  private taskEditorReturnPage?: TaskPage;
  private taskDetailLoaded = false;
  private taskDerivationToken: number | null = null;
  private get taskDerivationInProgress(): boolean { return this.taskDerivationToken === this.taskNavigation.token && !this.taskEditor; }
  private taskLoadError = "";
  private taskCatalogFlight?: Promise<void>;
  private taskRefreshAgain = false;
  private taskCatalogDispose?: () => void;
  private taskRefreshTimer: number | null = null;
  private taskMidnightTimer: number | null = null;
  private readonly taskDraftOrigins = new Map<string, string>();
  private readonly taskSubmitting = new Set<string>();
  private taskPreviewController?: TaskPreviews;
  private get taskPreviews(): TaskPreviews { return this.taskPreviewController ??= new TaskPreviews(); }

  private currentTaskEntry(): TaskEntry | undefined {
    const page = this.taskNavigation.page;
    return page.kind === "detail" ? projectInlineTaskEntries(this.taskEntries, inlineTaskHost(this.plugin)?.service.list() ?? []).find(entry => entry.conversationId === page.taskId && entry.status === "active") : undefined;
  }
  private currentInlineTask(): InlineRequest | undefined {
    if (!this.taskUiMounted) return undefined;
    const page = this.taskNavigation.page;
    return page.kind === "detail" ? inlineTaskHost(this.plugin)?.service.latestForTask(page.taskId) : undefined;
  }
  /** Refresh only presentation; closing this view never owns or cancels a正文 request. */
  refreshInlineTasks(): void {
    if (!this.taskUiMounted || this.viewLifecycleAbortController.signal.aborted) return;
    const host = inlineTaskHost(this.plugin);
    if (host !== this.inlineTaskObservedHost) {
      this.inlineTaskDispose?.(); this.inlineTaskObservedHost = host;
      this.inlineTaskDispose = host?.subscribe(() => this.refreshInlineTasks());
    }
    this.renderTaskPages();
    if (this.taskNav?.page.kind !== "detail" || this.taskDetailLoaded) this.renderToolbar();
  }
  private observeTaskMaintenance(): void {
    this.taskMaintenanceDispose?.(); this.taskMaintenanceDispose = undefined;
    const source = this.plugin.getKnowledgeActivitySource?.();
    this.taskMaintenanceActivities = source?.snapshot().maintenance ?? [];
    if (source) this.taskMaintenanceDispose = source.subscribe(snapshot => {
      this.taskMaintenanceActivities = snapshot.maintenance;
      if (!this.viewLifecycleAbortController.signal.aborted && this.taskUiMounted) this.renderTaskPages();
    });
  }
  private currentTaskAgent(): AgentDefinition {
    const page = this.taskNavigation.page;
    const id = page.kind === "list" ? page.agentId : this.currentTaskEntry()?.agentId ?? this.sessionById(page.taskId)?.agentId;
    return this.plugin.settings.agentRegistry.agents.find(agent => agent.id === id) ?? this.plugin.settings.agentRegistry.agents[0];
  }
  private mountTaskNavigation(): void {
    this.rootEl.addClass("echoink-agent-tasks");
    const shell = this.messagesEl.parentElement!;
    this.taskErrorEl = this.rootEl.createDiv({ cls: "echoink-task-error" });
    this.taskListEl = this.rootEl.createDiv({ cls: "echoink-task-list" });
    this.taskEditorEl = this.rootEl.createDiv({ cls: "echoink-agent-editor-mount" });
    this.taskDetailEl = this.rootEl.createDiv({ cls: "echoink-task-detail" });
    this.rootEl.insertBefore(this.taskErrorEl, shell);
    this.rootEl.insertBefore(this.taskListEl, shell);
    this.rootEl.insertBefore(this.taskEditorEl, shell);
    this.rootEl.insertBefore(this.taskDetailEl, shell);
    this.taskDetailHeaderEl = this.taskDetailEl.createDiv();
    this.inlineTaskDetail?.dispose();
    this.inlineTaskBodyEl = this.taskDetailEl.createDiv({ cls: "echoink-inline-task-body" });
    this.inlineTaskDetail = new InlineTaskDetailView(this.inlineTaskBodyEl, () => inlineTaskHost(this.plugin));
    this.inlineTaskBodyEl.hidden = true;
    this.taskDetailEl.append(shell, this.taskPlanDockEl, this.interactionDockEl);
    this.taskInterruptionEl = this.messagesEl.createDiv({ cls: "echoink-task-interruption" });
    this.taskInterruptionEl.dataset.messageTail = "interruption";
    const smartJudgmentEl = this.messagesEl.createDiv();
    smartJudgmentEl.dataset.messageTail = "smart-judgment";
    this.smartJudgmentNotice?.dispose();
    this.smartJudgmentNotice = new SmartJudgmentNotice(smartJudgmentEl, { client: () => this.plugin.decisionClient,
      language: () => this.plugin.settings.settingsLanguage, openSettings: () => { void this.plugin.openEchoInkAccountSettings(); },
      // 和账号页购买方案同一条跳转（年付）；不能买时打开账号页的会员权益。
      upgrade: () => { const select = this.plugin.accountService?.actions.selectPlan;
        void (select ? select({ planId: "year", currency: "CNY" }) : Promise.reject(new Error("unavailable"))).catch(() => this.plugin.openEchoInkAccountSettings("benefits")); } });
    this.smartJudgmentUnsubscribe?.();
    this.smartJudgmentUnsubscribe = this.plugin.decisionClient?.subscribe(() => this.renderSmartJudgmentNotice());
    this.inputEl.addEventListener("compositionstart", () => { this.inlineComposerComposing = true; });
    this.inputEl.addEventListener("compositionend", () => { this.inlineComposerComposing = false; });
    this.restoreTaskComposerDraft(this.taskNavigation.page.kind === "list");
    this.renderTaskPages();
  }
  private saveTaskComposerDraft(): void {
    if (!this.taskUiMounted || !this.inputEl || !this.composerDraftOwner) return;
    const owner = this.composerDraftOwner;
    const page: TaskPage = owner.startsWith("agent:") ? { kind: "list", agentId: owner.slice(6) } : { kind: "detail", taskId: owner };
    const { prefillSource, englishDiarySourcePath } = this.taskNavigation.draft(page);
    const draft: TaskDraft = { text: this.inputEl.value, attachments: this.attachments.map(attachment => ({ ...attachment })),
      ...(this.inputEl.value.trim() && prefillSource ? { prefillSource } : {}),
      ...(this.inputEl.value.trim() && englishDiarySourcePath ? { englishDiarySourcePath } : {}),
      annotations: composerSelectionAnnotations(this.inputEl), annotationFragments: snapshotSelectionDraft(this.inputEl).fragments,
      noteMentions: [...composerNoteMentionSelections(this.inputEl)], drawingRequested: this.drawingRequested, selectedSkill: this.selectedSkill,
      selectedProviderSettingsId: this.selectedProviderSettingsId, selectedModel: this.selectedModel,
      ...(this.selectedReasoning !== undefined ? { selectedReasoning: this.selectedReasoning } : {}),
      ...(this.selectedModelExplicit ? { selectedModelExplicit: true } : {}),
      selectedPermission: this.selectedPermission, selectedMode: this.selectedMode };
    this.taskNavigation.save(draft, page);
    this.composerSessionDrafts.set(owner, { text: draft.text, annotations: snapshotSelectionDraft(this.inputEl), attachments: draft.attachments,
      noteMentions: draft.noteMentions ?? [], drawingRequested: this.drawingRequested, selectedSkill: this.selectedSkill });
    this.plugin.getConversationRunService().scheduleSave();
  }
  private restoreTaskComposerDraft(renderToolbar = true): void {
    const draft = this.taskNavigation.draft();
    this.composerDraftOwner = this.taskNavigation.draftKey;
    this.inputEl.value = draft.text;
    restoreSelectionDraft(this.inputEl, { ...emptySelectionDraft(draft.text), annotations: draft.annotations ?? [], fragments: draft.annotationFragments ?? [], nextNumber: Math.max(0, ...(draft.annotations ?? []).map(annotation => annotation.number)) + 1 });
    this.attachments = draft.attachments.map(attachment => ({ ...attachment })); this.drawingRequested = draft.drawingRequested === true; this.selectedSkill = draft.selectedSkill ?? null;
    clearComposerNoteMentions(this.inputEl);
    for (const mention of draft.noteMentions ?? []) addComposerNoteMentionSelection(this.inputEl, mention);
    const page = this.taskNavigation.page;
    const recovery = page.kind === "detail" ? this.plugin.taskToolCallRecovery?.(page.taskId, this.taskInterruption?.id === page.taskId ? this.taskInterruption.info : undefined) : undefined;
    // A page without its own choice starts on its Agent's model; switching models later stays with this page.
    const agentModel = !draft.selectedModelExplicit && !recovery?.target && this.plugin.settings.agentRegistry?.agents.some(agent => agent.model) ? resolveAgentModelSelection(this.plugin.settings, page.kind === "list" ? page.agentId : this.sessionById(page.taskId)?.agentId) : null;
    this.selectedModelExplicit = draft.selectedModelExplicit === true;
    this.selectedProviderSettingsId = agentModel?.providerSettingsId ?? draft.selectedProviderSettingsId ?? recovery?.target?.providerSettingsId ?? this.plugin.settings.activeApiProviderId;
    this.selectedModel = agentModel?.modelId ?? draft.selectedModel ?? recovery?.target?.modelId ?? this.plugin.settings.defaultModel;
    this.selectedReasoning = agentModel ? agentModel.reasoning : draft.selectedReasoning;
    this.selectedPermission = draft.selectedPermission ?? this.plugin.settings.defaultPermission;
    this.selectedMode = draft.selectedMode ?? "agent";
    this.repairXiaoechoComposerSelection();
    this.renderAttachments();
    if (renderToolbar) this.renderToolbar();
    this.updateInputPlaceholder();
  }
  private rememberTaskListPosition(taskId?: string): void {
    const page = this.taskNavigation.page;
    if (page.kind !== "list") return;
    this.taskNavigation.listPositions.set(page.agentId, { scrollTop: this.taskListEl?.querySelector<HTMLElement>(".echoink-task-list-items")?.scrollTop ?? 0, taskId });
  }
  async openAgentTaskList(agentId: string, prefill?: string, prefillSource?: string, englishDiarySourcePath?: string): Promise<boolean> {
    if (!this.taskUiMounted || this.viewLifecycleAbortController.signal.aborted) return false;
    if (this.taskEditorOnboarding) { this.requestOnboardingEditorLeave(() => { this.plugin.hideEchoInkOnboardingWorkspaceCard(); void this.openAgentTaskList(agentId, prefill, prefillSource, englishDiarySourcePath); }); return false; }
    if (!this.plugin.settings.agentRegistry.agents.some(agent => agent.id === agentId)) { this.showTaskError(this.taskText("该 Agent 已删除。", "This Agent no longer exists.")); return false; }
    this.saveTaskComposerDraft(); this.rememberTaskListPosition();
    this.taskEditor?.dispose(); this.taskEditor = undefined;
    if (this.taskNavigation.page.kind === "detail") {
      this.resetVirtualWindow();
      this.virtualListEl?.empty();
      this.turnNavigator?.dispose();
      this.turnNavigator = null;
    }
    this.taskNavigation.navigate({ kind: "list", agentId }); this.taskDetailLoaded = false; this.taskLoadError = "";
    this.resetTaskInterruption();
    const accepted = prefill === undefined || this.taskNavigation.prefill(agentId, prefill, prefillSource, englishDiarySourcePath);
    this.restoreTaskComposerDraft(); this.renderTaskPages();
    if (accepted && prefill !== undefined) {
      this.inputEl.focus(); this.inputEl.setSelectionRange(this.inputEl.value.length, this.inputEl.value.length); this.onInputChanged();
    }
    this.restoreTaskListPosition(agentId);
    if (!accepted) new Notice(this.taskText("已保留未发送内容，处理后可再交给它。", "Your unsent draft was kept. Finish it before adding another task."));
    this.plugin.getConversationRunService().scheduleSave();
    return accepted;
  }
  private restoreTaskListPosition(agentId: string): void {
    const position = this.taskNavigation.listPositions.get(agentId);
    if (this.taskListEl && position) restoreAgentTaskListPosition(this.taskListEl, position.scrollTop, position.taskId);
  }
  private selectTaskBody(taskId: string): void {
    this.plugin.settings.activeSessionId = taskId;
    const service = this.plugin.getConversationRunService();
    const displayed = new Set<string>();
    for (const leaf of this.plugin.app.workspace?.getLeavesOfType?.(VIEW_TYPE_CODEX) ?? []) {
      const view = leaf.view;
      if (view instanceof CodexView && view !== this && view.taskNavigation?.page.kind === "detail") {
        displayed.add(view.taskNavigation.page.taskId);
      }
    }
    releaseInactiveConversationBodies(this.sessionHost(), session => session.bodyAuthority !== "pi_session_only"
      || displayed.has(session.id) || this.taskSubmitting.has(session.id) || service.usesConversationBody(session.id));
  }
  async openTaskDetail(taskId: string, fromAcceptedSubmission = false): Promise<void> {
    if (!this.taskUiMounted || this.viewLifecycleAbortController.signal.aborted) return;
    if (this.taskEditorOnboarding) { this.requestOnboardingEditorLeave(() => { this.plugin.hideEchoInkOnboardingWorkspaceCard(); void this.openTaskDetail(taskId); }); return; }
    let preparedProjection: PiConversationProjection | undefined;
    if (fromAcceptedSubmission) {
      const origin = this.taskNavigation.token;
      preparedProjection = await this.plugin.readPiConversationProjection(taskId);
      if (origin !== this.taskNavigation.token || this.viewLifecycleAbortController.signal.aborted) return;
    }
    this.saveTaskComposerDraft(); this.rememberTaskListPosition(taskId);
    this.taskEditor?.dispose(); this.taskEditor = undefined;
    const token = this.taskNavigation.navigate({ kind: "detail", taskId });
    this.resetTaskInterruption();
    this.taskDetailLoaded = false; this.taskLoadError = "";
    this.taskPreviewController?.pause();
    this.restoreTaskComposerDraft(false); if (!preparedProjection) this.renderTaskPages();
    const inline = inlineTaskHost(this.plugin)?.service.latestForTask(taskId);
    try {
      if (inline) {
        const { catalog } = await this.plugin.readPiConversationSupportState(taskId);
        if (token !== this.taskNavigation.token || this.viewLifecycleAbortController.signal.aborted) return;
        if (catalog.status !== "active") { await this.leaveUnavailableTask(taskId, catalog.agentId); return; }
        this.selectTaskBody(taskId); this.taskDetailLoaded = true;
        this.renderTaskPages(); this.renderToolbar(); animateTaskDetailEntry(this.taskDetailEl!, token);
        this.plugin.getConversationRunService().scheduleSave(); return;
      }
      const projection = preparedProjection ?? await this.plugin.readPiConversationProjection(taskId);
      if (token !== this.taskNavigation.token || this.viewLifecycleAbortController.signal.aborted) return;
      if (projection.catalog.status !== "active" || !isUserTask(projection.catalog)) { await this.leaveUnavailableTask(taskId, projection.catalog.agentId); return; }
      let session = this.sessionById(taskId);
      if (!session) { session = createPiConversationShell(this.sessionHost(), projection.catalog); this.plugin.settings.sessions.push(session); }
      applyPiConversationProjectionToShell(this.sessionHost(), session, projection);
      this.upsertLocalTask(projection.catalog);
      this.selectTaskBody(taskId);
      this.resetVirtualWindow(); this.virtualListEl.empty();
      this.renderTaskPlanDock(session); this.renderInteractionDock(session);
      this.taskDetailLoaded = true;
      this.renderTaskPages();
      this.renderMessages({ forceBottom: true }); this.renderToolbar();
      animateTaskDetailEntry(this.taskDetailEl!, token);
      const unread = projection.catalog.unreadAnswerAt;
      if (unread !== undefined) {
        const entry = await this.plugin.setPiConversationTaskMetadata(taskId, { unreadAnswerAt: undefined, lastReadAt: Date.now() }, { markReadThrough: unread });
        if (token !== this.taskNavigation.token || this.viewLifecycleAbortController.signal.aborted) return;
        this.taskEntries = this.taskEntries.map(previous => previous.conversationId === taskId ? entry : previous);
        applyConversationTaskMetadata(session, entry);
      }
      this.plugin.getConversationRunService().scheduleSave();
    } catch (error) {
      if (token !== this.taskNavigation.token || this.viewLifecycleAbortController.signal.aborted) return;
      const failure: unknown = error;
      if (failure && typeof failure === "object" && "code" in failure && failure.code === "conversation_not_found") { await this.leaveUnavailableTask(taskId); return; }
      this.showTaskError(failureText(error, ["任务未能打开。", "The task could not be opened."], NEXT.retryOrReload, this.failureLanguage()));
    }
  }

  revealMessage(messageId: string): void {
    this.messagesBottomFollowPaused = true;
    this.messageListRenderer.revealMessage(messageId);
  }
  revealPiEntry(entryId: string): void {
    const session = this.plugin.settings.sessions.find(session => session.id === this.plugin.settings.activeSessionId);
    const message = session?.messages.find(message => piEntryIdFromProjectedMessageId(message.id) === entryId);
    if (message) this.revealMessage(message.id);
    else new Notice(this.taskText("来源消息已不存在。", "The source message is no longer available."));
  }
  refreshAgentTasks(): void { if (this.taskUiMounted) { void this.reloadTaskCatalog(); this.renderCompanyCard(); } }
  private async leaveUnavailableTask(taskId: string, owner?: string): Promise<void> {
    if (this.taskNavigation.page.kind !== "detail" || this.taskNavigation.page.taskId !== taskId) return;
    const agentId = owner ?? this.currentTaskAgent().id;
    this.saveTaskComposerDraft();
    if (this.plugin.settings.activeSessionId === taskId) this.plugin.settings.activeSessionId = "";
    this.taskDetailLoaded = false; this.taskLoadError = "";
    if (this.taskDetailHeaderEl) { disposeOriginControls(this.taskDetailHeaderEl); this.taskDetailHeaderEl.empty(); }
    this.resetVirtualWindow(); this.virtualListEl?.empty();
    await this.openAgentTaskList(this.plugin.settings.agentRegistry.agents.some(agent => agent.id === agentId) ? agentId : GENERAL_ASSISTANT_ID);
    this.renderToolbar();
  }
  async refreshAgentTasksAfterMutation(): Promise<void> { if (this.taskUiMounted) await this.reloadTaskCatalog(); }
  private upsertLocalTask(entry: TaskEntry): void {
    this.taskEntries = [...this.taskEntries.filter(current => current.conversationId !== entry.conversationId), entry];
    this.localTaskRevision++;
  }
  private async reloadTaskCatalog(source?: Promise<readonly TaskEntry[]>): Promise<void> {
    if (this.taskCatalogFlight) { this.taskRefreshAgain = true; return await this.taskCatalogFlight; }
    const signal = this.viewLifecycleAbortController.signal;
    const flight = (async () => {
      do {
        this.taskRefreshAgain = false;
        try {
          const initial = source;
          source = undefined;
          const revision = this.localTaskRevision;
          const entries = await this.plugin.listAgentTaskEntries(true, initial);
          if (signal.aborted) return;
          // A local task was confirmed during the read. Refresh without applying the older snapshot.
          if (revision !== this.localTaskRevision) { this.taskRefreshAgain = true; continue; }
          this.taskEntries = entries;
          const page = this.taskNavigation.page;
          if (page.kind === "detail") {
            const current = entries.find(entry => entry.conversationId === page.taskId);
            // A valid newly created/empty conversation may not be a listed task yet.
            // Only a catalog tombstone is proof that the currently open task expired.
            if (current && current.status !== "active") await this.leaveUnavailableTask(page.taskId, current.agentId);
          }
          const resident = new Map(this.plugin.settings.sessions.map(session => [session.id, session]));
          for (const entry of entries) {
            if (entry.status !== "active") continue;
            const session = resident.get(entry.conversationId);
            if (session && !inlineTaskHost(this.plugin)?.service.latestForTask(entry.conversationId)) applyConversationTaskMetadata(session, entry);
          }
          this.renderTaskPages();
        } catch (error) { if (!signal.aborted) this.showTaskError(failureText(error, ["未能读取任务列表。", "The task list could not be loaded."], NEXT.retryOrReload, this.failureLanguage())); }
      } while (this.taskRefreshAgain && !signal.aborted);
    })().finally(() => { if (this.taskCatalogFlight === flight) this.taskCatalogFlight = undefined; });
    this.taskCatalogFlight = flight;
    await flight;
  }
  private scheduleTaskCatalogRefresh(): void {
    if (this.taskRefreshTimer !== null) return;
    this.taskRefreshTimer = window.setTimeout(() => { this.taskRefreshTimer = null; void this.reloadTaskCatalog(); }, 100);
  }
  private scheduleTaskMidnightRefresh(): void {
    const tomorrow = new Date(); tomorrow.setHours(24, 0, 0, 50);
    this.taskMidnightTimer = window.setTimeout(() => { if (this.viewLifecycleAbortController.signal.aborted) return; this.renderTaskPages(); this.scheduleTaskMidnightRefresh(); }, tomorrow.getTime() - Date.now());
  }
  private showTaskError(message: string): void { this.taskLoadError = message; this.renderTaskPages(); }
  private async openTaskRunReport(id: string): Promise<void> {
    try { await this.plugin.openRunReport(id); } catch (error) { new Notice(failureText(error, ["“上报问题”未能打开。", "Report a problem could not be opened."], NEXT.retryOrReload, this.failureLanguage())); }
  }
  openReportConversationId(): string | undefined {
    if (this.taskUiMounted) return !this.taskEditor && this.taskNavigation.page.kind === "detail" ? this.taskNavigation.page.taskId : undefined;
    return this.plugin.settings.activeSessionId || undefined;
  }
  /** 智能判断只在两个时刻说话：首次开启、本月用完；只在对话详情里显示。 */
  private renderSmartJudgmentNotice(): void {
    const entry = this.currentTaskEntry();
    this.smartJudgmentNotice?.render(!!entry && !!this.taskDetailLoaded && !this.taskEditor && !this.taskDerivationInProgress && !this.currentInlineTask()
      && !this.isDispatchedTask(entry.conversationId), entry?.conversationId ?? "");
  }
  private resetTaskInterruption(): void {
    this.taskInterruption = undefined;
    const previous = this.taskInterruptionPresentation;
    if (!previous) return;
    this.taskInterruptionPresentation = undefined;
    disposeOriginControls(previous.element);
    previous.element.replaceChildren();
  }
  private renderTaskInterruptionContent(element: HTMLElement, id: string, input: Parameters<typeof renderTaskInterruption>[1]): void {
    const key = JSON.stringify([id, input]);
    if (this.taskInterruptionPresentation?.element === element && this.taskInterruptionPresentation.key === key) return;
    this.taskInterruptionPresentation = { element, key };
    const focused = element.ownerDocument.activeElement as HTMLElement | null;
    const action = focused && element.contains(focused) ? focused.dataset.action : undefined;
    renderTaskInterruption(element, input);
    if (action) Array.from(element.querySelectorAll<HTMLButtonElement>("[data-action]")).find(button => button.dataset.action === action)?.focus({ preventScroll: true });
  }
  private renderTaskInterruptionCard(): void {
    this.renderSmartJudgmentNotice();
    const element = this.taskInterruptionEl, entry = this.currentTaskEntry();
    if (!element) return;
    // The organization card owns both the explanation and the recovery action.
    if (this.currentInlineTask() || (entry && this.plugin.knowledgeSystemRecovery?.(entry.conversationId))) {
      element.hidden = true;
      return;
    }
    const activities = this.taskMaintenanceActivities ?? [], activity = entry ? maintenanceActivityForTask(entry, activities) : undefined;
    const interrupted = !!entry && taskState(taskEntryWithMaintenance(entry, activities)) === "interrupted";
    element.hidden = !interrupted || !this.taskDetailLoaded || !!this.taskEditor || this.taskDerivationInProgress;
    if (entry && !interrupted) { this.taskResumeErrors.delete(entry.conversationId); this.taskInterruption = undefined; }
    if (element.hidden || !entry) return;
    const id = entry.conversationId;
    if (activity) {
      const pending = this.taskSubmitting.has(`resume:${id}`) || this.plugin.isTaskResuming(id);
      const reason = this.taskResumeErrors.get(id) ?? this.plugin.getTaskResumeError(id) ?? activity.failures[0]?.message ?? "停止";
      this.renderTaskInterruptionContent(element, id, { pending, language: this.plugin.settings.settingsLanguage,
        userCopy: activity.taskKind === "upgrade" ? reason : maintenanceFailureText(reason, activity.currentPath, this.plugin.settings.settingsLanguage === "en"),
        buttonLabel: this.taskText("继续", "Continue"), onReport: () => this.openTaskRunReport(id), onResume: () => { void this.resumeInterruptedTask(id, false); } });
      return;
    }
    const settings = this.plugin.settings, reply = settings.taskWorkspace?.replyDrafts[id];
    const key = JSON.stringify([entry.piSessionId, entry.taskInterruptedAt, entry.taskStage, this.currentTaskAgent(), settings.knowledgeBase.folderBindings,
      reply?.selectedPermission ?? settings.defaultPermission, reply?.selectedMode, settings.memory?.useLongTermMemory,
      settings.settingsLanguage, settings.resources.catalog.map(resource => [resource.id, resource.enabled])]);
    const token = this.taskNavigation.token;
    let record = this.taskInterruption;
    // Keep success and failure alike for this visit. Files and tool state
    // can change while away, and earlier requests cannot own the next visit.
    if (!record || record.id !== id || record.key !== key || record.token !== token) {
      this.taskInterruption = record = { id, key, token };
      const current = record;
      const signal = this.viewLifecycleAbortController.signal;
      const stillCurrent = () => !signal.aborted && this.taskNavigation.token === token && !this.taskEditor && this.taskDetailLoaded
        && this.currentTaskEntry()?.conversationId === id && this.taskInterruption === current;
      const provider = this.selectedProviderSettingsId, model = this.selectedModel;
      // Opening a task only reads local records. It never starts recovery or a model.
      void this.plugin.readTaskInterruption(id).then(info => {
        if (!stillCurrent()) return;
        current.info = info;
        const draft = this.plugin.settings.taskWorkspace?.replyDrafts[id];
        if (!draft?.selectedProviderSettingsId && !draft?.selectedModel && !this.selectedModelExplicit
          && this.selectedProviderSettingsId === provider && this.selectedModel === model) {
          const target = this.plugin.taskToolCallRecovery?.(id, info)?.target;
          if (target && (target.providerSettingsId !== provider || target.modelId !== model)) {
            this.selectedProviderSettingsId = target.providerSettingsId; this.selectedModel = target.modelId;
            this.repairXiaoechoComposerSelection(); this.renderToolbar();
          }
        }
      }).catch(error => {
        if (stillCurrent()) {
          current.error = failureText(error, ["未能读取中断记录。", "The interruption details could not be read."], NEXT.continueTask, this.failureLanguage());
        }
      }).finally(() => {
        if (!stillCurrent()) {
          if (this.taskInterruption === current) this.taskInterruption = undefined;
          return;
        }
        const follow = this.isMessagesNearBottom();
        this.renderTaskInterruptionCard();
        if (follow) this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
      });
    }
    const pending = this.taskSubmitting.has(`resume:${id}`) || this.plugin.isTaskResuming(id);
    const recovery = this.plugin.taskToolCallRecovery?.(id, record.info);
    this.renderTaskInterruptionContent(element, id, { info: record.info,
      explanationAlreadyVisible: record.info?.reason === "tool_loop_limit" && this.plugin.settings.sessions.find(session => session.id === id)?.messages.some(message => message.text === TOOL_ROUND_STOP_MESSAGE),
      error: pending ? undefined : this.taskResumeErrors.get(id) ?? this.plugin.getTaskResumeError(id) ?? record.error,
      ...(recovery ? { explanation: recovery.message, buttonLabel: recovery.enable ? this.taskText("开启工具调用并继续", "Enable tools and continue") : this.taskText("继续", "Continue") } : {}),
      pending, language: this.plugin.settings.settingsLanguage, onReport: () => this.openTaskRunReport(id),
      onResume: () => { void this.resumeInterruptedTask(id, false); } });
  }
  private async resumeInterruptedTask(taskId: string, withComposer: boolean): Promise<void> {
    const key = `resume:${taskId}`;
    if (this.taskSubmitting.has(key) || this.plugin.isTaskResuming(taskId)) return;
    this.taskSubmitting.add(key); this.taskResumeErrors.delete(taskId);
    this.saveTaskComposerDraft(); this.renderTaskInterruptionCard();
    let item: QueuedTurnItem | null = null;
    let outcome: "running" | "completed" | "failed" | "cancelled" = "failed";
    try {
      if (withComposer) {
        item = await createQueuedTurnFromComposerRunner(this.createTurnRunnerContext(taskId), { allowLocalKnowledgeCommands: true,
          onError: message => this.taskResumeErrors.set(taskId, message) });
        if (!item || this.viewLifecycleAbortController.signal.aborted) return;
        item.clearComposerAfterPiAcceptance = true;
      }
      if (item && this.isComposerTransferCancelled(item.id)) return;
      outcome = await this.plugin.resumeTask(taskId, item?.text, item ?? undefined);
    } catch (error) {
      this.taskResumeErrors.set(taskId, failureText(error, ["任务未能继续执行。", "The task could not be continued."], NEXT.continueOrReport, this.failureLanguage()));
    } finally {
      if (item) this.onComposerTransferFinished(item, outcome);
      this.taskSubmitting.delete(key);
      if (!this.viewLifecycleAbortController.signal.aborted) { await this.reloadTaskCatalog(); this.renderToolbar(); }
    }
  }
  private renderTaskPages(): void {
    if (!this.taskListEl || !this.taskDetailEl || !this.taskEditorEl || !this.taskErrorEl || !this.taskInterruptionEl) return;
    const page = this.taskNavigation.page, agent = this.currentTaskAgent(), entry = this.currentTaskEntry();
    const inlineHost = inlineTaskHost(this.plugin), inline = this.currentInlineTask();
    const displayEntries = projectInlineTaskEntries(this.taskEntries.map(task => {
      const activity = maintenanceActivityForTask(task, this.taskMaintenanceActivities ?? []), entry = taskEntryWithMaintenance(task, this.taskMaintenanceActivities ?? []);
      return activity ? { ...entry, title: maintenanceTaskTitle(activity, this.plugin.settings.settingsLanguage === "en") } : entry;
    }), inlineHost?.service.list() ?? []).filter(task => task.status === "active")
      .map(task => companyRouterWaiting(this.plugin, task.conversationId) ? { ...task, taskStatus: "waiting" as const } : task);
    renderAgentRoster(this.tabBarEl, this.plugin.settings.agentRegistry.agents, displayEntries, agent.id,
      { onSelect: id => {
        const selected = this.plugin.settings.agentRegistry.agents.find(item => item.id === id);
        if (isExpertAgent(selected)) void this.plugin.openExpertConversation(id).catch(error => new Notice(failureText(error, ["专家对话未能打开。", "The expert conversation could not be opened."], NEXT.retryOrReload, this.failureLanguage())));
        else void this.openAgentTaskList(id);
      }, onCreate: () => this.openAgentEditor(), onHire: () => { void this.plugin.openExpertHall(); } }, this.plugin.settings.settingsLanguage);
    this.taskEditorEl.hidden = !this.taskEditor; this.taskListEl.hidden = !!this.taskEditor || page.kind !== "list";
    if (this.taskListEl.hidden) {
      this.taskPreviewController?.pause();
      disposeAgentTaskListWindow(this.taskListEl);
    }
    this.taskDetailEl.hidden = !!this.taskEditor || page.kind !== "detail";
    const interrupted = page.kind === "detail" && !!entry && taskState(entry) === "interrupted";
    this.inputEl.parentElement!.hidden = this.taskDerivationInProgress || !!this.taskEditor || page.kind === "detail" && !this.taskDetailLoaded;
    const readOnly = page.kind === "detail" && this.isDispatchedTask(page.taskId);
    this.inputEl.disabled = readOnly; this.inputEl.parentElement!.toggleClass("is-readonly", readOnly);
    if (readOnly) this.inputEl.placeholder = this.taskText("任务会话只能看，不能插话；有事回总助对话说", "Read-only task. Talk to the assistant instead.");
    this.renderTaskInterruptionCard();
    const ready = page.kind === "detail" && this.taskDetailLoaded && !this.taskEditor && !this.taskDerivationInProgress;
    this.messagesEl.parentElement!.hidden = !ready || !!inline;
    this.taskPlanDockEl.hidden = !ready || interrupted || !!inline; this.interactionDockEl.hidden = !ready || interrupted || !!inline;
    this.queueEl.hidden = !!this.taskEditor || !!inline;
    this.taskDetailEl.classList.toggle("is-inline-task", !!inline);
    if (this.inlineTaskBodyEl) this.inlineTaskBodyEl.hidden = !ready || !inline;
    if (ready && inline) this.inlineTaskDetail?.render(inline, inlineHost?.service.list() ?? [inline], agent, this.plugin.settings.settingsLanguage);
    const loading = this.taskDerivationInProgress || page.kind === "detail" && !this.taskDetailLoaded && !this.taskLoadError;
    disposeOriginControls(this.taskErrorEl); this.taskErrorEl.empty(); this.taskErrorEl.hidden = !this.taskLoadError && !loading;
    this.taskErrorEl.style.color = loading ? "var(--text-muted)" : "";
    if (loading) this.taskErrorEl.createSpan({ text: this.taskDerivationInProgress ? this.taskText("正在打开派生任务…", "Opening derived task…") : this.taskText("正在读取任务…", "Loading task…") });
    if (this.taskLoadError) {
      this.taskErrorEl.createSpan({ text: this.taskLoadError });
      const retry = createOriginButton(this.taskErrorEl, { text: this.taskText("重试", "Retry"), attr: { type: "button" } });
      if (page.kind === "detail") {
        const back = createOriginButton(this.taskErrorEl, { text: this.taskText("返回任务列表", "Back to tasks"), attr: { type: "button" } });
        back.onclick = () => void this.openAgentTaskList(agent.id);
      }
      retry.onclick = () => { this.taskLoadError = ""; if (page.kind === "detail") void this.openTaskDetail(page.taskId); else void this.reloadTaskCatalog(); };
    }
    if (this.taskEditor) return;
    if (page.kind === "list") {
      const previews = new Map<string, TaskPreviewRequest>();
      const scope = this.taskNavigation.token;
      renderAgentTaskList(this.taskListEl, agent, displayEntries, this.plugin.settings.sessions.filter(session => !inlineHost?.service.latestForTask(session.id)), {
        onTask: id => void this.openTaskDetail(id), onEdit: () => this.openAgentEditor(agent.id),
        onTaskMenu: (event, taskId) => { void openTaskMenu(this.plugin, event, taskId, () => this.refreshAgentTasks()); },
        summary: entry => this.companyCardSummary(entry) ?? this.taskSummaryText(entry, previews),
        status: entry => { const request = inlineHost?.service.latestForTask(entry.conversationId); return request ? inlineTaskStatus(request, this.plugin.settings.settingsLanguage) : undefined; },
        onRowsChanged: list => {
          if (this.viewLifecycleAbortController.signal.aborted || this.taskNavigation.token !== scope || this.taskListEl?.hidden) return;
          const mounted = new Set(Array.from(list.querySelectorAll<HTMLElement>("[data-task-id]"), row => row.dataset.taskId));
          for (const id of previews.keys()) if (!mounted.has(id)) previews.delete(id);
          this.taskPreviews.observe(list, scope, previews);
        },
        ...(agent.id === GENERAL_ASSISTANT_ID && this.plugin.companyService ? { section: (entry: TaskEntry) => entry.companyRole === "router" && entry.projectId ? "project" as const : "chat" as const } : {})
      }, Date.now(), this.plugin.settings.settingsLanguage);
    }
    else if (entry) renderTaskDetailHeader(this.taskDetailHeaderEl!, agent, entry, () => void this.openAgentTaskList(entry.agentId ?? GENERAL_ASSISTANT_ID), this.plugin.settings.settingsLanguage, this.taskMaintenanceActivities ?? [], () => this.stopTurn().catch(error => { new Notice(failureText(error, ["任务未能停止。", "The task could not be stopped."], NEXT.retryOrReload, this.failureLanguage())); }),
      inline ? { subtitle: `${agent.name} · ${inlineNoteName(inline.path)}`, status: inlineTaskStatus(inline, this.plugin.settings.settingsLanguage), state: inlineTaskState(inline) }
        : companyRouterWaiting(this.plugin, entry.conversationId) ? { subtitle: agent.name, status: this.taskText("等你回应", "Waiting for you"), state: "waiting" } : undefined, {
        export: async () => exportDesktopRunReport(this.app, this.plugin.getVaultPath(), await this.plugin.captureRunReport(entry.conversationId), this.plugin.settings.settingsLanguage === "en"),
        report: () => this.plugin.openRunReport(entry.conversationId),
        life: inline ? undefined : this.plugin.life
      });
    else {
      disposeOriginControls(this.taskDetailHeaderEl!); this.taskDetailHeaderEl!.empty();
      this.taskDetailHeaderEl!.createDiv({ cls: "echoink-task-detail-header", text: this.taskText("任务详情", "Task details") });
    }
    this.updateInputPlaceholder();
    this.renderInlineComposer();
    this.renderComposerTransfers();
  }
  /** Dispatched task composers are read-only; their original approval buttons remain available. */
  private isDispatchedTask(taskId: string): boolean { return !!this.plugin.companyService?.dispatchOf(taskId); }
  /** Project cards show the same counts as the project page: 里程碑 x/y · who is working. */
  private companyCardSummary(entry: TaskEntry): string | undefined {
    const company = this.plugin.companyService; if (!company) return undefined;
    const project = company.projectForRouter(entry.conversationId);
    if (!project) return companyRouterWaiting(this.plugin, entry.conversationId) ? "员工等你定" : undefined;
    if (project.status === "proposed") return `待开工 · ${project.plan.length} 件活`;
    const c = projectCounts(company.doc, project), head = `里程碑 ${c.milestonesDone}/${c.milestonesTotal}`;
    if (project.status === "done") return `${head} · 已结项`;
    if (c.tasksWaiting || companyRouterWaiting(this.plugin, entry.conversationId)) return `${head} · 等你定`;
    const names = company.doc.dispatches.filter(d => d.projectId === project.id && d.status === "running").map(d => this.plugin.settings.agentRegistry.agents.find(a => a.id === d.agentId)?.name ?? d.agentId);
    return `${head} · ${names.length ? names.join("、") + " 在做" : "排队中"}`;
  }
  private taskSummaryText(entry: TaskEntry, previews?: Map<string, TaskPreviewRequest>): string {
    const inline = inlineTaskHost(this.plugin)?.service.latestForTask(entry.conversationId);
    if (inline) return inlineTaskSummary(inline);
    const activity = maintenanceActivityForTask(entry, this.taskMaintenanceActivities ?? []);
    if (activity) return maintenanceActivityText(activity, this.plugin.settings.settingsLanguage === "en");
    const pending = this.plugin.getConversationRunService().pendingInteractions.get(entry.conversationId);
    const session = this.sessionById(entry.conversationId);
    const language = this.plugin.settings.settingsLanguage;
    if (pending || session?.messages.length) return taskSummary(entry, session ?? undefined, language, pending);
    if (taskSummaryNeedsProjection(entry)) {
      const id = entry.conversationId;
      const key = JSON.stringify([language, entry.piSessionId, entry.updatedAt, entry.taskMetadataUpdatedAt, entry.taskStatus,
        entry.taskStartedAt, entry.taskCompletedAt, entry.taskInterruptedAt, entry.taskStage, entry.pendingResponse?.runId]);
      const summary = this.taskPreviews.get(id, key);
      if (summary !== undefined) return summary;
      previews?.set(id, { key, read: async () => taskSummary(entry, await this.plugin.readPiConversationProjection(id), language) });
    }
    return taskSummary(entry, undefined, language);
  }
  private taskText(zh: string, en: string): string { return conversationUiText(this.plugin.settings.settingsLanguage, zh, en); }
  /** Failure copy must still render when settings are not loaded yet (or in host stubs). */
  private failureLanguage(): string { return this.plugin?.settings?.settingsLanguage ?? "zh-CN"; }

  private renderInlineComposer(): boolean {
    if (!this.taskUiMounted || !this.toolbarEl || !this.inputEl) return false;
    const request = this.currentInlineTask();
    this.rootEl.classList.toggle("has-inline-task", !!request);
    if (!request) {
      this.inlineComposerKey = "";
      const presets = this.inputEl.parentElement?.querySelector<HTMLElement>(".echoink-inline-task-presets");
      if (presets) { disposeOriginControls(presets); presets.remove(); }
      return false;
    }
    const hasPresets = request.versions.length > 0 && ["pending", "confirmed"].includes(request.status);
    const key = `${request.taskId}:${this.plugin.settings.settingsLanguage}:${hasPresets}:${JSON.stringify(inlineTaskHost(this.plugin)?.generationAccess?.())}`;
    if (this.inlineComposerKey !== key || !this.toolbarEl.querySelector(".echoink-inline-task-send")) {
      this.inlineComposerKey = key;
      const old = this.inputEl.parentElement?.querySelector<HTMLElement>(".echoink-inline-task-presets");
      if (old) { disposeOriginControls(old); old.remove(); }
      if (hasPresets) {
        const presets = ownedDiv(this.inputEl.ownerDocument); presets.className = "echoink-inline-task-presets";
        this.inputEl.parentElement!.insertBefore(presets, this.inputEl);
        for (const text of [this.taskText("再短一点", "Make it shorter"), this.taskText("换个语气", "Change the tone")]) {
          const button = createOriginButton(presets, { cls: "echoink-inline-task-action", text, attr: { type: "button" } });
          button.onclick = () => { this.inputEl.value = text; this.onInputChanged(); this.inputEl.focus(); };
        }
      }
      disposeOriginControls(this.toolbarEl); this.toolbarEl.empty();
      renderInlineGenerationGate(this.toolbarEl, inlineTaskHost(this.plugin), this.plugin.settings.settingsLanguage);
      const row = this.toolbarEl.createDiv({ cls: "echoink-inline-task-composer-actions" });
      const send = row.createEl("button", { cls: "codex-send-button codex-composer-send-button is-send-action echoink-inline-task-send", attr: { type: "button", "aria-label": this.taskText("发送", "Send") } });
      setIcon(send.createSpan({ cls: "codex-composer-send-icon-wrap", attr: { "aria-hidden": "true" } }), "arrow-up");
      send.onclick = () => { void this.sendMessage(); };
    }
    const send = this.toolbarEl.querySelector<HTMLButtonElement>(".echoink-inline-task-send")!;
    const submitting = this.taskSubmitting.has(`inline-reply:${request.taskId}`);
    send.disabled = submitting || !this.inputEl.value.trim(); send.setAttribute("aria-busy", String(submitting));
    this.queueEl.hidden = true;
    return true;
  }

  private async sendInlineTaskReply(request: InlineRequest): Promise<void> {
    const host = inlineTaskHost(this.plugin), text = this.inputEl.value, key = `inline-reply:${request.taskId}`;
    if (!host || !text.trim() || this.inlineComposerComposing || this.taskSubmitting.has(key)) return;
    const annotations = composerSelectionAnnotations(this.inputEl), owner = request.taskId;
    this.taskSubmitting.add(key); this.renderInlineComposer();
    try {
      await host.runtime.reply(request.taskId, text, annotations);
      const active = !this.viewLifecycleAbortController.signal.aborted && this.currentInlineTask()?.taskId === owner;
      if (active && this.inputEl.value === text
        && selectionAnnotationsMatch(composerSelectionAnnotations(this.inputEl), annotations)) {
        this.inputEl.value = ""; restoreSelectionDraft(this.inputEl, emptySelectionDraft()); this.saveTaskComposerDraft();
        this.renderAttachments();
      } else if (!active) {
        const page = { kind: "detail", taskId: owner } as const, draft = this.taskNavigation.draft(page);
        if (draft.text === text && selectionAnnotationsMatch(draft.annotations ?? [], annotations)) {
          this.taskNavigation.save({ ...draft, text: "", annotations: [], annotationFragments: [] }, page);
          const stored = this.composerSessionDrafts.get(owner);
          if (stored?.text === text && selectionAnnotationsMatch(stored.annotations.annotations, annotations)) {
            this.composerSessionDrafts.set(owner, { ...stored, text: "", annotations: emptySelectionDraft() });
          }
          this.plugin.getConversationRunService().scheduleSave();
        }
      }
    } catch (error) { new Notice(failureText(error, ["消息未能发送，内容已保留。", "The message could not be sent; your text has been kept."], NEXT.resendOrTest, this.failureLanguage())); }
    finally {
      this.taskSubmitting.delete(key);
      if (!this.viewLifecycleAbortController.signal.aborted) this.refreshInlineTasks();
    }
  }

  get onboardingAgentAnchor(): HTMLElement | null { return this.rootEl.querySelector<HTMLElement>(".echoink-agent-roster") ?? this.taskEditorEl ?? this.rootEl; }
  openOnboardingAgentEditor(): HTMLElement | null {
    this.openAgentEditor(undefined, true);
    return this.taskEditorEl?.querySelector<HTMLElement>(".echoink-agent-editor-header") ?? this.taskEditorEl ?? null;
  }
  async submitOnboardingAgentEditor(): Promise<void> {
    if (!this.taskEditorOnboarding || !this.taskEditor) throw new Error(this.taskText("新建表单尚未就绪。请重试。", "The new Agent form is not ready. Try again."));
    await this.taskEditor.submitOnboarding();
  }
  requestOnboardingEditorLeave(done: () => void): void {
    if (!this.taskEditorOnboarding || !this.taskEditor) { done(); return; }
    this.taskEditor.requestLeave(() => { this.taskEditor?.dispose(); this.taskEditor = undefined; this.taskEditorOnboarding = false; this.renderTaskPages(); done(); });
  }
  /** Workbench setup reminders land on one editor field, with the rest of the editor intact. */
  openAgentEditorField(agentId: string, field: "persona"): void {
    this.openAgentEditor(agentId);
    const input = this.taskEditorEl?.querySelector<HTMLTextAreaElement>(`[data-field="${field}"]`);
    input?.scrollIntoView({ block: "center" }); input?.focus({ preventScroll: true });
  }
  private openAgentEditor(agentId?: string, onboarding = false): void {
    if (this.taskEditorOnboarding && this.taskEditor) {
      // The roster's + points at the form already on screen. Never replace a
      // pending guided editor with a normal editor and lose its completion.
      if (!agentId) { this.taskEditor.element?.querySelector<HTMLElement>("input")?.focus(); return; }
      this.requestOnboardingEditorLeave(() => { this.plugin.hideEchoInkOnboardingWorkspaceCard(); this.openAgentEditor(agentId, onboarding); });
      return;
    }
    const plugin = this.plugin;
    this.saveTaskComposerDraft(); this.rememberTaskListPosition(); this.closeComposerMenus();
    this.taskEditorReturnPage = this.taskNavigation.page;
    this.taskEditor?.dispose();
    this.taskEditorOnboarding = onboarding;
    this.taskEditor = new AgentEditorController({
      onboarding, confirmLeave: onboarding,
      get settings() { return plugin.settings; }, draftCacheKey: this.plugin, app: this.app,
      loadResources: () => this.plugin.buildRuntimeEchoInkResourceCatalog(),
      saveAgent: (agent, moduleIds, baseline) => onboarding ? this.plugin.saveOnboardingAgentDefinition(agent, moduleIds) : this.plugin.saveAgentDefinition(agent, moduleIds, baseline),
      deleteAgent: async id => { await this.plugin.deleteAgent(id); this.taskEditorReturnPage = { kind: "list", agentId: GENERAL_ASSISTANT_ID }; await this.reloadTaskCatalog(); },
      dismissExpert: async id => { await this.plugin.dismissExpert(id); this.taskEditorReturnPage = { kind: "list", agentId: GENERAL_ASSISTANT_ID }; await this.reloadTaskCatalog(); },
      showExpertAbout: id => this.plugin.showExpertAbout(id),
      expertSubmission: { service: plugin.experts.content.submissions, readSkill: path => plugin.app.vault.adapter.read(path) },
      getDeleteCounts: id => this.plugin.getAgentDeleteCounts(id),
      getCapabilityAvailability: id => this.taskCapabilityAvailability(id),
      onClose: id => {
        const target = this.taskEditorReturnPage; this.taskEditor?.dispose(); this.taskEditor = undefined; this.taskEditorOnboarding = false;
        if (onboarding) {
          if (id) void this.openAgentTaskList(id).then(() => this.plugin.showEchoInkOnboardingCompletion());
          else { this.plugin.hideEchoInkOnboardingWorkspaceCard(); void this.openAgentTaskList(GENERAL_ASSISTANT_ID); }
          return;
        }
        if (id && id !== agentId) void this.openAgentTaskList(id);
        else if (target?.kind === "detail") void this.openTaskDetail(target.taskId);
        else void this.openAgentTaskList(target?.agentId ?? GENERAL_ASSISTANT_ID);
      }
    });
    this.taskEditor.open(agentId); this.taskEditor.render(this.taskEditorEl!); this.renderTaskPages();
  }
  private taskCapabilityAvailability(id: string): { available: boolean; reason?: string } {
    return this.plugin.getAgentCapabilityAvailability(id, this.currentEchoInkResourceCatalog());
  }

  private readonly workbenchSignalFlights = new Map<string, Promise<string>>();
  companyCardAccess(taskId: string): { permission: PermissionMode; mode: UiMode } {
    const active = this.plugin.settings.activeSessionId === taskId && (!this.taskUiMounted
      || this.taskNavigation.page.kind === "detail" && this.taskNavigation.page.taskId === taskId);
    const draft = this.plugin.settings.taskWorkspace?.replyDrafts[taskId];
    const previous = this.plugin.getConversationRunService().lastTurnOptions.get(taskId);
    return { permission: active ? this.selectedPermission : draft?.selectedPermission ?? previous?.permission ?? this.plugin.settings.defaultPermission,
      mode: active ? this.selectedMode : draft?.selectedMode ?? previous?.mode ?? this.plugin.settings.defaultMode };
  }
  knowledgeSystemWorkspaceAccess(taskId: string): import("../harness/pi-native/pi-workspace-access").PiWorkspaceAccess {
    const active = this.taskNavigation.page.kind === "detail" && this.taskNavigation.page.taskId === taskId;
    const draft = this.plugin.settings.taskWorkspace?.replyDrafts[taskId];
    return { permission: active ? this.selectedPermission : draft?.selectedPermission ?? this.plugin.settings.defaultPermission,
      mode: active ? this.selectedMode : draft?.selectedMode ?? this.plugin.settings.defaultMode, memoryMode: "no_memory" };
  }
  async startKnowledgeSystemConversation(taskId: string, prompt: string): Promise<void> {
    const session = this.sessionById(taskId);
    if (!session) throw new Error("梳理会话尚未打开。");
    const inputEl = ownedEl(this.inputEl.ownerDocument, "textarea"); inputEl.value = prompt;
    const adapter = Object.create(this.createTurnRunnerContext(taskId)) as CodexViewTurnContext;
    Object.defineProperties(adapter, { inputEl: { value: inputEl }, attachments: { value: [] }, selectedSkill: { value: null }, drawingRequested: { value: false },
      ensureSession: { value: () => session }, onComposerTransferStarted: { value: undefined }, onComposerTransferFinished: { value: undefined } });
    const item = await createQueuedTurnFromComposerRunner(adapter, { allowLocalKnowledgeCommands: false });
    if (!item || !await validateTaskTurnBeforeCreation(adapter, item)) throw new Error("请检查模型和工作区设置后继续梳理。");
    const outcome = await this.plugin.getConversationRunService().start(item, "composer");
    if (outcome !== "running" && outcome !== "completed") throw new Error("梳理未启动，可以继续重试。");
  }
  startModulePromptTask(moduleId: import("../agents/types").AgentModuleId, prompt: string, englishDiarySourcePath?: string): Promise<string> {
    const owner = requireModuleOwner(this.plugin.settings.agentRegistry, moduleId);
    const key = newId("module-task");
    return this.createWorkbenchSignalTask(owner.id, { id: 1, key, moduleId, icon: "bot", description: prompt.slice(0, 64), prompt,
      source: { version: 1, signalId: 1, businessKey: key, moduleId, objects: [], prompt, capturedAt: Date.now() } }, undefined, true, englishDiarySourcePath);
  }
  startWorkbenchSignalTask(agentId: string, signal: WorkbenchSignal, onboardingScope?: Extract<import("../harness/pi-native/contracts").PiKnowledgeMaintenanceScope, { mode: "batch" }>): Promise<string> {
    const existing = this.workbenchSignalFlights.get(signal.key);
    if (existing) return existing;
    const flight = Promise.resolve().then(() => this.createWorkbenchSignalTask(agentId, signal, onboardingScope))
      .finally(() => { if (this.workbenchSignalFlights.get(signal.key) === flight) this.workbenchSignalFlights.delete(signal.key); });
    this.workbenchSignalFlights.set(signal.key, flight);
    return flight;
  }

  private async createWorkbenchSignalTask(agentId: string, signal: WorkbenchSignal, onboardingScope?: Extract<import("../harness/pi-native/contracts").PiKnowledgeMaintenanceScope, { mode: "batch" }>, modulePrompt = false, englishDiarySourcePath?: string): Promise<string> {
    if (!this.plugin.settings.agentRegistry.agents.some(agent => agent.id === agentId)) throw new Error(this.taskText("该 Agent 已删除。", "This Agent no longer exists."));
    if (!onboardingScope && requireModuleOwner(this.plugin.settings.agentRegistry, signal.moduleId).id !== agentId) throw new Error("负责人已变化，请重新发起。");
    this.saveTaskComposerDraft();
    const draft: StoredSession = { id: newId("workbench-draft"), agentId, title: "", cwd: this.plugin.getVaultPath(), messages: [], createdAt: 0, updatedAt: 0 };
    const options = { ...withAgentModel(this.plugin.settings, agentId, this.currentTurnOptions(draft)), ...(onboardingScope ? { mode: "agent" as const, permission: "workspace-write" as const } : {}) };
    const provider = this.plugin.settings.apiProviders.find(value => value.id === options.providerSettingsId);
    if (!provider || !getApiProviderModel(provider, options.model) || !apiProviderHasUsableCredential(provider, this.plugin.settings.openAICodexCredential) || validateApiProvider(provider).length) {
      throw new WorkbenchSetupRequired(this.taskText("先配置可用的模型。", "Set up an available model first."), "models");
    }
    if (options.mode === "plan") throw new WorkbenchSetupRequired(this.taskText("先切换到 Agent 模式，再交给它执行。", "Switch to Agent mode before assigning this task."), "conversation");
    // A data-only Composer preserves unsent text, files and references in every existing task.
    const inputEl = ownedEl(this.inputEl.ownerDocument, "textarea"); inputEl.value = signal.prompt;
    const adapter = Object.create(this) as CodexViewTurnContext;
    Object.defineProperties(adapter, {
      inputEl: { value: inputEl }, attachments: { value: [] }, selectedSkill: { value: null }, drawingRequested: { value: false },
      ensureSession: { value: () => draft }, currentTurnOptions: { value: () => options },
      onComposerTransferStarted: { value: undefined }, onComposerTransferFinished: { value: undefined }
    });
    let failure = this.taskText("任务尚未发送，请检查对话栏设置后重试。", "The task was not sent. Check the conversation settings and try again.");
    const item = await createQueuedTurnFromComposerRunner(adapter, { allowLocalKnowledgeCommands: false, onError: message => { failure = message; } });
    if (!item || !await validateTaskTurnBeforeCreation(adapter, item)) throw new Error(failure);
    if (!modulePrompt) item.prefillSource = JSON.stringify(signal.source);
    if (englishDiarySourcePath) { await this.plugin.validateEnglishDiaryTaskSource(englishDiarySourcePath); item.englishDiarySourcePath = englishDiarySourcePath; }
    if (onboardingScope) item.maintenanceScope = structuredClone(onboardingScope);
    const entry = await this.plugin.createPiConversation({ conversationId: newId("conversation"), title: signal.description,
      agentId, cwd: this.plugin.getVaultPath(), defaultMemoryMode: "normal" });
    const session = createPiConversationShell(this.sessionHost(), entry);
    this.plugin.settings.sessions.push(session); item.sessionId = session.id;
    const previousPage = { ...this.taskNavigation.page };
    try {
      // Expose the new card before runtime preparation/acceptance, which may do
      // disk IO. The old conversation keeps its own run, queue and saved draft.
      await this.plugin.setPiConversationTaskMetadata(session.id, { taskStatus: "running", taskStartedAt: Date.now(), businessKey: signal.source.businessKey });
      this.plugin.notifyHomeSurfacesChanged();
      await this.reloadTaskCatalog(); await this.openTaskDetail(session.id);
      const outcome = await this.plugin.getConversationRunService().start(item, "composer");
      if (outcome === "running") item.piUserEntryAccepted = true;
      if (!item.piUserEntryAccepted) throw new Error(this.plugin.getTaskResumeError(session.id) ?? failure);
      return session.id;
    } catch (error) {
      if (!item.piUserEntryAccepted) {
        await this.plugin.setPiConversationStatus(session.id, "deleted");
        this.plugin.settings.sessions = this.plugin.settings.sessions.filter(value => value.id !== session.id);
        this.plugin.notifyHomeSurfacesChanged();
        if (this.taskNavigation.page.kind === "detail" && this.taskNavigation.page.taskId === session.id) {
          if (previousPage.kind === "detail") await this.openTaskDetail(previousPage.taskId);
          else if (previousPage.kind === "list") await this.openAgentTaskList(previousPage.agentId);
        }
      }
      throw error;
    }
  }

  async startPdfNavigationTask(input: PdfNavigationStart): Promise<string> {
    await this.plugin.validatePdfNavigationStart(input);
    this.saveTaskComposerDraft();
    // A separate data-only Composer prevents a navigation action from sending another task's draft.
    const inputEl = ownedEl(this.inputEl.ownerDocument, "textarea");
    const choices = ["提取原文", ...(input.options.translation ? [`翻译为${input.options.translationLanguage || "中文"}`] : []),
      ...(input.options.reading ? ["精读"] : []), ...(input.options.summary ? ["摘要"] : [])];
    inputEl.value = `PDF 精读：处理「${input.attachment.name}」，本次选择：${choices.join("、")}。请保存并核对实际成果。`;
    const draft: StoredSession = { id: newId("pdf-draft"), title: "", cwd: this.plugin.getVaultPath(), messages: [], createdAt: 0, updatedAt: 0 };
    const adapter = Object.create(this) as CodexViewTurnContext;
    Object.defineProperties(adapter, {
      inputEl: { value: inputEl }, attachments: { value: [{ ...input.attachment }] }, selectedSkill: { value: null }, drawingRequested: { value: false },
      ensureSession: { value: () => draft }, currentTurnOptions: { value: () => this.currentTurnOptions(draft) }
    });
    let failure = "PDF 尚未发送，请检查模型和工作区权限。";
    const item = await createQueuedTurnFromComposerRunner(adapter, { allowLocalKnowledgeCommands: false, onError: message => { failure = message; } });
    if (!item) throw new Error(failure);
    if (item.turnOptions.permission === "read-only" || item.turnOptions.mode === "plan") throw new Error("处理 PDF 需要可写工作区和 Agent 模式，请调整对话栏权限后重试。");
    if (!await validateTaskTurnBeforeCreation(adapter, item)) throw new Error(failure);
    const document = item.preparedDocuments?.[0];
    if (!document || document.transport !== "tool_reference" || !document.attachmentId) throw new Error("PDF 附件未准备好，尚未创建任务。");
    const request = freezePdfTaskRequest({ jobId: crypto.randomUUID(), attachmentId: document.attachmentId,
      name: document.attachment.name, sourceFingerprint: document.sha256, byteLength: document.bytes.length,
      originalDirectory: input.originalDirectory, options: { ...input.options, summary: input.options.summary === true } });
    if (!request) throw new Error("PDF 选项无效，请重新选择。");
    item.pdfTaskRequest = request;
    await this.plugin.validatePdfNavigationStart(input);
    const owner = requireModuleOwner(this.plugin.settings.agentRegistry, "pdf-reading");
    item.turnOptions = withAgentModel(this.plugin.settings, owner.id, item.turnOptions);
    const entry = await this.plugin.createPiConversation({ conversationId: newId("conversation"), title: input.attachment.name,
      agentId: owner.id, cwd: this.plugin.getVaultPath(), defaultMemoryMode: "normal" });
    const session = createPiConversationShell(this.sessionHost(), entry);
    this.plugin.settings.sessions.push(session); item.sessionId = session.id;
    try {
      const outcome = await this.plugin.getConversationRunService().start(item, "composer");
      if (outcome === "running") item.piUserEntryAccepted = true;
      if (!item.piUserEntryAccepted) throw new Error("PDF 任务尚未受理，请检查输入区提示后重试。");
      await this.reloadTaskCatalog();
      await this.openTaskDetail(session.id);
      return session.id;
    } catch (error) {
      if (!item.piUserEntryAccepted) {
        await this.plugin.setPiConversationStatus(session.id, "deleted");
        this.plugin.settings.sessions = this.plugin.settings.sessions.filter(value => value.id !== session.id);
      }
      throw error;
    }
  }

  generationEntryReason(): string | null {
    if (this.taskUiMounted && (this.taskNavigation.page.kind !== "detail" || !this.taskDetailLoaded || this.taskEditor)) return "请先打开一个任务。";
    const session = this.ensureSession();
    const run = this.plugin.getConversationRunService().runs.get(session.id);
    return run?.running || run?.flight ? "等这一轮结束。" : null;
  }

  openGenerationModal(templateId?: string): void {
    if (!Platform.isDesktopApp) return;
    const reason = this.generationEntryReason(); if (reason) { new Notice(reason); return; }
    const session = this.ensureSession(), service = getGenerationService(this.plugin);
    new GenerationModal(this.plugin, { sourcePaths: service.sourcesFromSession(session), sessionId: session.id, templateId, service,
      turnOptions: () => this.currentTurnOptions(session), onSubmit: async (request, options) => {
        const outcome = await service.submit(session.id, request, options);
        if (outcome !== "running" && outcome !== "completed") throw new Error("生成尚未提交，请检查模型和当前任务状态后重试。");
        this.renderMessages({ forceBottom: true }); this.renderToolbar();
      } }).open();
  }

  openGenerationForPath(path: string): void {
    if (!Platform.isDesktopApp) return;
    const service = getGenerationService(this.plugin);
    const owner = this.plugin.getWorkbenchModuleOwner("knowledge-base");
    if (!owner) { this.plugin.openModuleOwnerPicker("knowledge-base", async () => this.openGenerationForPath(path)); return; }
    const draft: StoredSession = { id: "generation-draft", title: "", agentId: owner.id, cwd: this.plugin.getVaultPath(), messages: [], createdAt: 0, updatedAt: 0 };
    new GenerationModal(this.plugin, { sourcePaths: service.sourcesFromPath(path), service, turnOptions: () => withAgentModel(this.plugin.settings, draft.agentId, this.currentTurnOptions(draft)),
      onSubmit: async (request, options) => {
        const reason = service.disabledReason({ ...options, outputKind: request.outputKind }); if (reason) throw new Error(reason);
        this.saveTaskComposerDraft();
        const owner = requireModuleOwner(this.plugin.settings.agentRegistry, "knowledge-base");
        const entry = await this.plugin.createPiConversation({ conversationId: newId("conversation"), title: `用「${request.template.name}」生成`, agentId: owner.id,
          cwd: this.plugin.getVaultPath(), defaultMemoryMode: "normal" });
        const session = createPiConversationShell(this.sessionHost(), entry); this.plugin.settings.sessions.push(session);
        let accepted = false;
        try {
          const outcome = await service.submit(session.id, request, options);
          accepted = outcome === "running" || outcome === "completed";
          if (!accepted) throw new Error("生成尚未提交，请检查模型和工作区权限后重试。");
          try { await this.reloadTaskCatalog(); await this.openTaskDetail(session.id); }
          catch (error) { new Notice(failureText(error, ["生成已开始，但任务页未能打开。", "Generation started, but the task page could not be opened."], ["请在任务列表中打开该任务。", "Open it from the task list."], this.failureLanguage())); }
        } catch (error) {
          if (!accepted) { await this.plugin.setPiConversationStatus(session.id, "deleted"); this.plugin.settings.sessions = this.plugin.settings.sessions.filter(item => item.id !== session.id); }
          throw error;
        }
      } }).open();
  }

  private async sendNewAgentTask(retryItem?: QueuedTurnItem): Promise<void> {
    if (this.taskDerivationInProgress) return;
    const page = this.taskNavigation.page;
    if (page.kind !== "list" || this.taskEditor) return;
    const key = this.taskNavigation.draftKey, token = this.taskNavigation.token;
    if (this.taskSubmitting.has(key)) return;
    this.composerConversationTargets.delete(key);
    this.taskSubmitting.add(key); this.saveTaskComposerDraft();
    const { prefillSource, englishDiarySourcePath } = retryItem ?? this.taskNavigation.draft(page);
    let created: StoredSession | undefined, item: QueuedTurnItem | null = null;
    let submissionOutcome: "running" | "failed" = "failed";
    try {
      // This data-only Composer adapter prepares files and references before a Conversation exists.
      const context = this.createTurnRunnerContext(key);
      item = retryItem ?? await createQueuedTurnFromComposerRunner(context, { allowLocalKnowledgeCommands: true });
      if (item) item.englishDiarySourcePath = englishDiarySourcePath;
      if (!item || !await validateTaskTurnBeforeCreation(context, item) || this.viewLifecycleAbortController.signal.aborted || this.isComposerTransferCancelled(item.id)) return;
      item.prefillSource = prefillSource;
      const entry = await this.plugin.createPiConversation({ conversationId: newId("conversation"), title: item.text.trim().slice(0, 64) || item.attachments[0]?.name || this.taskText("新任务", "New task"),
        agentId: page.agentId, cwd: this.plugin.getVaultPath(), defaultMemoryMode: "normal", ...this.routerCardMetadata(page.agentId, prefillSource) });
      created = createPiConversationShell(this.sessionHost(), entry); this.plugin.settings.sessions.push(created);
      item.sessionId = created.id; item.clearComposerAfterPiAcceptance = true;
      this.composerConversationTargets.set(key, created.id); this.rehomeComposerQueue(key, created.id);
      const transfer = this.composerTransfers.get(item.id); if (transfer) transfer.snapshot.sessionId = created.id;
      if (this.isComposerTransferCancelled(item.id)) throw new Error(this.taskText("发送已停止", "Sending stopped"));
      this.taskDraftOrigins.set(item.id, key);
      const outcome = await this.plugin.getConversationRunService().start(item, "composer");
      if (outcome === "running") item.piUserEntryAccepted = true;
      if (item.piUserEntryAccepted) {
        submissionOutcome = "running";
        if (!item.composerDraftTransferred) consumeAcceptedTaskDraft(this.plugin.settings.taskWorkspace, key, item);
        const reply = this.plugin.settings.taskWorkspace.replyDrafts[created.id];
        this.plugin.settings.taskWorkspace.replyDrafts[created.id] = { ...(reply ?? { text: "", attachments: [] }), selectedMode: reply?.selectedMode ?? item.turnOptions.mode };
        const nextDraft = this.taskNavigation.draft(page);
        if (!nextDraft.text.trim() && !nextDraft.attachments.length) {
          this.taskNavigation.save({ ...nextDraft, selectedMode: "agent" }, page);
          if (this.composerDraftOwner === key) this.selectedMode = "agent";
        }
        this.plugin.getConversationRunService().scheduleSave();
        await this.reloadTaskCatalog();
        if (token === this.taskNavigation.token && !this.viewLifecycleAbortController.signal.aborted) await this.openTaskDetail(created.id, true);
      } else {
        this.rehomeComposerQueue(created.id, key); this.composerConversationTargets.delete(key);
        await this.plugin.setPiConversationStatus(created.id, "deleted");
        this.plugin.settings.sessions = this.plugin.settings.sessions.filter(session => session.id !== created!.id);
        if (outcome === "failed") this.showTaskError(this.plugin.getTaskResumeError(created.id) ?? this.taskText("消息尚未发送，请检查输入区提示后重试。", "The message was not sent. Check the Composer notice and try again."));
      }
    } catch (error) {
      if (created && !item?.piUserEntryAccepted) {
        this.rehomeComposerQueue(created.id, key); this.composerConversationTargets.delete(key);
        await this.plugin.setPiConversationStatus(created.id, "deleted").catch(cleanupError => console.error("Unaccepted task cleanup failed", cleanupError));
        this.plugin.settings.sessions = this.plugin.settings.sessions.filter(session => session.id !== created!.id);
      }
      this.showTaskError(item?.piUserEntryAccepted
        ? failureText(error, ["消息已发送，但状态未能刷新。", "The message was sent, but its status could not be refreshed."], ["请点击“重试”刷新，无需重新发送。", "Click Retry to refresh; no need to resend."], this.failureLanguage())
        : failureText(error, ["消息未能发送。", "The message could not be sent."], NEXT.resendOrTest, this.failureLanguage()));
    } finally {
      if (item) { this.onComposerTransferFinished(item, submissionOutcome); this.taskDraftOrigins.delete(item.id); }
      this.taskSubmitting.delete(key); this.scheduleTaskCatalogRefresh();
    }
  }

  private composerDraftOwner = "";
  private readonly composerConversationTargets = new Map<string, string>();
  private rehomeComposerQueue(from: string, to: string): void {
    const paused = this.turnQueue.isSessionQueuePaused(from);
    for (const item of this.turnQueue.itemsForSession(from)) { this.turnQueue.enqueue({ ...item, sessionId: to }); this.turnQueue.removeQueuedItem(from, item.id); }
    if (paused) this.turnQueue.pauseSessionQueue(to);
  }
  private get composerTransfers() { return this.plugin.getConversationRunService().composerSubmissions.records; }
  private readonly cancelledComposerTransfers = new Set<string>();
  private activeComposerTransfer(): boolean {
    const owner = this.composerDraftOwner || this.plugin.settings.activeSessionId;
    return [...this.composerTransfers.values()].some(transfer => transfer.owner === owner && transfer.phase === "preparing");
  }
  isComposerTransferCancelled(id: string): boolean { return this.cancelledComposerTransfers.has(id) || this.composerTransfers.get(id)?.cancelled === true; }
  onComposerTransferStarted(item: Readonly<QueuedTurnItem>): void {
    const follow = !this.activeComposerTransfer() && !this.plugin.getConversationRunService().isTurnActive(item.sessionId);
    const owner = this.composerDraftOwner || item.sessionId;
    if (this.taskUiMounted) {
      const draft = this.taskNavigation.draft();
      Object.assign(item, { prefillSource: draft.prefillSource, englishDiarySourcePath: draft.englishDiarySourcePath });
    }
    this.plugin.getConversationRunService().composerSubmissions.begin(item.id, owner, { ...item }, {
      text: this.inputEl.value, annotations: snapshotSelectionDraft(this.inputEl),
      attachments: this.attachments.map(value => ({ ...value })), noteMentions: composerNoteMentionSelections(this.inputEl), drawingRequested: this.drawingRequested, selectedSkill: this.selectedSkill
    });
    this.clearComposerDraft();
    if (this.taskUiMounted) this.saveTaskComposerDraft();
    this.renderAttachments(); this.renderToolbar(); this.renderComposerTransfers();
    if (follow) this.followComposerSubmission(item.id);
  }
  private followComposerSubmission(id: string): void {
    if (!this.messagesEl || this.taskUiMounted && (this.taskNavigation.page.kind !== "detail" || !this.taskDetailLoaded)) return;
    this.messageListRenderer.followComposerSubmission(id);
    this.messageScrollFollow.followLatest(this.messagesEl, options => {
      // The animation already moves scrollTop. Only a virtual window change
      // needs new nodes between its initial and final layout.
      if (!options.viewportOnly || this.messageListRenderer.needsVirtualRowsRender()) this.renderMessages(options);
    });
  }
  private removeComposerTransfer(id: string): void {
    this.messageListRenderer.clearComposerReadingAnchor(id);
    this.composerTransfers.delete(id);
    this.rootEl?.querySelectorAll<HTMLElement>("[data-composer-transfer]").forEach(node => { if (node.dataset.composerTransfer === id) node.remove(); });
  }
  onComposerTransferFinished(item: Readonly<QueuedTurnItem>, outcome: "running" | "completed" | "failed" | "cancelled" | "queued"): void {
    const transfer = this.composerTransfers.get(item.id);
    if (!transfer) return;
    if (!transfer.cancelled && (outcome === "failed" || outcome === "completed") && !item.piUserEntryAccepted && transfer.phase !== "accepted") {
      const message = outcome === "completed" ? this.taskText("任务已恢复，但补充内容尚未发送。请重试。", "The task was restored, but this additional message was not sent. Retry.")
        : transfer.error ?? this.plugin.getTaskResumeError(item.sessionId) ?? joinErrorCopy(["消息未能发送。", "The message could not be sent."], NEXT.resendOrTest, this.failureLanguage());
      this.plugin.getConversationRunService().composerSubmissions.fail(item.id, message);
      this.turnQueue.pauseSessionQueue(item.sessionId);
      this.turnQueue.pauseSessionQueue(transfer.owner);
      this.renderToolbar(); this.renderQueue(); this.renderComposerTransfers(); return;
    }
    if (item.piUserEntryAccepted || transfer.phase === "accepted") {
      this.plugin.getConversationRunService().composerSubmissions.accept(item.id, { userEntryId: item.piUserEntryId ?? transfer.userEntryId, turnId: item.piProductRunId ?? transfer.turnId });
      this.renderComposerTransfers(); return;
    }
    this.removeComposerTransfer(item.id);
    const target = this.composerConversationTargets.get(transfer.owner);
    if (outcome === "queued" && target && target !== item.sessionId) {
      this.rehomeComposerQueue(item.sessionId, target); Object.assign(item, { sessionId: target });
    }
    if (!item.piUserEntryAccepted && outcome !== "queued" && outcome !== "running" && outcome !== "completed") {
      this.turnQueue.pauseSessionQueue(target ?? transfer.owner);
      const active = transfer.owner === (this.composerDraftOwner || this.plugin.settings.activeSessionId);
      const otherTransfer = [...this.composerTransfers.values()].some(value => value.owner === transfer.owner && value.phase === "preparing" && !value.queued);
      const newer = otherTransfer || (active ? Boolean(this.inputEl.value.trim() || this.attachments.length || this.drawingRequested || this.selectedSkill
        || composerNoteMentionSelections(this.inputEl).length || composerSelectionAnnotations(this.inputEl).length)
        : Boolean(this.composerSessionDrafts.get(transfer.owner)?.text.trim() || this.composerSessionDrafts.get(transfer.owner)?.attachments.length
          || this.composerSessionDrafts.get(transfer.owner)?.drawingRequested || this.composerSessionDrafts.get(transfer.owner)?.selectedSkill || this.composerSessionDrafts.get(transfer.owner)?.noteMentions.length
          || this.composerSessionDrafts.get(transfer.owner)?.annotations.annotations.length));
      if (!newer) {
        this.composerSessionDrafts.set(transfer.owner, transfer.draft);
        if (active) {
          this.inputEl.value = transfer.draft.text; this.attachments = transfer.draft.attachments;
          this.drawingRequested = transfer.draft.drawingRequested === true; this.selectedSkill = transfer.draft.selectedSkill; restoreSelectionDraft(this.inputEl, transfer.draft.annotations);
          clearComposerNoteMentions(this.inputEl);
          for (const mention of transfer.draft.noteMentions) addComposerNoteMentionSelection(this.inputEl, mention);
          this.renderAttachments(); if (this.taskUiMounted) {
            this.taskNavigation.save({ text: transfer.draft.text, attachments: transfer.draft.attachments,
              prefillSource: transfer.snapshot.prefillSource, englishDiarySourcePath: transfer.snapshot.englishDiarySourcePath });
            this.saveTaskComposerDraft();
          }
        } else if (this.taskUiMounted) {
          const page: TaskPage = transfer.owner.startsWith("agent:") ? { kind: "list", agentId: transfer.owner.slice(6) } : { kind: "detail", taskId: transfer.owner };
          this.taskNavigation.save({ text: transfer.draft.text, attachments: transfer.draft.attachments,
            prefillSource: transfer.snapshot.prefillSource, englishDiarySourcePath: transfer.snapshot.englishDiarySourcePath,
            annotations: transfer.draft.annotations.annotations, annotationFragments: transfer.draft.annotations.fragments, noteMentions: [...transfer.draft.noteMentions], drawingRequested: transfer.draft.drawingRequested, selectedSkill: transfer.draft.selectedSkill }, page);
        }
      } else {
        const retained = { ...item, prefillSource: item.prefillSource ?? transfer.snapshot.prefillSource, englishDiarySourcePath: item.englishDiarySourcePath ?? transfer.snapshot.englishDiarySourcePath, sessionId: transfer.owner.startsWith("agent:") ? transfer.owner : item.sessionId };
        if (!this.turnQueue.itemsForSession(retained.sessionId).some(value => value.id === item.id)) this.turnQueue.enqueueFront(retained);
        this.turnQueue.pauseSessionQueue(retained.sessionId);
      }
      new Notice(this.taskText(transfer.cancelled ? "发送已停止，输入已保留" : "发送失败，输入已保留", transfer.cancelled ? "Sending stopped. Your input was kept." : "Sending failed. Your input was kept."));
    }
    this.cancelledComposerTransfers.delete(item.id); this.renderToolbar(); this.renderQueue();
  }
  private composerTransferPreviewMounted = false;
  private renderComposerTransfers(): void {
    if (!this.rootEl) return;
    if (!this.composerTransfers.size && !this.composerTransferPreviewMounted) return;
    const follow = this.messageListRenderer.followingComposerSubmission && !this.messagesBottomFollowPaused
      && !this.messageScrollFollow.animating && this.isMessagesAtBottom();
    this.rootEl.querySelectorAll("[data-composer-transfer]").forEach(node => node.remove());
    this.composerTransferPreviewMounted = false;
    const owner = this.composerDraftOwner || this.plugin.settings.activeSessionId;
    const host = this.taskUiMounted && this.taskNavigation.page.kind === "list" ? this.taskListEl : this.messagesEl;
    if (!host) return;
    for (const [id, transfer] of this.composerTransfers) {
      if (transfer.owner !== owner && !(transfer.phase === "accepted" && transfer.snapshot.sessionId === owner)) continue;
      if (transfer.phase === "accepted") this.messageListRenderer.acceptComposerSubmission(id, transfer);
      const session = this.sessionById(transfer.snapshot.sessionId);
      const visibleDetail = !this.taskUiMounted || this.taskNavigation.page.kind === "detail" && this.taskDetailLoaded;
      const projectedUser = session?.messages.find(message => message.role === "user" && (piEntryIdFromProjectedMessageId(message.id) === transfer.userEntryId
        || transfer.turnId && message.runId === transfer.turnId));
      const renderedUser = visibleDetail && Array.from(this.messagesEl?.querySelectorAll<HTMLElement>('[data-message-role="user"][data-message-id]') ?? [])
        .some(node => node.dataset.messageId === projectedUser?.id);
      if (transfer.phase === "accepted" && transfer.userEntryId && renderedUser) {
        this.messageListRenderer.acceptComposerSubmission(id, transfer);
        this.composerTransfers.delete(id); continue;
      }
      const element = renderComposerSubmission(host, transfer.queued && transfer.phase !== "failed" ? { ...transfer, queued: false } : transfer, { text: transfer.snapshot.text || transfer.snapshot.attachments.map(value => value.name).join("、"),
        renderProcess: parent => this.messageListRenderer.renderComposerPreparation(parent, transfer.id, transfer.stages, {
          language: this.plugin.settings.settingsLanguage, agentIdentity: this.plugin.getEchoInkAgentIdentityView(),
          openNote: path => { void this.app.workspace.openLinkText(path, ""); }, readMemory: (id, revision) => this.plugin.readEchoInkPersonalMemorySource(id, revision), onMeasure: () => this.messageListRenderer.refreshComposerLayout()
        }),
        showProcess: transfer.phase !== "accepted" || this.plugin.getConversationRunService().isTurnActive(transfer.snapshot.sessionId), language: this.plugin.settings.settingsLanguage, userClass: "codex-message codex-message-user codex-ai-elements-message is-user codex-message-type-user",
        retry: () => this.retryComposerTransfer(id), edit: () => this.editComposerTransfer(id),
        button: (parent, text, action) => { const button = createOriginButton(parent, { text, attr: { type: "button" } }); button.onclick = () => { void Promise.resolve(action()).catch(error => new Notice(failureText(error, ACTION_FAILED, NEXT.retry, this.failureLanguage()))); }; }
      });
      if (host === this.messagesEl) element.dataset.messageTail = "true";
      this.composerTransferPreviewMounted = true;
    }
    this.messageListRenderer.refreshComposerLayout();
    if (follow && host === this.messagesEl) this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }
  private async retryComposerTransfer(id: string): Promise<void> {
    const submissions = this.plugin.getConversationRunService().composerSubmissions;
    const transfer = submissions.records.get(id);
    if (!transfer || transfer.phase !== "failed") return;
    const service = this.plugin.getConversationRunService();
    if (service.isTurnActive(transfer.snapshot.sessionId) || service.isResuming(transfer.snapshot.sessionId)
      || this.taskSubmitting.has(transfer.owner) || [...this.composerTransfers.values()].some(value => value.id !== id && value.owner === transfer.owner && value.phase === "preparing")) {
      new Notice(this.taskText("请等待当前回复或准备完成后重试。", "Wait for the current reply or preparation before retrying.")); return;
    }
    if (!submissions.retry(id)) return;
    this.followComposerSubmission(id);
    if (transfer.owner.startsWith("agent:")) { await this.sendNewAgentTask(transfer.snapshot); return; }
    let outcome: QueuedTurnOutcome = "failed";
    try {
      outcome = this.sessionById(transfer.snapshot.sessionId)?.taskStatus === "interrupted"
        ? await this.plugin.resumeTask(transfer.snapshot.sessionId, transfer.snapshot.text, transfer.snapshot)
        : await this.plugin.getConversationRunService().start(transfer.snapshot, "composer");
    }
    finally { this.onComposerTransferFinished(transfer.snapshot, outcome); }
  }
  private editComposerTransfer(id: string): void {
    const transfer = this.composerTransfers.get(id);
    if (!transfer || transfer.phase !== "failed") return;
    if (this.inputEl.value.trim() || this.attachments.length || this.drawingRequested || this.selectedSkill || composerNoteMentionSelections(this.inputEl).length || composerSelectionAnnotations(this.inputEl).length) {
      new Notice(this.taskText("输入框中已有新的草稿，该消息已保留。请先处理当前草稿。", "Finish your current draft first. This message has been kept.")); return;
    }
    const draft = transfer.draft, options = transfer.snapshot.turnOptions;
    this.inputEl.value = draft.text; this.attachments = draft.attachments.map(value => ({ ...value }));
    this.selectedSkill = draft.selectedSkill; this.drawingRequested = draft.drawingRequested === true;
    restoreSelectionDraft(this.inputEl, draft.annotations); clearComposerNoteMentions(this.inputEl);
    for (const mention of draft.noteMentions) addComposerNoteMentionSelection(this.inputEl, mention);
    this.selectedProviderSettingsId = options.providerSettingsId ?? ""; this.selectedModel = options.model;
    this.selectedPermission = options.permission; this.selectedMode = options.mode;
    if (this.taskUiMounted) this.saveTaskComposerDraft();
    this.removeComposerTransfer(id); this.renderAttachments(); this.renderToolbar(); this.inputEl.focus();
  }
  private readonly composerSessionDrafts = new Map<string, ComposerSessionDraft>();
  switchComposerDraft(sessionId: string): void {
    if (!this.inputEl || this.composerDraftOwner === sessionId) return;
    const previous = this.composerDraftOwner || this.plugin.settings.activeSessionId;
    if (previous && previous !== sessionId) this.composerSessionDrafts.set(previous, { text: this.inputEl.value, annotations: snapshotSelectionDraft(this.inputEl), attachments: this.attachments.map((item) => ({ ...item })), noteMentions: composerNoteMentionSelections(this.inputEl), drawingRequested: this.drawingRequested, selectedSkill: this.selectedSkill });
    this.composerDraftOwner = sessionId;
    this.selectedMode = this.plugin.settings.taskWorkspace?.replyDrafts[sessionId]?.selectedMode ?? "agent";
    const draft = this.composerSessionDrafts.get(sessionId);
    this.inputEl.value = draft?.text ?? "";
    restoreSelectionDraft(this.inputEl, draft?.annotations ?? emptySelectionDraft());
    this.attachments = draft?.attachments.map((item) => ({ ...item })) ?? [];
    this.drawingRequested = draft?.drawingRequested === true;
    this.selectedSkill = draft?.selectedSkill ?? null;
    clearComposerNoteMentions(this.inputEl);
    for (const mention of draft?.noteMentions ?? []) addComposerNoteMentionSelection(this.inputEl, mention);
    this.renderAttachments();
  }
  clearAcceptedComposerDraft(item: Readonly<QueuedTurnItem>): void {
    if (item.composerDraftTransferred) return;
    if (this.taskUiMounted && this.viewLifecycleAbortController.signal.aborted) {
      consumeAcceptedTaskDraft(this.plugin.settings.taskWorkspace, this.taskDraftOrigins.get(item.id) ?? item.sessionId, item);
      this.plugin.getConversationRunService().scheduleSave(); return;
    }
    const owner = this.composerDraftOwner || this.plugin.settings.activeSessionId;
    const draftOwner = this.taskDraftOrigins.get(item.id) ?? item.sessionId;
    if (this.taskUiMounted) {
      const page: TaskPage = draftOwner.startsWith("agent:") ? { kind: "list", agentId: draftOwner.slice(6) } : { kind: "detail", taskId: draftOwner };
      if (this.taskNavigation.draft(page).prefillSource !== item.prefillSource
        || this.taskNavigation.draft(page).englishDiarySourcePath !== item.englishDiarySourcePath) return;
    }
    const active = owner === draftOwner;
    const stored = active ? null : this.composerSessionDrafts.get(draftOwner);
    if (!active && !stored) return;
    const text = active ? this.inputEl.value : stored!.text;
    const annotations = active ? composerSelectionAnnotations(this.inputEl) : stored!.annotations.annotations;
    const attachments = active ? this.attachments : stored!.attachments;
    const mentions = active ? composerNoteMentionSelections(this.inputEl) : stored!.noteMentions;
    const skill = active ? this.selectedSkill : stored!.selectedSkill;
    if ((item.composerTextSnapshot === undefined ? text.trim() !== item.text : text !== item.composerTextSnapshot) || !selectionAnnotationsMatch(annotations, item.selectionAnnotations ?? [])
      || Boolean(active ? this.drawingRequested : stored!.drawingRequested) !== Boolean(item.turnOptions?.drawingRequested)
      || (skill?.id ?? null) !== (item.skill?.id ?? null)
      || mentions.length !== (item.noteMentions?.length ?? 0) || mentions.some((mention, index) => mention.vaultRelativePath !== item.noteMentions?.[index].vaultRelativePath)
      || attachments.length !== item.attachments.length || attachments.some((attachment, index) => {
        const other = item.attachments[index];
        return attachment.type !== other.type || attachment.name !== other.name || attachment.path !== other.path || attachment.mimeType !== other.mimeType || attachment.sizeBytes !== other.sizeBytes;
      })) return;
    if (active) this.clearComposerDraft();
    else this.composerSessionDrafts.set(draftOwner, { text: "", annotations: emptySelectionDraft(), attachments: [], noteMentions: [], selectedSkill: null });
    if (this.taskUiMounted) {
      const page: TaskPage = draftOwner.startsWith("agent:") ? { kind: "list", agentId: draftOwner.slice(6) } : { kind: "detail", taskId: draftOwner };
      if (active) this.saveTaskComposerDraft();
      else this.taskNavigation.save({ text: "", attachments: [] }, page);
      this.plugin.getConversationRunService().scheduleSave();
    }
  }
  selectionAnnotationRecords(includeHidden = false): SelectionAnnotation[] {
    const active = this.inputEl ? selectionDraft(this.inputEl).annotations : [];
    if (!includeHidden) return active;
    return [...active, ...[...this.composerSessionDrafts].filter(([id]) => id !== this.composerDraftOwner).flatMap(([, draft]) => draft.annotations.annotations)];
  }
  addSelectionAnnotation(capture: SelectionCapture, action: { id: string; template: string }): SelectionAnnotation {
    this.ensureSession();
    if (!this.composerDraftOwner) this.composerDraftOwner = this.plugin.settings.activeSessionId;
    const annotation = appendSelectionAnnotation(this.inputEl, capture, action, this.plugin.settings.settingsLanguage === "en");
    this.onInputChanged(); this.renderAttachments(); this.focusInput(); return annotation;
  }
  focusSelectionAnnotations(): void { this.attachmentsEl?.querySelector<HTMLButtonElement>(".echoink-annotation-trigger")?.focus(); }
  refreshSelectionAnnotationSummary(): void { this.renderAttachments(); }
  private rootEl!: HTMLElement;
  private tabBarEl!: HTMLElement;
  private messagesEl!: HTMLElement;
  private virtualListEl!: HTMLElement;
  private jumpToLatestEl!: HTMLButtonElement;
  private turnNavigatorEl!: HTMLElement;
  private taskPlanDockEl!: HTMLElement;
  private interactionDockEl!: HTMLElement;
  private workspaceEl!: HTMLElement;
  private inputEl!: HTMLTextAreaElement;
  private promptEnhanceReviewEl!: HTMLElement;
  private toolbarEl!: HTMLElement;
  private contextEl!: HTMLElement;
  private contextRingEl!: HTMLElement;
  private contextPanelEl: HTMLElement | null = null;
  private contextPanelCleanup: (() => void) | null = null;
  private contextPanelReposition: (() => void) | null = null;
  private contextPanelOpen = false;
  private skillMenuEl!: HTMLElement;
  private knowledgeCommandMenuEl!: HTMLElement;
  private resourcePanelEl!: HTMLElement;
  private resourcePanelAnchorEl!: HTMLButtonElement;
  private resourcePanelOpen = false;
  private resourcePanelResources: EchoInkResource[] = [];
  private mcpPanelEl!: HTMLElement;
  private attachmentsEl!: HTMLElement;
  private queueEl!: HTMLElement;
  private get conversationRuns(): Map<string, ConversationRunState> { return this.plugin.getConversationRunService().runs; }
  private runSubscriptionDispose?: () => void;
  private get currentConversationRun(): ConversationRunState | undefined {
    if (this.taskUiMounted && this.taskEditor) return undefined;
    if (this.taskUiMounted && this.taskNavigation.page.kind === "list") {
      const key = this.taskNavigation.draftKey;
      const target = this.taskSubmitting.has(key) ? this.composerConversationTargets.get(key) : undefined;
      return target ? this.conversationRuns.get(target) : undefined;
    }
    return this.conversationRuns.get(this.plugin.settings.activeSessionId);
  }
  private get running(): boolean {
    return Boolean(this.currentConversationRun?.running || this.currentConversationRun?.queueStartInProgress || this.activeComposerTransfer());
  }
  private get activeRunId(): string { return this.currentConversationRun?.activeRunId ?? ""; }
  private get activeRunKind(): "chat" | "" { return this.currentConversationRun?.activeRunKind ?? ""; }
  private get activeRunSessionId(): string { return this.running ? this.plugin.settings.activeSessionId : ""; }
  private get activeTurnId(): string { return this.currentConversationRun?.activeTurnId ?? ""; }
  private get runningSessionIds(): ReadonlySet<string> {
    return new Set([...this.conversationRuns].filter(([, run]) => run.running || run.queueStartInProgress).map(([id]) => id));
  }
  private promptEnhancerRunning = false;
  private promptEnhancerRunId = "";
  private promptEnhancerTurnId = "";
  private sessionSaveTimer: number | null = null;
  private readonly messageScrollFollow = new MessageScrollFollowController();
  private knowledgeBaseRunProgressTimer: number | null = null;
  private messageListRenderer = new CodexMessageListRenderer();
  private turnNavigator: TurnNavigator | null = null;
  private readonly taskPlanDock = new TaskPlanDockController();
  private readonly interactionDock = new InteractionDockController();
  private get pendingInteractionsBySession(): Map<string, Readonly<EchoInkTurnInteraction>> { return this.plugin.getConversationRunService().pendingInteractions; }
  private drawingRequested = false;
  private selectedSkill: EchoInkResource | null = null;
  private attachments: StoredAttachment[] = [];
  private selectedProviderSettingsId = "";
  private selectedModel = "";
  private selectedReasoning: ReasoningEffort | undefined;
  private selectedModelExplicit = false;
  private selectedPermission: PermissionMode;
  private selectedMode: UiMode;
  private xiaoechoCatalogDispose?: () => void;
  private skillsRequested = false;
  private viewLifecycleGeneration = 0;
  private viewLifecycleAbortController = new AbortController();
  private get turnQueue(): RuntimeTurnQueue { return this.plugin.getConversationRunService().turnQueue; }
  private migrationMode = false;
  private migrationSuccessor: CodexView | null = null;
  private guidedSessionStartInProgress = false;
  private draggedQueueItemId = "";
  private homeAttentionFrameTimer: number | null = null;
  private homeAttentionFrameGeneration = 0;
  private get turnRunnerContext(): CodexViewTurnContext { return this.createTurnRunnerContext(this.ensureSession().id); }
  private readonly promptEnhancerRunnerContext: CodexViewPromptEnhanceContext;

  get messagesBottomFollowPaused(): boolean {
    return this.messageScrollFollow.paused;
  }

  set messagesBottomFollowPaused(paused: boolean) {
    this.messageScrollFollow.paused = paused;
  }

  constructor(leaf: WorkspaceLeaf, private readonly plugin: CodexForObsidianPlugin) {
    super(leaf);
    this.selectedProviderSettingsId = plugin.settings.activeApiProviderId;
    this.selectedModel = plugin.settings.defaultModel;
    repairComposerXiaoechoSelection(this.composerHost());
    this.selectedPermission = plugin.settings.defaultPermission;
    this.selectedMode = plugin.settings.taskWorkspace?.replyDrafts[plugin.settings.activeSessionId]?.selectedMode ?? "agent";
    this.promptEnhancerRunnerContext = this.createPromptEnhancerRunnerContext();
  }

  private attachmentHost(): CodexAttachmentHost { return this as unknown as CodexAttachmentHost; }
  private sessionHost(): CodexSessionHost { return this as unknown as CodexSessionHost; }
  private workspaceHost(): CodexWorkspaceHost { return this as unknown as CodexWorkspaceHost; }
  private composerHost(): CodexComposerHost { return this as unknown as CodexComposerHost; }
  private messageHost(): CodexMessageHost { return this as unknown as CodexMessageHost; }
  private headerHost(): CodexHeaderHost { return this as unknown as CodexHeaderHost; }
  private turnLifecycleHost(sessionId = this.plugin.settings.activeSessionId): CodexTurnLifecycleHost {
    return ((view: this) => {
      const state = this.conversationRun(sessionId);
      const host: CodexTurnLifecycleHost = {
        turnWatchdogOwner: state,
        get plugin() { return view.plugin; },
        get running() { return state.running; }, set running(value) { state.running = value; },
        get activeRunId() { return state.activeRunId; }, set activeRunId(value) { state.activeRunId = value; },
        get activeRunKind() { return state.activeRunKind; }, set activeRunKind(value) { state.activeRunKind = value; },
        get activeRunSessionId() { return state.activeRunSessionId; }, set activeRunSessionId(value) { state.activeRunSessionId = value; },
        get activeTurnId() { return state.activeTurnId; }, set activeTurnId(value) { state.activeTurnId = value; },
        get turnWatchdog() { return state.turnWatchdog; }, set turnWatchdog(value) { state.turnWatchdog = value; },
        cancelPendingTurn: () => state.controller.abort(),
        clearTurnWatchdog: () => clearTurnWatchdogAction(host),
        clearActiveRun: () => view.clearConversationRun(sessionId, state),
        applyStatus: () => view.applyStatus(),
        activeRunSession: () => view.sessionById(sessionId) ?? view.ensureSession(),
        pauseQueueForSession: (id) => view.pauseQueueForSession(id),
        finishThinkingMessage: (session, status) => view.finishThinkingMessage(session, status),
        finishRunningProcessMessages: (session, status) => view.finishRunningProcessMessages(session, status),
        addMessageToSession: (session, message) => view.addMessageToSession(session, message),
        afterTurnSettled: (id, succeeded) => view.afterTurnSettled(id, succeeded)
      };
      return host;
    })(this);
  }

  private conversationRun(sessionId: string): ConversationRunState { return this.plugin.getConversationRunService().stateFor(sessionId); }
  private clearConversationRun(sessionId: string, state: ConversationRunState): void { this.plugin.getConversationRunService().clearActiveRun(sessionId, state); }
  private shellHost(): CodexViewShellHost { return this as unknown as CodexViewShellHost; }

  private createTurnRunnerContext(sessionId: string): CodexViewTurnContext {
    return ((view: this) => {
      const state = this.conversationRun(sessionId);
      const lifecycle = this.turnLifecycleHost(sessionId);
      let composerTransferId = "";
      const context: CodexViewTurnContext = {
        get lifecycleSignal() { return view.viewLifecycleAbortController.signal; }, get app() { return view.app; }, get plugin() { return view.plugin; }, get running() { return state.running; }, set running(value) { state.running = value; }, get activeRunId() { return state.activeRunId; }, set activeRunId(value) { state.activeRunId = value; }, get activeRunKind() { return state.activeRunKind; }, set activeRunKind(value) { state.activeRunKind = value; }, get activeRunSessionId() { return state.activeRunSessionId; }, set activeRunSessionId(value) { state.activeRunSessionId = value; }, get activeTurnId() { return state.activeTurnId; }, set activeTurnId(value) { state.activeTurnId = value; },
        get turnQueue() { return view.turnQueue; }, get queueStartInProgress() { return state.queueStartInProgress; }, set queueStartInProgress(value) { state.queueStartInProgress = value; if (!value && !state.running) view.clearConversationRun(sessionId, state); }, get turnStartedAt() { return state.turnStartedAt; }, set turnStartedAt(value) { state.turnStartedAt = value; }, get inputEl() { return view.inputEl; }, get attachments() { return view.attachments; }, get drawingRequested() { return view.drawingRequested; }, get selectedSkill() { return view.selectedSkill; }, get selectedProviderSettingsId() { return view.selectedProviderSettingsId; }, set selectedProviderSettingsId(value) { view.selectedProviderSettingsId = value; }, get selectedModel() { return view.selectedModel; }, set selectedModel(value) { view.selectedModel = value; }, get messagesBottomFollowPaused() { return view.messagesBottomFollowPaused; }, set messagesBottomFollowPaused(value) { view.messagesBottomFollowPaused = value; },
        applyStatus: () => view.applyStatus(), armTurnWatchdog: (timeoutMs, timeoutText) => armTurnWatchdogAction(lifecycle, timeoutMs, timeoutText), clearTurnWatchdog: () => clearTurnWatchdogAction(lifecycle), clearActiveRun: () => view.clearConversationRun(sessionId, state), renderToolbar: () => view.renderToolbar(), diagnoseCodexFailure: (error, model) => view.diagnoseCodexFailure(error, model), ensureSession: () => view.sessionById(sessionId) ?? view.ensureSession(), composerStateForSession: (session) => view.composerStateForSession(session), enqueueComposerDraft: () => enqueueComposerDraftRunner(context), resumeQueuedTurns: (sessionId) => view.resumeQueuedTurns(sessionId), stopTurn: () => view.stopTurn(), pauseQueueForSession: (sessionId) => view.pauseQueueForSession(sessionId),
        onComposerTransferStarted: item => { composerTransferId = item.id; view.onComposerTransferStarted(item); },
        onComposerTransferPrepared: item => { const transfer = view.composerTransfers.get(item.id); if (transfer) transfer.snapshot = { ...item }; },
        onComposerTransferError: (id, message) => { const transfer = view.composerTransfers.get(id); if (transfer) transfer.error = message; },
        onPiRunFailure: message => view.plugin.getConversationRunService().composerSubmissions.captureFailure(composerTransferId, message),
        onComposerTransferFinished: (item, outcome) => view.onComposerTransferFinished(item, outcome),
        isComposerTransferCancelled: id => view.isComposerTransferCancelled(id),
        clearAcceptedComposerDraft: (item) => view.clearAcceptedComposerDraft(item),
        createQueuedTurnFromComposer: (options) => createQueuedTurnFromComposerRunner(context, options), startQueuedTurnItem: (item, source) => view.startQueuedTurnItem(item, source), startQueuedTurnItemSafely: (item, source) => view.startQueuedTurnItemSafely(item, source), afterTurnSettled: (sessionId, succeeded) => view.afterTurnSettled(sessionId, succeeded), startNextQueuedTurn: (sessionId) => view.startNextQueuedTurn(sessionId), startChatTurn: (session, item, source) => view.startChatTurn(session, item, source), clearComposerDraft: () => { if (!view.viewLifecycleAbortController.signal.aborted && (view.composerDraftOwner || view.plugin.settings.activeSessionId) === sessionId) view.clearComposerDraft(); },
        ensureChatWorkspaceSelected: (session) => view.ensureChatWorkspaceSelected(session), currentTurnOptions: (session) => view.currentTurnOptions(session), sessionById: (sessionId) => view.sessionById(sessionId), renderQueue: () => view.renderQueue(), renderTabs: () => view.renderTabs(), renderMessages: (options) => view.renderMessages(options), renderMessagesIfActive: (session, updatedMessage) => view.renderMessagesIfActive(session, updatedMessage), setPendingInteraction: (sessionId, interaction, expectedTurnId) => view.setPendingInteraction(sessionId, interaction, expectedTurnId), ensureThinkingMessage: (session, title, text) => view.ensureThinkingMessage(session, title, text), dismissThinkingMessage: (session) => view.dismissThinkingMessage(session), attachTurnIdToRun: (session, turnId) => view.attachTurnIdToRun(session, turnId), finishThinkingMessage: (session, status) => view.finishThinkingMessage(session, status), finishRunningProcessMessages: (session, status) => view.finishRunningProcessMessages(session, status), finishPlanMessage: (session) => view.finishPlanMessage(session), addMessageToSession: (session, message) => view.addMessageToSession(session, message), moveMessageToEnd: (session, messageId) => view.moveMessageToEnd(session, messageId), fillKnowledgeBaseCommand: (command) => view.fillKnowledgeBaseCommand(command)
      } satisfies CodexViewTurnContext;
      return context;
    })(this);
  }

  private createPromptEnhancerRunnerContext(): CodexViewPromptEnhanceContext {
    return ((view: this) => {
      return {
        get plugin() { return view.plugin; }, get normalTaskRunning() { return view.runningSessionIds.size > 0; }, get inputEl() { return view.inputEl; }, get promptEnhanceReviewEl() { return view.promptEnhanceReviewEl; }, get promptEnhancerRunning() { return view.promptEnhancerRunning; }, set promptEnhancerRunning(value) { view.promptEnhancerRunning = value; }, get promptEnhancerRunId() { return view.promptEnhancerRunId; }, set promptEnhancerRunId(value) { view.promptEnhancerRunId = value; }, get promptEnhancerTurnId() { return view.promptEnhancerTurnId; }, set promptEnhancerTurnId(value) { view.promptEnhancerTurnId = value; },
        captureViewLifecycle: () => view.captureViewLifecycle(), applyStatus: () => view.applyStatus(), renderToolbar: () => view.renderToolbar(), onInputChanged: () => view.onInputChanged(), focusInput: () => view.focusInput()
      } satisfies CodexViewPromptEnhanceContext;
    })(this);
  }


  getViewType(): string {
    return VIEW_TYPE_CODEX;
  }

  getDisplayText(): string {
    return "Codex";
  }

  getIcon(): string {
    return "feather";
  }

  refreshPersonalizationUi(): void {
    if (!this.rootEl || !this.messagesEl || this.viewLifecycleAbortController.signal.aborted) return;
    updateCodexHeaderIdentity(
      this.rootEl,
      this.plugin.getEchoInkAgentIdentityView()
    );
    this.renderMessages({ preserveScroll: true });
  }

  refreshLanguage(): void {
    if (!this.rootEl) return;
    refreshViewShellCopy(this.shellHost());
    this.turnNavigator?.refreshLanguage();
    this.renderTabs();
    this.renderMessages({ preserveScroll: true });
    this.renderToolbar();
    const skillQuery = knowledgeCommandQueryForInput(this.inputEl.value);
    if (skillQuery !== null && this.knowledgeCommandMenuEl?.hasClass("is-visible")) {
      this.renderKnowledgeCommandMatches(skillQuery);
    }
    const session = this.sessionById(this.plugin.settings.activeSessionId) ?? this.ensureSession();
    this.renderTaskPlanDock(session);
    this.renderInteractionDock(session);
    if (this.mcpPanelEl?.hasClass("is-visible")) void this.loadMcpPanel();
  }

  async onOpen(): Promise<void> {
    this.taskPreviewController?.pause();
    this.pressFeedbackDispose?.(); this.pressFeedbackDispose = bindPressFeedback(this.contentEl);
    this.viewLifecycleAbortController?.abort();
    this.viewLifecycleGeneration = (
      Number.isSafeInteger(this.viewLifecycleGeneration)
        ? this.viewLifecycleGeneration
        : 0
    ) + 1;
    this.viewLifecycleAbortController = new AbortController();
    const signal = this.viewLifecycleAbortController.signal;
    const desktopTasks = !Platform.isMobile && !!this.plugin.settings.agentRegistry;
    let catalogSource: Promise<readonly TaskEntry[]> | undefined;
    this.xiaoechoCatalogDispose?.();
    if (!Platform.isMobile) {
      this.xiaoechoCatalogDispose = subscribeXiaoechoCatalogChanges(() => {
        if (signal.aborted) return;
        this.repairXiaoechoComposerSelection();
        if (this.toolbarEl) this.renderToolbar();
      });
      void this.plugin.refreshXiaoechoCatalog?.();
    }
    try {
      try {
        catalogSource = desktopTasks ? this.plugin.listPiConversations() : undefined;
        const catalogEntries = await catalogSource;
        if (signal.aborted) return;
        await refreshPiConversationShellsAction(this.sessionHost(), { createIfEmpty: !desktopTasks, catalogEntries });
      } catch (error) {
        catalogSource = undefined;
        console.error("Pi Conversation Catalog refresh failed", error);
        new Notice(
          failureText(error, ["未能读取会话列表。", "The conversation list could not be loaded."], NEXT.retryOrReload, this.failureLanguage())
        );
      }
      if (signal.aborted) return;
      const initialConversation = desktopTasks ? null : await ensureInitialConversationAction(this.sessionHost());
      if (signal.aborted) return;
      this.render();
      this.register(this.plugin.getConversationRunService().composerSubmissions.subscribe(() => { if (!this.viewLifecycleAbortController.signal.aborted) this.renderComposerTransfers(); }));
      const mountToken = desktopTasks ? this.taskNavigation.token : 0;
      this.runSubscriptionDispose?.();
      this.runSubscriptionDispose = this.plugin.getConversationRunService().subscribe({
        isTaskVisible: id => !this.viewLifecycleAbortController.signal.aborted && this.plugin.settings.activeSessionId === id
          && (!this.taskUiMounted || !this.taskEditor && this.taskDetailLoaded && this.taskNavigation.page.kind === "detail" && this.taskNavigation.page.taskId === id),
        clearAcceptedDraft: item => this.clearAcceptedComposerDraft(item),
        turnStarting: item => {
          if (this.plugin.settings.activeSessionId === item.sessionId) this.followComposerSubmission(item.id);
        },
        refresh: (id, message, shellChanged = true) => {
          if (this.viewLifecycleAbortController.signal.aborted) return;
          if (shellChanged) {
            if (this.taskUiMounted) this.scheduleTaskCatalogRefresh();
            this.renderTabs(); this.renderQueue(); this.renderToolbar(); this.applyStatus();
          }
          this.renderCompanyCard();
          const session = this.sessionById(id);
          if (session) { this.renderMessagesIfActive(session, message); if (this.plugin.settings.activeSessionId === id) this.renderInteractionDock(session); }
        }
      });
      if (desktopTasks) {
        this.observeTaskMaintenance(); this.refreshInlineTasks();
        this.taskCatalogDispose?.();
        this.taskCatalogDispose = this.plugin.onConversationCatalogChanged?.(() => this.scheduleTaskCatalogRefresh());
      }
      this.settleTaskUiReady(desktopTasks);
      if (desktopTasks) {
        const catalog = this.reloadTaskCatalog(catalogSource);
        const page = this.taskNavigation.page;
        if (page.kind === "detail") {
          // Give an explicit navigation already waiting for mount priority.
          const win = this.rootEl.ownerDocument.defaultView ?? window;
          await new Promise<void>(resolve => win.setTimeout(resolve, 0));
          if (!signal.aborted && mountToken === this.taskNavigation.token) await this.openTaskDetail(page.taskId);
        }
        await catalog;
        if (signal.aborted) return;
        if (mountToken === this.taskNavigation.token && page.kind === "list") this.restoreTaskListPosition(page.agentId);
        this.scheduleTaskMidnightRefresh();
        return;
      }
      if (initialConversation && !initialConversation.created) {
        try {
          await activateSessionAction(this.sessionHost(), initialConversation.session);
        } catch (error) {
          console.error("Pi Conversation activation failed", error);
          new Notice(
            failureText(error, ["上次的会话未能打开。", "The last conversation could not be opened."], NEXT.retryOrReload, this.failureLanguage())
          );
        }
      }
      this.renderTabs();
      this.renderMessages({ forceBottom: true });
      this.renderToolbar();
      this.applyStatus();
    } finally { this.settleTaskUiReady(false); }
  }

  private disposePoints?: () => void;

  onResize(): void {
    this.contextPanelReposition?.();
  }

  async onClose(): Promise<void> {
    this.taskPreviewController?.dispose(); this.taskPreviewController = undefined;
    this.taskInterruptionPresentation = undefined;
    this.taskInterruption = undefined;
    this.taskCatalogFlight = undefined;
    this.disposePoints?.(); this.disposePoints = undefined;
    this.pressFeedbackDispose?.(); this.pressFeedbackDispose = undefined;
    this.xiaoechoCatalogDispose?.(); this.xiaoechoCatalogDispose = undefined;
    this.companyCard?.dispose(); this.companyCard = undefined;
    this.proposalCards?.dispose(); this.proposalCards = undefined;
    this.knowledgeSystemCard?.dispose(); this.knowledgeSystemCard = undefined;
    this.smartJudgmentUnsubscribe?.(); this.smartJudgmentUnsubscribe = undefined;
    this.smartJudgmentNotice?.dispose(); this.smartJudgmentNotice = undefined;
    this.settleTaskUiReady(false);
    if (this.taskUiMounted) { this.saveTaskComposerDraft(); this.rememberTaskListPosition(); }
    if (this.taskListEl) disposeAgentTaskListWindow(this.taskListEl);
    this.taskEditor?.dispose(); this.taskEditor = undefined;
    if (this.taskRefreshTimer !== null) window.clearTimeout(this.taskRefreshTimer);
    if (this.taskMidnightTimer !== null) window.clearTimeout(this.taskMidnightTimer);
    this.taskRefreshTimer = null; this.taskMidnightTimer = null;
    if (this.rootEl) disposeOriginControls(this.rootEl);
    this.runSubscriptionDispose?.(); this.runSubscriptionDispose = undefined;
    this.taskMaintenanceDispose?.(); this.taskMaintenanceDispose = undefined; this.taskMaintenanceActivities = [];
    this.taskCatalogDispose?.(); this.taskCatalogDispose = undefined;
    this.inlineTaskDispose?.(); this.inlineTaskDispose = undefined; this.inlineTaskObservedHost = undefined;
    this.inlineTaskDetail?.dispose(); this.inlineTaskDetail = undefined;
    this.viewLifecycleGeneration++;
    this.viewLifecycleAbortController?.abort();
    try {
      closeComposerParameterMenu(); disposeContextPopover(this.composerHost());
      this.contextPanelOpen = false; this.clearKnowledgeBaseRunProgressTimer();
      if (!this.migrationMode && this.promptEnhancerRunId) await this.plugin.cancelHarnessRun(this.promptEnhancerRunId);
      this.promptEnhancerRunning = false; this.promptEnhancerRunId = ""; this.promptEnhancerTurnId = "";
      await this.plugin.getConversationRunService().flushSave();
    } finally {
      this.clearHomeAttentionFrame(); this.taskPlanDock.dispose(); this.interactionDock.dispose();
      this.messageScrollFollow.reset(); this.messageListRenderer.dispose(); this.turnNavigator?.dispose(); this.turnNavigator = null;
    }
  }

  private captureViewLifecycle(): CodexViewLifecycleSnapshot {
    return {
      generation: this.viewLifecycleGeneration,
      signal: this.viewLifecycleAbortController.signal
    };
  }

  /**
   * Quick-chat window migration API. The controller calls enterMigrationMode
   * before Obsidian destroys this view instance (moveLeafToPopout / detach),
   * exports the live state, and imports it into the rebuilt instance. While
   * migrating, onClose keeps harness runs, queues and Pi conversations alive.
   */
  enterMigrationMode(): void {
    this.migrationMode = true;
  }

  exitMigrationMode(): void {
    this.migrationMode = false;
  }

  get isMigrating(): boolean {
    return this.migrationMode;
  }

  get migrationTarget(): CodexView | null {
    return this.migrationSuccessor;
  }

  exportMigrationState(): CodexViewMigrationState {
    return {
      runs: [...this.conversationRuns],
      turnQueue: this.turnQueue,
      pendingInteractions: [...this.pendingInteractionsBySession],
      draftText: this.inputEl?.value ?? "",
      annotationDraft: this.inputEl ? snapshotSelectionDraft(this.inputEl) : emptySelectionDraft(),
      sessionDrafts: [...this.composerSessionDrafts], draftOwner: this.composerDraftOwner,
      composer: {
        drawingRequested: this.drawingRequested, selectedSkill: this.selectedSkill,
        attachments: this.attachments,
        noteMentions: this.inputEl ? composerNoteMentionSelections(this.inputEl) : [],
        selectedProviderSettingsId: this.selectedProviderSettingsId,
        selectedModel: this.selectedModel,
        selectedPermission: this.selectedPermission,
        selectedMode: this.selectedMode
      },
      promptEnhancer: {
        running: this.promptEnhancerRunning,
        runId: this.promptEnhancerRunId,
        turnId: this.promptEnhancerTurnId
      }
    };
  }

  importMigrationState(state: Readonly<CodexViewMigrationState>): void {
    this.composerDraftOwner = state.draftOwner ?? this.plugin.settings.activeSessionId;
    this.composerSessionDrafts.clear();
    for (const [id, draft] of state.sessionDrafts ?? []) this.composerSessionDrafts.set(id, draft);
    for (const [sessionId, interaction] of state.pendingInteractions) {
      this.pendingInteractionsBySession.set(sessionId, interaction);
    }
    this.drawingRequested = state.composer.drawingRequested === true;
    this.selectedSkill = state.composer.selectedSkill;
    this.attachments = state.composer.attachments;
    this.selectedProviderSettingsId = state.composer.selectedProviderSettingsId;
    this.selectedModel = state.composer.selectedModel;
    this.selectedPermission = state.composer.selectedPermission;
    this.selectedMode = state.composer.selectedMode;
    this.promptEnhancerRunning = state.promptEnhancer.running;
    this.promptEnhancerRunId = state.promptEnhancer.runId;
    this.promptEnhancerTurnId = state.promptEnhancer.turnId;
    if (this.inputEl) {
      this.inputEl.value = state.draftText;
      restoreSelectionDraft(this.inputEl, state.annotationDraft ?? emptySelectionDraft(state.draftText));
      this.inputEl.setSelectionRange(state.draftText.length, state.draftText.length);
      clearComposerNoteMentions(this.inputEl);
      for (const mention of state.composer.noteMentions) {
        addComposerNoteMentionSelection(this.inputEl, mention);
      }
    }
    this.repairXiaoechoComposerSelection();
    this.renderAttachments();
    this.renderQueue();
    this.renderTabs();
    this.renderMessages({ forceBottom: true });
    this.renderToolbar();
    this.applyStatus();
    const activeSession = this.sessionById(this.plugin.settings.activeSessionId);
    if (activeSession) {
      this.renderTaskPlanDock(activeSession);
      this.renderInteractionDock(activeSession);
    }
  }

  /**
   * Forward transient composer/prompt-enhancer UI callbacks during migration.
   * Accepted task subscriptions and message persistence belong to the plugin
   * service and never use this forwarding layer.
   */
  installMigrationForwarding(target: CodexView): void {
    if (target === this) return;
    this.migrationSuccessor = target;
    const self = this as unknown as Record<string, unknown>;
    const destination = target as unknown as Record<string, unknown>;
    for (const name of CodexView.MIGRATION_FORWARDED_METHODS) {
      if (typeof destination[name] !== "function") continue;
      Object.defineProperty(self, name, {
        value: (...args: unknown[]) => {
          const method = destination[name];
          if (typeof method !== "function") return undefined;
          const result: unknown = (method as (...methodArgs: unknown[]) => unknown).apply(target, args);
          return result;
        },
        configurable: true,
        writable: true
      });
    }
  }

  returnQuickChatToSidebar(): void {
    void this.plugin.returnQuickChatToSidebar();
  }

  private static readonly MIGRATION_FORWARDED_METHODS = [
    "renderMessagesIfActive",
    "renderMessages",
    "renderToolbar",
    "renderQueue",
    "renderTabs",
    "renderAttachments",
    "selectionAnnotationRecords",
    "focusSelectionAnnotations",
    "clearAcceptedComposerDraft",
    "applyStatus",
    "updateInputPlaceholder",
    "ensureThinkingMessage",
    "dismissThinkingMessage",
    "finishThinkingMessage",
    "finishRunningProcessMessages",
    "finishPlanMessage",
    "addMessageToSession",
    "moveMessageToEnd",
    "attachTurnIdToRun",
    "addContextCompactionMessage",
    "scheduleRenderMessages",
    "scheduleMeasureVirtualRows",
    "scheduleKnowledgeBaseRunProgress",
    "clearKnowledgeBaseRunProgressTimer",
    "setPendingInteraction",
    "afterTurnSettled",
    "startNextQueuedTurn",
    "updateContextForSession",
    "isMessagesNearBottom",
    "isMessagesAtBottom",
    "jumpToLatest",
    "resetVirtualWindow",
    "composerStateForSession",
    "currentTurnOptions",
    "effectiveModel",
    "sessionById",
    "ensureSession",
    "clearComposerDraft",
    "fillKnowledgeBaseCommand",
    "focusInput",
    "renderTaskPlanDock",
    "renderInteractionDock",
    "diagnoseCodexFailure",
    "pauseQueueForSession",
    "requireQueueRecoveryForSession",
    "clearConversationRun",
    "settleStaleMessages",
    "refreshActiveSession"
  ] as const;

  applySavedComposerDefaults(): void {
    this.selectedProviderSettingsId = this.plugin.settings.activeApiProviderId;
    this.selectedModel = this.plugin.settings.defaultModel;
    this.selectedReasoning = undefined;
    this.selectedModelExplicit = false;
    this.selectedPermission = this.plugin.settings.defaultPermission;
    this.repairXiaoechoComposerSelection();
    this.renderToolbar();
  }

  refreshActiveSession(): void {
    this.resetVirtualWindow();
    this.renderTabs();
    this.renderMessages({ forceBottom: true });
    this.renderToolbar();
    this.updateInputPlaceholder();
    this.focusInput();
  }

  refreshAfterAutomaticArchive(): void { this.renderTabs(); }

  async refreshPiConversationCatalog(): Promise<void> {
    await refreshPiConversationShellsAction(this.sessionHost(), { createIfEmpty: !this.taskUiMounted });
    this.refreshActiveSession();
  }

  refreshKnowledgeBaseDashboard(): void {
    this.renderToolbar();
  }

  refreshAfterBackgroundKnowledgeMessage(): void {
    this.renderTabs();
    this.renderMessages({ forceBottom: this.isMessagesNearBottom() });
  }

  private diagnoseCodexFailure(error: unknown, model = this.effectiveModel()): ProviderErrorDiagnostic {
    return diagnoseProviderError(error, {
      model,
      providerLabel: providerConnectionLabel(
        this.plugin.settings,
        this.plugin.settings.settingsLanguage
      )
    });
  }

  focusInput(): void {
    window.setTimeout(() => this.inputEl?.focus(), 50);
  }
  prepareComposerDraft(text: string): boolean {
    // Keep the current conversation, attachments and any existing draft intact.
    if (this.inputEl.value.trim() || this.promptEnhancerRunning) {
      this.focusInput();
      return false;
    }
    this.inputEl.value = text;
    this.onInputChanged();
    this.inputEl.setSelectionRange(text.length, text.length);
    this.focusInput();
    return true;
  }

  async createDraftSession(title: string, draft: string): Promise<StoredSession> {
    const session = await this.createSession(title);
    clearComposerDraftAction(this.composerHost());
    this.inputEl.value = draft;
    this.inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    this.inputEl.setSelectionRange(draft.length, draft.length);
    this.focusInput();
    return session;
  }

  async startHomeConversation(
    input: Readonly<HomeConversationStartInput>
  ): Promise<StoredSession> {
    const message = input.message.trim();
    if (!message) {
      throw new Error(conversationUiText(
        this.plugin.settings.settingsLanguage,
        "首页会话开场消息不能为空",
        "The Home conversation opening message cannot be empty"
      ));
    }
    this.playHomeAttentionFrame();
    const session = await this.createSession(input.title, {
      ...(input.defaultSkillId ? { defaultSkillId: input.defaultSkillId } : {}),
      ...(input.journalDirectory
        ? { journalDirectory: input.journalDirectory }
        : {})
    });
    if (this.taskUiMounted) {
      const created = await this.plugin.readPiConversationCatalogEntry(session.id);
      if (created?.conversationId === session.id) this.upsertLocalTask(created);
    }
    clearComposerDraftAction(this.composerHost());
    this.inputEl.value = message;
    this.inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    this.inputEl.setSelectionRange(message.length, message.length);
    await this.sendMessage();
    return session;
  }

  private playHomeAttentionFrame(): void {
    if (!this.rootEl) return;
    const root = this.rootEl;
    const generation = ++this.homeAttentionFrameGeneration;
    if (this.homeAttentionFrameTimer !== null) {
      window.clearTimeout(this.homeAttentionFrameTimer);
      this.homeAttentionFrameTimer = null;
    }
    root.removeClass("is-home-attention-frame");
    window.requestAnimationFrame(() => {
      if (generation !== this.homeAttentionFrameGeneration || root !== this.rootEl) return;
      root.addClass("is-home-attention-frame");
      this.homeAttentionFrameTimer = window.setTimeout(() => {
        if (generation !== this.homeAttentionFrameGeneration) return;
        root.removeClass("is-home-attention-frame");
        this.homeAttentionFrameTimer = null;
      }, 1_250);
    });
  }

  private clearHomeAttentionFrame(): void {
    this.homeAttentionFrameGeneration += 1;
    if (this.homeAttentionFrameTimer !== null) {
      window.clearTimeout(this.homeAttentionFrameTimer);
      this.homeAttentionFrameTimer = null;
    }
    this.rootEl?.removeClass("is-home-attention-frame");
  }

  async createAndStartGuidedSession(input: Readonly<{
    title: string;
    prompt: string;
    defaultSkillId: string;
  }>): Promise<StoredSession> {
    if (
      this.guidedSessionStartInProgress
      || Boolean(this.plugin.getKnowledgeSurfaceService()?.isRunning)
    ) {
      throw new Error(conversationUiText(
        this.plugin.settings.settingsLanguage,
        "当前 Agent 正在运行，请结束后再开始知识复盘",
        "The Agent is currently running. Wait for it to finish before starting a knowledge review."
      ));
    }
    this.guidedSessionStartInProgress = true;
    let session: StoredSession | null = null;
    try {
      const skill = enabledSkillResources(
        await this.plugin.buildRuntimeEchoInkResourceCatalog()
      ).find((candidate) => resourceMatchesSkillId(
        candidate,
        input.defaultSkillId
      ));
      if (!skill?.contentPath?.trim() || !skill.name.trim()) {
        throw new Error(conversationUiText(
          this.plugin.settings.settingsLanguage,
          `知识复盘 Skill ${input.defaultSkillId} 已禁用、不存在或无法加载`,
          `The knowledge review Skill ${input.defaultSkillId} is disabled, missing, or could not be loaded.`
        ));
      }
      session = await this.createSession(input.title, {
        defaultSkillId: input.defaultSkillId
      });
      clearComposerDraftAction(this.composerHost());
      const item: QueuedTurnItem = {
        id: newId("queued-turn"),
        sessionId: session.id,
        text: input.prompt,
        attachments: [],
        skill: null,
        turnOptions: this.currentTurnOptions(session),
        kind: "chat",
        createdAt: Date.now()
      };
      const outcome = await this.startQueuedTurnItemSafely(item, "composer");
      if (outcome !== "running") {
        await this.afterTurnSettled(item.sessionId, outcome === "completed");
      }
      if (outcome === "failed" && item.piUserEntryAccepted !== true) {
        await discardUnacceptedSession(this.sessionHost(), session.id);
        session = null;
        throw new Error(conversationUiText(
          this.plugin.settings.settingsLanguage,
          "知识复盘未能开始。请在 设置 → 模型服务 中点击“测试连接”排查后重试。",
          "The knowledge review could not start. Go to Settings → Model services, click “Test connection” to diagnose, then try again."
        ));
      }
      return session;
    } catch (error) {
      if (session) {
        await discardUnacceptedSession(this.sessionHost(), session.id)
          .catch(() => undefined);
      }
      throw error;
    } finally {
      this.guidedSessionStartInProgress = false;
    }
  }

  private render(): void {
    if (!Platform.isMobile && this.plugin.settings.agentRegistry) this.taskUiMounted = true;
    this.disposePoints?.();
    renderViewShell(this.shellHost());
    this.disposePoints = () => disposeComposerPoints(this.inputEl);
    this.turnNavigator?.dispose();
    this.turnNavigator = this.taskUiMounted ? null : new TurnNavigator(this.messageHost(), this.turnNavigatorEl);
    if (!Platform.isMobile && this.plugin.settings.agentRegistry) this.mountTaskNavigation();
  }

  private updateInputPlaceholder(): void {
    if (this.taskUiMounted) {
      const agent = this.currentTaskAgent();
      this.inputEl.placeholder = this.taskNavigation.page.kind === "list" ? this.taskText(`交代给 ${agent.name} 一件新事…`, `Give ${agent.name} a new task…`)
        : this.currentTaskEntry() && taskState(this.currentTaskEntry()!) === "completed" ? this.taskText(`接着和 ${agent.name} 聊这件事…`, `Continue this task with ${agent.name}…`) : this.taskText(`回复 ${agent.name}…`, `Reply to ${agent.name}…`);
      return;
    }
    updateInputPlaceholderAction(this.headerHost());
  }
  private applyStatus(): void { applyStatusAction(this.headerHost()); }
  private openPluginSettings(destination?: ProposalDestination): void {
    openPluginSettingsAction(this.headerHost(), destination);
  }
  private renderProposalCards(session: StoredSession, rows: readonly MessageListRenderedRow[]): void {
    if (this.proposalCards && this.proposalCards.session !== session) {
      this.proposalCards.dispose();
      this.proposalCards = undefined;
    }
    if (!this.proposalCards) {
      if (!Platform.isDesktopApp || this.viewLifecycleAbortController.signal.aborted || session.bodyAuthority !== "pi_session_only"
        || !session.piSessionId || !rows.some(row => row.hasProposals)) return;
      const source = new ConversationProposals(this.plugin, session, () => this.proposalCards?.refresh(),
        destination => this.openPluginSettings(destination), this.viewLifecycleAbortController.signal);
      this.proposalCards = new ProposalCards(session, this.plugin, source, this.virtualListEl.ownerDocument.defaultView!);
    }
    this.proposalCards.render(rows);
  }
  private renderTabs(): void {
    if (this.taskUiMounted) { this.renderTaskPages(); return; }
    renderTabsView(this.sessionHost());
  }
  private renderKnowledgeSystemCard(): void {
    if (!this.plugin.getConversationRunService().managesConversation(this.plugin.settings.activeSessionId)) { this.knowledgeSystemCard?.dispose(); return; }
    const service = this.plugin.getKnowledgeSystemService?.();
    this.knowledgeSystemCard ??= new KnowledgeSystemConversationCard(this.plugin);
    this.knowledgeSystemCard.render(this.messagesEl, service?.forConversation(this.plugin.settings.activeSessionId));
    this.scheduleMeasureVirtualRows();
  }
  private renderMessages(options: MessageRenderScheduleOptions = {}): void {
    if (this.taskUiMounted && (this.taskDerivationInProgress || this.taskNavigation.page.kind !== "detail" || !this.taskDetailLoaded || this.taskEditor)) return;
    if (this.taskUiMounted && this.currentInlineTask()) { this.renderTaskPages(); return; }
    if (this.taskUiMounted && !options.viewportOnly) this.renderTaskInterruptionCard();
    renderMessagesAction(this.messageHost(), options);
    if (!options.viewportOnly) {
      this.renderKnowledgeSystemCard();
      this.renderCompanyCard();
    }
    this.turnNavigator ??= new TurnNavigator(this.messageHost(), this.turnNavigatorEl);
    if (options.viewportOnly) this.turnNavigator.handleScroll();
    else this.turnNavigator.handleRender();
  }
  private renderCompanyCard(): void {
    if (!this.messagesEl || this.taskUiMounted && (this.taskNavigation.page.kind !== "detail" || !this.taskDetailLoaded || this.taskEditor)) { this.companyCard?.dispose(); return; }
    this.companyCard ??= new CompanyConversationCard(this.plugin);
    this.companyCard.render(this.messagesEl, this.plugin.settings.activeSessionId);
  }
  private renderExpertDecorations(session: StoredSession, root: HTMLElement, rows: readonly MessageListRenderedRow[]): void {
    const agent = this.plugin.settings.agentRegistry.agents.find(item => item.id === session.agentId);
    renderExpertConversationDecorations(root, agent, session.id, session.messages, path => this.plugin.openWorkspacePreview(path), rows);
  }
  private renderTaskPlanDock(session: StoredSession): void {
    if (this.taskUiMounted && (this.taskDerivationInProgress || this.currentInlineTask())) { this.taskPlanDockEl.hidden = true; return; }
    this.taskPlanDock.render(this.taskPlanDockEl, {
      sessionId: session.id,
      language: this.plugin.settings.settingsLanguage,
      messages: session.bodyAuthority === "pi_session_only"
        ? session.messages
        : [],
      onAction: (planId, action) => this.handlePiTaskPlanAction(planId, action),
      onModify: (planId, title) => this.preparePiTaskPlanModification(planId, title)
    });
  }
  private renderInteractionDock(session: StoredSession): void {
    if (this.taskUiMounted && (this.taskDerivationInProgress || this.currentInlineTask())) { this.interactionDockEl.hidden = true; return; }
    if (this.isDispatchedTask(session.id)) {
      this.interactionDock.render(this.interactionDockEl, { sessionId: session.id, onStale() {}, onScheduleMeasure() {} });
      this.interactionDockEl.hidden = true; return;
    }
    this.interactionDockEl.hidden = false;
    const pending = this.pendingInteractionsBySession.get(session.id);
    const questionBinding = pending?.kind === "question"
      && pending.status === "pending"
      && pending.conversationId === session.id
      && pending.piSessionId === session.piSessionId
      ? this.plugin.piTurnInteractionBinding({
          conversationId: session.id,
          piSessionId: pending.piSessionId,
          productRunId: pending.turnId,
          interactionId: pending.interactionId
        })
      : null;
    const approval = session.bodyAuthority === "pi_session_only"
      ? this.pendingApprovalBinding(session)
      : null;
    this.interactionDock.render(this.interactionDockEl, {
      sessionId: session.id,
      language: this.plugin.settings.settingsLanguage,
      ...(questionBinding
        ? {
            question: {
              binding: questionBinding,
              onResolved: () => {
                this.setPendingInteraction(session.id, null, pending?.turnId);
              }
            }
          }
        : {}),
      ...(approval
        ? {
            confirmation: {
              binding: approval.binding,
              transcript: { messages: this.messagesEl, messageId: approval.messageId },
              onResolved: () => this.renderInteractionDock(session)
            }
          }
        : {}),
      onStale: () => {
        new Notice(conversationUiText(
          this.plugin.settings.settingsLanguage,
          "该交互已失效，请等待当前会话状态刷新。",
          "This interaction is no longer valid. Wait for the conversation state to refresh."
        ));
        this.renderInteractionDock(session);
      },
      onScheduleMeasure: () => this.scheduleMeasureVirtualRows()
    });
  }
  private pendingApprovalBinding(session: StoredSession) {
    const piSessionId = session.piSessionId?.trim();
    if (!piSessionId) return null;
    for (const message of session.messages.slice().reverse()) {
      const productRunId = message.runId?.trim();
      const toolCallId = piToolCallIdFromProjectedMessageId(message.id);
      if (!productRunId || !toolCallId) continue;
      const binding = this.plugin.piAgentApprovalBinding({
        conversationId: session.id,
        piSessionId,
        productRunId,
        toolCallId
      });
      if (binding && !binding.settingsCard) return { binding, messageId: message.id };
    }
    return null;
  }
  private setPendingInteraction(
    sessionId: string,
    interaction: Readonly<EchoInkTurnInteraction> | null,
    expectedTurnId?: string
  ): void {
    const current = this.pendingInteractionsBySession.get(sessionId);
    if (interaction) {
      if (interaction.conversationId !== sessionId) return;
      this.pendingInteractionsBySession.set(
        sessionId,
        cloneEchoInkTurnInteraction(interaction)
      );
    } else if (!expectedTurnId || current?.turnId === expectedTurnId) {
      this.pendingInteractionsBySession.delete(sessionId);
    }
    const state = this.conversationRuns.get(sessionId);
    const pending = this.pendingInteractionsBySession.get(sessionId);
    if (state) setTurnWatchdogWaiting(state, Boolean(pending && pending.turnId === state.activeTurnId
      && (pending.status === "pending" || pending.status === "submitting")));
    if (this.plugin.settings.activeSessionId === sessionId) {
      const session = this.sessionById(sessionId);
      if (session) this.renderInteractionDock(session);
    }
  }
  private renderToolbar(): void { if (!this.taskUiMounted || !this.renderInlineComposer()) renderToolbarAction(this.composerHost()); }
  private enhancePrompt(): void { void enhanceChatInputRunner(this.promptEnhancerRunnerContext); }
  private renderQueue(): void {
    if (this.taskUiMounted && this.currentInlineTask()) { this.queueEl.hidden = true; return; }
    const host = this.composerHost();
    const target = this.taskUiMounted && this.taskNavigation.page.kind === "list"
      && (this.taskSubmitting.has(this.taskNavigation.draftKey) || this.activeComposerTransfer()) ? this.composerConversationTargets.get(this.taskNavigation.draftKey) : undefined;
    const session = target ? this.sessionById(target) : null;
    if (!session) { renderQueueAction(host); return; }
    const adapter = Object.create(host) as CodexComposerHost;
    Object.defineProperty(adapter, "ensureSession", { value: () => session });
    renderQueueAction(adapter);
  }
  private renderAttachments(): void { renderAttachmentsView(this.attachmentHost()); }
  private closeComposerMenus(): void { closeComposerMenusAction(this.composerHost()); }
  private openWorkspaceMenu(event: MouseEvent, session: StoredSession): void { openWorkspaceMenuAction(this.workspaceHost(), event, session); }

  private async ensureChatWorkspaceSelected(session: StoredSession): Promise<boolean> {
    const host = this.workspaceHost();
    return await ensureChatWorkspaceSelectedAction(host, session, true);
  }

  private openKnowledgeCommandMenu(event: MouseEvent): void { openKnowledgeCommandMenuAction(this.composerHost(), event); }
  fillKnowledgeBaseCommand(command: string): void { fillKnowledgeBaseCommandAction(this.composerHost(), command); }
  async submitKnowledgeBaseCommand(command: string): Promise<void> { await submitKnowledgeBaseCommandAction(this.composerHost(), command); }
  private openModelMenu(event: MouseEvent): void { openModelMenuAction(this.composerHost(), event); }

  private async renameSession(session: StoredSession): Promise<void> {
    await renameSessionAction(this.sessionHost(), session);
  }

  private async archiveSession(sessionId: string): Promise<void> {
    await archiveSessionAction(this.sessionHost(), sessionId);
  }

  private async derivePiConversationFromMessage(session: StoredSession, targetEntryId: string): Promise<void> {
    if (!this.taskUiMounted) { await derivePiConversationFromMessageAction(this.sessionHost(), session, targetEntryId); return; }
    const entryId = targetEntryId.trim();
    if (this.taskDerivationToken !== null || session.bodyAuthority !== "pi_session_only" || !entryId) return;
    if (this.runningSessionIds.has(session.id)) {
      new Notice(this.taskText("当前任务运行中，结束后再新建会话", "A task is running. Create a conversation after it finishes.")); return;
    }
    this.saveTaskComposerDraft();
    const token = this.taskNavigation.token;
    const index = session.messages.findIndex(message => piEntryIdFromProjectedMessageId(message.id) === entryId);
    const anchor = session.messages[index];
    if (anchor?.role === "user" && !session.messages.slice(0, index).some(message => message.role === "user" || message.role === "assistant")) {
      const agentId = session.agentId ?? GENERAL_ASSISTANT_ID;
      if (!this.taskNavigation.prefill(agentId, anchor.text)) {
        new Notice(this.taskText("已保留未发送内容，处理后可再交给它。", "Your unsent draft was kept. Finish it before adding another task.")); return;
      }
      const attachments = [...(anchor.attachments ?? []), ...piComposerImageAttachmentsForEntry(session, entryId)]
        .filter((attachment, index, all) => all.findIndex(other => other.type === attachment.type && other.path === attachment.path) === index);
      this.taskNavigation.save({ text: anchor.text, attachments, annotations: cloneSelectionAnnotations(anchor.selectionAnnotations), selectedSkill: null,
        selectedProviderSettingsId: this.selectedProviderSettingsId, selectedModel: this.selectedModel,
        selectedPermission: this.selectedPermission, selectedMode: "agent" }, { kind: "list", agentId });
      await this.openAgentTaskList(agentId); return;
    }
    const sourceReplay: StoredSession = { ...session, messages: [], piImageAttachments: structuredClone(session.piImageAttachments), piDocumentReplay: structuredClone(session.piDocumentReplay) };
    const targetDraft: TaskDraft = { text: "", attachments: piComposerImageAttachmentsForEntry(session, entryId),
      annotations: cloneSelectionAnnotations(anchor?.selectionAnnotations), selectedSkill: null,
      selectedProviderSettingsId: this.selectedProviderSettingsId, selectedModel: this.selectedModel,
      selectedPermission: this.selectedPermission, selectedMode: "agent" };
    const title = session.title.trim() || anchor?.text.trim() || this.taskText("新任务", "New task");
    const stillCurrent = () => this.taskNavigation.token === token && !this.taskEditor && !this.viewLifecycleAbortController.signal.aborted;
    this.taskDerivationToken = token; this.taskLoadError = "";
    this.renderTaskPages();
    try {
      const derivation = await this.plugin.derivePiConversation({ sourceConversationId: session.id,
        targetConversationId: newId("conversation"), anchorEntryId: entryId, title });
      const taskId = derivation.projection.catalog.conversationId;
      if (derivation.sourceConversationId !== session.id || taskId === session.id) {
        throw new Error(this.taskText("该派生结果无法作为独立任务打开。", "The derived result cannot be opened as a separate task."));
      }
      if (derivation.activation.status === "failed") throw new Error(derivation.activation.message);
      const snapshot = derivation.projection.messages.slice().reverse().find(message => message.role === "assistant" && message.status === "completed"
        && Number.isSafeInteger(message.completedAt ?? message.createdAt) && (message.completedAt ?? message.createdAt) > 0);
      if (!snapshot) throw new Error(this.taskText("该位置无已完成的历史记录。请返回任务列表新建任务。", "There is no completed history here. Return to the task list to start a new task."));
      // Finalize only the new Catalog while awaiting; the current View is untouched until takeover.
      const entry = await this.plugin.setPiConversationTaskMetadata(taskId, { taskStatus: "completed",
        taskCompletedAt: snapshot.completedAt ?? snapshot.createdAt, taskInterruptedAt: undefined, pendingResponse: undefined });
      if (!stillCurrent()) return;
      const host = this.sessionHost(), existing = this.sessionById(taskId), derived = existing ?? createPiConversationShell(host, entry);
      copyPiImageAttachmentsForProjection(sourceReplay, derived, derivation.projection.messages);
      applyPiConversationProjectionToShell(host, derived, { ...derivation.projection, catalog: entry });
      if (!existing) this.plugin.settings.sessions.push(derived);
      this.taskNavigation.save({ ...targetDraft, text: derivation.editorText,
        attachments: derivation.anchorRole === "user" ? targetDraft.attachments : [],
        annotations: derivation.anchorRole === "user" ? targetDraft.annotations : [] }, { kind: "detail", taskId });
      this.upsertLocalTask(entry);
      const navigationToken = this.taskNavigation.navigate({ kind: "detail", taskId });
      this.selectTaskBody(taskId); this.closeComposerMenus();
      this.taskDetailLoaded = true; this.taskLoadError = ""; this.restoreTaskComposerDraft();
      this.resetVirtualWindow(); this.virtualListEl.empty(); this.renderTaskPlanDock(derived); this.renderInteractionDock(derived);
      this.renderTaskPages();
      this.renderMessages({ forceBottom: true }); this.renderToolbar();
      animateTaskDetailEntry(this.taskDetailEl!, navigationToken); this.plugin.getConversationRunService().scheduleSave();
    } catch (error) {
      if (stillCurrent()) {
        this.restoreTaskComposerDraft();
        this.showTaskError(failureText(error, ["新分出的任务未能打开。", "The new branched task could not be opened."], ["请点击“重试”；如问题持续，请从任务列表打开。", "Click Retry; if the problem persists, open it from the task list."], this.failureLanguage()));
      }
    } finally {
      this.taskDerivationToken = null;
      if (stillCurrent()) {
        this.renderTaskPages();
        this.renderMessages({ forceBottom: true }); this.renderToolbar();
      }
    }
  }

  private async deleteSession(sessionId: string): Promise<void> {
    await deleteSessionAction(this.sessionHost(), sessionId);
  }

  private onInputChanged(): void {
    if (this.taskUiMounted) this.saveTaskComposerDraft();
    else {
      const id = this.composerDraftOwner || this.plugin.settings.activeSessionId;
      if (id && this.plugin.settings.taskWorkspace) {
        const previous = this.plugin.settings.taskWorkspace.replyDrafts[id];
        this.plugin.settings.taskWorkspace.replyDrafts[id] = { ...(previous ?? { text: "", attachments: [] }), selectedMode: this.selectedMode };
        this.plugin.getConversationRunService().scheduleSave();
      }
    }
    if (this.taskUiMounted && this.currentInlineTask()) { this.renderInlineComposer(); return; }
    selectionDraft(this.inputEl);
    onInputChangedAction(this.composerHost());
  }
  private renderKnowledgeCommandMatches(query: string): void { renderKnowledgeCommandMatchesAction(this.composerHost(), query); }
  private clearComposerDraft(): void { clearComposerDraftAction(this.composerHost()); }
  private composerStateForSession(session: StoredSession): ComposerPrimaryActionState { return composerStateForSessionAction(this.composerHost(), session); }
  private pauseQueueForSession(sessionId: string): void { pauseQueueForSessionAction(this.composerHost(), sessionId); }
  private requireQueueRecoveryForSession(sessionId: string): void { requireQueueRecoveryForSessionAction(this.composerHost(), sessionId); }
  private sessionById(sessionId: string): StoredSession | null { return sessionByIdAction(this.sessionHost(), sessionId); }

  private async sendMessage(): Promise<void> {
    if (this.taskDerivationInProgress) return;
    const inline = this.taskUiMounted ? this.currentInlineTask() : undefined;
    if (inline) { await this.sendInlineTaskReply(inline); return; }
    if (this.running && (this.inputEl.value.trim() || this.attachments.length || this.drawingRequested || this.selectedSkill
      || composerNoteMentionSelections(this.inputEl).length || composerSelectionAnnotations(this.inputEl).length)) {
      await this.enqueueComposerDraft(); return;
    }
    if (this.promptEnhancerRunning) {
      new Notice(conversationUiText(this.plugin.settings.settingsLanguage, "提示词正在增强，请稍候", "The prompt is being enhanced. Please wait."));
      return;
    }
    if (this.taskUiMounted) {
      if (this.taskEditor) return;
      if (this.taskNavigation.page.kind === "list") { await this.sendNewAgentTask(); return; }
      const taskId = this.taskNavigation.page.taskId, token = this.taskNavigation.token;
      if (this.isDispatchedTask(taskId)) { new Notice(this.taskText("这是总助派出去的任务会话，只能看。有事回总助对话说。", "This task was dispatched by the assistant and is read-only. Talk to the assistant instead.")); return; }
      const entry = this.currentTaskEntry();
      if (token !== this.taskNavigation.token) return;
      if (!entry || !isUserTask(entry)) return;
      if (entry.taskStatus === "interrupted") { await this.resumeInterruptedTask(taskId, true); return; }
      await sendMessageRunner(this.createTurnRunnerContext(taskId));
      return;
    }
    await sendMessageRunner(this.turnRunnerContext);
  }

  private async enqueueComposerDraft(): Promise<void> {
    if (this.taskDerivationInProgress) return;
    const inline = this.taskUiMounted ? this.currentInlineTask() : undefined;
    if (inline) { await this.sendInlineTaskReply(inline); return; }
    if (this.taskUiMounted && this.taskNavigation.page.kind === "list") {
      if (this.taskSubmitting.has(this.taskNavigation.draftKey) || this.activeComposerTransfer()) {
        await enqueueComposerDraftRunner(this.createTurnRunnerContext(this.taskNavigation.draftKey));
      } else await this.sendNewAgentTask();
      return;
    }
    if (this.taskUiMounted && this.currentTaskEntry()?.taskStatus === "interrupted") { await this.resumeInterruptedTask(this.currentTaskEntry()!.conversationId, true); return; }
    if (this.promptEnhancerRunning) {
      new Notice(conversationUiText(this.plugin.settings.settingsLanguage, "提示词正在增强，请稍候", "The prompt is being enhanced. Please wait."));
      return;
    }
    await enqueueComposerDraftRunner(this.turnRunnerContext);
  }
  private async steerPiChatFromComposer(): Promise<void> {
    if (this.taskDerivationInProgress) return;
    if (this.promptEnhancerRunning) {
      new Notice(conversationUiText(this.plugin.settings.settingsLanguage, "提示词正在增强，请稍候", "The prompt is being enhanced. Please wait."));
      return;
    }
    await steerPiChatFromComposerRunner(this.turnRunnerContext);
  }
  private async handlePiTaskPlanAction(
    planId: string,
    action: "execute" | "continue" | "pause" | "cancel"
  ): Promise<void> {
    if (this.taskUiMounted && this.currentTaskEntry()?.taskStatus === "interrupted") return;
    await handlePiTaskPlanActionRunner(this.turnRunnerContext, planId, action);
  }
  private async handleMissingPlanAction(message: ChatMessage, action: "retry" | "disable"): Promise<void> {
    const session = this.ensureSession();
    if (!session.messages.some(item => item.id === message.id && item.planMissing)) return;
    if (action === "disable") {
      selectComposerModeAction(this.composerHost(), "agent");
      return;
    }
    if (this.running) return;
    const index = session.messages.findIndex(item => item.id === message.id);
    const request = session.messages.slice(0, index).reverse().find(item => item.role === "user")?.text ?? "";
    selectComposerModeAction(this.composerHost(), "plan");
    const item: QueuedTurnItem = {
      id: newId("queued-turn"), sessionId: session.id,
      text: this.taskText("请为以下需求重新生成可确认的任务计划：", "Generate a reviewable task plan for this request:") + "\n" + request,
      attachments: [], skill: null, kind: "chat", createdAt: Date.now(),
      turnOptions: { ...this.currentTurnOptions(session), mode: "plan" }, clearComposerAfterPiAcceptance: false
    };
    await this.plugin.getConversationRunService().start(item, "queue");
  }
  private preparePiTaskPlanModification(planId: string, title: string): void {
    if (this.running) {
      new Notice(conversationUiText(
        this.plugin.settings.settingsLanguage,
        "请先暂停当前计划，再修改计划。",
        "Pause the current plan before editing it."
      ));
      return;
    }
    selectComposerModeAction(this.composerHost(), "plan");
    this.inputEl.value = `请修改任务计划“${title}”（planId: ${planId}）：`;
    this.inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    this.focusInput();
  }
  /** A new plain card for the general assistant is a router card for every entry, including historical module continuations. */
  private routerCardMetadata(agentId: string, _prefillSource?: string): { companyRole?: "router" } {
    return agentId === GENERAL_ASSISTANT_ID ? { companyRole: "router" } : {};
  }
  private async resumeQueuedTurns(sessionId: string): Promise<void> {
    try {
      if (sessionId.startsWith("agent:")) {
        const items = this.turnQueue.itemsForSession(sessionId);
        if (!items.length) return;
        const entry = await this.plugin.createPiConversation({ conversationId: newId("conversation"), title: items[0].text.trim().slice(0, 64) || items[0].attachments[0]?.name || this.taskText("新任务", "New task"), agentId: sessionId.slice(6), cwd: this.plugin.getVaultPath(), defaultMemoryMode: "normal", ...this.routerCardMetadata(sessionId.slice(6), items[0].prefillSource) });
        const session = createPiConversationShell(this.sessionHost(), entry); this.plugin.settings.sessions.push(session);
        for (const item of items) { this.turnQueue.enqueue({ ...item, sessionId: session.id }); this.turnQueue.removeQueuedItem(sessionId, item.id); }
        this.turnQueue.resumeSessionQueue(sessionId);
        await this.openTaskDetail(session.id); sessionId = session.id;
      } await this.plugin.getConversationRunService().resumeQueuedTurns(sessionId); }
    catch (error) {
      if (this.viewLifecycleAbortController.signal.aborted) return;
      const message = failureText(error, ["排队的消息未能继续发送。", "The queued messages could not continue."], NEXT.continueOrReport, this.failureLanguage());
      if (this.taskUiMounted) { this.taskResumeErrors.set(sessionId, message); this.renderTaskInterruptionCard(); }
      else new Notice(message);
    }
  }
  private async afterTurnSettled(_sessionId: string, _succeeded: boolean): Promise<void> { /* The plugin service settles and advances the queue. */ }
  private async startNextQueuedTurn(sessionId: string): Promise<void> { await this.plugin.getConversationRunService().startNextQueuedTurn(sessionId); }
  private async createQueuedTurnFromComposer(options: { allowLocalKnowledgeCommands: boolean }): Promise<QueuedTurnItem | null> { return await createQueuedTurnFromComposerRunner(this.turnRunnerContext, options); }
  private async startQueuedTurnItem(item: QueuedTurnItem, source: "composer" | "queue"): Promise<"running" | "completed" | "failed" | "cancelled"> {
    const outcome = await this.plugin.getConversationRunService().start(item, source);
    if (outcome === "running") item.piUserEntryAccepted = true;
    if (this.taskUiMounted && !item.composerDraftTransferred && item.piUserEntryAccepted && (source === "composer" || item.clearComposerAfterPiAcceptance)) {
      consumeAcceptedTaskDraft(this.plugin.settings.taskWorkspace, this.taskDraftOrigins.get(item.id) ?? item.sessionId, item);
      this.plugin.getConversationRunService().scheduleSave();
    }
    return outcome;
  }
  private async startQueuedTurnItemSafely(item: QueuedTurnItem, source: "composer" | "queue"): Promise<"running" | "completed" | "failed" | "cancelled"> { return await this.startQueuedTurnItem(item, source); }
  private async startChatTurn(_session: StoredSession, item: QueuedTurnItem, source: "composer" | "queue"): Promise<"running" | "completed" | "failed" | "cancelled"> { return await this.startQueuedTurnItem(item, source); }
  private async stopTurn(): Promise<void> {
    const inline = this.taskUiMounted ? this.currentInlineTask() : undefined;
    if (inline) { await inlineTaskHost(this.plugin)?.runtime.stop(inline.taskId); return; }
    const entry = this.taskUiMounted ? this.currentTaskEntry() : undefined;
    const activity = entry ? maintenanceActivityForTask(entry, this.plugin.getKnowledgeActivitySource?.()?.snapshot().maintenance ?? this.taskMaintenanceActivities ?? []) : undefined;
    if (entry && activity?.taskKind === "upgrade" && activity.originConversationId === entry.conversationId && activity.status === "running") {
      const service = this.plugin.getKnowledgeSurfaceService() as Partial<MaintenanceUpgradeSurface> | null;
      const snapshot = await service?.getUpgradeSnapshot?.();
      if (snapshot?.taskId !== entry.conversationId || snapshot.status !== "running" || !service?.stopUpgrade) throw new Error(this.taskText("升级任务已更新。请重新打开该任务后重试。", "The upgrade task has changed. Reopen it and try again."));
      await service.stopUpgrade(); return;
    }
    const owner = this.composerDraftOwner || this.plugin.settings.activeSessionId;
    for (const [id, transfer] of this.composerTransfers) if (transfer.owner === owner && transfer.phase === "preparing") {
      transfer.cancelled = true; this.cancelledComposerTransfers.add(id);
      this.turnQueue.pauseSessionQueue(transfer.snapshot.sessionId); this.turnQueue.pauseSessionQueue(owner);
    }
    const transfer = [...this.composerTransfers.values()].find(value => value.owner === owner && value.phase === "preparing");
    await stopManagedTask(this.plugin, transfer?.snapshot.sessionId ?? (owner.startsWith("agent:") ? owner : this.plugin.settings.activeSessionId));
  }
  private settleStaleMessages(session: StoredSession): void { settleStaleMessagesAction(typeof (this as unknown as { messageHost?: unknown }).messageHost === "function" ? this.messageHost() : this as unknown as CodexMessageHost, session); }
  private armTurnWatchdog(timeoutMs?: number, timeoutText?: string): void { armTurnWatchdogAction(this.turnLifecycleHost(), timeoutMs, timeoutText); }
  private clearTurnWatchdog(): void { clearTurnWatchdogAction(this.turnLifecycleHost()); }
  private repairXiaoechoComposerSelection(): void {
    if (repairComposerXiaoechoSelection(this.composerHost())) this.saveTaskComposerDraft();
  }
  private currentTurnOptions(session?: StoredSession) {
    this.repairXiaoechoComposerSelection();
    return currentTurnOptionsAction(this.workspaceHost(), session);
  }
  private currentEchoInkResourceCatalog(): EchoInkResource[] { return currentEchoInkResourceCatalogAction(this.workspaceHost()); }
  private effectiveModel(): string { return effectiveModelAction(this.workspaceHost()); }

  private ensureThinkingMessage(session: StoredSession, title: string, text: string): void { ensureThinkingMessageAction(this.messageHost(), session, title, text); }
  private dismissThinkingMessage(session: StoredSession): void { dismissThinkingMessageAction(this.messageHost(), session); }
  private finishThinkingMessage(session: StoredSession, _status: string): void { finishThinkingMessageAction(this.messageHost(), session, _status); }
  private finishPlanMessage(session: StoredSession): void { finishPlanMessageAction(this.messageHost(), session); }
  private finishRunningProcessMessages(session: StoredSession, status: string): void { finishRunningProcessMessagesAction(this.messageHost(), session, status); }
  private addMessageToSession(session: StoredSession, message: SessionMessageInput): void { addMessageToSessionAction(this.messageHost(), session, message); }
  private scheduleSessionSave(): void { scheduleSessionSaveAction(this.messageHost()); }
  private async flushSessionSave(): Promise<void> { await flushSessionSaveAction(this.messageHost()); }
  private moveMessageToEnd(session: StoredSession, messageId: string): void { moveMessageToEndAction(typeof (this as unknown as { messageHost?: unknown }).messageHost === "function" ? this.messageHost() : this as unknown as CodexMessageHost, session, messageId); }
  private updateContext(tokenUsage: TokenUsage | undefined, persist: boolean): void { this.updateContextForSession(this.ensureSession(), tokenUsage, persist); }
  private updateContextForSession(session: StoredSession, tokenUsage: TokenUsage | undefined, persist: boolean): void { updateContextForSessionAction(this.composerHost(), session, tokenUsage, persist); }

  private async toggleMcpPanel(): Promise<void> {
    const willOpen = !this.mcpPanelEl.hasClass("is-visible");
    this.mcpPanelEl.toggleClass("is-visible", willOpen);
    if (!willOpen) return;
    this.mcpPanelEl.empty();
    const language = this.plugin.settings.settingsLanguage;
    this.mcpPanelEl.createDiv({ cls: "codex-mcp-title", text: conversationUiText(language, "MCP 状态", "MCP status") });
    this.mcpPanelEl.createDiv({ cls: "codex-mcp-empty", text: conversationUiText(language, "正在读取 MCP 状态...", "Loading MCP status...") });
    await this.loadMcpPanel();
  }

  private async loadMcpPanel(): Promise<void> {
    await loadMcpPanelView({
      container: this.mcpPanelEl,
      language: this.plugin.settings.settingsLanguage,
      loadResources: () => mcpResourceEnablement(
        this.currentEchoInkResourceCatalog()
      )
    });
  }

  private activeRunSession(): StoredSession { return activeRunSessionAction(this.sessionHost()); }
  private addContextCompactionMessage(session: StoredSession): void { addContextCompactionMessageAction(this.messageHost(), session); }
  private clearActiveRun(): void {
    if (typeof (this as unknown as { turnLifecycleHost?: unknown }).turnLifecycleHost === "function") {
      clearActiveRunAction(this.turnLifecycleHost(), () => clearSessionMessageActiveRun(this.messageHost()));
      return;
    }
    const host = this as unknown as { activeRunId: string; activeRunKind: string; activeRunSessionId: string; activeTurnId: string; activeThinkingMessageId?: string; activePlanMessageId?: string };
    host.activeRunId = "";
    host.activeRunKind = "";
    host.activeRunSessionId = "";
    host.activeTurnId = "";
    host.activeThinkingMessageId = "";
    host.activePlanMessageId = "";
  }
  private attachTurnIdToRun(session: StoredSession, turnId: string): void { attachTurnIdToRunAction(this.messageHost(), session, turnId); }
  private renderMessagesIfActive(session: StoredSession, updatedMessage?: ChatMessage): void {
    if (this.taskUiMounted && (this.taskDerivationInProgress || this.taskNavigation.page.kind !== "detail" || !this.taskDetailLoaded || this.taskEditor)) return;
    if (this.taskUiMounted && this.currentInlineTask()) { this.renderTaskPages(); return; }
    renderMessagesIfActiveAction(this.messageHost(), session, updatedMessage);
    if (this.plugin.settings.activeSessionId === session.id) this.renderKnowledgeSystemCard();
    if (this.plugin.settings.activeSessionId === session.id) this.renderCompanyCard();
    this.renderComposerTransfers();
  }
  private handleMessagesScroll(): void {
    handleMessagesScrollAction(typeof (this as unknown as { messageHost?: unknown }).messageHost === "function" ? this.messageHost() : this as unknown as CodexMessageHost);
    this.turnNavigator?.handleScroll();
  }
  private jumpToLatest(): void { jumpToLatestAction(this.messageHost()); }
  private scheduleRenderMessages(options: MessageRenderScheduleOptions = {}): void { scheduleRenderMessagesAction(this.messageHost(), options); }
  private scheduleMeasureVirtualRows(forceBottom = !this.messagesBottomFollowPaused): void { scheduleMeasureVirtualRowsAction(this.messageHost(), forceBottom); }
  private scheduleKnowledgeBaseRunProgress(): void { scheduleKnowledgeBaseRunProgressAction(this.messageHost()); }
  private clearKnowledgeBaseRunProgressTimer(): void { clearKnowledgeBaseRunProgressTimerAction(this.messageHost()); }
  private isMessagesNearBottom(): boolean { return isMessagesNearBottomAction(typeof (this as unknown as { messageHost?: unknown }).messageHost === "function" ? this.messageHost() : this as unknown as CodexMessageHost); }
  private isMessagesAtBottom(): boolean { return isMessagesAtBottomAction(typeof (this as unknown as { messageHost?: unknown }).messageHost === "function" ? this.messageHost() : this as unknown as CodexMessageHost); }
  private resetVirtualWindow(): void {
    this.proposalCards?.dispose(); this.proposalCards = undefined;
    resetVirtualWindowAction(this.messageHost());
  }
  private ensureSession(): StoredSession {
    if (this.taskUiMounted && (this.taskNavigation.page.kind === "list" || !this.taskDetailLoaded)) return {
      id: this.taskNavigation.draftKey, title: "", cwd: this.plugin.getVaultPath(), messages: [], createdAt: 0, updatedAt: 0
    };
    return ensureSessionAction(this.sessionHost());
  }
  private async createSession(title?: string, options: CreateSessionOptions = {}): Promise<StoredSession> {
    if (this.taskUiMounted) this.saveTaskComposerDraft();
    const session = await createSessionAction(this.sessionHost(), title ?? conversationUiText(this.plugin.settings.settingsLanguage, "新会话", "New conversation"), options);
    if (this.taskUiMounted) {
      this.taskNavigation.navigate({ kind: "detail", taskId: session.id }); this.taskDetailLoaded = true;
      this.composerDraftOwner = session.id; this.renderTaskPages();
    }
    return session;
  }

  private attachActiveFile(): void { attachActiveFileAction(this.attachmentHost()); }
  private pickFiles(imagesOnly: boolean): void { pickFilesAction(this.attachmentHost(), imagesOnly); }
  private handleDroppedFiles(event: DragEvent): void { handleDroppedFilesAction(this.attachmentHost(), event); }
  private async handlePastedFiles(event: ClipboardEvent): Promise<void> { await handlePastedFilesAction(this.attachmentHost(), event); }
}
