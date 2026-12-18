import { giftTriggerLabel, mountWorkbenchGifts } from "../ui/workbench-gifts";
import { mapBatches } from "../core/map-batches";
import { VisibleCards } from "../ui/visible-cards";
import { bindRowGroups, canGroupRows, type RowGroups } from "../ui/variable-row-groups";
import { mountWorkbenchStar } from "../ui/workbench-star";
import { saveWorkbenchDismissal } from "./workbench-dismissals";
import { userFacingErrorText, rawErrorText, actionFailureText } from "../core/error-copy";
import { bindPressFeedback } from "../ui/press-feedback";
import { bindOwnerWindow, ownedEl, ownedDiv } from "../ui/owned-dom";
import { openTaskMenu } from "../ui/codex-view/task-menu";
import { changeManagedTaskStatus } from "../plugin/task-management";
import { isImeKeyEvent, watchImeComposition, isComposingInput } from "../ui/ime-composition";
import { attachNativeTooltip } from "../ui/native-tooltip";
import { isAnimateIconName, renderAnimateIcon } from "../ui/animate-icon";
import { workbenchAgentState } from "./workbench-doll-motion";
import { WorkbenchWeatherStage } from "./workbench-weather";
import { workbenchModuleSetupReason, renderWorkbenchModuleSetup } from "./workbench-module-setup";
import { workbenchResultType, type WorkbenchResultType } from "./workbench-result";
import { getTodoProjects, resolveTodoProject } from "./todo-projects";
import { ItemView, Menu, Notice, TFile, WorkspaceLeaf, setIcon, setTooltip, type ViewStateResult } from "obsidian";
import type CodexForObsidianPlugin from "../main";
import { GENERAL_ASSISTANT_ID, type AgentDefinition } from "../agents/types";
import { isUserTask, localDateLabel, localTaskTime, maintenanceActivityForTask, taskCardHintSummary, taskState, taskSummary, type TaskEntry } from "../agents/task-presentation";
import type { TaskInterruptionSummary } from "../agents/task-resume";
import { providerFailureText } from "../harness/pi/provider-failure";
import type { EchoInkQuestionPrompt, EchoInkTurnInteraction } from "../types/conversation-turn";
import { createOriginButton, createOriginCheck, createOriginInput, disposeOriginControls } from "../settings/origin-controls";
import { workbenchGuideSteps, workbenchSetupTodos, setupTodoModuleName, type WorkbenchGuideStep, type WorkbenchSetupTodoKind } from "./workbench-setup-todos";
import { workbenchSignalAction } from "./workbench-signals";
import { releaseReminderRows } from "../ui/release-reminders";
import { ReleaseNotesModal } from "./release-notes-modal";
import { applyAmicroButton, setAmicroButtonPending } from "../settings/amicro-buttons";
import { renderTaskAvatar } from "../ui/codex-view/agent-roster";
import { ForegroundView } from "../ui/foreground-view";
import { HomeSearchService, type HomeSearchMatch } from "./home-search";
import { isHomeNotePath } from "./home-note-visibility";
import { formatHomeRelativeTime } from "./home-i18n";
import { getWorkbenchDataService } from "./workbench-data";
import type { WorkbenchSignal, WorkbenchSnapshot } from "./workbench-types";
import { answerWorkbenchQuestion, launchWorkbenchSignal } from "./task-launcher";
import { showWorkbenchActionFailure } from "./workbench-action-feedback";
import { openWorkbenchModule, prefillWorkbenchModule, workbenchModuleOwner, WORKBENCH_MODULES } from "./module-navigation";
import { expertModuleEnabled } from "../experts/module";
import type { ParsedTodoRecord } from "./todo-markdown";
import { createPluginEditionBadge } from "../settings/plugin-edition-badge";
import { isProWorkbenchModule, renderWorkbenchModuleLock, workbenchHasPro } from "./workbench-module-lock";
import { memoryOptimizationText, maintenanceActivityText, maintenanceTaskTitle, maintenanceTaskStatus, type KnowledgeActivitySource, type MaintenanceActivity } from "../knowledge-base/maintenance-activity";
import type { MaintenanceUpgradeSurface } from "../knowledge-base/maintenance-upgrade-contract";
import type { KnowledgeLinkingTask } from "../knowledge-base/knowledge-linking-types";
import { knowledgeLinkingProgressText, knowledgeLinkingTaskGroup, renderMaintenanceProgressBar } from "../ui/codex-view/knowledge-linking-progress";
import { renderVaultMemoryBanner } from "./vault-memory-banner";
import { confirmAllDiaryReviews, diaryOrganizerInvitation, diaryReviewItems, diaryReviewTitle, renderDiaryReviewList } from "./diary-organizer-banner";
import { diaryHomeSummary } from "./diary-organizer-summary";
import type { VaultMemoryNotice } from "../storage/vault-identity";
import type { DiaryItem } from "../diary-organizer/types";
import type { CompanyService } from "../company/service";
import type { CompanyDocument, CompanyProject } from "../company/types";
import { RemoteConversationModal } from "./remote-conversation-modal";
import { friendlyDeviceName } from "../sync/conversations";
import { formatClock } from "./project-parts";
import { companyApprovals, companyDecisions, CompanyInteractionController } from "../company/interaction-bridge";
import { pendingDecisions } from "../company/logic";
import { agentLookup } from "./project-parts";
import { workbenchProjectCard, workbenchProjectSignature, workbenchProjects } from "./workbench-projects";
import { mountWorkbenchCloudSync, workbenchCloudSyncState } from "./cloud-sync-status";
import { fitWorkbenchModules, isWorkbenchPanelId, visibleWorkbenchNavigation, WORKBENCH_NAVIGATION, WORKBENCH_OVERVIEW, type WorkbenchNavigationItem, type WorkbenchPanelId } from "./workbench-navigation";
import { WorkbenchModulePanel, type WorkbenchEmbeddedView } from "./workbench-module-panel";
import type { WorkbenchNavigationId } from "../settings/workbench-navigation-settings";
import { LifeOverview } from "./life/overview";
import { lifeModeChoices, lifeSegments, setLifeSegmentPlayback } from "./life/segments";
import { normalizeLifeSettings, type LifeMode } from "./life/settings";
import { followupTodoKey, type FollowupTask } from "./life/followups";
import { EchoInkJournalView } from "./journal-page";

// Preserve existing desktop workspace restoration; the old view has its own ID.
export const VIEW_TYPE_ECHOINK_WORKBENCH = "codex-echoink-home";
type TaskGroups = Record<"interrupted" | "waiting" | "running" | "completed", TaskEntry[]>;
type TaskRow = { kind: "task"; entry: TaskEntry } | { kind: "linking"; task: Readonly<KnowledgeLinkingTask> } | { kind: "diary"; items: readonly DiaryItem[] };
type TaskProjection = CodexForObsidianPlugin["readPiConversationProjection"];
type WindowFrame = { owner: Window; id: number };
let viewId = 0;
export const WORKBENCH_NAVIGATION_DELAY_MS = 240;
const WORKBENCH_REFRESH_DEBOUNCE_MS = 100;
const WORKBENCH_REFRESH_MAX_WAIT_MS = 1_000;
const isProNavigation = (id: WorkbenchPanelId): boolean => id === "experts" || id === "news" || (id !== "overview" && isProWorkbenchModule(id));

function latestMaintenanceActivities(activities: readonly Readonly<MaintenanceActivity>[], entries: readonly TaskEntry[] = []): Map<string, Readonly<MaintenanceActivity>> {
  const latest = new Map<string, Readonly<MaintenanceActivity>>();
  for (const activity of activities) {
    const previous = latest.get(activity.originConversationId);
    if (!previous || activity.updatedAt > previous.updatedAt) latest.set(activity.originConversationId, activity);
  }
  for (const entry of entries) {
    const activity = maintenanceActivityForTask(entry, activities);
    if (activity) latest.set(entry.conversationId, activity); else latest.delete(entry.conversationId);
  }
  return latest;
}
export function groupWorkbenchTasks(entries: readonly TaskEntry[], now = Date.now(), maintenance: readonly Readonly<MaintenanceActivity>[] = []): TaskGroups {
  const groups: TaskGroups = { interrupted: [], waiting: [], running: [], completed: [] };
  const activities = latestMaintenanceActivities(maintenance, entries);
  const completedAt = (entry: TaskEntry) => activities.has(entry.conversationId) ? activities.get(entry.conversationId)!.completedAt : entry.taskCompletedAt ?? entry.updatedAt;
  for (const entry of entries) {
    if (entry.status !== "active" || !isUserTask(entry)) continue;
    const activity = activities.get(entry.conversationId), state = activity ? maintenanceTaskStatus(activity) : taskState(entry);
    const at = completedAt(entry);
    if (state !== "completed" || at !== undefined && sameDay(at, now)) groups[state].push(entry);
  }
  groups.interrupted.sort((a, b) => (activities.get(b.conversationId)?.updatedAt ?? b.taskInterruptedAt ?? b.updatedAt) - (activities.get(a.conversationId)?.updatedAt ?? a.taskInterruptedAt ?? a.updatedAt));
  groups.waiting.sort((a, b) => (activities.get(a.conversationId)?.updatedAt ?? a.updatedAt) - (activities.get(b.conversationId)?.updatedAt ?? b.updatedAt));
  groups.running.sort((a, b) => (a.taskStartedAt ?? a.updatedAt) - (b.taskStartedAt ?? b.updatedAt));
  groups.completed.sort((a, b) => (completedAt(b) ?? 0) - (completedAt(a) ?? 0));
  return groups;
}

/** Only a current, single-choice question can be answered from the overview. */
export function workbenchInlineQuestion(entry: TaskEntry, pending?: Readonly<EchoInkTurnInteraction>): Readonly<EchoInkQuestionPrompt> | undefined {
  if (!pending || pending.kind !== "question" || pending.status !== "pending"
    || pending.conversationId !== entry.conversationId || pending.piSessionId !== entry.piSessionId
    || pending.turnId !== entry.pendingResponse?.runId || entry.pendingResponse.kind !== "question"
    || pending.questions.length !== 1) return;
  const question = pending.questions[0];
  if (question.selection === "single" && question.questionId === entry.pendingResponse.questionId) return question;
}

const SETUP_TODO_ICONS: Record<WorkbenchSetupTodoKind, string> = { model: "plug", knowledge: "library", "knowledge-owner": "link-2-off", owners: "user-round-plus", "pro-owner": "crown" };
/** Unfinished tasks older than this fold under “更早 N 项”. */
export const WORKBENCH_RECENT_UNFINISHED_MS = 7 * 24 * 60 * 60 * 1000;
const REMINDERS_SHOWN = 2, REMOTE_SHOWN = 3;
/** Group order on the overview; a group that appears is inserted at its place. */
const GROUP_ORDER = ["waiting", "todos", "running", "projects", "interrupted", "signals", "completed", "remote-conversations"];
interface ReminderAction { label: string; key: string; run: () => unknown; variant: "primary" | "secondary" | "tertiary"; icon?: string }
interface Reminder {
  /** Data attribute naming the source, e.g. ["data-setup-todo", "model"]. */
  attr: [string, string];
  icon: string; text: string; sub?: string; warn?: boolean; pro?: boolean;
  actions: ReminderAction[];
  dismiss?: { label: string; key: string; run: () => unknown };
}
export class EchoInkWorkbenchView extends ItemView {
  private pressFeedbackDispose?: () => void;
  private weatherStage?: WorkbenchWeatherStage;
  private guideVisible = false;
  private remindersExpanded = false;
  private olderUnfinishedExpanded = false;
  private remoteExpanded = false;
  private diaryReviewOpen = false;
  private onboardingHistoryReady = false;
  private readonly onboardingChecks = new Map<string, string>();
  private stopNavObserver?: () => void;
  private navFrame?: WindowFrame;
  private navigationDirty = true;
  private signalFrame?: WindowFrame;
  private renderedSignals: readonly WorkbenchSignal[] = [];
  private readonly rowInputs = new WeakMap<HTMLElement, string>();
  private navigationInFlight = false;
  private navigationDelay: { owner: Window; id: number; cancel(): void } | null = null;
  private readonly navigationAnimations = new Map<HTMLButtonElement, () => void>();
  private overflowModules: WorkbenchNavigationItem[] = [];
  private navigationSignature = "";
  private memoryNotice: VaultMemoryNotice | null = null;
  private memoryError: string | null = null;
  private readonly port: ReturnType<typeof getWorkbenchDataService>;
  private readonly searchService: HomeSearchService;
  private readonly id = `echoink-workbench-${++viewId}`;
  private foreground: ForegroundView | null = null;
  private closed = true;
  private giftControl?: ReturnType<typeof mountWorkbenchGifts>;
  private starControl?: ReturnType<typeof mountWorkbenchStar>;
  private unsubscribers: (() => void)[] = [];
  private refreshTimer: (WindowFrame & { dueAt: number }) | null = null;
  private clockTimer: WindowFrame | null = null;
  private refreshVersion = 0;
  private refreshPending: "immediate" | { dueAt: number; deadline: number } | null = null;
  private languagePending = false;
  private refreshFlight: Promise<void> | null = null;
  private entries: readonly TaskEntry[] | null = null;
  private snapshot: WorkbenchSnapshot | null = null;
  private openingTodos?: WorkbenchSnapshot["todayTodos"];
  private knowledgeSource?: KnowledgeActivitySource;
  private linkingTask: Readonly<KnowledgeLinkingTask> | null = null;
  private knowledgeUnsubscribe?: () => void;
  private maintenanceActivities: readonly Readonly<MaintenanceActivity>[] = [];
  private maintenance = new Map<string, Readonly<MaintenanceActivity>>();
  private interruptions = new Map<string, TaskInterruptionSummary | null>();
  private interruptionRevisions = new Map<string, string>();
  private interruptionErrors = new Set<string>();
  private previewCards?: VisibleCards;
  private completedGroups?: RowGroups<TaskRow>;
  private readonly completedPreviews = new Map<string, { revision: string; text?: string; type?: WorkbenchResultType; error?: string }>();
  private readonly taskCardBodies = new Map<HTMLElement, HTMLElement>();
  private taskError = "";
  private dataError = "";
  private selectedTask = "";
  private signalsExpanded = false;
  private readonly busy = new Set<string>();
  private searchOpen = false;
  private searchTimer: number | null = null;
  private searchAbort: AbortController | null = null;
  private searchResolvedQuery: string | null = null;
  private searchMatches: HomeSearchMatch[] = [];
  private searchIndex = -1;
  /** What sits below the navigation: the overview or one module page. Part of the view state, so Obsidian's back/forward step through it. */
  private panelId: WorkbenchPanelId = WORKBENCH_OVERVIEW.id;
  private lifeMode: LifeMode = "work";
  private lifeOverview: LifeOverview | null = null;
  private lifeHost: HTMLElement | null = null;
  private workProjectionDirty = true;
  private modeSegments?: ReturnType<typeof lifeSegments<LifeMode>>;
  private panelToken = 0;
  private modulePanel: WorkbenchModulePanel | null = null;
  private panelHost: HTMLElement | null = null;
  private modulePageState: string | null = null;
  private panelFailed: WorkbenchPanelId | null = null;
  private companyService: CompanyService | null = null;
  private companyUnsubscribe?: () => void;
  private lastSurfaceNotice = -Infinity;
  private cloudSyncDispose?: () => void;
  private readonly companyInteractions: CompanyInteractionController;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: CodexForObsidianPlugin) {
    super(leaf);
    this.companyInteractions = new CompanyInteractionController(plugin);
    this.port = getWorkbenchDataService(plugin);
    this.searchService = new HomeSearchService(plugin.app, path => isHomeNotePath(path, plugin.settings.englishDiary));
  }
  getViewType(): string { return VIEW_TYPE_ECHOINK_WORKBENCH; }
  getDisplayText(): string { return this.t("工作台", "Workbench"); }
  getIcon(): string { return "layout-grid"; }
  getState(): Record<string, unknown> { return { ...super.getState(), module: this.panelId }; }
  async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const requested = (state as { module?: unknown } | null)?.module;
    const next = this.availablePanel(isWorkbenchPanelId(requested) ? requested : WORKBENCH_OVERVIEW.id);
    if (next !== this.panelId) {
      result.history = true;
      await this.showPanel(next);
    }
    await super.setState(state, result);
  }
  /** The module page shown below the navigation, if any. */
  embeddedModuleView(): WorkbenchEmbeddedView | null { return this.modulePanel?.current ?? null; }
  private get language() { return this.plugin.settings.settingsLanguage; }
  private t(zh: string, en: string): string { return this.language === "en" ? en : zh; }
  private field(name: string): HTMLElement { return this.contentEl.querySelector<HTMLElement>(`[data-wb="${name}"]`)!; }
  private active(): boolean { return !this.closed && (this.foreground?.isActive() ?? true); }

  async onOpen(): Promise<void> {
    this.pressFeedbackDispose?.(); this.pressFeedbackDispose = bindPressFeedback(this.contentEl);
    this.register(watchImeComposition(this.contentEl));
    this.closed = false;
    this.lifeMode = this.plugin.settings.workbenchLife?.defaultMode ?? "work";
    this.contentEl.addClass("echoink-workbench");
    this.contentEl.tabIndex = -1;
    this.renderShell();
    this.observeKnowledgeActivity();
    this.foreground = new ForegroundView(this, active => this.foregroundChanged(active));
    this.unsubscribers.push(this.plugin.releaseUpdate.subscribe(() => {
      if (this.active()) this.renderReminders();
    }));
    this.foregroundChanged(this.foreground.isActive());
    const service = this.plugin.getConversationRunService();
    this.unsubscribers.push(this.port.subscribe(() => this.scheduleRefresh()));
    this.unsubscribers.push(service.subscribe({ refresh: (_id, _message, shellChanged = true) => {
      if (!shellChanged) return;
      if (this.active() && this.plugin.settings.workbenchOnboardingDismissed) { this.syncGuideVisibility(); this.renderReminders(); }
      this.scheduleRefresh();
    }, clearAcceptedDraft() {}, isTaskVisible: () => false }));
    this.registerDomEvent(this.contentEl, "keydown", event => this.handleKeys(event));
    this.registerDomEvent(this.contentEl, "input", event => {
      if ((event.target as HTMLElement).dataset.wb === "search-input" && !isComposingInput(event)) this.scheduleSearch();
    });
    this.registerDomEvent(this.contentEl, "compositionend", () => this.scheduleSearch());
    this.registerDomEvent(this.contentEl, "pointermove", event => {
      const option = (event.target as HTMLElement).closest<HTMLElement>("[data-search-index]");
      if (option && this.searchOpen) this.selectSearchIndex(Number(option.dataset.searchIndex), false);
    });
    this.registerDomEvent(this.contentEl, "focusout", event => {
      if (event.relatedTarget && !this.field("search").contains(event.relatedTarget as Node)) this.closeSearch(false);
    });
    this.registerDomEvent(this.contentEl.ownerDocument, "pointerdown", event => {
      if (!this.field("search").contains(event.target as Node) && !this.field("search-trigger").contains(event.target as Node)) this.closeSearch(false);
    });
    for (const event of ["pointerover", "pointerout", "pointerdown", "pointerup", "focusin", "focusout", "keydown"] as const) {
      this.registerDomEvent(this.contentEl, event, () => queueMicrotask(() => this.syncTaskCardFeedback()));
    }
    this.registerDomEvent(this.contentEl, "scroll", () => this.syncTaskCardFeedback(), true);
    this.scheduleRefresh(0);
  }
  async onClose(): Promise<void> {
    this.pressFeedbackDispose?.(); this.pressFeedbackDispose = undefined;
    this.closed = true; this.refreshVersion++;
    this.lifeOverview?.dispose();
    this.lifeOverview = null;
    this.lifeHost = null;
    this.modeSegments = undefined;
    this.foreground?.dispose(); this.foreground = null;
    this.disposeHeader();
    for (const unsubscribe of this.unsubscribers.splice(0)) unsubscribe();
    this.knowledgeUnsubscribe?.(); this.knowledgeUnsubscribe = undefined; this.knowledgeSource = undefined; this.maintenanceActivities = []; this.maintenance.clear(); this.linkingTask = null;
    this.companyUnsubscribe?.(); this.companyUnsubscribe = undefined; this.companyService = null;
    this.companyInteractions.dispose();
    this.clearTimers(); this.stopSearchWork();
    this.panelToken++;
    const panel = this.modulePanel; this.modulePanel = null; this.panelHost = null;
    await panel?.clear();
    this.disposeControls(this.contentEl); this.contentEl.empty(); this.contentEl.removeClass("echoink-workbench");
  }
  private clearTimers(): void {
    this.stopPreviewCards();
    this.clearRefreshTimer();
    this.clockTimer?.owner.clearTimeout(this.clockTimer.id);
    this.clockTimer = null;
    this.clearSignalFrame();
  }
  private clearSignalFrame(): void {
    this.signalFrame?.owner.cancelAnimationFrame(this.signalFrame.id); this.signalFrame = undefined;
  }
  private clearRefreshTimer(): void {
    this.refreshTimer?.owner.clearTimeout(this.refreshTimer.id);
    this.refreshTimer = null;
  }
  private foregroundChanged(active: boolean): void {
    if (this.closed) return;
    setLifeSegmentPlayback(this.contentEl, active);
    this.syncPanelVisibility();
    this.weatherStage?.setActive(active);
    this.giftControl?.refresh();
    this.starControl?.refresh();
    if (!active) {
      this.clearNavigationPlayback();
      this.navFrame?.owner.cancelAnimationFrame(this.navFrame.id); this.navFrame = undefined;
      this.clearTimers(); this.stopSearchWork(); this.refreshVersion++; this.refreshPending = "immediate";
      return;
    }
    void this.plugin.releaseUpdate.checkIfStale(this.plugin.manifest.version);
    if (this.languagePending) { this.languagePending = false; void this.refreshLanguage(); return; }
    this.renderReminders();
    this.scheduleNav(true);
    this.scheduleRefresh(0);
    if (this.searchOpen) this.scheduleSearch();
  }
  private scheduleRefresh(delay = WORKBENCH_REFRESH_DEBOUNCE_MS): void {
    if (this.closed) return;
    const owner = this.contentEl.ownerDocument.defaultView;
    if (!owner) return;
    if (delay === 0) {
      this.refreshPending = "immediate";
    } else if (this.refreshPending !== "immediate") {
      const now = owner.performance.now();
      const deadline = this.refreshPending?.deadline ?? now + WORKBENCH_REFRESH_MAX_WAIT_MS;
      this.refreshPending = { dueAt: Math.min(now + delay, deadline), deadline };
    }
    this.armRefreshTimer();
  }
  private armRefreshTimer(): void {
    if (this.refreshFlight || !this.refreshPending || !this.active()) return;
    const owner = this.contentEl.ownerDocument.defaultView;
    if (!owner) return;
    const dueAt = this.refreshPending === "immediate" ? 0 : this.refreshPending.dueAt;
    if (this.refreshTimer?.owner === owner && this.refreshTimer.dueAt === dueAt) return;
    this.clearRefreshTimer();
    const wait = Math.max(0, Math.ceil(dueAt - owner.performance.now()));
    this.refreshTimer = { owner, dueAt, id: owner.setTimeout(() => { this.refreshTimer = null; void this.refresh(); }, wait) };
  }
  private observeKnowledgeActivity(): void {
    const source = this.plugin.getKnowledgeActivitySource?.();
    if (source === this.knowledgeSource) return;
    this.knowledgeUnsubscribe?.(); this.knowledgeUnsubscribe = undefined; this.knowledgeSource = source;
    const initial = source?.snapshot();
    this.linkingTask = initial?.linking ?? [initial?.primary, initial?.other].find(activity => activity?.kind === "linking")?.task ?? null;
    this.maintenanceActivities = initial?.maintenance ?? [];
    this.maintenance = latestMaintenanceActivities(this.maintenanceActivities, this.entries ?? []);
    if (source) this.knowledgeUnsubscribe = source.subscribe(snapshot => {
      this.linkingTask = snapshot.linking ?? [snapshot.primary, snapshot.other].find(activity => activity?.kind === "linking")?.task ?? null;
      this.maintenanceActivities = snapshot.maintenance;
      this.maintenance = latestMaintenanceActivities(this.maintenanceActivities, this.entries ?? []);
      if (this.active()) this.render(); else this.refreshPending = "immediate";
    });
  }
  /** The company service can load after the workbench opens; render() re-checks it. */
  private watchCompany(): void {
    const service = this.plugin.companyService;
    if (service === this.companyService) return;
    this.companyUnsubscribe?.(); this.companyUnsubscribe = undefined; this.companyService = service;
    if (service) this.companyUnsubscribe = service.subscribe(() => { if (this.active()) this.render(); else this.refreshPending = "immediate"; });
    // SyncOverview already notifies every home surface through the plugin host.
  }
  private renderProjects(): void {
    this.watchCompany();
    const doc = this.companyService?.doc;
    const overview = this.plugin.syncOverview?.snapshot();
    type Item = { readonly key: string; readonly project: CompanyProject; readonly doc: CompanyDocument; readonly device?: { id: string; name: string } };
    const items: Item[] = doc ? workbenchProjects(doc).map(project => ({ key: `project-${project.id}`, project, doc })) : [];
    // Other devices' unfinished projects follow this device's own; they are read-only here.
    for (const project of overview?.projects ?? []) {
      const remote = overview?.docs[project.deviceId];
      if (remote) items.push({ key: `project-${project.deviceId}-${project.id}`, project, doc: remote, device: { id: project.deviceId, name: project.deviceName } });
    }
    const section = this.group("projects", this.t("项目", "Projects"), items.length, "grid");
    if (!section) return;
    const agents = this.plugin.settings.agentRegistry.agents, agent = agentLookup(agents);
    const approvals = doc ? companyApprovals(this.plugin, doc) : [];
    const roster = agents.map(a => [a.id, a.name, a.avatar]);
    this.syncRows(section.lastElementChild as HTMLElement, items, item => item.key,
      item => JSON.stringify([this.language, workbenchProjectSignature(item.doc, item.project), roster, item.device, item.device ? [] : approvals.filter(a => a.dispatch.projectId === item.project.id).map(a => a.key)]),
      item => {
        const card = workbenchProjectCard(this.contentEl.ownerDocument, item.doc, item.project, agent,
          () => { void this.plugin.activateProjectPage(item.project.id, item.device?.id).catch(error => new Notice(message(error, this.language))); }, item.device ? 0 : approvals.filter(a => a.dispatch.projectId === item.project.id).length);
        if (item.device) {
          card.classList.add("is-remote");
          const where = card.querySelector<HTMLElement>(".wb-project-head")?.createSpan({ cls: "wb-project-status wb-project-device" });
          if (where) { setIcon(where.createSpan({ cls: "wb-project-status-icon", attr: { "aria-hidden": "true" } }), "monitor-smartphone"); where.createSpan({ text: this.t(`在${item.device.name}上运行`, `Running on ${item.device.name}`) }); }
        }
        return card;
      });
  }
  /** Conversations other devices mirrored into the sync folder: open read-only, or continue here as a new conversation. */
  private renderRemoteConversations(): void {
    const all = this.plugin.syncOverview?.snapshot().conversations.slice(0, 20) ?? [];
    const section = this.group("remote-conversations", this.t("其他设备会话", "Other device conversations"), all.length, "list");
    if (!section) return;
    const hidden = all.length - REMOTE_SHOWN;
    this.headingToggle(section, "remote-more", hidden > 0, this.remoteExpanded, this.t(`还有 ${hidden} 条`, `Show ${hidden} more`), () => { this.remoteExpanded = !this.remoteExpanded; this.render(); });
    const items = this.remoteExpanded ? all : all.slice(0, REMOTE_SHOWN);
    this.syncRows(this.groupBody(section), items, item => `remote-${item.deviceId}-${item.id}`, item => JSON.stringify([this.language, item]), item => {
      const row = ownedDiv(this.contentEl.ownerDocument); row.className = "wb-completed"; row.dataset.remoteConversation = `${item.deviceId}:${item.id}`;
      const button = this.button(row, "", `remote-${item.deviceId}-${item.id}`, () => new RemoteConversationModal(this.plugin, item).open(), "tertiary"); button.classList.add("wb-completed-body");
      setIcon(button.createSpan({ cls: "wb-result-kind", attr: { "aria-label": this.t("对话", "Conversation") } }), "message-square-text");
      const copy = button.createSpan({ cls: "wb-grow" }); copy.createSpan({ cls: "wb-row-title", text: item.title });
      const sub = copy.createSpan({ cls: "wb-completed-sub" });
      const deviceName = friendlyDeviceName(item.deviceName);
      const continuedDevices = item.continuedOn.map(device => friendlyDeviceName(device.deviceName));
      sub.createSpan({ cls: "wb-completed-agent", text: this.t(`在${deviceName}上`, `On ${deviceName}`) });
      sub.createSpan({ cls: "wb-secondary", text: `· ${continuedDevices.length ? this.t(`已在${continuedDevices.join("、")}接着聊`, `Continued on ${continuedDevices.join(", ")}`) : item.preview ?? ""}` });
      button.createSpan({ cls: "wb-time", text: formatClock(item.updatedAt) });
      return row;
    });
  }
  /** A text button at the right of a group heading that shows or folds the rest of the group. */
  private headingToggle(section: HTMLElement, key: string, show: boolean, expanded: boolean, label: string, toggle: () => void): void {
    const heading = section.firstElementChild as HTMLElement;
    let button = heading.querySelector<HTMLButtonElement>(`[data-wb="${key}"]`);
    if (!show) { if (button) { this.disposeControls(button); button.remove(); } return; }
    if (!button) { button = this.button(heading, "", key, toggle, "tertiary"); button.dataset.wb = key; }
    button.textContent = expanded ? this.t("收起", "Collapse") : label;
    button.setAttribute("aria-expanded", String(expanded)); button.setAttribute("aria-controls", this.groupBody(section).id ||= `${this.id}-${key}`);
  }
  private groupBody(section: HTMLElement): HTMLElement { return section.lastElementChild as HTMLElement; }
  private taskGroups(now: number): TaskGroups {
    const doc = this.plugin.companyService?.doc;
    const companyPending = new Set(doc ? [...companyApprovals(this.plugin, doc, { includeJudging: true }).map(item => item.dispatch.id),
      ...pendingDecisions(doc).map(dispatch => dispatch.id)] : []);
    // Group from the original batch activities, just as the card does. The
    // per-task display map has already collapsed those batches into one row.
    return groupWorkbenchTasks((this.entries ?? []).filter(entry => !companyPending.has(entry.conversationId)), now, this.maintenanceActivities);
  }
  private taskState(entry: TaskEntry): keyof TaskGroups {
    const activity = this.maintenance.get(entry.conversationId);
    return activity ? maintenanceTaskStatus(activity) : taskState(entry);
  }
  async refresh(): Promise<void> {
    if (!this.active()) { this.refreshPending = "immediate"; return; }
    if (this.refreshFlight) { this.refreshPending = "immediate"; return this.refreshFlight; }
    this.clearRefreshTimer();
    this.stopPreviewCards();
    this.refreshPending = null;
    const version = ++this.refreshVersion;
    this.observeKnowledgeActivity();
    const now = Date.now();
    const projections = new Map<string, ReturnType<TaskProjection>>();
    const readProjection: TaskProjection = id => {
      let promise = projections.get(id);
      if (!promise) { promise = this.plugin.readPiConversationProjection(id); projections.set(id, promise); }
      return promise;
    };
    this.refreshFlight = (async () => {
      const taskEntries = this.plugin.listPiConversations();
      const firstOpen = this.snapshot === null;
      this.openingTodos = undefined;
      const taskList = this.plugin.listAgentTaskEntries(false, taskEntries);
      const localItems = Promise.allSettled([this.port.load(now, taskEntries, firstOpen ? todos => {
        // Use the actual to-do result above the first task, so the loading
        // placeholder does not later shift the controls under the pointer.
        if (this.active() && version === this.refreshVersion) this.openingTodos = todos;
      } : undefined)]);
      const [tasks, memory, memoryError] = await Promise.allSettled([taskList, this.plugin.getVaultMemoryNotice?.(), this.plugin.getVaultMemoryError?.()]);
      if (!this.active() || version !== this.refreshVersion) return;
      if (memory.status === "fulfilled") this.memoryNotice = memory.value ?? null;
      if (memoryError.status === "fulfilled") this.memoryError = memoryError.value ?? null;
      if (tasks.status === "fulfilled") {
        this.entries = tasks.value;
        this.maintenance = latestMaintenanceActivities(this.maintenanceActivities, this.entries);
        this.taskError = "";
        await this.syncOnboardingHistory(version, readProjection);
        if (!this.active() || version !== this.refreshVersion) return;
      }
      else this.taskError = rawErrorText(tasks.reason);

      // Tasks are independent of the Inbox/Wiki scan. On a cold open show
      // usable cards on the next frame if the rest of the overview is slow.
      const owner = this.contentEl.ownerDocument.defaultView;
      if (firstOpen && owner && this.entries?.length && this.panelId === WORKBENCH_OVERVIEW.id) {
        let id = 0;
        const frame = new Promise<null>(resolve => { id = owner.requestAnimationFrame(() => resolve(null)); });
        if (await Promise.race([localItems, frame]) !== null) owner.cancelAnimationFrame(id);
        else if (this.active() && version === this.refreshVersion) this.render(now);
      }
      const [snapshot] = await localItems;
      if (!this.active() || version !== this.refreshVersion) return;
      this.openingTodos = undefined;
      if (snapshot.status === "fulfilled") { this.snapshot = snapshot.value; this.dataError = ""; }
      else this.dataError = rawErrorText(snapshot.reason);
      const groups = tasks.status === "fulfilled" ? this.taskGroups(now) : undefined;
      const interrupted = groups?.interrupted ?? [];
      const unread = interrupted.filter(entry => {
        const id = entry.conversationId;
        if (this.interruptionRevisions.get(id) === this.interruptionRevision(entry) && !this.interruptionErrors.has(id)) return false;
        this.interruptions.delete(id);
        this.interruptionRevisions.delete(id);
        this.interruptionErrors.delete(id);
        return this.olderUnfinishedExpanded || this.isRecentInterruption(entry, now);
      });
      if (tasks.status === "fulfilled") {
        const ids = new Set(interrupted.map(entry => entry.conversationId));
        for (const id of this.interruptions.keys()) if (!ids.has(id)) { this.interruptions.delete(id); this.interruptionRevisions.delete(id); this.interruptionErrors.delete(id); }
        for (const id of this.interruptionErrors) if (!ids.has(id)) this.interruptionErrors.delete(id);
        const completedIds = new Set(groups!.completed.map(entry => entry.conversationId));
        for (const id of this.completedPreviews.keys()) if (!completedIds.has(id)) this.completedPreviews.delete(id);
      }
      this.render(now);
      // Previews and interruption details only feed the overview cards; they load when it is showing.
      if (!this.isOverviewCurrent(version)) return;
      await Promise.all([
        this.loadCompletedPreviews(groups?.completed ?? [], version, now, projections),
        (async () => {
          if (!unread.length) return;
          const current = () => this.isOverviewCurrent(version);
          await mapBatches(unread, 3, async entry => {
            if (!current() || (!this.olderUnfinishedExpanded && !this.isRecentInterruption(entry, now))) return;
            const id = entry.conversationId;
            try {
              const info = this.maintenance.has(id)
                ? await this.plugin.readTaskInterruption(id)
                : await this.plugin.readTaskInterruptionSummary(entry);
              if (!current()) return;
              this.interruptions.set(id, info);
              this.interruptionRevisions.set(id, this.interruptionRevision(entry));
            } catch {
              if (current()) this.interruptionErrors.add(id);
            }
          });
          if (current()) this.render(now);
        })()
      ]);
    })().catch(error => {
      if (this.active() && version === this.refreshVersion) { this.taskError = rawErrorText(error); this.render(now); }
    }).finally(() => {
      this.refreshFlight = null;
      if (this.active()) {
        if (this.refreshPending) this.armRefreshTimer();
        else this.scheduleClock();
      }
    });
    return this.refreshFlight;
  }
  async refreshLanguage(): Promise<void> {
    if (!this.active()) { this.languagePending = true; this.refreshPending = "immediate"; return; }
    const query = this.searchOpen ? (this.field("search-input") as HTMLInputElement).value : null;
    this.stopSearchWork(); this.renderShell(); this.render();
    if (query !== null) { (this.field("search-input") as HTMLInputElement).value = query; this.openSearch(); }
    await this.refresh();
  }
  refreshIfSettingsChanged(): void {
    this.syncModuleEntry();
    // Keep the first change immediate. Bulk sync and repeated service notices
    // share the same bounded wait as file changes, without delaying handoffs.
    const now = this.contentEl.ownerDocument.defaultView?.performance.now() ?? 0;
    const elapsed = now - this.lastSurfaceNotice;
    this.lastSurfaceNotice = now;
    this.refreshHomeSurfaces(elapsed >= 0 && elapsed < WORKBENCH_REFRESH_DEBOUNCE_MS);
    void this.embeddedModuleView()?.refreshIfSettingsChanged?.();
  }
  /** Returns to the overview, as the workbench entry points (ribbon, startup, a module tab's back button) expect. */
  async showOverview(): Promise<void> { await this.navigatePanel(WORKBENCH_OVERVIEW.id); }
  refreshHomeSurfaces(batched = false): void {
    if (this.snapshot?.signals.length && this.panelId === WORKBENCH_OVERVIEW.id && !this.signalFrame && this.active()) {
      const owner = this.contentEl.ownerDocument.defaultView;
      if (owner) this.signalFrame = { owner, id: owner.requestAnimationFrame(() => {
        this.signalFrame = undefined;
        if (!this.active() || this.panelId !== WORKBENCH_OVERVIEW.id) return;
        const remaining = this.remainingSignals(this.snapshot?.signals ?? []);
        if (remaining.length !== this.renderedSignals.length || remaining.some((signal, i) => this.renderedSignals[i] !== signal)) {
          this.renderSignals(remaining);
        }
      }) };
    }
    this.scheduleRefresh(batched ? WORKBENCH_REFRESH_DEBOUNCE_MS : 0);
  }
  private scheduleClock(): void {
    if (!this.active()) return;
    const owner = this.contentEl.ownerDocument.defaultView;
    this.clockTimer?.owner.clearTimeout(this.clockTimer.id);
    const now = Date.now(), date = new Date(now);
    const targets = [new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime()];
    const evening = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 18).getTime();
    if (evening > now) targets.push(evening);
    if (this.snapshot?.nextRefreshAt && this.snapshot.nextRefreshAt > now) targets.push(this.snapshot.nextRefreshAt);
    const diaryRefreshAt = diaryHomeSummary(this.plugin.diaryOrganizer?.engine.getState().items ?? [], now).nextRefreshAt;
    if (diaryRefreshAt && diaryRefreshAt > now) targets.push(diaryRefreshAt);
    if (this.lifeMode === "work" && this.entries?.some(entry => entry.status === "active" && !this.maintenance.has(entry.conversationId) && taskState(entry) === "running")) targets.push(now + 60_000);
    this.clockTimer = owner ? { owner, id: owner.setTimeout(() => { this.clockTimer = null; this.scheduleRefresh(0); }, Math.max(1, Math.min(...targets) - now + 25)) } : null;
  }

  private button(parent: HTMLElement, text: string, key: string, action: () => unknown, variant: "primary" | "secondary" | "tertiary" | "icon" = "secondary", icon?: string): HTMLButtonElement {
    const button = createOriginButton(parent, { cls: `wb-button is-${variant}`, text, attr: { "data-wb-focus": key, ...(variant === "icon" ? { "aria-label": text } : {}) } });
    if (variant === "icon") { button.textContent = ""; attachNativeTooltip(button, text); }
    applyAmicroButton(button, { variant });
    if (icon) { const node = button.createSpan({ cls: "wb-button-icon", attr: { "aria-hidden": "true" } }); if (isAnimateIconName(icon)) renderAnimateIcon(node, icon); else setIcon(node, icon); button.prepend(node); }
    button.onclick = () => { void Promise.resolve().then(action).catch(error => showWorkbenchActionFailure(this.plugin, error)); };
    return button;
  }
  private navigationButton(parent: HTMLElement, text: string, key: string, icon: string, action: () => unknown, delay = WORKBENCH_NAVIGATION_DELAY_MS): HTMLButtonElement {
    const button = this.button(parent, text, key, async () => {
      this.playNavigationIcon(button);
      if (delay === 0) { await action(); return; }
      if (this.navigationInFlight) return;
      this.navigationInFlight = true;
      try {
        const proceed = await new Promise<boolean>(resolve => {
          const owner = button.ownerDocument.defaultView!;
          const id = owner.setTimeout(() => { this.navigationDelay = null; resolve(true); }, delay);
          this.navigationDelay = { owner, id, cancel: () => resolve(false) };
        });
        if (proceed && !this.closed && button.isConnected) await action();
      } finally { this.navigationInFlight = false; }
    }, "tertiary", icon);
    return button;
  }
  private playNavigationIcon(button: HTMLButtonElement): void {
    this.navigationAnimations.get(button)?.();
    const owner = button.ownerDocument.defaultView!;
    const cleanup = () => {
      owner.clearTimeout(timer);
      button.removeEventListener("animationend", onEnd);
      button.classList.remove("is-nav-animating");
      this.navigationAnimations.delete(button);
    };
    const onEnd = () => {
      if (!button.getAnimations?.({ subtree: true }).some(animation => animation.playState === "running" || animation.pending)) cleanup();
    };
    // Fallback also clears reduced-motion / hidden-document animations that emit no end event.
    const timer = owner.setTimeout(cleanup, 1_000);
    this.navigationAnimations.set(button, cleanup);
    button.addEventListener("animationend", onEnd);
    button.classList.remove("is-nav-animating");
    // Flush the removed state so a repeated activation restarts the same CSS animation.
    void button.offsetWidth;
    button.classList.add("is-nav-animating");
  }
  private clearNavigationPlayback(): void {
    if (this.navigationDelay) {
      this.navigationDelay.owner.clearTimeout(this.navigationDelay.id);
      this.navigationDelay.cancel(); this.navigationDelay = null;
    }
    for (const cleanup of this.navigationAnimations.values()) cleanup();
  }
  private renderShell(): void {
    this.disposeHeader();
    this.lifeOverview?.dispose();
    this.lifeOverview = null;
    this.workProjectionDirty = true;
    // The module page outlives a shell redraw (language change); detach it before its controls could be disposed.
    this.panelHost?.remove();
    this.disposeControls(this.contentEl); this.contentEl.empty(); this.searchOpen = false;
    const page = this.contentEl.createDiv({ cls: "wb-page", attr: { "data-wb": "page" } });
    const header = page.createEl("header", { cls: "wb-header" });
    const titles = header.createDiv({ cls: "wb-heading" });
    titles.createEl("h1", { text: this.t("工作台", "Workbench") });
    titles.createEl("time", { cls: "wb-date", attr: { "data-wb": "date" } });
    this.modeSegments = lifeSegments(header, this.t("工作台模式", "Workbench mode"), lifeModeChoices(this.language !== "en", true), this.lifeMode, mode => {
      this.setLifeMode(mode);
      if (this.panelId !== WORKBENCH_OVERVIEW.id) void this.showOverview().catch(error => showWorkbenchActionFailure(this.plugin, error));
    });
    this.modeSegments.element.addClass("wb-mode-switch");
    this.weatherStage = new WorkbenchWeatherStage(header, this.plugin, state => {
      const key = { unfinished: "interrupted", waiting: "waiting", working: "running", done: "completed", idle: "" }[state];
      const reveal = () => {
        this.setLifeMode("work");
        const section = this.field("groups").querySelector<HTMLElement>(`[data-wb-group="${key}"]`);
        section?.scrollIntoView({ block: "start", behavior: this.contentEl.ownerDocument.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
        section?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
      };
      // The task groups live in the overview; bring it back first when a module page is showing.
      if (this.panelId === WORKBENCH_OVERVIEW.id) reveal();
      else void this.navigatePanel(WORKBENCH_OVERVIEW.id).then(reveal).catch(error => showWorkbenchActionFailure(this.plugin, error));
    });
    this.weatherStage.setLifeMode(this.lifeMode === "life");
    if (this.foreground) this.weatherStage.setActive(this.active());
    const actions = header.createDiv({ cls: "wb-header-actions" });
    actions.dataset.wb = "header-actions";
    const notices = this.plugin.workbenchNotices;
    if (notices) {
      const gift = this.button(actions, giftTriggerLabel(this.language), "workbench-gift", () => {}, "icon", "gift");
      this.giftControl = mountWorkbenchGifts(gift, notices, { language: () => this.language, visible: () => this.active() });
    }
    this.button(actions, this.t("搜索笔记", "Search notes"), "search-trigger", () => this.openSearch(), "icon", "search").dataset.wb = "search-trigger";
    this.button(actions, this.t("插件设置", "Plugin settings"), "settings", () => this.plugin.openEchoInkGeneralSettings(), "icon", "settings");
    const newTask = this.button(actions, this.t("新任务", "New task"), "new-task", () => this.plugin.openAgentTaskList(GENERAL_ASSISTANT_ID), "primary", "plus");
    if (notices) this.starControl = mountWorkbenchStar(actions, notices, {
      language: this.language, focusFallback: newTask,
      canShow: () => this.active() && this.panelId === WORKBENCH_OVERVIEW.id && !this.searchOpen &&
        !this.plugin.isWorkbenchStarBlocked() && !actions.ownerDocument.querySelector(".modal-container, dialog[open]")
    });
    const nav = header.createEl("nav", { cls: "wb-modules", attr: { "data-wb": "modules", "aria-labelledby": `${this.id}-nav-label` } });
    header.createSpan({ cls: "echoink-sr-only", text: this.t("插件导航", "Modules"), attr: { id: `${this.id}-nav-label` } });
    this.renderNavigationButtons(nav);
    // Search opens right under the navigation, on the overview and on module pages alike.
    this.renderSearchShell(page);
    const overview = page.createDiv({ cls: "wb-overview", attr: { "data-wb": "overview" } });
    // Problems that block work stay on top, unfolded; everything else lives in one reminders list.
    overview.createDiv({ attr: { "data-wb": "memory-notice", "aria-live": "polite" } });
    overview.createDiv({ cls: "wb-status", attr: { "data-wb": "status", "aria-live": "polite" } });
    overview.createDiv({ attr: { "data-wb": "reminders", "aria-live": "polite" } }).hidden = true;
    this.stopNavObserver = bindOwnerWindow(nav, win => {
      let width = -1;
      const observer = win.ResizeObserver ? new win.ResizeObserver(entries => {
        const next = entries[0]?.contentRect.width;
        if (next !== undefined && next !== width) { width = next; this.scheduleNav(true); }
      }) : undefined;
      observer?.observe(nav);
      this.scheduleNav(true);
      return () => {
        observer?.disconnect();
        this.navFrame?.owner.cancelAnimationFrame(this.navFrame.id);
        this.navFrame = undefined;
      };
    });
    void this.contentEl.ownerDocument.fonts?.ready.then(() => { if (nav.isConnected) this.scheduleNav(true); });
    overview.createDiv({ cls: "wb-groups", attr: { "data-wb": "groups" } });
    overview.createDiv({ cls: "wb-empty", text: this.t("暂时没有待处理的事", "Nothing to handle right now"), attr: { "data-wb": "empty" } }).hidden = true;
    this.lifeHost = page.createDiv({ cls: "echoink-life-overview" });
    this.lifeHost.hidden = true;
    const firstMount = !this.panelHost;
    if (this.panelHost) page.appendChild(this.panelHost);
    else {
      this.panelHost = page.createDiv({ cls: "wb-module-panel", attr: { "data-wb": "module-panel" } });
      this.modulePanel = this.createModulePanel(this.panelHost);
    }
    // A redraw keeps the open module page; only the locked/setup notice belongs to the old language.
    if (this.panelId !== WORKBENCH_OVERVIEW.id && (firstMount || this.modulePageState !== null)) {
      void this.showPanel(this.availablePanel(this.panelId)).catch(error => showWorkbenchActionFailure(this.plugin, error));
    }
    this.syncPanelVisibility();
    this.render();
  }

  private mountLife(root: HTMLElement): void {
    this.lifeOverview = new LifeOverview(root, this.plugin, {
      work: () => this.setLifeMode("work"),
      open: id => { void this.openTask(id).catch(error => showWorkbenchActionFailure(this.plugin, error)); },
      answer: (entry, questionId, optionId) => { void this.runAction(`answer-${entry.conversationId}`, () => answerWorkbenchQuestion(this.plugin, entry, questionId, optionId)); },
      complete: todo => { void this.runAction(this.todoKey(todo), () => this.plugin.getTodoStore().toggleDone(todo, true)); },
      journal: () => { void this.selectModule("journal").catch(error => showWorkbenchActionFailure(this.plugin, error)); },
      persona: month => {
        void this.selectModule("journal").then(async () => {
          const view = this.embeddedModuleView();
          if (view instanceof EchoInkJournalView) await view.openPersonaMonth(month);
        }).catch(error => showWorkbenchActionFailure(this.plugin, error));
      },
      slice: id => {
        const opening = id === "memory" ? this.plugin.activateMemoryView() : this.selectModule(id);
        void opening.catch(error => showWorkbenchActionFailure(this.plugin, error));
      }
    });
  }

  private createModulePanel(host: HTMLElement): WorkbenchModulePanel { return new WorkbenchModulePanel(host, this.leaf, this.plugin); }
  /** Overview first and fixed, then the user's order from settings; the More button collects what does not fit. */
  private renderNavigationButtons(nav: HTMLElement): void {
    this.clearNavigationPlayback();
    this.disposeControls(nav); nav.empty();
    const items = visibleWorkbenchNavigation(this.plugin);
    this.navigationSignature = this.navigationKey(items);
    this.navigationDirty = true;
    for (const module of [WORKBENCH_OVERVIEW, ...items]) this.moduleButton(nav, module);
    this.navigationButton(nav, this.t("更多", "More"), "module-more", "ellipsis", () => this.openMoreModules(), 0).dataset.wb = "module-more";
    this.syncNavigationSelection();
  }
  private navigationKey(items: readonly WorkbenchNavigationItem[]): string { return `${this.language}|${items.map(item => item.id).join(",")}`; }
  /** Settings changed the order or visibility: rebuild only the navigation row. */
  refreshNavigation(): void {
    if (this.closed) return;
    const nav = this.contentEl.querySelector<HTMLElement>('[data-wb="modules"]');
    if (!nav || this.navigationKey(visibleWorkbenchNavigation(this.plugin)) === this.navigationSignature) return;
    const focused = nav.contains(this.contentEl.ownerDocument.activeElement) ? (this.contentEl.ownerDocument.activeElement as HTMLElement).dataset.module : undefined;
    this.renderNavigationButtons(nav);
    this.syncNavigationBadges();
    if (focused) nav.querySelector<HTMLElement>(`[data-module="${focused}"]`)?.focus();
    this.scheduleNav();
  }
  private moduleButton(nav: HTMLElement, module: WorkbenchNavigationItem | typeof WORKBENCH_OVERVIEW): HTMLButtonElement {
    const button = this.button(nav, this.language === "en" ? module.en : module.zh, `module-${module.id}`, () => undefined, "tertiary", module.icon);
    button.dataset.module = module.id;
    const open = (newTab: boolean) => {
      this.playNavigationIcon(button);
      void this.selectModule(module.id, newTab).catch(error => showWorkbenchActionFailure(this.plugin, error));
    };
    // Plain click switches below the navigation; Cmd/Ctrl-click or middle-click keeps the old tab.
    button.onclick = event => open(event.metaKey || event.ctrlKey);
    button.onauxclick = event => { if (event.button === 1) { event.preventDefault(); open(true); } };
    return button;
  }

  private disposeHeader(): void {
    this.giftControl?.dispose(); this.giftControl = undefined;
    this.starControl?.dispose(); this.starControl = undefined;
    this.cloudSyncDispose?.(); this.cloudSyncDispose = undefined;
    this.clearNavigationPlayback();
    this.stopNavObserver?.(); this.stopNavObserver = undefined;
    this.navFrame?.owner.cancelAnimationFrame(this.navFrame.id);
    this.navFrame = undefined; this.weatherStage?.dispose(); this.weatherStage = undefined;
  }
  private scheduleNav(invalidate = false): void {
    if (invalidate) this.navigationDirty = true;
    if (!this.navigationDirty || this.navFrame !== undefined || !this.active()) return;
    const owner = this.contentEl.ownerDocument.defaultView;
    if (owner) this.navFrame = { owner, id: owner.requestAnimationFrame(() => { this.navFrame = undefined; this.fitNavigation(); }) };
  }
  private fitNavigation(): void {
    if (!this.navigationDirty || !this.active()) return;
    this.navigationDirty = false;
    const nav = this.field("modules"), more = this.field("module-more");
    const focused = this.contentEl.ownerDocument.activeElement;
    const buttons = Array.from(nav.querySelectorAll<HTMLButtonElement>("button[data-module]"));
    buttons.forEach(button => { button.hidden = false; }); more.hidden = false;
    const widths = buttons.map(button => button.getBoundingClientRect().width);
    const moreWidth = more.getBoundingClientRect().width;
    const gap = Number.parseFloat(this.contentEl.ownerDocument.defaultView!.getComputedStyle(nav).columnGap) || 4;
    const available = nav.getBoundingClientRect().width;
    if (!available && !moreWidth && widths.every(width => width === 0)) {
      more.hidden = true;
      this.overflowModules = [];
      this.syncNavigationSelection();
      return;
    }
    const visible = fitWorkbenchModules(widths, gap, available, moreWidth);
    const overflow = buttons.slice(visible);
    this.overflowModules = overflow.flatMap(button => {
      button.hidden = true;
      const item = WORKBENCH_NAVIGATION.find(module => module.id === button.dataset.module);
      return item ? [item] : [];
    });
    more.hidden = !overflow.length;
    this.syncNavigationSelection();
    if (overflow.some(button => button === focused)) more.focus();
  }
  /** The current entry keeps a selected state; when it sits in More, More carries it. */
  private syncNavigationSelection(): void {
    const nav = this.contentEl.querySelector<HTMLElement>('[data-wb="modules"]');
    if (!nav) return;
    nav.querySelectorAll<HTMLButtonElement>("button[data-module]").forEach(button => {
      const current = button.dataset.module === this.panelId;
      button.classList.toggle("is-current", current);
      if (current) button.setAttribute("aria-current", "page"); else button.removeAttribute("aria-current");
    });
    const more = nav.querySelector<HTMLButtonElement>('[data-wb="module-more"]');
    const inMore = this.overflowModules.some(module => module.id === this.panelId);
    more?.classList.toggle("is-current", inMore);
    if (inMore) more?.setAttribute("aria-current", "page"); else more?.removeAttribute("aria-current");
  }
  private openMoreModules(): void {
    const menu = new Menu();
    for (const module of this.overflowModules) menu.addItem(item => item.setTitle(`${this.language === "en" ? module.en : module.zh}${isProNavigation(module.id) && !workbenchHasPro(this.plugin) ? " · PRO" : ""}`).setIcon(module.icon).setChecked(module.id === this.panelId)
      .onClick(event => { void this.selectModule(module.id, event instanceof MouseEvent && (event.metaKey || event.ctrlKey)).catch(error => showWorkbenchActionFailure(this.plugin, error)); }));
    const box = this.field("module-more").getBoundingClientRect(); menu.showAtPosition({ x: box.left, y: box.bottom });
  }
  private async syncOnboardingHistory(version: number, readProjection: TaskProjection): Promise<void> {
    const settings = this.plugin.settings;
    const dismiss = async () => {
      this.onboardingHistoryReady = true;
      if (settings.workbenchOnboardingDismissed) return;
      settings.workbenchOnboardingDismissed = true;
      await this.plugin.saveSettings(true, { flushConversationStore: false }).catch(() => undefined);
    };
    if (settings.workbenchOnboardingDismissed) { this.onboardingHistoryReady = true; return; }
    if (settings.sessions.some(session => session.messages.some(message => message.role === "user"))) { await dismiss(); return; }
    const candidates = new Map<string, string>();
    for (const session of settings.sessions) if (!session.id.startsWith("knowledge-linking-")) candidates.set(session.id, `${session.piSessionId ?? ""}:${session.updatedAt}`);
    for (const entry of this.entries ?? []) if (isUserTask(entry)) candidates.set(entry.conversationId, `${entry.piSessionId}:${entry.updatedAt}`);
    const unread = [...candidates].filter(([id, revision]) => this.onboardingChecks.get(id) !== revision);
    let failed = false;
    for (let offset = 0; offset < unread.length; offset += 4) {
      const batch = unread.slice(offset, offset + 4);
      const results = await Promise.allSettled(batch.map(([id]) => readProjection(id)));
      if (!this.active() || version !== this.refreshVersion) return;
      if (results.some(result => result.status === "fulfilled" && result.value.messages.some(message => message.role === "user"))) { await dismiss(); return; }
      results.forEach((result, index) => {
        if (result.status === "fulfilled") this.onboardingChecks.set(...batch[index]); else failed = true;
      });
    }
    this.onboardingHistoryReady = !failed;
  }
  private syncGuideVisibility(): void {
    this.guideVisible = this.entries !== null && !this.taskError && this.onboardingHistoryReady && !this.plugin.settings.workbenchOnboardingDismissed;
  }
  private async runGuideStep(step: WorkbenchGuideStep): Promise<void> {
    if (step.pro && !workbenchHasPro(this.plugin)) { await this.plugin.openEchoInkAccountSettings("benefits"); return; }
    // Clicking a step counts as doing it (方哥 11-09); the row leaves once the action starts.
    await this.markGuide({ [step.key]: true });
    if (step.key === "knowledge") await this.plugin.openPaperGuideAfterOnboarding(true);
    else if (step.key === "avatar" || step.key === "appearance") await this.plugin.openWorkbenchSetup(step.key === "avatar" ? "agent" : "appearance");
    else if (step.key === "journal") await prefillWorkbenchModule(this.plugin, "journal", this.t("帮我开始写今天的日记，先问我三个问题。", "Help me start today's journal. Ask me three questions first."));
    else if (step.key === "reading") await this.plugin.openAgentTaskList(GENERAL_ASSISTANT_ID, this.t("带我精读 @", "Read closely @"));
    else await this.selectModule(step.key === "english" ? "english-diary" : "pdf-reading");
  }
  private async markGuide(done: Record<string, true> | "all"): Promise<void> {
    const settings = this.plugin.settings, previous = { done: settings.setup.onboardingGuideDone, dismissed: settings.workbenchOnboardingDismissed };
    if (done === "all") settings.workbenchOnboardingDismissed = true;
    else settings.setup.onboardingGuideDone = [...new Set([...(previous.done ?? []), ...Object.keys(done)])];
    try { await this.plugin.saveSettings(true, { flushConversationStore: false }); }
    catch (error) { settings.setup.onboardingGuideDone = previous.done; settings.workbenchOnboardingDismissed = previous.dismissed; throw error; }
    this.plugin.notifyHomeSurfacesChanged(); this.render();
  }
  /** Setup problems, cloud sync trouble, release news, the diary offer and onboarding, by weight; two show, the rest fold. */
  private reminderItems(): Reminder[] {
    const english = this.language === "en", pro = workbenchHasPro(this.plugin);
    const items: Reminder[] = [];
    const names = (ids: readonly string[]) => ids.map(id => setupTodoModuleName(id as Parameters<typeof setupTodoModuleName>[0], english)).join(english ? ", " : "、");
    const dismissSetup = (key: string, signature: string) => async () => {
      const busyKey = `setup-todo-dismiss:${key}`;
      if (this.busy.has(busyKey)) return;
      await this.runAction(busyKey, async () => {
        const setup = this.plugin.settings.setup, previous = setup.setupTodoDismissed;
        setup.setupTodoDismissed = { ...previous, [key]: signature };
        try { await this.plugin.saveSettings(true, { flushConversationStore: false }); }
        catch (error) { setup.setupTodoDismissed = previous; throw error; }
        this.plugin.notifyHomeSurfacesChanged();
      });
    };
    const setup = workbenchSetupTodos(this.plugin.settings, pro);
    for (const item of setup) {
      const key = `setup-todo:${item.key}`;
      const owners = () => this.plugin.openModuleOwnerSettings(item.moduleIds[0]);
      items.push({
        attr: ["data-setup-todo", item.key], icon: SETUP_TODO_ICONS[item.kind], warn: item.kind !== "owners",
        text: item.kind === "model" ? this.t("未连接模型服务", "No model service connected")
          : item.kind === "knowledge" ? this.t("未设置知识库", "Knowledge base not set up")
          : item.kind === "knowledge-owner" ? this.t("知识库未指定负责人，自动双链已暂停", "Knowledge base has no owner, so auto-linking is paused")
          : item.kind === "owners" ? this.t(`${names(item.moduleIds)}未指定负责人`, `${names(item.moduleIds)} ${item.moduleIds.length > 1 ? "have" : "has"} no owner`)
          : this.t(`${names(item.moduleIds)}负责人「${item.agentName}」需要 PRO`, `${names(item.moduleIds)} owner "${item.agentName}" requires PRO`),
        actions: item.kind === "model" ? [{ label: this.t("连接", "Connect"), key, run: () => this.plugin.openWorkbenchSetup("models"), variant: "secondary" }]
          : item.kind === "knowledge" ? [{ label: this.t("设置", "Set up"), key, run: () => this.plugin.openPaperGuideAfterOnboarding(true), variant: "secondary" }]
          : item.kind === "knowledge-owner" || item.kind === "owners" ? [{ label: this.t("指定负责人", "Assign owner"), key, run: owners, variant: "secondary" }]
          : [{ label: this.t("更换负责人", "Change owner"), key: `${key}:aside`, run: owners, variant: "tertiary" }, { label: this.t("续费 PRO", "Renew PRO"), key, run: () => this.plugin.openEchoInkAccountSettings("benefits"), variant: "primary" }],
        dismiss: { label: this.t("关闭此提醒", "Dismiss this reminder"), key: `setup-todo-dismiss:${item.key}`, run: dismissSetup(item.key, item.signature) }
      });
    }
    const upgrade = this.plugin.getKnowledgeSurfaceService?.()?.upgrade;
    const todo = upgrade?.memoryOptimizationTodo, key = "optimize-memory";
    if (upgrade && todo && this.plugin.settings.setup?.setupTodoDismissed?.[key] !== todo.signature) {
      items.push({
        attr: ["data-setup-todo", key], icon: "library",
        text: memoryOptimizationText(todo.wiki, todo.memory, false, english),
        actions: [{ label: this.t("优化记忆", "Optimize memory"), key, variant: "secondary",
          run: () => this.runAction(key, () => upgrade.optimizeMemory()) }],
        dismiss: { label: this.t("关闭此提醒", "Dismiss this reminder"), key: `setup-todo-dismiss:${key}`, run: dismissSetup(key, todo.signature) },
      });
    }
    const cloud = workbenchCloudSyncState(this.plugin, !english)?.attention;
    if (cloud) items.push({ attr: ["data-cloud-reminder", "sync"], icon: "cloud", warn: true, text: cloud,
      actions: [{ label: this.t("查看", "View"), key: "cloud-reminder", run: () => this.plugin.openEchoInkAccountSettings(), variant: "secondary" }] });
    const controller = this.plugin.releaseUpdate;
    for (const entry of releaseReminderRows(controller, this.plugin.manifest.version, this.language, this.contentEl.ownerDocument, notes => {
      new ReleaseNotesModal(this.app, notes, english, () => controller.markNotesSeen(notes.version)).open();
    })) items.push({ attr: ["data-release-reminder", entry.kind], icon: entry.icon, text: entry.text,
      actions: [{ label: entry.action, key: `release:${entry.kind}`, run: entry.select, variant: "secondary" }],
      dismiss: { label: entry.close, key: `release:${entry.kind}:dismiss`, run: entry.dismiss } });
    const invitation = diaryOrganizerInvitation(this.plugin);
    if (invitation) items.push({ attr: ["data-diary-invitation", "organizer"], icon: "notebook-pen", text: invitation.text, sub: invitation.note,
      actions: [{ label: this.t("暂不开启", "Not now"), key: "diary-invitation:dismiss", run: () => this.runAction("diary-invitation", () => invitation.dismiss()), variant: "tertiary" },
        { label: this.t("开启", "Enable"), key: "diary-invitation:enable", run: () => this.runAction("diary-invitation", () => invitation.enable()), variant: "secondary" }] });
    if (this.guideVisible) {
      const journalOwner = !!workbenchModuleOwner(this.plugin, "journal");
      for (const step of workbenchGuideSteps(this.plugin.settings, setup)) {
        const locked = !!step.pro && !pro;
        items.push({ attr: ["data-guide-step", step.key], icon: step.icon, text: this.t(step.zh, step.en), pro: locked,
          actions: [{ label: locked ? this.t("了解 PRO", "About PRO") : step.key === "journal" && !journalOwner ? this.t("指定负责人", "Assign owner") : this.t(step.actionZh, step.actionEn),
            key: `guide:${step.key}`, run: () => this.runGuideStep(step), variant: "secondary", icon: locked ? "lock" : undefined }],
          dismiss: { label: this.t("关闭此步骤", "Dismiss this step"), key: `guide-dismiss:${step.key}`, run: () => this.markGuide({ [step.key]: true }) } });
      }
    }
    return items;
  }

  private renderReminders(): void {
    const host = this.contentEl.querySelector<HTMLElement>('[data-wb="reminders"]');
    if (!host) return;
    const items = this.reminderItems();
    const guide = items.some(item => item.attr[0] === "data-guide-step");
    const signature = JSON.stringify([this.language, this.remindersExpanded, guide, items.map(item => [item.attr, item.icon, item.text, item.sub, item.warn, item.pro, item.actions.map(action => [action.key, action.label, action.variant, action.icon]), item.dismiss?.key])]);
    host.hidden = !items.length;
    if (host.dataset.signature === signature) return;
    const doc = host.ownerDocument, focused = host.contains(doc.activeElement) ? (doc.activeElement as HTMLElement).dataset.wbFocus : undefined;
    this.disposeControls(host); host.empty(); host.dataset.signature = signature;
    if (!items.length) return;
    const section = host.createEl("section", { cls: "wb-section wb-reminders" });
    const head = section.createDiv({ cls: "wb-section-heading" });
    head.createEl("h2", { text: this.t("提醒", "Reminders"), attr: { tabindex: "-1" } }); head.createSpan({ cls: "wb-count", text: String(items.length) });
    if (guide) this.button(head, this.t("关闭新手引导", "Dismiss getting started"), "guide-dismiss-all", () => this.markGuide("all"), "tertiary");
    const list = section.createDiv({ cls: "wb-setup-todos", attr: { id: `${this.id}-reminders` } });
    const shown = this.remindersExpanded || items.length <= REMINDERS_SHOWN ? items : items.slice(0, REMINDERS_SHOWN);
    for (const item of shown) {
      const row = list.createDiv({ cls: "wb-setup-todo", attr: { [item.attr[0]]: item.attr[1] } });
      setIcon(row.createSpan({ cls: `wb-setup-todo-lead${item.warn ? " is-warning" : ""}`, attr: { "aria-hidden": "true" } }), item.icon);
      const copy = row.createSpan({ cls: "wb-grow" });
      const text = copy.createSpan({ cls: "wb-setup-todo-text", text: item.text });
      if (item.pro) text.createSpan({ cls: "wb-guide-pro", text: "PRO" });
      if (item.sub) copy.createSpan({ cls: "wb-setup-todo-sub", text: item.sub });
      const actions = row.createDiv({ cls: "wb-setup-todo-actions" });
      for (const action of item.actions) {
        const button = this.button(actions, action.label, action.key, action.run, action.variant, action.icon);
        if (action.variant !== "tertiary") button.classList.add("is-small");
      }
      if (item.dismiss) this.button(actions, item.dismiss.label, item.dismiss.key, item.dismiss.run, "icon", "x");
    }
    if (items.length > REMINDERS_SHOWN) {
      const hidden = items.length - REMINDERS_SHOWN;
      const more = this.button(list, this.remindersExpanded ? this.t("收起", "Collapse") : this.t(`还有 ${hidden} 条`, `Show ${hidden} more`), "reminders-more",
        () => { this.remindersExpanded = !this.remindersExpanded; this.renderReminders(); }, "tertiary", this.remindersExpanded ? "chevron-up" : "chevron-down");
      more.classList.add("wb-setup-todo", "is-more");
      more.setAttribute("aria-expanded", String(this.remindersExpanded)); more.setAttribute("aria-controls", list.id);
      more.querySelector(".wb-button-icon")?.classList.add("wb-setup-todo-lead");
    }
    if (focused) (Array.from(host.querySelectorAll<HTMLElement>("[data-wb-focus]")).find(node => node.dataset.wbFocus === focused)
      ?? host.querySelector<HTMLElement>("h2"))?.focus({ preventScroll: true });
  }

  /** Opens a module in its own tab, the way the navigation worked before (Cmd/Ctrl-click, middle-click). */
  private async openModuleTab(id: WorkbenchNavigationId): Promise<void> {
    if (id === "experts") { if (expertModuleEnabled(this.plugin)) await this.plugin.openExpertHall(); return; }
    // 资讯页自己处理免费、未开放、下线等状态，这里只负责打开。
    if (id === "news") { await this.plugin.activateNewsPage(); return; }
    await openWorkbenchModule(this.plugin, id);
  }
  /** "pro" for a PRO lock, a setup reason, or null when the module page can open. */
  private moduleNotice(id: WorkbenchPanelId): string | null {
    if (id === WORKBENCH_OVERVIEW.id || id === "experts" || id === "news") return null;
    if (isProWorkbenchModule(id) && !workbenchHasPro(this.plugin)) return "pro";
    return workbenchModuleSetupReason(this.plugin, id) ?? null;
  }
  private async selectModule(id: WorkbenchPanelId, newTab = false): Promise<void> {
    // A locked or unconfigured module has no page of its own yet; its notice always shows here.
    if (newTab && id !== WORKBENCH_OVERVIEW.id && !this.moduleNotice(id)) { await this.openModuleTab(id); return; }
    if (id === this.panelId) {
      this.contentEl.scrollTo({ top: 0 });
      if (this.panelFailed === id || this.moduleNotice(id) !== this.modulePageState) await this.showPanel(this.availablePanel(id));
      return;
    }
    await this.navigatePanel(id);
  }
  private availablePanel(id: WorkbenchPanelId): WorkbenchPanelId {
    return id === "experts" && !expertModuleEnabled(this.plugin) ? WORKBENCH_OVERVIEW.id : id;
  }
  /**
   * Switches the panel and records the step for Obsidian's back/forward.
   * Obsidian records history only for navigable views, and a navigable
   * workbench would let opened notes replace its tab, so the step is pushed here.
   */
  private async navigatePanel(requested: WorkbenchPanelId): Promise<void> {
    const id = this.availablePanel(requested);
    if (id === this.panelId || this.closed) return;
    const leaf = this.leaf as WorkspaceLeaf & { getHistoryState?(): unknown; history?: { pushState?(state: unknown): void } };
    const step = leaf.getHistoryState?.();
    // showPanel applies the selection synchronously. Loading the selected page
    // must not delay recording the previous selection for Back.
    const showing = this.showPanel(id);
    if (step) leaf.history?.pushState?.(step);
    this.app.workspace.requestSaveLayout?.();
    await showing;
  }
  private async showPanel(id: WorkbenchPanelId): Promise<void> {
    const token = ++this.panelToken;
    const previous = this.panelId;
    this.panelId = id;
    if (id !== WORKBENCH_OVERVIEW.id) this.stopPreviewCards();
    const host = this.panelHost, panel = this.modulePanel;
    if (this.closed || !host || !panel) return;
    const isCurrent = () => token === this.panelToken && !this.closed;
    const notice = this.moduleNotice(id);
    this.modulePageState = notice;
    this.panelFailed = null;
    this.closeSearch(false);
    this.removeModuleNotice();
    this.syncPanelVisibility();
    this.syncNavigationSelection();
    if (previous !== id) this.contentEl.scrollTop = 0;
    try {
      if (id === WORKBENCH_OVERVIEW.id || notice) {
        await panel.clear();
        if (!isCurrent()) return;
        if (id === WORKBENCH_OVERVIEW.id) {
          // The overview skipped redraws while hidden; draw the data already loaded, then refresh it.
          this.render();
          this.scheduleRefresh(0);
        } else {
          const moduleId = id as typeof WORKBENCH_MODULES[number]["id"];
          if (notice === "pro") renderWorkbenchModuleLock(host, this.plugin, moduleId as Parameters<typeof renderWorkbenchModuleLock>[2], () => { void this.navigatePanel(WORKBENCH_OVERVIEW.id); });
          else if (notice) renderWorkbenchModuleSetup(host, this.plugin, moduleId, notice, () => { void this.navigatePanel(WORKBENCH_OVERVIEW.id); });
        }
        return;
      }
      if (!await panel.show(id) && isCurrent()) this.panelFailed = id;
    } catch (error) {
      if (!isCurrent()) return;
      this.panelFailed = id;
      throw error;
    }
  }
  private removeModuleNotice(): void {
    const page = this.panelHost?.querySelector<HTMLElement>(':scope > [data-wb="module-lock"], :scope > [data-wb="module-setup"]');
    if (page) { this.disposeControls(page); page.remove(); }
  }
  private syncModuleEntry(): void {
    if (this.closed || this.panelId === WORKBENCH_OVERVIEW.id) return;
    const id = this.availablePanel(this.panelId);
    const pending = id !== this.panelId ? this.navigatePanel(id)
      : this.moduleNotice(id) !== this.modulePageState ? this.showPanel(id) : null;
    void pending?.catch(error => showWorkbenchActionFailure(this.plugin, error));
  }
  private syncPanelVisibility(): void {
    const overview = this.contentEl.querySelector<HTMLElement>('[data-wb="overview"]');
    const onOverview = this.panelId === WORKBENCH_OVERVIEW.id;
    const life = onOverview && this.lifeMode === "life";
    const active = this.active();
    if (overview) { overview.hidden = !onOverview || life; overview.inert = overview.hidden; }
    if (life && this.lifeHost && !this.lifeOverview) this.mountLife(this.lifeHost);
    this.lifeOverview?.show(life, this.plugin.settings.workbenchLife ?? normalizeLifeSettings(), active);
    if (this.panelHost) this.panelHost.hidden = onOverview;
    this.contentEl.toggleClass("has-module-panel", !onOverview);
  }
  private setLifeMode(mode: LifeMode): void {
    if (mode === this.lifeMode) return;
    this.lifeMode = mode;
    this.weatherStage?.setLifeMode(mode === "life");
    this.modeSegments?.update(mode);
    this.syncPanelVisibility();
    this.contentEl.scrollTop = 0;
    if (mode === "life") {
      this.stopPreviewCards();
      const now = Date.now();
      const groups = this.taskGroups(now);
      this.sortWaiting(groups);
      this.renderLifeFollowups(groups);
      this.updateLifeWorkBadge(groups.waiting.length + (this.companyService?.doc
        ? companyApprovals(this.plugin, this.companyService.doc).length + companyDecisions(this.plugin, this.companyService.doc).length : 0)
        + Number(knowledgeLinkingTaskGroup(this.linkingTask) === "waiting") + diaryReviewItems(this.plugin, now).length);
    } else {
      this.updateLifeWorkBadge();
      if (this.workProjectionDirty) this.render();
      if (this.panelId === WORKBENCH_OVERVIEW.id) this.scheduleRefresh(0);
    }
    if (!this.refreshFlight && this.refreshTimer === null) this.scheduleClock();
  }
  private updateLifeWorkBadge(confirmations?: number): void {
    const button = this.modeSegments?.buttons[0];
    if (!button) return;
    const count = confirmations === undefined ? button.dataset.lifeCount ?? "" : confirmations ? String(confirmations) : "";
    if (button.dataset.lifeCount !== count) button.dataset.lifeCount = count;
    const label = this.lifeMode === "life" && count ? this.t(`工作，${count} 项待确认`, `Work, ${count} to confirm`) : null;
    if (label !== button.getAttribute("aria-label")) {
      if (label) button.setAttribute("aria-label", label);
      else button.removeAttribute("aria-label");
    }
  }
  private syncNavigationBadges(): void {
    let changed = false;
    this.field("modules").querySelectorAll<HTMLButtonElement>("button[data-module]").forEach(button => {
      const id = button.dataset.module as WorkbenchPanelId;
      const badge = button.querySelector<HTMLElement>('[data-plugin-edition="pro"]');
      const locked = isProNavigation(id) && !workbenchHasPro(this.plugin);
      if (locked && !badge) { createPluginEditionBadge(button, "pro", this.language); changed = true; }
      else if (!locked && badge) { badge.remove(); changed = true; }
    });
    if (changed) this.scheduleNav(true);
  }

  private render(now = Date.now()): void {
    this.starControl?.refresh();
    if (this.closed) return;
    if (!this.active()) { this.refreshPending = "immediate"; return; }
    this.clearSignalFrame();
    const actions = this.contentEl.querySelector<HTMLElement>('[data-wb="header-actions"]');
    if (actions && this.plugin.cloudSync && !this.cloudSyncDispose) this.cloudSyncDispose = mountWorkbenchCloudSync(actions, this.plugin, this.language !== "en", () => { if (this.active()) this.renderReminders(); });
    const active = this.contentEl.ownerDocument.activeElement as HTMLElement | null;
    const focus = active && this.field("groups").contains(active) ? active.dataset.wbFocus : undefined;
    const oldGroup = active?.closest<HTMLElement>("[data-wb-group]")?.dataset.wbGroup;
    const oldScroll = this.contentEl.scrollTop;
    const date = this.field("date");
    const today = dayKey(now);
    if (date.getAttribute("datetime") !== today) {
      date.textContent = new Intl.DateTimeFormat(this.language, { month: "long", day: "numeric", weekday: "long" }).format(new Date(now));
      date.setAttribute("datetime", today);
    }
    // The experts switch can change while open; the row follows settings like a reorder.
    this.refreshNavigation();
    this.syncNavigationBadges();
    this.syncModuleEntry();
    this.syncGuideVisibility();
    this.renderReminders();
    this.renderStatus();
    renderVaultMemoryBanner(this.field("memory-notice"), this.memoryNotice, this.language, {
      resolve: async action => { await this.plugin.resolveVaultMemory(action); await this.refresh(); },
      error: () => { new Notice(this.t("记忆恢复未完成，原内容和备份已保留。", "Memory recovery could not finish. Your original content and backup are preserved.")); void this.refresh(); }
    });
    const groups = this.taskGroups(now);
    const linkingGroup = knowledgeLinkingTaskGroup(this.linkingTask);
    const counts = Object.fromEntries(Object.entries(groups).map(([key, entries]) => [key, entries.length + (key === linkingGroup ? 1 : 0)])) as Record<keyof TaskGroups, number>;
    // Company decisions also wait for the person; count them with the waiting tasks.
    const companyDoc = this.companyService?.doc;
    const decisionCount = companyDoc ? companyApprovals(this.plugin, companyDoc).length + companyDecisions(this.plugin, companyDoc).length : 0;
    const state = this.taskError || this.entries === null ? null : workbenchAgentState(decisionCount ? { ...groups, waiting: [...groups.waiting, ...Array.from({ length: decisionCount })] } : groups, linkingGroup);
    const count = state === "unfinished" ? counts.interrupted : state === "waiting" ? counts.waiting + decisionCount : state === "working" ? counts.running : counts.completed;
    this.weatherStage?.update(state, state === "unfinished" ? this.t(`${count} 项未完成`, `${count} unfinished`) : state === "waiting" ? this.t(`${count} 项待确认`, `${count} to confirm`) : state === "working" ? this.t(`${count} 项进行中`, `${count} in progress`) : state === "done" ? this.t(`今日已完成 ${count} 项`, `${count} completed today`) : this.t("一切安静", "All quiet"));
    const diary = diaryReviewItems(this.plugin, now);
    this.updateLifeWorkBadge(groups.waiting.length + decisionCount + Number(linkingGroup === "waiting") + diary.length);
    // A module page is showing: the header stays live, the hidden overview redraws when it returns.
    if (this.panelId !== WORKBENCH_OVERVIEW.id) return;
    this.sortWaiting(groups);
    if (this.lifeMode === "life") {
      this.syncPanelVisibility();
      this.workProjectionDirty = true;
      this.renderLifeFollowups(groups);
      return;
    }
    this.workProjectionDirty = false;
    this.renderConfirmations(groups.waiting, now, diary);
    this.renderTodos();
    this.taskGroup("running", this.t("正在进行", "In progress"), groups.running, now);
    this.renderProjects();
    this.renderUnfinished(groups.interrupted, now);
    this.renderSignals();
    this.taskGroup("completed", this.t("今日已完成", "Completed today"), groups.completed, now);
    this.renderRemoteConversations();
    this.updateActionStates();
    this.field("empty").hidden = !this.entries || !this.snapshot || !!this.taskError || !!this.dataError || !!this.snapshot.issues.length || this.field("groups").children.length > 0 || this.guideVisible;
    this.updateSelection();
    this.syncTaskCardFeedback();
    if (oldScroll) this.contentEl.scrollTop = oldScroll;
    if (focus && active && !active.isConnected) {
      const target = Array.from(this.field("groups").querySelectorAll<HTMLElement>("[data-wb-focus]")).find(node => node.dataset.wbFocus === focus);
      const group = Array.from(this.field("groups").children).find(node => (node as HTMLElement).dataset.wbGroup === oldGroup) as HTMLElement | undefined;
      ((target?.matches(":disabled") ? null : target) ?? group?.querySelector<HTMLElement>("button:not(:disabled)") ?? group?.querySelector<HTMLElement>("h2") ?? this.field("groups").querySelector<HTMLElement>("h2") ?? this.contentEl).focus({ preventScroll: true });
    }
  }
  private sortWaiting(groups: TaskGroups): void {
    const pending = this.plugin.getConversationRunService().pendingInteractions;
    groups.waiting.sort((a, b) => (pending.get(a.conversationId)?.createdAt ?? a.updatedAt) - (pending.get(b.conversationId)?.createdAt ?? b.updatedAt));
  }
  private renderLifeFollowups(groups: TaskGroups): void {
    if (!this.lifeOverview || this.lifeOverview.sections.get("followups")?.hidden) return;
    const tasks = this.entries && (["waiting", "running", "interrupted"] as const).flatMap(status => groups[status].map((entry): FollowupTask => ({
      entry, status, agent: this.agent(entry),
      question: status === "waiting" ? workbenchInlineQuestion(entry, this.pending(entry)) : undefined,
      answering: this.busy.has(`answer-${entry.conversationId}`)
    })));
    const todos = this.snapshot?.todayTodos ?? null;
    this.lifeOverview.followups.render({ tasks, todos, taskError: !!this.taskError,
      todoError: !!this.dataError || !!this.snapshot?.issues.some(issue => issue.startsWith("待办读取失败")),
      completing: new Set((todos ?? []).filter(todo => this.busy.has(this.todoKey(todo))).map(followupTodoKey)) });
  }
  private renderStatus(): void {
    const host = this.field("status");
    const previewErrors = [...this.completedPreviews.values()].flatMap(preview => preview.error ? [preview.error] : []);
    const signature = JSON.stringify([this.language, !!this.entries, !!(this.snapshot || this.openingTodos), this.taskError, this.dataError, this.memoryError, this.snapshot?.issues, previewErrors]);
    if (host.dataset.signature === signature) return;
    this.disposeControls(host); host.empty(); host.dataset.signature = signature;
    if (!this.entries && !this.taskError) host.createDiv({ text: this.t("正在读取任务…", "Reading tasks…"), attr: { "aria-busy": "true" } });
    if (!this.snapshot && !this.openingTodos && !this.dataError) host.createDiv({ text: this.t("正在查看本地事项…", "Checking local items…"), attr: { "aria-busy": "true" } });
    if (this.taskError || this.dataError || this.memoryError || this.snapshot?.issues.length || previewErrors.length) {
      const row = host.createDiv({ cls: "wb-error", attr: { role: "status" } });
      const copy = row.createDiv({ cls: "wb-grow" });
      if (this.memoryError) copy.createDiv({ text: this.t("暂时无法读取记忆", "Memory is temporarily unavailable") });
      if (this.taskError) copy.createDiv({ text: this.t(`暂时无法读取任务${this.entries ? "，尚未更新" : ""}`, `Tasks are temporarily unavailable${this.entries ? "; not updated" : ""}`) });
      if (this.dataError) copy.createDiv({ text: this.t(`暂时无法读取本地事项${this.snapshot ? "，尚未更新" : ""}`, `Local items are temporarily unavailable${this.snapshot ? "; not updated" : ""}`) });
      if (this.snapshot?.issues.length) copy.createDiv({ text: this.t("部分事项暂时无法确认", "Some items could not be checked") });
      if (previewErrors.length) copy.createDiv({ text: this.t("暂时无法读取部分任务结果", "Some task results are temporarily unavailable") });
      // Only reasons a user can read are listed; internal codes and English exceptions stay in the run report.
      const language = this.plugin.settings.settingsLanguage === "en" ? "en" : "zh";
      const reasons = [...new Set([this.taskError, this.dataError, this.memoryError, ...(this.snapshot?.issues ?? []), ...previewErrors]
        .filter((value): value is string => !!value).map(reason => userFacingErrorText(reason, "", language)).filter(Boolean))];
      if (reasons.length) {
        const details = copy.createEl("details");
        details.createEl("summary", { text: this.t("查看详情", "Details") });
        for (const reason of reasons) details.createDiv({ text: reason });
      }
      this.button(row, this.t("重试", "Retry"), "retry", async () => {
        if (this.memoryError) await this.plugin.resolveVaultMemory("retry");
        for (const [id, preview] of this.completedPreviews) if (preview.error) this.completedPreviews.delete(id);
        return this.refresh();
      }, "secondary");
    }
  }

  private group(key: string, title: string, count: number, kind: "list" | "grid" | "confirm"): HTMLElement | null {
    const host = this.field("groups");
    let section = Array.from(host.children).find(node => (node as HTMLElement).dataset.wbGroup === key) as HTMLElement | undefined;
    if (!section) {
      section = host.createEl("section", { cls: "wb-section", attr: { "data-wb-group": key } });
      const heading = section.createDiv({ cls: "wb-section-heading" });
      heading.createEl("h2", { attr: { tabindex: "-1" } });
      heading.createSpan({ cls: "wb-count" });
      section.createDiv({ cls: "wb-group-status", attr: { role: "status", "aria-live": "polite" } });
      if (kind === "confirm") {
        // Decisions, waiting tasks and journal items to check share one group; each keeps its own controls.
        const body = section.createDiv({ cls: "wb-confirm" });
        body.createDiv({ cls: "wb-rows", attr: { "data-wb-part": "decisions" } });
        body.createDiv({ cls: "wb-grid", attr: { "data-wb-part": "tasks" } });
        body.createDiv({ attr: { "data-wb-part": "diary-review" } });
      } else section.createDiv({ cls: kind === "list" ? "wb-rows" : "wb-grid" });
    }
    section.querySelector("h2")!.textContent = title;
    // Projects come from the company store, which is already in memory: no loading or error state.
    const projects = key === "projects" || key === "remote-conversations", taskGroup = !projects && !["signals", "todos"].includes(key);
    const available = projects || (taskGroup ? this.entries !== null : this.snapshot !== null || (key === "todos" && !!this.openingTodos));
    const error = projects ? "" : taskGroup ? this.taskError : this.dataError;
    const uncertain = !taskGroup && !projects && !!this.snapshot?.issues.some(issue => key === "signals" || /待办|工作区仍在加载/u.test(issue));
    const status = error ? "error" : !available ? "loading" : uncertain ? "unconfirmed" : count || key === "signals" && (this.snapshot?.dismissedCount ?? 0) > 0 ? "ready" : "empty";
    if (status === "empty") { this.disposeControls(section); section.remove(); return null; }
    section.dataset.state = status;
    const counter = section.querySelector<HTMLElement>(".wb-count")!;
    counter.hidden = status === "loading" || status === "error" || status === "unconfirmed" || key === "signals" && count === 0;
    counter.textContent = counter.hidden ? "" : String(count);
    const feedback = section.querySelector<HTMLElement>(".wb-group-status")!;
    this.disposeControls(feedback); feedback.empty();
    feedback.hidden = status === "ready";
    feedback.setAttribute("aria-busy", String(status === "loading"));
    if (status === "loading") feedback.createSpan({ text: this.t("正在读取…", "Reading…") });
    else if (status === "error") {
      feedback.createSpan({ text: available ? this.t("暂时无法读取，尚未更新", "Temporarily unavailable; not updated") : this.t("暂时无法读取", "Temporarily unavailable") });
      this.button(feedback, this.t("重试", "Retry"), `retry-${key}`, () => this.refresh(), "tertiary");
    } else if (status === "unconfirmed") feedback.createSpan({ text: this.t("部分事项尚未确认", "Some items have not been checked") });
    section.lastElementChild?.classList.toggle("is-empty", !count);
    // Reorder only when a group appears; retained rows and focused controls stay put.
    const next = Array.from(host.children).find(node => GROUP_ORDER.indexOf((node as HTMLElement).dataset.wbGroup!) > GROUP_ORDER.indexOf(key));
    if (next && section.nextElementSibling !== next) host.insertBefore(section, next);
    return section;
  }
  private syncRows<T>(host: HTMLElement, items: readonly T[], key: (item: T) => string, signature: (item: T) => string, build: (item: T) => HTMLElement): void {
    const keys = items.map(key);
    const wanted = new Set(keys);
    const existing = new Map<string, HTMLElement>();
    for (const node of Array.from(host.children) as HTMLElement[]) {
      const id = node.dataset.key;
      if (id === undefined || !wanted.has(id)) { this.disposeControls(node); node.remove(); }
      else existing.set(id, node);
    }
    let next = host.firstElementChild;
    items.forEach((item, index) => {
      const id = keys[index], version = signature(item);
      let node = existing.get(id);
      if (!node || this.rowInputs.get(node) !== version) {
        const replacement = build(item);
        replacement.dataset.key = id;
        this.rowInputs.set(replacement, version);
        if (node) {
          if (next === node) next = replacement;
          this.disposeControls(node);
          node.replaceWith(replacement);
        }
        node = replacement;
      }
      if (node !== next) host.insertBefore(node, next);
      next = node.nextElementSibling;
    });
  }
  private syncTaskCardFeedback(): void {
    if (this.closed || this.lifeMode === "life") return;
    for (const [card, body] of this.taskCardBodies) {
      card.classList.toggle("has-active-task-body", body.matches(":hover") || body.matches(":focus-visible"));
    }
  }
  private disposeControls(root: HTMLElement): void {
    if (this.completedGroups && root.contains(this.completedGroups.list)) {
      this.completedGroups.dispose();
      this.completedGroups = undefined;
    }
    if (this.previewCards) {
      if (root.dataset.task) this.previewCards.forget(root);
      else root.querySelectorAll<HTMLElement>("[data-task]").forEach(card => this.previewCards?.forget(card));
    }
    for (const card of this.taskCardBodies.keys()) if (root === card || root.contains(card)) {
      card.classList.remove("has-active-task-body"); this.taskCardBodies.delete(card);
    }
    disposeOriginControls(root);
  }
  private taskGroup(state: keyof TaskGroups, title: string, entries: readonly TaskEntry[], now: number): void {
    const linking = knowledgeLinkingTaskGroup(this.linkingTask) === state ? this.linkingTask : null;
    const section = this.group(state, title, entries.length + (linking ? 1 : 0), state === "completed" ? "list" : "grid");
    if (!section) return;
    this.syncTaskItems(this.groupBody(section), state, entries, linking, now);
  }
  private taskRowInput(entry: TaskEntry, state: keyof TaskGroups): string {
    const agent = this.agent(entry), id = entry.conversationId;
    // Agent prompts and model configuration are never rendered on these rows.
    const fields = [this.language, entry, this.maintenance.get(id), agent.name, agent.avatar, this.summary(entry), !!this.taskError];
    if (state === "completed") return JSON.stringify([...fields, this.completedResultType(entry)]);
    const interruption = this.interruptions.get(id);
    return JSON.stringify([...fields, this.pending(entry), interruption, this.plugin.taskToolCallRecovery?.(id, interruption), this.interruptionErrors.has(id)]);
  }
  private syncTaskItems(host: HTMLElement, state: keyof TaskGroups, entries: readonly TaskEntry[], linking: Readonly<KnowledgeLinkingTask> | null, now: number, diary?: readonly DiaryItem[]): void {
    const items: TaskRow[] = entries.map(entry => ({ kind: "task", entry }));
    if (linking) items.push({ kind: "linking", task: linking });
    if (diary?.length) items.push({ kind: "diary", items: diary });
    const sync = (parent: HTMLElement, rows: readonly TaskRow[]) => this.syncRows(parent, rows, item => item.kind === "linking" ? `system-linking:${item.task.id}` : item.kind === "diary" ? "diary-review" : item.entry.conversationId,
      item => item.kind === "linking" ? JSON.stringify([this.language, item.task]) : item.kind === "diary" ? JSON.stringify([this.language, item.items.map(entry => [entry.id, entry.revision, diaryReviewTitle(entry)]), this.diaryReviewOpen, this.busy.has("diary-confirm-all")])
        : this.taskRowInput(item.entry, state),
      item => item.kind === "linking" ? this.linkingRow(item.task) : item.kind === "diary" ? this.diaryCard(item.items) : state === "completed" ? this.completedRow(item.entry) : this.taskCard(item.entry));
    if (state === "completed") {
      const grouped = canGroupRows(host, items.length, this.contentEl);
      const active = host.ownerDocument.activeElement;
      const focused = host.contains(active) ? active?.closest<HTMLElement>("[data-task]")?.dataset.task : undefined;
      if (grouped !== !!this.completedGroups) {
        this.disposeControls(host);
        host.empty();
      }
      if (grouped) {
        const index = focused ? items.findIndex(item => item.kind === "task" && item.entry.conversationId === focused) : undefined;
        if (this.completedGroups) this.completedGroups.update(items, index);
        else this.completedGroups = bindRowGroups(host, items, sync, {
          viewport: this.contentEl, estimate: 46, release: block => this.disposeControls(block)
        }, index);
        return;
      }
    }
    sync(host, items);
    host.querySelectorAll<HTMLElement>("[data-started-at]").forEach(time => { time.textContent = this.elapsed(Number(time.dataset.startedAt), now); });
  }
  /** 待确认: decisions for the company, tasks waiting for an answer, and journal items to check, in that order. */
  private renderConfirmations(waiting: readonly TaskEntry[], now: number, diary: readonly DiaryItem[]): void {
    const doc = this.companyService?.doc;
    const decisions = doc ? companyApprovals(this.plugin, doc).length + companyDecisions(this.plugin, doc).length : 0;
    if (!diary.length) this.diaryReviewOpen = false;
    const linking = knowledgeLinkingTaskGroup(this.linkingTask) === "waiting" ? this.linkingTask : null;
    const section = this.group("waiting", this.t("待确认", "To confirm"), decisions + waiting.length + (linking ? 1 : 0) + diary.length, "confirm");
    if (!section) { this.companyInteractions.dispose(); return; }
    const part = (name: string) => section.querySelector<HTMLElement>(`[data-wb-part="${name}"]`)!;
    if (doc) this.companyInteractions.render(part("decisions"), {}, () => this.render()); else this.companyInteractions.dispose();
    part("decisions").hidden = !decisions;
    this.syncTaskItems(part("tasks"), "waiting", waiting, linking, now, diary);
    part("tasks").hidden = !waiting.length && !linking && !diary.length;
    const review = part("diary-review");
    review.id ||= `${this.id}-diary-review`;
    review.hidden = !this.diaryReviewOpen;
    if (this.diaryReviewOpen) renderDiaryReviewList(review, this.plugin); else { this.disposeControls(review); review.empty(); delete review.dataset.diarySignature; }
  }
  /** The journal organizer's open questions as one card; its rows open below the group. */
  private diaryCard(items: readonly DiaryItem[]): HTMLElement {
    const card = ownedEl(this.contentEl.ownerDocument, "article"); card.className = "wb-task wb-diary-review"; card.dataset.wb = "diary-review-card";
    const body = card.createDiv({ cls: "wb-task-body" });
    const header = body.createSpan({ cls: "wb-task-header" });
    setIcon(header.createSpan({ cls: "wb-task-lead", attr: { "aria-hidden": "true" } }), "notebook-pen");
    header.createSpan({ cls: "wb-agent-name", text: this.t("日记整理", "Journal organizer") });
    const status = header.createSpan({ cls: "wb-task-status is-waiting" });
    setIcon(status.createSpan({ cls: "wb-status-icon", attr: { "aria-hidden": "true" } }), "message-circle");
    status.createSpan({ text: this.t("待确认", "To confirm") });
    body.createSpan({ cls: "wb-task-title", text: this.t(`${items.length} 项待办与账目`, `${items.length} ${items.length === 1 ? "item" : "items"} from journals`) });
    body.createSpan({ cls: "wb-task-step", text: items.slice(0, 3).map(diaryReviewTitle).filter(Boolean).join(" · ") });
    const options = card.createDiv({ cls: "wb-question" }).createDiv({ cls: "wb-options" });
    const key = "diary-confirm-all", pending = this.busy.has(key);
    const all = this.button(options, this.t("全部确认", "Confirm all"), key, () => this.runAction(key, async () => {
      const result = await confirmAllDiaryReviews(this.plugin);
      this.plugin.notifyHomeSurfacesChanged();
      if (result.stoppedAt) {
        this.diaryReviewOpen = true;
        new Notice(result.reason ?? (result.confirmed > 0 ? this.t(`已确认 ${result.confirmed} 项，其余需逐条核对。`, `${result.confirmed} confirmed. Review the remaining items individually.`) : this.t("以下事项需逐条核对。", "Review these items individually.")));
      }
    }), "secondary");
    all.classList.add("is-small"); all.disabled = pending; setAmicroButtonPending(all, pending);
    const open = this.button(options, this.diaryReviewOpen ? this.t("收起", "Collapse") : this.t("逐条核对", "Review items"), "diary-review-toggle", () => {
      this.diaryReviewOpen = !this.diaryReviewOpen; this.render();
    }, "secondary");
    open.classList.add("is-small"); open.disabled = pending;
    open.setAttribute("aria-expanded", String(this.diaryReviewOpen)); open.setAttribute("aria-controls", `${this.id}-diary-review`);
    return card;
  }
  private isRecentInterruption(entry: TaskEntry, now: number): boolean {
    const at = this.maintenance.get(entry.conversationId)?.updatedAt ?? entry.taskInterruptedAt ?? entry.updatedAt;
    return now - at <= WORKBENCH_RECENT_UNFINISHED_MS;
  }
  /** 未完成: the last seven days show; older ones fold under “更早 N 项”. */
  private renderUnfinished(entries: readonly TaskEntry[], now: number): void {
    const linking = knowledgeLinkingTaskGroup(this.linkingTask) === "interrupted" ? this.linkingTask : null;
    const section = this.group("interrupted", this.t("未完成", "Unfinished"), entries.length + (linking ? 1 : 0), "grid");
    if (!section) return;
    const recent = entries.filter(entry => this.isRecentInterruption(entry, now));
    const older = entries.length - recent.length;
    if (!older) this.olderUnfinishedExpanded = false;
    this.headingToggle(section, "unfinished-older", older > 0, this.olderUnfinishedExpanded, this.t(`更早 ${older} 项`, `Show ${older} earlier`), () => {
      this.olderUnfinishedExpanded = !this.olderUnfinishedExpanded;
      this.render();
      if (this.olderUnfinishedExpanded) this.scheduleRefresh(0);
    });
    this.syncTaskItems(this.groupBody(section), "interrupted", this.olderUnfinishedExpanded ? entries : recent, linking, now);
  }
  private linkingRow(task: Readonly<KnowledgeLinkingTask>): HTMLElement {
    const row = ownedDiv(this.contentEl.ownerDocument); row.className = "wb-rows";
    row.dataset.wb = "knowledge-linking";
    const button = this.button(row, "", `system-linking-${task.id}`, () => this.plugin.openKnowledgeLinkingDetails(task.id), "tertiary");
    button.classList.add("wb-completed-body");
    button.createSpan({ cls: "wb-grow", text: this.t("补全知识关联", "Complete knowledge links") });
    button.createSpan({ cls: "wb-time", text: knowledgeLinkingProgressText(task, this.language === "en") });
    return row;
  }
  private agent(entry: TaskEntry): AgentDefinition {
    const registry = this.plugin.settings.agentRegistry;
    return registry.agents.find(agent => agent.id === (entry.agentId ?? GENERAL_ASSISTANT_ID)) ?? registry.agents.find(agent => agent.id === GENERAL_ASSISTANT_ID)!;
  }
  private pending(entry: TaskEntry): Readonly<EchoInkTurnInteraction> | undefined { return this.plugin.getConversationRunService().pendingInteractions.get(entry.conversationId); }
  private summary(entry: TaskEntry): string {
    if (taskState(entry) === "completed" && entry.resultSummary) return entry.resultSummary;
    const activity = this.maintenance.get(entry.conversationId);
    if (activity) return maintenanceActivityText(activity, this.language === "en");
    const session = this.plugin.settings.sessions.find(session => session.id === entry.conversationId);
    if (taskState(entry) === "completed" && !session?.messages.some(item => item.role === "assistant" && item.text.trim())) {
      const preview = this.completedPreviews.get(entry.conversationId);
      if (preview?.revision !== this.completedPreviewRevision(entry)) return this.t("正在读取结果…", "Reading result…");
      return preview.error ? this.t("暂时无法读取结果", "The result is temporarily unavailable") : preview.text || this.t("未记录结果摘要", "No result summary recorded");
    }
    return (taskState(entry) === "interrupted" ? this.interruptions.get(entry.conversationId)?.stage : "") || taskSummary(entry, session, this.language, this.pending(entry));
  }
  private completedPreviewRevision(entry: TaskEntry): string { return JSON.stringify([entry.piSessionId, entry.updatedAt, entry.taskCompletedAt, entry.taskMetadataUpdatedAt]); }
  private stopPreviewCards(): void {
    this.previewCards?.dispose();
    this.previewCards = undefined;
  }

  /** Do not retain the full projections collected during the onboarding check. */
  private async loadCompletedPreviews(entries: readonly TaskEntry[], version: number, now: number,
    projections: ReadonlyMap<string, ReturnType<TaskProjection>>): Promise<void> {
    if (!entries.length) return;
    const loaded = new Map(this.plugin.settings.sessions.filter(session => session.messages.length).map(session => [session.id, session]));
    const missing = entries.filter(entry => !entry.resultSummary && !this.maintenance.has(entry.conversationId)
      && this.completedPreviews.get(entry.conversationId)?.revision !== this.completedPreviewRevision(entry)
      && !loaded.get(entry.conversationId)?.messages.some(item => item.role === "assistant" && item.text.trim()));
    const read: TaskProjection = id => projections.get(id) ?? this.plugin.readPiConversationProjection(id);
    if (missing.length <= 3 || !this.contentEl.ownerDocument.defaultView?.IntersectionObserver) {
      return this.readCompletedPreviews(missing, version, now, read);
    }
    const ready = missing.filter(entry => projections.has(entry.conversationId));
    await this.readCompletedPreviews(ready, version, now, read);
    if (this.isOverviewCurrent(version) && ready.length !== missing.length) {
      this.observeCompletedPreviews(missing.filter(entry => !projections.has(entry.conversationId)), version);
    }
  }

  private isOverviewCurrent(version: number): boolean {
    return this.active() && version === this.refreshVersion && this.panelId === WORKBENCH_OVERVIEW.id && this.lifeMode === "work";
  }

  private observeCompletedPreviews(entries: readonly TaskEntry[], version: number): void {
    const pending = new Map(entries.map(entry => [entry.conversationId, entry]));
    const list = this.field("groups");
    const selector = '[data-wb-group="completed"] [data-task]';
    const cards = Array.from(list.querySelectorAll<HTMLElement>(selector)).filter(card => pending.has(card.dataset.task!));
    if (!cards.length && !this.completedGroups) return;
    let busy = false;
    const pump = async () => {
      if (busy) return;
      busy = true;
      try {
        while (this.previewCards === observer && this.isOverviewCurrent(version)) {
          const batch: TaskEntry[] = [];
          for (const card of observer.current()) {
            const entry = pending.get(card.dataset.task!);
            observer.forget(card);
            if (!entry) continue;
            pending.delete(entry.conversationId);
            batch.push(entry);
            if (batch.length === 3) break;
          }
          if (!batch.length) break;
          await this.readCompletedPreviews(batch, version, Date.now(), id => this.plugin.readPiConversationProjection(id));
          if (!pending.size && this.previewCards === observer) this.stopPreviewCards();
        }
      } finally { busy = false; }
    };
    const observer = this.previewCards = new VisibleCards(list, selector, cards, () => {
      void pump().catch(error => {
        if (this.previewCards === observer) { this.taskError = rawErrorText(error); this.renderStatus(); }
      });
    });
  }

  private async readCompletedPreviews(missing: readonly TaskEntry[], version: number, now: number, readProjection: TaskProjection): Promise<void> {
    let next = 0;
    const worker = async () => {
      while (next < missing.length && this.isOverviewCurrent(version)) {
        const entry = missing[next++], revision = this.completedPreviewRevision(entry);
        try {
          const projection = await readProjection(entry.conversationId);
          if (!this.isOverviewCurrent(version)) return;
          const hasAnswer = projection.messages.some(item => item.role === "assistant" && item.text.trim());
          this.completedPreviews.set(entry.conversationId, { revision, text: hasAnswer ? taskSummary(entry, projection, this.language) : "", type: workbenchResultType(projection.messages, entry.taskStartedAt) });
        } catch (error) {
          if (!this.isOverviewCurrent(version)) return;
          this.completedPreviews.set(entry.conversationId, { revision, error: `${entry.title}：${rawErrorText(error)}` });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, missing.length) }, worker));
    if (missing.length && this.isOverviewCurrent(version)) this.render(now);
  }
  private taskCard(entry: TaskEntry): HTMLElement {
    const card = ownedEl(this.contentEl.ownerDocument, "article"); card.className = "wb-task"; card.dataset.task = entry.conversationId;
    card.oncontextmenu = event => { void openTaskMenu(this.plugin, event, entry.conversationId, () => this.scheduleRefresh(0)); };
    card.onclick = event => {
      if ((event.target as Element).closest("button, input, textarea, select, label, a, summary")) return;
      void this.openTask(entry.conversationId).catch(error => new Notice(message(error, this.language)));
    };
    const activity = this.maintenance.get(entry.conversationId), state = this.taskState(entry), agent = this.agent(entry);
    const body = this.button(card, "", `task-${entry.conversationId}`, () => this.openTask(entry.conversationId), "tertiary");
    body.classList.add("wb-task-body");
    this.taskCardBodies.set(card, body);
    const title = activity ? maintenanceTaskTitle(activity, this.language === "en") : entry.title;
    setTooltip(body, `${title}\n${taskCardHintSummary(this.summary(entry))}`, { classes: ["echoink-task-card-tooltip"] });
    const header = body.createSpan({ cls: "wb-task-header" }); renderTaskAvatar(header, agent);
    header.createSpan({ cls: "wb-agent-name", text: agent.name });
    const status = header.createSpan({ cls: `wb-task-status is-${state}` });
    if (state === "running") {
      const spinner = status.createSpan({ cls: "wb-spinner wb-status-icon", attr: { "aria-hidden": "true" } }); setIcon(spinner, "loader-circle");
      status.createSpan({ text: this.t("进行中", "Running") });
      const started = !activity && (this.plugin.getConversationRunService().runs.get(entry.conversationId)?.turnStartedAt || entry.taskStartedAt);
      if (started) status.createSpan({ attr: { "data-started-at": String(started) } });
    } else { setIcon(status.createSpan({ cls: "wb-status-icon", attr: { "aria-hidden": "true" } }), state === "waiting" ? "message-circle" : "circle-pause"); status.createSpan({ text: state === "waiting" ? this.t("待确认", "To confirm") : state === "interrupted" ? this.t("未完成", "Unfinished") : this.t("已完成", "Completed") }); }
    body.createSpan({ cls: "wb-task-title", text: title });
    const inline = state === "waiting" ? workbenchInlineQuestion(entry, this.pending(entry)) : undefined;
    const recovery = state === "interrupted" ? this.plugin.taskToolCallRecovery?.(entry.conversationId, this.interruptions.get(entry.conversationId)) : undefined;
    const organization = state === "interrupted" ? this.plugin.knowledgeSystemRecovery?.(entry.conversationId) : undefined;
    const step = organization?.message ?? recovery?.message ?? (activity && state === "interrupted" ? undefined : activity ? this.summary(entry) : inline ? entry.taskStage : this.summary(entry));
    if (step && !(state === "interrupted" && step === this.t("没做完", "Not finished"))) body.createSpan({ cls: `wb-task-step${activity ? " wb-maintenance-summary" : ""}`, text: state === "interrupted" && !activity && !recovery && !organization ? this.t(`已中断：${step}`, `Stopped at: ${step}`) : step });
    if (activity) renderMaintenanceProgressBar(body, activity);
    if (state === "interrupted") {
      const footer = card.createDiv({ cls: "wb-task-footer" });
      const info = this.interruptions.get(entry.conversationId);
      const interruptedAt = info?.at ?? entry.taskInterruptedAt ?? entry.updatedAt;
      const key = `resume-${entry.conversationId}`;
      const archiveKey = `archive-${entry.conversationId}`;
      const pending = this.busy.has(key) || !!this.plugin.isTaskResuming?.(entry.conversationId);
      const archiving = this.busy.has(archiveKey);
      if (organization) {
        footer.createSpan({ cls: "wb-grow" });
        const action = this.button(footer, organization.label, key,
          () => this.runAction(key, () => this.plugin.getKnowledgeSystemService().recover(entry.conversationId, organization.kind)), "primary");
        action.classList.add("is-small");
        action.disabled = pending || !!this.taskError;
        setAmicroButtonPending(action, pending);
        return card;
      }
      footer.createSpan({ cls: "wb-interruption wb-grow", text: recovery ? `${localDateLabel(interruptedAt, Date.now(), this.language)} ${localTaskTime(interruptedAt)}` : activity ? info?.failureMessage ?? this.summary(entry) : this.interruptionText(entry, info) });
      if (activity?.status === "failed") {
        const archive = this.button(footer, this.t("归档任务", "Archive task"), archiveKey,
          () => this.runAction(archiveKey, () => changeManagedTaskStatus(this.plugin, entry.conversationId, "archived")), "tertiary");
        archive.classList.add("is-small"); archive.disabled = pending || archiving;
        setAmicroButtonPending(archive, archiving);
      }
      const report = this.button(footer, this.t("上报问题", "Report a problem"), `report-${entry.conversationId}`, () => this.plugin.openRunReport(entry.conversationId), "secondary");
      report.classList.add("is-small"); report.disabled = pending || archiving; report.dataset.action = "report-task";
      report.dataset.wbBusy = key; report.dataset.wbSource = "tasks";
      const resume = this.button(footer, pending ? this.t("正在核对…", "Checking…") : recovery?.enable ? this.t("开启工具调用并继续", "Enable tools and continue") : this.t("继续", "Continue"), key,
        () => this.runAction(key, async () => { this.selectedTask = entry.conversationId; await this.plugin.resumeTaskAndOpenDetail(entry.conversationId); }), "primary");
      resume.classList.add("is-small"); resume.disabled = !!this.taskError || pending || archiving; setAmicroButtonPending(resume, pending);
      resume.dataset.wbMemory = "true"; resume.dataset.wbBusy = key; resume.dataset.wbSource = "tasks"; resume.dataset.wbResume = "true";
    } else if (activity?.taskKind === "upgrade" && state === "running") {
      const footer = card.createDiv({ cls: "wb-task-footer" }), key = `stop-upgrade-${entry.conversationId}`;
      const stop = this.button(footer, this.t("停止", "Stop"), key, () => this.runAction(key, async () => {
        const current = maintenanceActivityForTask(entry, this.plugin.getKnowledgeActivitySource?.()?.snapshot().maintenance ?? []);
        const service = this.plugin.getKnowledgeSurfaceService() as Partial<MaintenanceUpgradeSurface> | null;
        const snapshot = await service?.getUpgradeSnapshot?.();
        if (current?.taskKind !== "upgrade" || current.originConversationId !== entry.conversationId || snapshot?.taskId !== entry.conversationId || snapshot.status !== "running" || !service?.stopUpgrade) throw new Error(this.t("升级任务已更新。请重新打开该任务后重试。", "The upgrade task has changed. Reopen it and try again."));
        await service.stopUpgrade();
      }), "secondary", "square");
      stop.classList.add("is-small"); stop.disabled = this.busy.has(key); setAmicroButtonPending(stop, this.busy.has(key));
      stop.dataset.wbBusy = key; stop.dataset.wbSource = "tasks";
    } else if (state === "waiting") {
      const question = workbenchInlineQuestion(entry, this.pending(entry));
      const ask = card.createDiv({ cls: "wb-question" });
      if (question) {
        ask.createDiv({ text: question.prompt });
        const options = ask.createDiv({ cls: "wb-options" });
        const key = `answer-${entry.conversationId}`;
        for (const option of question.options) {
          const button = this.button(options, option.label, `${key}-${option.optionId}`,
            () => this.runAction(key, async () => { await answerWorkbenchQuestion(this.plugin, entry, question.questionId, option.optionId); }), "secondary");
          button.classList.add("is-small"); attachNativeTooltip(button, option.description ?? option.label);
          button.disabled = !!this.taskError || this.busy.has(key); setAmicroButtonPending(button, this.busy.has(key));
          button.dataset.wbMemory = "true"; button.dataset.wbBusy = key; button.dataset.wbSource = "tasks";
        }
      } else if (entry.pendingResponse?.kind === "confirmation") {
        ask.createDiv({ cls: "wb-options" });
        this.button(ask.lastElementChild as HTMLElement, this.t("查看并确认", "Review and confirm"), `detail-${entry.conversationId}`, () => this.openTask(entry.conversationId), "tertiary").classList.add("is-small");
      }
    }
    return card;
  }
  private interruptionText(entry: TaskEntry, info: TaskInterruptionSummary | null | undefined): string {
    const at = info?.at ?? entry.taskInterruptedAt;
    const time = at === undefined ? "" : `${localDateLabel(at, Date.now(), this.language)} ${localTaskTime(at)} · `;
    if (this.interruptionErrors.has(entry.conversationId)) return `${time}${this.t("暂时无法读取中断记录", "Interruption details are temporarily unavailable")}`;
    if (info === undefined) return `${time}${this.t("正在读取中断记录…", "Reading interruption details…")}`;
    if (!info) return `${time}${this.t("中断原因未记录", "Cause was not recorded")}`;
    const modelFailure = info.reason === "run_failed" ? providerFailureText(info.detail, this.language) : null;
    if (modelFailure) return `${time}${modelFailure}`;
    const reasons: Record<TaskInterruptionSummary["reason"], [string, string]> = {
      app_closed: ["关闭 Obsidian 时中断", "Obsidian closed"], user_stopped: ["被你停止", "Stopped by you"],
      plugin_disabled: ["插件关闭时中断", "Plugin stopped"], run_failed: ["执行失败后中断", "Execution failed"],
      tool_loop_limit: ["工具调用达到上限，已自动停止", "Automatically stopped at the tool limit"],
      process_unknown: ["意外中断", "Unexpected interruption"], watchdog: ["等待超时后中断", "Timed out"]
    };
    return `${time}${this.t(...reasons[info.reason])}${info.detail ? ` · ${info.detail}` : ""}`;
  }
  private interruptionRevision(entry: TaskEntry): string { return JSON.stringify([entry.updatedAt, entry.taskMetadataUpdatedAt, entry.taskInterruptedAt, entry.taskStage]); }
  private completedResultType(entry: TaskEntry) {
    const session = this.plugin.settings.sessions.find(session => session.id === entry.conversationId);
    return session?.messages.some(message => message.role === "assistant") ? workbenchResultType(session.messages, entry.taskStartedAt) : this.completedPreviews.get(entry.conversationId)?.type ?? "answer";
  }
  private completedRow(entry: TaskEntry): HTMLElement {
    const row = ownedDiv(this.contentEl.ownerDocument); row.className = "wb-completed"; row.dataset.task = entry.conversationId;
    row.oncontextmenu = event => { void openTaskMenu(this.plugin, event, entry.conversationId, () => this.scheduleRefresh(0)); };
    const button = this.button(row, "", `task-${entry.conversationId}`, () => this.openTask(entry.conversationId), "tertiary"); button.classList.add("wb-completed-body");
    const agent = this.agent(entry), activity = this.maintenance.get(entry.conversationId);
    const type = this.completedResultType(entry);
    const kind = button.createSpan({ cls: "wb-result-kind", attr: { "aria-label": type === "note" ? this.t("存成笔记", "Saved note") : type === "plan" ? this.t("计划", "Plan") : this.t("回答", "Answer") } });
    setIcon(kind, type === "note" ? "file-text" : type === "plan" ? "list-checks" : "message-square-text");
    const title = activity ? maintenanceTaskTitle(activity, this.language === "en") : entry.title;
    const copy = button.createSpan({ cls: "wb-grow" }); copy.createSpan({ cls: "wb-row-title", text: title });
    const sub = copy.createSpan({ cls: "wb-completed-sub" }); renderTaskAvatar(sub, agent, 16);
    sub.createSpan({ cls: "wb-completed-agent", text: agent.name }); sub.createSpan({ cls: "wb-secondary", text: `· ${this.summary(entry)}` });
    if (activity) { copy.classList.add("wb-maintenance-completed"); renderMaintenanceProgressBar(copy, activity); }
    if (entry.unreadAnswerAt !== undefined) { button.createSpan({ cls: "wb-unread", attr: { "aria-hidden": "true" } }); button.setAttribute("aria-label", `${title}，${this.t("有新结果", "New result")}`); }
    const completedAt = activity?.completedAt ?? entry.taskCompletedAt ?? entry.updatedAt;
    button.createEl("time", { cls: "wb-time", text: localTaskTime(completedAt), attr: { datetime: new Date(completedAt).toISOString() } });
    this.previewCards?.observe(row);
    this.markSelected(row, button);
    return row;
  }
  private remainingSignals(signals: readonly WorkbenchSignal[]): WorkbenchSignal[] {
    const busyKeys = new Set([
      ...(this.entries ?? []).filter(entry => entry.status === "active" && (entry.pendingResponse || entry.taskStatus === "running" || entry.taskStatus === "waiting")),
      ...this.plugin.settings.sessions.filter(session => session.pendingResponse || session.taskStatus === "running" || session.taskStatus === "waiting")
    ].map(task => task.businessKey).filter(Boolean));
    return signals.filter(signal => !busyKeys.has(signal.key));
  }
  private renderSignals(signals = this.remainingSignals(this.snapshot?.signals ?? [])): void {
    this.renderedSignals = signals;
    const section = this.group("signals", this.t("可以交给 Agent", "Ready for an Agent"), signals.length, "list");
    if (!section) return;
    const heading = section.firstElementChild as HTMLElement;
    let restore = heading.querySelector<HTMLButtonElement>("[data-wb=signal-restore]");
    if ((this.snapshot?.dismissedCount ?? 0) > 0) {
      if (!restore) {
        restore = this.button(heading, this.t("恢复已忽略建议", "Restore dismissed suggestions"), "signal-restore", () => this.runAction("signal-restore", async () => {
          await saveWorkbenchDismissal(this.plugin.settings, null, () => this.plugin.saveSettings(true, { flushConversationStore: false }));
          this.plugin.notifyHomeSurfacesChanged();
        }), "tertiary");
        restore.dataset.wb = "signal-restore";
      }
      restore.textContent = this.t("恢复已忽略建议", "Restore dismissed suggestions");
    } else if (restore) { this.disposeControls(restore); restore.remove(); }
    let toggle = heading.querySelector<HTMLButtonElement>("[data-wb=signal-toggle]");
    if (signals.length > 5) {
      if (!toggle) {
        toggle = this.button(heading, "", "signal-toggle", () => { this.signalsExpanded = !this.signalsExpanded; this.render(); }, "tertiary");
        toggle.dataset.wb = "signal-toggle";
      }
      toggle.textContent = this.signalsExpanded ? this.t("收起", "Collapse") : this.t(`还有 ${signals.length - 5} 条`, `${signals.length - 5} more`);
      toggle.setAttribute("aria-expanded", String(this.signalsExpanded)); toggle.setAttribute("aria-controls", `${this.id}-signals`);
    } else if (toggle) { this.disposeControls(toggle); toggle.remove(); }
    const host = section.lastElementChild as HTMLElement; host.id = `${this.id}-signals`; host.hidden = !signals.length;
    this.syncRows(host, this.signalsExpanded ? signals : signals.slice(0, 5), signal => signal.key,
      // A fresh capture time is not a visual change. Replacing the button between
      // pointerdown and pointerup prevents the browser from firing its click.
      signal => JSON.stringify([this.language, { ...signal, source: { ...signal.source, capturedAt: 0 } }, !!this.dataError]),
      signal => {
        const row = ownedDiv(this.contentEl.ownerDocument); row.className = "wb-row";
        const icon = row.createSpan({ cls: "wb-lead", attr: { "aria-hidden": "true" } }); setIcon(icon, signal.icon);
        row.createSpan({ cls: "wb-grow", text: signal.description });
        const actions = row.createDiv({ cls: "wb-signal-actions" });
        this.button(actions, this.t("忽略", "Dismiss"), `dismiss-${signal.key}`, () => this.runAction(`dismiss-${signal.key}`, async () => {
          await saveWorkbenchDismissal(this.plugin.settings, signal, () => this.plugin.saveSettings(true, { flushConversationStore: false }));
          this.plugin.notifyHomeSurfacesChanged();
        }), "tertiary");
        const key = `signal-${signal.key}`;
        // The general assistant takes every suggestion: a new conversation, prefilled, nothing sent yet.
        const label = workbenchSignalAction(signal.id, this.language === "en");
        const button = this.button(actions, label, key,
          () => this.runAction(key, async () => {
            await launchWorkbenchSignal(this.plugin, signal, { load: async now => {
              const current = await this.port.load(now);
              return { ...current, signals: this.remainingSignals(current.signals) };
            } });
          }), "secondary");
        button.classList.add("is-small"); button.disabled = !!this.dataError || this.busy.has(key); setAmicroButtonPending(button, this.busy.has(key));
        button.dataset.wbMemory = "true"; button.dataset.wbBusy = key; button.dataset.wbSource = "data";
        button.dataset.wbSignalLabel = label;
        return row;
      });
  }
  private renderTodos(): void {
    const todos = this.snapshot?.todayTodos ?? this.openingTodos ?? [];
    const projects = getTodoProjects(this.plugin);
    const section = this.group("todos", this.t("今日待办", "Today's to-dos"), todos.length, "list");
    if (!section) return;
    const heading = section.firstElementChild as HTMLElement;
    if (!heading.querySelector("button")) this.button(heading, this.t("全部待办", "All to-dos"), "all-todos", () => openWorkbenchModule(this.plugin, "todos"), "tertiary", "chevron-right");
    this.syncRows(section.lastElementChild as HTMLElement, todos, todo => this.todoKey(todo), todo => JSON.stringify([this.language, todo, resolveTodoProject(todo.project, projects), !!this.dataError]), todo => {
      const row = ownedDiv(this.contentEl.ownerDocument); row.className = "wb-row wb-todo";
      const key = this.todoKey(todo);
      const check = createOriginCheck(row, { cls: "wb-todo-check", attr: { "aria-label": this.t(`完成：${todo.title}`, `Complete: ${todo.title}`), "data-wb-focus": key } });
      check.checked = todo.done; check.disabled = !!this.dataError || this.busy.has(key);
      check.dataset.wbBusy = key; check.dataset.wbSource = "data";
      check.addEventListener("change", () => {
        check.checked = todo.done;
        void this.runAction(key, () => this.plugin.getTodoStore().toggleDone(todo, true));
      });
      const copy = row.createSpan({ cls: "wb-grow" });
      copy.createSpan({ text: todo.title });
      if (todo.project) {
        const project = resolveTodoProject(todo.project, projects);
        const label = project.status === "missing" ? this.t("项目已不存在", "Project no longer exists")
          : project.status === "ambiguous" ? this.t("有同名项目，请重新选择", "Choose between projects with the same name") : project.label;
        const tag = copy.createSpan({ cls: "wb-todo-project", text: label });
        setIcon(tag.createSpan({ attr: { "aria-hidden": "true" } }), "folder");
      }
      row.createSpan({ cls: "wb-time", text: todo.dueTime || this.t("今天", "Today") });
      return row;
    });
  }
  private todoKey(todo: ParsedTodoRecord): string { return `todo-${todo.id || `${todo.lineStart}-${todo.title}`}`; }
  private updateActionStates(): void {
    this.field("groups").querySelectorAll<HTMLButtonElement>("[data-wb-busy]").forEach(button => {
      const taskId = button.closest<HTMLElement>("[data-task]")?.dataset.task;
      const pending = this.busy.has(button.dataset.wbBusy!) || !!taskId && !!this.plugin.isTaskResuming?.(taskId);
      button.disabled = pending || !!(button.dataset.wbSource === "tasks" ? this.taskError : this.dataError)
        || button.dataset.wbMemory === "true" && !!(this.memoryNotice || this.memoryError);
      setAmicroButtonPending(button, pending);
      if (button.dataset.wbSignalLabel) {
        for (const child of Array.from(button.childNodes)) if (child.nodeType === 3) child.textContent = pending ? this.t("正在打开…", "Opening…") : button.dataset.wbSignalLabel;
      }
      if (button.dataset.wbResume) {
        const recovery = taskId ? this.plugin.taskToolCallRecovery?.(taskId, this.interruptions.get(taskId)) : undefined;
        for (const child of Array.from(button.childNodes)) if (child.nodeType === 3) child.textContent = pending ? this.t("正在核对…", "Checking…") : recovery?.enable ? this.t("开启工具调用并继续", "Enable tools and continue") : this.t("继续", "Continue");
      }
    });
  }
  private async runAction(key: string, action: () => Promise<unknown>): Promise<void> {
    if (this.busy.has(key)) return;
    this.busy.add(key); this.render();
    try { await action(); }
    catch (error) { showWorkbenchActionFailure(this.plugin, error); }
    finally { this.busy.delete(key); if (!this.closed) { this.render(); this.scheduleRefresh(0); } }
  }
  private async openTask(id: string): Promise<void> { this.selectedTask = id; this.updateSelection(); await this.plugin.openTaskDetail(id); }
  private updateSelection(): void {
    this.field("groups").querySelectorAll<HTMLElement>("[data-task]").forEach(node => this.markSelected(node));
  }
  private markSelected(node: HTMLElement, button = node.querySelector("button")): void {
    const selected = node.dataset.task === this.selectedTask;
    node.classList.toggle("is-current", selected);
    const value = selected ? "true" : "false";
    if (button && button.getAttribute("aria-current") !== value) button.setAttribute("aria-current", value);
  }
  private elapsed(started: number, now: number): string { const minutes = Math.floor(Math.max(0, now - started) / 60_000); return minutes < 1 ? this.t("不足 1 分钟", "<1 min") : this.t(`${minutes} 分钟`, `${minutes} min`); }

  private renderSearchShell(parent: HTMLElement): void {
    const search = parent.createDiv({ cls: "wb-search", attr: { "data-wb": "search" } }); search.hidden = true;
    const line = search.createDiv({ cls: "wb-search-line" });
    const icon = line.createSpan({ cls: "wb-search-icon", attr: { "aria-hidden": "true" } }); setIcon(icon, "search");
    createOriginInput(line, { cls: "wb-search-input", attr: { "data-wb": "search-input", role: "combobox", autocomplete: "off", "aria-autocomplete": "list", "aria-expanded": "false", "aria-label": this.t("搜索笔记", "Search notes"), "aria-controls": `${this.id}-results`, placeholder: this.t("搜索笔记…", "Search notes…") } });
    this.button(line, this.t("关闭搜索", "Close search"), "search-close", () => this.closeSearch(true), "icon", "x");
    const panel = search.createDiv({ cls: "wb-search-panel" });
    panel.createDiv({ cls: "wb-search-heading", attr: { "data-wb": "search-heading", "aria-live": "polite" } });
    panel.createDiv({ cls: "wb-search-results", attr: { "data-wb": "search-results", id: `${this.id}-results`, role: "listbox", "aria-label": this.t("搜索结果", "Search results") } });
    panel.createDiv({ cls: "wb-search-empty", text: this.t("没有找到笔记", "No notes found"), attr: { "data-wb": "search-empty" } });
    panel.createDiv({ cls: "wb-search-hint", attr: { "data-wb": "search-hint" } });
    this.field("search-trigger").setAttribute("aria-expanded", "false"); this.field("search-trigger").setAttribute("aria-controls", `${this.id}-results`);
  }
  private openSearch(): void { this.searchOpen = true; this.field("search").hidden = false; this.field("search-trigger").setAttribute("aria-expanded", "true"); this.field("search-input").setAttribute("aria-expanded", "true"); this.field("search-input").focus(); this.scheduleSearch(); }
  private closeSearch(focus: boolean): void {
    this.stopSearchWork(); if (!this.searchOpen) return;
    this.searchOpen = false; this.searchMatches = []; this.searchIndex = -1; this.searchResolvedQuery = null;
    this.field("search").hidden = true; (this.field("search-input") as HTMLInputElement).value = "";
    this.field("search-input").setAttribute("aria-expanded", "false"); this.field("search-input").removeAttribute("aria-activedescendant"); this.field("search-trigger").setAttribute("aria-expanded", "false");
    if (focus) this.field("search-trigger").focus();
    this.starControl?.refresh();
  }
  private stopSearchWork(): void {
    if (this.searchTimer !== null) this.contentEl.ownerDocument.defaultView?.clearTimeout(this.searchTimer);
    this.searchTimer = null; this.searchAbort?.abort(); this.searchAbort = null; this.searchResolvedQuery = null; this.searchService.clear();
  }
  private scheduleSearch(): void {
    if (!this.searchOpen || !this.active()) return;
    this.searchAbort?.abort(); this.searchResolvedQuery = null; this.searchMatches = []; this.searchIndex = -1;
    this.field("search-input").removeAttribute("aria-activedescendant"); this.disposeControls(this.field("search-results")); this.field("search-results").empty(); this.field("search-empty").hidden = true;
    this.field("search-heading").textContent = this.t("正在查找…", "Searching…");
    const win = this.contentEl.ownerDocument.defaultView;
    if (this.searchTimer !== null) win?.clearTimeout(this.searchTimer);
    this.searchTimer = win?.setTimeout(() => { this.searchTimer = null; void this.runSearch(); }, 100) ?? null;
  }
  private async runSearch(): Promise<void> {
    if (!this.searchOpen || !this.active()) return;
    const abort = new AbortController(); this.searchAbort = abort;
    const query = (this.field("search-input") as HTMLInputElement).value;
    try {
      const result = await this.searchService.search(query, abort.signal);
      if (abort.signal.aborted || !this.searchOpen || !this.active() || query !== (this.field("search-input") as HTMLInputElement).value) return;
      this.searchResolvedQuery = query; this.searchMatches = result.matches; this.searchIndex = -1;
      const host = this.field("search-results"); this.disposeControls(host); host.empty();
      // Before any input, the same list is the most recently edited notes.
      const recent = !query.trim();
      this.field("search-heading").textContent = recent ? this.t("最近编辑", "Recently edited") : this.t(`找到 ${result.count} 篇笔记`, `${result.count} notes found`);
      result.matches.forEach((match, index) => {
        const option = this.button(host, "", `search-${index}`, async () => { this.closeSearch(true); await this.openNote(match.path); }, "tertiary");
        option.classList.add("wb-search-result"); option.dataset.searchIndex = String(index); option.id = `${this.id}-option-${index}`; option.tabIndex = -1;
        option.setAttribute("role", "option"); option.setAttribute("aria-selected", "false");
        const icon = option.createSpan({ cls: "wb-result-icon", attr: { "aria-hidden": "true" } }); setIcon(icon, "file-text");
        const copy = option.createSpan({ cls: "wb-grow" }); copy.createEl("strong", { text: match.title });
        if (!recent) copy.createSpan({ text: match.snippet || match.path });
        copy.createSpan({ cls: "wb-secondary", text: `${match.path} · ${formatHomeRelativeTime(match.mtime, this.language)}` });
      });
      this.field("search-empty").hidden = result.count > 0 || recent;
      this.field("search-hint").textContent = result.failed ? this.t(`${result.failed} 篇笔记读取失败`, `${result.failed} notes could not be read`) : this.t("↑ ↓ 选择 · Enter 打开 · 最多显示 6 项", "↑ ↓ Select · Enter Open · Up to 6 results");
    } catch { if (!abort.signal.aborted && this.active()) this.field("search-heading").textContent = this.t("搜索未能完成。请重试。", "The search could not be completed. Try again."); }
  }
  private handleKeys(event: KeyboardEvent): void {
    if (isImeKeyEvent(event)) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); event.stopPropagation(); this.openSearch(); return; }
    if (!this.searchOpen) return;
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); this.closeSearch(true); return; }
    if ((event.target as HTMLElement).dataset.wb !== "search-input") return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault(); if (!this.searchMatches.length) return;
      const count = this.searchMatches.length;
      this.selectSearchIndex(this.searchIndex < 0 ? (event.key === "ArrowUp" ? count - 1 : 0) : (this.searchIndex + (event.key === "ArrowDown" ? 1 : -1) + count) % count, true);
    }
    if (event.key === "Enter") {
      event.preventDefault(); if (this.searchResolvedQuery !== (this.field("search-input") as HTMLInputElement).value) return;
      const match = this.searchMatches[Math.max(0, this.searchIndex)];
      if (match) { this.closeSearch(true); void this.openNote(match.path).catch(error => new Notice(message(error, this.language))); }
    }
  }
  private selectSearchIndex(index: number, scroll: boolean): void {
    if (!Number.isInteger(index) || index < 0 || index >= this.searchMatches.length) return;
    this.searchIndex = index;
    const options = this.field("search-results").querySelectorAll<HTMLElement>("[role=option]");
    options.forEach((node, current) => node.setAttribute("aria-selected", String(current === index)));
    const option = options[index]; if (!option) return;
    this.field("search-input").setAttribute("aria-activedescendant", option.id);
    if (scroll) option.scrollIntoView({ block: "nearest" });
  }
  private async openNote(path: string): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) throw new Error(this.t("笔记已不存在", "This note no longer exists"));
    await this.app.workspace.getLeaf("tab").openFile(file, { active: true });
  }
}

function dayKey(at: number): string { const date = new Date(at); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
function sameDay(a: number, b: number): boolean { return dayKey(a) === dayKey(b); }
function message(error: unknown, language: string): string { return actionFailureText(error, language); }
