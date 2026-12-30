import { pendingDiaryWrite } from "./diary-organizer/journal-writer";
import { desktopLifeService } from "./plugin/life-service";
import { resolveDesktopSyncDeviceId } from "./sync/device-id";
import { WorkbenchNotices } from "./membership/workbench-notices";
import { registerStylesheetCheck } from "./ui/stylesheet-check";
import { setXiaoechoLanguageProbe } from "./membership/xiaoecho-catalog";
import { ReleaseUpdateController } from "./settings/release-update";
import { forkPrefillText, syncForkSource, type RemoteConversationSummary, type SyncConversationMessage } from "./sync/conversations";
import { XiaoechoCatalogService } from "./plugin/xiaoecho-catalog-service";
import { obsidianProviderFetch } from "./plugin/pi-provider-configuration-service";
import { filterXiaoechoProviderDraft, repairSavedXiaoechoSelections } from "./membership/xiaoecho-catalog-state";
import { ModuleOwnerModal } from "./ui/module-owner-modal";
import {
  createProductionKnowledgeSystemService,
  type KnowledgeSystemService
} from "./plugin/knowledge-system-service";
import { JournalFormatService } from "./home/journal-format-service";
import { createMemoryPagePort } from "./plugin/memory-page-service";
import type { MemoryPagePort, MemoryPageRequest, MemoryReceipt } from "./home/memory/memory-page-types";
import { loadNativeJournalSettings } from "./home/native-journal";
import { getExcalidrawService } from "./excalidraw/service";
import { getDesktopCrypto } from "./platform/desktop-crypto";
import { subscribeVaultFileChanges } from "./platform/vault-events";
import { releaseReactHostEvents } from "./ui/react-host-events";
import { DesktopExpertController } from "./plugin/expert-controller";
import { applyExpertIdentityOverrides, isExpertAgent, isAgentHired, assertExpertAgentLocks } from "./agents/persona";
import type { AgentRegistry } from "./agents/types";
import { EXPERT_HALL_VIEW_TYPE, ExpertHallView, type ExpertHallHost } from "./experts/view";
import { embeddedWorkbenchViews } from "./home/workbench-module-panel";
import { createObsidianWorkspaceService, type WorkspaceService } from "./workspace/service";
import { createDesktopWorkspacePathGuard } from "./workspace/desktop-safety";
import { WORKSPACE_PREVIEW_VIEW_TYPE } from "./workspace/view";
import type { EchoInkMcpController } from "./mcp-server/plugin-service";
import { stopTaskSideWork } from "./plugin/task-management";
import { enableTargetToolCalling, toolCallFailureInfo, toolCallRecoveryGuidance, toolCallRecoveryTarget, TOOL_CALL_RESUME_PROMPT } from "./agents/tool-call-recovery";
import { agentCapabilityErrorText, knownAgentCapabilityDenial } from "./agents/capability-denial";
import { CAUSE, NEXT, joinErrorCopy, pickErrorCopy, userFacingErrorText } from "./core/error-copy";
import { RunReportModal } from "./run-reports/desktop-ui";
import { RunReportLogin } from "./run-reports/login";
import { apiVersion as reportObsidianVersion } from "obsidian";
import { getDesktopOs, getDesktopPath } from "./platform/desktop-paths";
import { getDesktopFsPromises } from "./platform/desktop-filesystem";
import { FileConversationCatalog as ReportCatalog } from "./harness/pi-native/file-conversation-catalog";
import { FileProductRunStore as ReportRuns } from "./harness/pi-native/file-product-run-store";
import { readVaultIdentity as readReportVaultIdentity } from "./plugin/vault-identity";
import { collectDesktopRunReport } from "./run-reports/desktop-collector";
import { configuredReportSecrets, freezeReport, reportWithoutConversation } from "./run-reports/report";
import { runErrors } from "./run-reports/recent-errors";
import { conversationTitleRequests, generateConversationTitle } from "./plugin/conversation-title";
import { webSearchAvailable } from "./tools/web-search-settings";
import { maintenanceActivityText, maintenanceStatusBarText, maintenanceTaskStateLabel, projectMaintenanceInitialActivity } from "./knowledge-base/maintenance-activity";
import { knowledgeLinkingProgressText } from "./ui/codex-view/knowledge-linking-progress";
import { DESKTOP_KNOWLEDGE_ROOT_ROLES } from "./knowledge-base/root-paths-core";
import { assertPdfTaskDelivery, pdfKnowledgeSection } from "./pdf-reading/delivery";
import type { PdfNavigationStart, PdfNavigationArtifact, PdfOptions, PdfTaskRequest } from "./pdf-reading/types";
import { checkAgentCapability } from "./agents/capability-policy";
import { KnowledgeAgentIndex } from "./knowledge-base/knowledge-agent-index";
import { knowledgeRoleStatus } from "./knowledge-base/root-paths";
import { HomeWorkbenchDataService } from "./home/home-workbench-data";
import { hasEnglishDiarySourceContent } from "./home/english-diary-source";
import { workbenchStoreForApp } from "./home/workbench-records";
import { readNativeJournalContext, readNativeJournalSettings } from "./home/native-journal";
import { journalDateFromPath } from "./home/home-workbench-model";
import { normalizeEnglishDiarySourcePath } from "./english-diary/task-context";
import { workbenchModuleOwner, prefillWorkbenchModule } from "./home/module-navigation";
import { latestTaskRun, type TaskInterruptionSummary, type TaskInterruptionInfo, type TaskInterruptionReason, type TaskResumeContext } from "./agents/task-resume";
import { prepareTaskResumeSafety, readTaskResumeSafety } from "./plugin/task-resume-safety";
import { assertTaskResumeCapabilities } from "./plugin/pi-production-runtime-composition";
import { cloneQueuedTurnItem, type QueuedTurnItem } from "./ui/turn-queue";
import { frozenTurnReasoningSelectionIsValid } from "./ui/codex-view/turn-runner";
import { resolveComposerReasoningState } from "./ui/composer-reasoning";
import { resolveAgentModelSelection } from "./agents/agent-model";
import { readDurableTaskInterruptionStage } from "./harness/pi-native/pi-native-conversation-runtime";
import { consumeAcceptedTaskDraft, hasTaskDraftContent } from "./agents/task-workspace";
import { ConversationRunService } from "./plugin/conversation-run-service";
import type { CompanyService } from "./company/service";
import { startCompanyService } from "./company/plugin-host";
import type { SyncOverviewService } from "./sync/overview-service";
import type { SyncRequestService } from "./sync/requests";
import type { CloudSyncController } from "./sync/cloud/controller";
import type { CompanyApprovalCoordinator } from "./company/approval-coordinator";
import { AGENT_MODULE_IDS, GENERAL_ASSISTANT_ID, GENERALIST_AGENT_ID, isUndeletableAgent, type AgentDefinition, type AgentModuleId } from "./agents/types";
import { getModuleOwner, normalizeAgentRegistry, removeAgentDefinition, setModuleOwner } from "./agents/registry";
import { patchConversationTaskMetadata, type ConversationTaskMetadataPatch } from "./agents/task-metadata";
import { assertPiSubmissionActive, waitForPiSubmission } from "./harness/pi-native/pi-submission-lifecycle";
import { registerKnowledgePrivateRoot } from "./knowledge-base/root-paths";
import { readPrivateMaintenanceRecords } from "./plugin/pi-knowledge-maintenance-production";
import { applyConversationTaskMetadata, normalizeConversationTaskMetadata } from "./agents/task-metadata";
import { knowledgeFolderOrganizationPrompt, projectedKnowledgeFolderRoles } from "./knowledge-base/folder-bindings";
import { PdfReadingController } from "./pdf-reading/controller";
import { createPluginAccountService } from "./membership/plugin-service";
import { DecisionClient, setDecisionClient } from "./membership/decision-client";
import { createDecisionFetch, membershipApiUrl } from "./membership/transport";
import type { AccountService } from "./membership/account-service";
import { SkillContentResolver, adapterSkillContentFiles } from "./harness/resources/skill-content";
import { UsageStore, type UsageRequestEvent } from "./harness/usage/usage-store";
import { disposeUsageTokenWorker } from "./harness/usage/token-estimator";
import { hasProPluginAccess, requireProPlugin, unavailableCapabilityAccess } from "./membership/access";
import { ConversationAutoArchive } from "./plugin/conversation-auto-archive";
import { EchoInkAppearance } from "./ui/appearance-theme";
import { knowledgePathRole } from "./knowledge-base/root-paths";
import { HomeActivityService } from "./home/home-activity-service";
import { EchoInkWorkbenchView } from "./home/workbench-view";
import type { LifeDeviceMirror } from "./home/life/sync";
import { AgentSettingsService } from "./plugin/agent-settings";
import { LifestyleService } from "./lifestyle/service";
import type { LifestyleKind } from "./lifestyle/settings";
import type { CodexSettingTab } from "./settings/settings-tab";

import { Notice, Platform, Plugin, TFile } from "obsidian";
import { DeveloperModeAccess } from "./plugin/developer-mode/access";
import { DeveloperModeService } from "./plugin/developer-mode/service";
import { MemoryDeveloperBackups, type DeveloperMemoryChange } from "./plugin/developer-mode/memory-backups";
import type { AuthInteraction } from "@earendil-works/pi-ai";
import { closeMcpBrokerConnectionPool } from "./resources/mcp-broker";
import {
  EchoInkMcpBrokerService,
  type CallEchoInkMcpToolInput
} from "./resources/mcp-broker-service";
import type { EchoInkResource } from "./resources/types";
import { enabledSkillResources } from "./resources/registry";
import type { ReviewManager } from "./review/manager";
import {
  xiaoechoProviderModelConfig, getApiProviderModel, validateApiProvider, newId, apiProviderModelSupportsImage, apiProviderHasUsableCredential,
  setEchoInkAccountCredentialProbe, ensureXiaoechoProvider, getActiveApiProvider, getActiveApiProviderModel, getEnglishDiaryApiProviderModel, getNoteCommentApiProviderModel, type ChatMessage, type CodexForObsidianSettings, type ResourceManagementTab, type StoredSession } from "./settings/settings";
import { CodexView, VIEW_TYPE_CODEX } from "./ui/codex-view";
import { registerEchoInkPluginFeatures, registerEchoInkStartupTasks } from "./plugin/bootstrap";
import { EnglishDiaryController } from "./english-diary/controller";
import { confirmModal } from "./ui/modals";
import { EchoInkHomeView, VIEW_TYPE_ECHOINK_HOME } from "./home/home-view";
import { PaperGuideController } from "./plugin/paper-guide-controller";
import { EchoInkTodoStore } from "./home/todo-store";
import { TodoReminderService } from "./home/todo-reminder-service";
import { DiaryOrganizerService } from "./plugin/diary-organizer-service";
import {
  EchoInkSettingsStore,
  SettingsPersistenceError,
  restoreApiProviderSettings,
  snapshotApiProviderSettings,
  type SettingsLoadResult,
  type SettingsSaveOptions
} from "./plugin/settings-store";
import { EchoInkViewService } from "./plugin/view-service";
import { QuickChatWindowController, type QuickChatRegistrationResult } from "./plugin/quick-chat-window";
import {
  EchoInkResourceCatalogService,
  requireAvailableEchoInkSkillResource
} from "./plugin/resource-catalog-service";
import {
  EchoInkMcpSettingsService,
  type EchoInkMcpServerDraft
} from "./plugin/mcp-settings-service";
import { EchoInkKnowledgeSurfaceService } from "./plugin/knowledge-surface-service";
import type {
  KnowledgeInitializationAssignment,
  KnowledgeBaseStructureRepairProgress,
  KnowledgeInitializationMode,
  KnowledgeInitializationRole
} from "./knowledge-base/initializer";
import type {
  ExperienceSourceRef,
  PiBranchNavigationResult,
  PiChatEventSubscription,
  PiChatRunHandle,
  PiChatRuntimeEventListener,
  PiChatSubmitRequest,
  PiKnowledgeMaintenanceScope,
  PiConversationCatalogEntry,
  PiConversationDerivationResult,
  PiConversationMemoryMode,
  PiConversationCatalogStatus,
  PiConversationProjection,
  PiConversationSupportState,
  PiTaskPlanTransitionRequest,
  PiTaskPlanTransitionResult
} from "./harness/pi-native/contracts";
import type {
  ActivatePiNativeConversationOptions,
  CreatePiNativeConversationInput,
  DerivePiNativeConversationInput,
  PiNativeConversationRecoveryResult,
  RecoverPiNativeConversationInput
} from "./harness/pi-native/pi-native-conversation-runtime";
import { recordDurablePiAnswerSave } from "./harness/pi-native/pi-native-conversation-runtime";
import { createPiLocalConversation } from "./harness/pi-native/pi-local-data-service";
import {
  createPiProductionModelDefinition,
  createPiProductionRuntimeBundle,
  type PiProductionRuntimeBundle
} from "./plugin/pi-production-runtime-composition";
import type {
  PiAgentApprovalDecisionBinding,
  PiAgentApprovalIdentity,
  PiAgentApprovalRunIdentity,
  PiAgentApprovalSubscription
} from "./plugin/pi-agent-approval-broker";
import type {
  PiTurnInteractionDecisionBinding,
  PiTurnInteractionIdentity
} from "./plugin/pi-turn-interaction-broker";
import { PiLocalDataService } from "./plugin/pi-local-data-service";
import { pluginDataDir, pluginInstallDir, preparePluginDataRoot } from "./plugin/plugin-data-paths";
import {
  KnowledgeMaintenancePreferenceRepository
} from "./knowledge-base/knowledge-maintenance-preferences";
import { isRawMarkdownPath } from "./knowledge-base/raw-digest";
import {
  PiProviderConfigurationService,
  type PiProviderConfigurationDraft,
  type PiProviderConnectionTestResult,
  type PiProviderModelListResult
} from "./plugin/pi-provider-configuration-service";
import {
  ApiProviderActivationService,
  ProductActivityGate
} from "./plugin/api-provider-activation-service";
import { EditorTranslationService } from "./plugin/editor-translation-service";
import { createPersonalMemoryOptimization } from "./plugin/personal-memory-optimization";
import {
  PersonalMemoryCorrectionService,
  type PersonalMemoryCorrectionRecord
} from "./plugin/personal-memory-correction-service";
import { normalizeApiProviderId } from "./settings/provider-presets";
import { CognitiveSystem } from "./harness/memory/cognitive-system";
import { DEFAULT_AGENT_DISPLAY_NAME } from "./harness/memory/agent-identity-model";
import { resolveAgentAvatarUrl } from "./ui/agent-avatar-presets";
import type { AgentIdentityView } from "./ui/codex-view/message-list";
import type { DreamLlmPort } from "./harness/memory/dream-engine";
import { MobileMemoryQuoteReader } from "./mobile/memory-quotes";
import { MemoryOriginalQuoteReader } from "./harness/memory/memory-original-quote";
import {
  SkillRuntimeCoordinator,
  type SkillCatalogUse,
  type BuiltinSkillRuntimeSnapshot
} from "./harness/resources/skill-runtime";
import type { BuiltinSkillId } from "./harness/resources/builtin-skills";
import { advanceEchoInkOnboardingTutorial, dismissEchoInkOnboardingTutorial, echoInkOnboardingTab, onboardingCoachmarkCopy, onboardingCompletionCopy, prepareEchoInkOnboardingTutorial, shouldAutoStartEchoInkOnboarding, selectEchoInkOnboardingStep, type EchoInkOnboardingStep } from "./settings/onboarding";
import {
  mountEchoInkOnboardingCoachmark,
  type EchoInkOnboardingCoachmarkHandle
} from "./ui/onboarding-coachmark";
import {
  logoutOpenAICodexAfterRuntimeSuspension,
  OpenAICodexOAuthService,
  type OpenAICodexAuthStatus
} from "./plugin/openai-codex-oauth-service";

const { homedir: reportHome } = getDesktopOs();
const fsp = getDesktopFsPromises();
const path = getDesktopPath();
declare const require: (id: string) => unknown;

interface PiConversationActivationTask {
  readonly generation: number;
  readonly isStillCurrent?: () => boolean;
  cancelled: boolean;
  promise: Promise<void>;
}

export interface PiConversationSelectionActivationOptions
extends ActivatePiNativeConversationOptions {
  /** UI-owned selection guard; never forwarded into AgentSession options. */
  isStillCurrent?: () => boolean;
}

export default class CodexForObsidianPlugin extends Plugin {
  readonly releaseUpdate = new ReleaseUpdateController();
  workbenchNotices?: WorkbenchNotices;
  private readonly reportLogin = new RunReportLogin();
  settings!: CodexForObsidianSettings;
  homeActivity: HomeActivityService | null = null;
  lifestyle!: LifestyleService;
  private settingsTabInstance: CodexSettingTab | null = null;
  private knowledgeBase: EchoInkKnowledgeSurfaceService | null = null;
  private knowledgeSystemService: KnowledgeSystemService | null = null;
  private review: ReviewManager | null = null;
  private settingsStore: EchoInkSettingsStore | null = null;
  private viewService: EchoInkViewService | null = null;
  selectionAskController: import("./selection-ask/controller").SelectionAskController | null = null;
  inlineAgent: import("./inline-agent/controller").InlineAgentController | null = null;
  noteComments: import("./note-comments/controller").NoteCommentController | null = null;
  private noteCommentSearch: import("./knowledge-base/vault-body-search").VaultBodySearch | null = null;
  private quickChatWindow: QuickChatWindowController | null = null;
  private todoStore: EchoInkTodoStore | null = null;
  private todoReminderService: TodoReminderService | null = null;
  diaryOrganizer: DiaryOrganizerService | null = null;
  private resourceCatalogService: EchoInkResourceCatalogService | null = null;
  private skillRuntimeCoordinator: SkillRuntimeCoordinator | null = null;
  private skillContentResolver: SkillContentResolver | null = null;
  private autoArchive: ConversationAutoArchive | null = null;
  private agentRegistryWriteTail: Promise<void> = Promise.resolve();
  private readonly agentRegistryListeners = new Set<() => void>();
  private readonly conversationCatalogListeners = new Set<() => void>();
  private readonly manualTitleChanges = new Set<string>();
  private pendingSettingsResourceDetailId = "";
  private mcpBrokerService: EchoInkMcpBrokerService | null = null;
  private mcpSettingsService: EchoInkMcpSettingsService | null = null;
  private piProviderConfigurationService:
    PiProviderConfigurationService | null = null;
  private xiaoechoCatalogService: XiaoechoCatalogService | null = null;
  private openAICodexOAuthService:
    OpenAICodexOAuthService | null = null;
  private piRuntimeBundle: PiProductionRuntimeBundle | null = null;
  private piRuntimeFlight: Promise<PiProductionRuntimeBundle> | null = null;
  private piConversationActivationGeneration = 0;
  private piConversationActivationLane: Promise<void> = Promise.resolve();
  private readonly piConversationActivationTasks = new Map<
    string,
    PiConversationActivationTask
  >();
  private piActivatedConversationId: string | null = null;
  private piLocalData: PiLocalDataService | null = null;
  private piTaskMetadataSyncTail: Promise<void> = Promise.resolve();
  private piTaskMetadataWriteTails = new Map<string, Promise<unknown>>();
  private conversationRunService: ConversationRunService | null = null;
  private applicationQuitObserved = false;
  private piLocalDataFlight: Promise<PiLocalDataService> | null = null;
  private cognitiveSystem: CognitiveSystem | null = null;
  private cognitiveSystemFlight: Promise<CognitiveSystem> | null = null;
  private readonly piRunConversations = new Map<string, string>();
  private readonly piSubmittingConversations = new Set<string>();
  private readonly apiProviderActivation = new ApiProviderActivationService();
  private editorTranslation: EditorTranslationService | null = null;
  pdfReading: PdfReadingController | null = null;
  englishDiary: EnglishDiaryController | null = null;
  accountService: AccountService | null = null;
  /** 智能判断（PRO）；没有会员服务地址时为 null，所有判断走原来的逻辑。 */
  decisionClient: DecisionClient | null = null;
  private expertController?: DesktopExpertController;
  private workspaceFiles?: WorkspaceService;
  get experts(): DesktopExpertController { return this.expertController ??= new DesktopExpertController(this); }
  getWorkspaceFiles(): WorkspaceService { return this.workspaceFiles ??= createObsidianWorkspaceService(this.app, { assertSafePath: createDesktopWorkspacePathGuard(this.getVaultPath()) }); }
  async mutateExpertRegistry(change: (registry: AgentRegistry) => void): Promise<void> {
    await this.writeAgentRegistry(async () => { const previous = this.settings.agentRegistry; const next = structuredClone(previous); change(next); this.settings.agentRegistry = normalizeAgentRegistry(next);
      try { await this.saveSettings(true); } catch (error) { this.settings.agentRegistry = previous; throw error; }
    });
  }
  dismissExpert(agentId: string): Promise<void> { return this.experts.dismiss(agentId); }
  showExpertAbout(agentId: string): Promise<void> { return this.experts.about(agentId); }
  verifyCommunityExpertRun(agentId: string) { return this.experts.verifyCommunityRun(agentId); }
  prepareExpertRuntime(agentId: string, conversationId: string, text: string, verified?: import("./experts/service").ResolvedExpertPackage) {
    return this.experts.prepare(agentId, conversationId, text, verified);
  }
  expertDecisionSkills(agentId: string) { return this.experts.decisionSkills(agentId); }
  getExpertHallHost(): ExpertHallHost { return { content: this.experts.content, getAgents: () => this.settings.agentRegistry.agents,
    hire: async id => { await this.experts.hire(id); }, dismiss: id => this.dismissExpert(id),
    open: id => this.openExpertConversation(id), upgrade: () => this.openEchoInkAccountSettings("benefits"),
    english: () => this.settings.settingsLanguage === "en" }; }
  async openExpertHall(aboutId?: string): Promise<void> {
    let leaf = this.app.workspace.getLeavesOfType(EXPERT_HALL_VIEW_TYPE)[0];
    if (!leaf) leaf = this.app.workspace.getLeaf("tab");
    await leaf.setViewState({ type: EXPERT_HALL_VIEW_TYPE, active: true, state: { aboutId } });
    await this.app.workspace.revealLeaf(leaf);
  }
  async openExpertConversation(agentId: string): Promise<void> {
    const agent = this.settings.agentRegistry.agents.find(item => item.id === agentId);
    if (!isExpertAgent(agent) || !agent.expert.hired) throw new Error("专家已解聘。");
    const tasks = (await this.listAgentTaskEntries()).filter(task => task.agentId === agentId && task.status === "active");
    const previous = tasks.find(task => task.conversationId === agent.expert.lastConversationId) ?? tasks.sort((a,b) => b.updatedAt-a.updatedAt)[0];
    if (previous) await this.mutateExpertRegistry(registry => {
      const current = registry.agents.find(item => item.id === agentId);
      if (!isExpertAgent(current) || !current.expert.hired) throw new Error("专家已解聘。");
      current.expert.lastConversationId = previous.conversationId;
      for (const event of current.expert.events) if (!event.conversationId) event.conversationId = previous.conversationId;
    });
    await this.activateView(); const view = this.app.workspace.getLeavesOfType(VIEW_TYPE_CODEX)[0]?.view;
    if (view instanceof CodexView) { if (previous) await view.openTaskDetail(previous.conversationId); else await view.openAgentTaskList(agentId); }
  }
  async openWorkspacePreview(path: string): Promise<void> {
    const leaf = this.app.workspace.getLeaf("tab"); await leaf.setViewState({ type: WORKSPACE_PREVIEW_VIEW_TYPE, active: true, state: { file: path } }); await this.app.workspace.revealLeaf(leaf);
  }
  private echoInkMcpController: EchoInkMcpController | null = null;
  private echoInkMcpDisposed = false;
  get echoInkMcp(): EchoInkMcpController | null {
    if (!Platform.isDesktopApp || this.echoInkMcpDisposed || !this.accountService) return null;
    if (!this.echoInkMcpController) {
      // The settings page reads this controller synchronously. A local require
      // keeps the server SDK unevaluated until startup needs it or that page opens.
      const { EchoInkMcpController } = require("./mcp-server/plugin-service") as typeof import("./mcp-server/plugin-service");
      this.echoInkMcpController = new EchoInkMcpController(this);
    }
    return this.echoInkMcpController;
  }

  private async syncEchoInkMcp(): Promise<void> {
    const controller = this.echoInkMcpController ?? (this.settings.mcpServer.enabled ? this.echoInkMcp : null);
    await controller?.sync();
  }

  private disposeEchoInkMcp(): void {
    this.echoInkMcpDisposed = true;
    const controller = this.echoInkMcpController;
    this.echoInkMcpController = null;
    controller?.dispose();
  }
  usageStore: UsageStore | null = null;
  /** One-person company: router dispatch, projects and reports. Desktop only; null until loaded. */
  companyService: CompanyService | null = null;
  private companyServiceFlight: Promise<CompanyService | null> | null = null;
  private readonly companyProposalListeners = new Set<() => void>();
  onCompanyProposalsChanged(listener: () => void): () => void {
    this.companyProposalListeners.add(listener);
    return () => { this.companyProposalListeners.delete(listener); };
  }
  async ensureCompanyService(): Promise<CompanyService> {
    if (this.companyService) return this.companyService;
    const service = await (this.companyServiceFlight ??= startCompanyService(this));
    if (!service) throw new Error(joinErrorCopy(["总助调度服务暂不可用。", "The assistant's dispatch service is unavailable."], NEXT.reloadPlugin, this.settings.settingsLanguage));
    return service;
  }
  companyApprovalCoordinator: CompanyApprovalCoordinator | null = null;
  /** This device's identity in `EchoInk/同步数据/`; null when local storage is unavailable. */
  syncDeviceId: string | null = null;
  /** Read-only view of the other devices' sync folders; null until the company service starts. */
  syncOverview: SyncOverviewService | null = null;
  /** Cross-device requests (answer a decision, stop) and their acks; null until the company service starts. */
  syncRequests: SyncRequestService | null = null;
  /** EchoInk cloud sync (Max/PRO); null until the company service starts or when the device id is unavailable. */
  cloudSync: CloudSyncController | null = null;
  life?: ReturnType<typeof desktopLifeService>;
  lifeDeviceMirror: LifeDeviceMirror | null = null;
  private personalMemoryCorrection: PersonalMemoryCorrectionService | null = null;
  private readonly productActivity = new ProductActivityGate();
  private developerMemoryChanging = false;
  readonly developerMode = new DeveloperModeAccess();
  private developerService: DeveloperModeService | null = null;
  private onboardingRequested = false;
  private paperGuide: PaperGuideController | null = null;
  private onboardingRibbonAnchor: HTMLElement | null = null;
  private onboardingWorkspaceCoachmark: EchoInkOnboardingCoachmarkHandle | null = null;
  private onboardingDesktopWaitCleanup: (() => void) | null = null;
  private appearance: EchoInkAppearance | null = null;
  private journalFormatService?: JournalFormatService;
  getJournalFormatService(): JournalFormatService {
    if (!this.journalFormatService) {
      this.journalFormatService = new JournalFormatService(this.app, {
        directory: path.relative(this.getVaultPath(), pluginDataDir(this.getVaultPath(), this.getPluginDataDirName())).replace(/\\/gu, "/"),
        settings: () => this.settings,
        model: () => { const active = getActiveApiProviderModel(this.settings); return active && apiProviderHasUsableCredential(active.provider, this.settings.openAICodexCredential) ? active.model.displayName || active.model.id : null; },
        generate: (system, user, signal) => this.generateDiaryOrganizerText(system, user, signal),
        changed: () => this.notifyHomeSurfacesChanged(),
        configured: () => { for (const tab of this.settingsNavigationTargets()) if (tab.containerEl.isConnected) tab.display(); }
      });
      this.register(() => this.journalFormatService?.dispose());
    }
    return this.journalFormatService;
  }
  async onload(): Promise<void> {
    this.echoInkMcpDisposed = false;
    runErrors.reset(() => ({ secrets: configuredReportSecrets(this.settings ?? {}), vaultPath: this.getVaultPath(), homePath: reportHome() }));
    this.registerEvent(this.app.workspace.on("quit", tasks => {
      this.applicationQuitObserved = true;
      tasks.add(async () => { await this.conversationRunService?.dispose("app_closed"); await this.life?.flush(); });
    }));
    const enabledAfterLayoutReady = this.app.workspace.layoutReady;
    const dataRoot = await preparePluginDataRoot(this.getVaultPath(), this.manifest, this.app.vault.configDir);
    this.register(() => dataRoot.dispose());
    const settingsLoad = await this.loadSettings();
    this.releaseUpdate.initialize(this.app, this.manifest.version, settingsLoad.emptyData);
    await loadNativeJournalSettings(this.app);
    registerKnowledgePrivateRoot(this.getVaultPath(), path.join(pluginDataDir(this.getVaultPath(), this.getPluginDataDirName()), "pi-agent-product-v1", "knowledge"));
    this.appearance = new EchoInkAppearance(this.app, () => this.settings.colorTheme, () => this.accountService);
    this.appearance.refresh();
    this.registerEvent(this.app.workspace.on("css-change", () => this.appearance?.refresh()));
    this.registerEvent(this.app.workspace.on("window-open", (_workspaceWindow, win) => {
      this.appearance?.applyToDocument(win.document);
    }));
    this.register(() => { this.appearance?.dispose(); this.appearance = null; });
    if (dataRoot.usingPreviousRoot) {
      new Notice(this.settings.settingsLanguage === "en"
        ? `EchoInk is keeping your existing conversations, memory and activity in their previous folder. You can keep using them without moving files.\nIn use: ${dataRoot.rootPath}${dataRoot.installRootHasData ? `\nThe installation folder also has data; it has been kept unchanged: ${dataRoot.installRootPath}` : ""}`
        : `EchoInk 正在沿用原来的数据目录，已有会话、记忆和足迹可以继续使用，无需立即搬动文件。\n正在使用：${dataRoot.rootPath}${dataRoot.installRootHasData ? `\n安装目录中也有数据，已原样保留：${dataRoot.installRootPath}` : ""}`, 15000);
    }
    this.onboardingRequested = shouldAutoStartEchoInkOnboarding(
      settingsLoad.emptyData,
      this.settings.setup,
      enabledAfterLayoutReady
    );
    if (this.onboardingRequested && prepareEchoInkOnboardingTutorial(
      this.settings.setup,
      { forceRestart: false }
    )) {
      await this.saveSettings(true);
    }
    this.homeActivity = new HomeActivityService(path.join(pluginDataDir(this.getVaultPath(), this.getPluginDataDirName()), "home-activity.json"));
    await this.homeActivity.initialize();
    try {
      const usage = new UsageStore(path.join(pluginDataDir(this.getVaultPath(), this.getPluginDataDirName()), "usage-statistics.json"));
      await usage.initialize();
      this.usageStore = usage;
    } catch (error) {
      console.error("EchoInk local usage statistics could not initialize", error);
    }
    // Started once the workspace is ready, so Catalog and runtime exist before queued company work resumes.
    if (Platform.isDesktopApp) {
      try { this.syncDeviceId = await resolveDesktopSyncDeviceId(this.app); }
      catch { console.warn("EchoInk Life device sync unavailable"); }
      let disposed = false;
      this.register(() => { disposed = true; this.companyProposalListeners.clear(); });
      this.app.workspace.onLayoutReady(async () => {
        if (disposed) return;
        const service = await (this.companyServiceFlight ??= startCompanyService(this));
        if (disposed) return;
        this.companyService = service; this.notifyHomeSurfacesChanged();
        if (!service) return;
        // The restored conversation can be visible before the company store has loaded.
        const notifyProposals = () => { for (const listener of this.companyProposalListeners) listener(); };
        let pending: number | null = null;
        this.register(service.subscribe(() => {
          notifyProposals();
          // Only debounce the project list. Proposal buttons need the current decision immediately.
          if (pending !== null) return;
          pending = window.setTimeout(() => { pending = null; this.getCodexView()?.refreshAgentTasks(); }, 300);
        }));
        this.register(() => { if (pending !== null) window.clearTimeout(pending); });
        notifyProposals();
      });
    }
    this.accountService = await createPluginAccountService(this);
    this.workbenchNotices = new WorkbenchNotices(this.accountService, this.manifest.version, { port: this.app, emptyData: settingsLoad.emptyData });
    this.register(() => this.workbenchNotices?.dispose());
    this.register(this.accountService.onSignInReturned(() => this.reportLogin.returned()));
    setEchoInkAccountCredentialProbe(() => !!this.accountService?.apiToken());
    this.startDecisionClient();
    setXiaoechoLanguageProbe(() => this.settings.settingsLanguage);
    const catalogSettings = () => this.settings;
    this.xiaoechoCatalogService = new XiaoechoCatalogService({
      get settings() { return catalogSettings(); },
      token: () => this.accountService?.apiToken() ?? null,
      persist: () => this.saveSettings(true, { flushConversationStore: false }),
      notifyModelRetired: () => { new Notice(this.settings.settingsLanguage === "en"
        ? "The original model is no longer available. Switched to auto."
        : "原模型已下架，已切换为 auto。"); }
    }, obsidianProviderFetch, xiaoechoProviderModelConfig);
    this.register(() => { this.xiaoechoCatalogService?.dispose(); this.xiaoechoCatalogService = null; });
    let catalogAccountToken = this.accountService.apiToken();
    this.register(this.accountService.subscribe(() => {
      const next = this.accountService?.apiToken() ?? null;
      if (next === catalogAccountToken) return;
      catalogAccountToken = next;
      if (next) void this.ensureXiaoechoAfterSignIn().then(() => this.refreshXiaoechoCatalog(true));
    }));
    void this.refreshXiaoechoCatalog(true);
    // Already signed in from an earlier session: list 小echo once the layout (and runtime) is ready.
    this.app.workspace.onLayoutReady(() => { void this.ensureXiaoechoAfterSignIn(); });
    this.register(this.accountService.subscribe(() => { for (const view of [...this.app.workspace.getLeavesOfType(EXPERT_HALL_VIEW_TYPE).map(leaf => leaf.view as unknown), ...embeddedWorkbenchViews()]) { if (view instanceof ExpertHallView) void view.refresh().catch(() => {}); } }));
    if (Platform.isDesktopApp) {
      this.register(() => this.disposeEchoInkMcp());
      void this.syncEchoInkMcp().catch(error => console.error("EchoInk MCP startup failed", error));
    }
    this.lifestyle = new LifestyleService(this);
    await this.lifestyle.initialize();
    this.app.workspace.onLayoutReady(() => {
      const activity = this.homeActivity;
      if (!activity) return;
      this.register(subscribeVaultFileChanges(this.app.vault, event => {
        this.life?.note(event.path);
        if (event.kind === "rename") activity.rename(event.oldPath, event.path, event.isFile);
        else if (event.kind === "delete") activity.delete(event.path, event.isFile);
        else if (event.isFile) {
          const record = () => activity.record(event.path, event.kind === "create" ? "created" : "modified");
          if (this.life) this.life.recordChange(event.path, record); else record();
        }
      }));
      this.registerEvent(this.app.workspace.on("file-open", (file) => activity.open(file?.path ?? null)));
      this.registerEvent(this.app.workspace.on("editor-change", (_editor, context) => {
        if (context.file && !pendingDiaryWrite(this.app, context.file.path)) activity.touch(context.file.path);
      }));
      activity.restoreOpen(this.app.workspace.getActiveFile()?.path ?? null);
    });
    await this.initializePiLocalData();
    this.initializeAutoArchive();
    // Cognitive main-chain (personality / dreaming / secondary facts): start the
    // scheduler as soon as local data is ready; failures never block the plugin.
    void this.getCognitiveSystem().catch((error) => {
      console.error("EchoInk cognitive system init failed", error);
    });
    this.pdfReading = new PdfReadingController(this);
    this.englishDiary = new EnglishDiaryController(this);
    this.englishDiary.register();
    this.register(this.accountService.subscribe(() => { this.applyAppearanceTheme(); this.notifyHomeSurfacesChanged(); }));
    this.applyAppearanceTheme();
    const controllers = registerEchoInkPluginFeatures(this);
    this.knowledgeBase = controllers.knowledgeBase;
    this.initializeKnowledgeActivityStatusBar();
    this.review = controllers.review;
    this.selectionAskController = controllers.selectionAsk;
    if (Platform.isDesktopApp) {
      try {
        const { InlineAgentController } = await import("./inline-agent/controller");
        this.inlineAgent = await InlineAgentController.create(this);
        this.inlineAgent.register();
      } catch (error) {
        console.error("EchoInk inline requests could not initialize", error);
        new Notice("正文块暂时不可用，请求记录已保留。");
      }
      try {
        const { NoteCommentController } = await import("./note-comments/controller");
        this.noteComments = await NoteCommentController.create(this, {
          generate: input => this.generateNoteCommentText(input),
          searchRelated: (query, excludePath) => this.searchNoteCommentRelated(query, excludePath)
        });
        this.noteComments.register();
      } catch (error) {
        console.error("EchoInk note comments could not initialize", error);
        new Notice("笔记评论暂时不可用，已有评论已保留。");
      }
    }
    registerEchoInkStartupTasks(this);
    // Global quick-chat window: registration is fail-safe by design; when the
    // desktop bridge is missing the sidebar experience stays untouched.
    this.quickChatWindow = new QuickChatWindowController(this);
    const quickChatRegistration = this.quickChatWindow.applySettings();
    if (this.settings.quickChat.enabled && !quickChatRegistration.ok) {
      console.warn("EchoInk quick chat hotkey not registered", quickChatRegistration.reason);
    }
    this.getTodoReminderService().start();
    if (Platform.isDesktopApp) {
      this.diaryOrganizer = new DiaryOrganizerService(this);
      await this.diaryOrganizer.initialize();
      const directory = path.relative(this.getVaultPath(), pluginDataDir(this.getVaultPath(), this.getPluginDataDirName())).replace(/\\/gu, "/");
      this.life = desktopLifeService(this, this.syncDeviceId ?? "local", directory, () => this.ensurePiLocalData());
      this.app.workspace.onLayoutReady(() => {
        void this.life?.start();
        // A restored workbench can mount before the desktop service is available.
        if (this.settings.workbenchLife.defaultMode === "life") this.notifyHomeSurfacesChanged();
      });
      this.registerDomEvent(window, "focus", () => this.life?.schedule());
      this.registerDomEvent(document, "visibilitychange", () => this.life?.visibility(document.visibilityState === "visible"));
    }
    registerStylesheetCheck(this, this.settings.settingsLanguage);
  }

  onunload(): void {
    releaseReactHostEvents();
    this.reportLogin.dispose();
    this.disposeEchoInkMcp();
    void this.life?.dispose(); this.life = undefined;
    this.diaryOrganizer?.dispose();
    this.diaryOrganizer = null;
    // Stop notifications synchronously, before the async service shutdown.
    this.todoReminderService?.dispose();
    this.todoReminderService = null;
    this.todoStore?.dispose();
    this.todoStore = null;
    void this.performUnload().finally(disposeUsageTokenWorker);
  }

  private async performUnload(): Promise<void> {
    await this.conversationRunService?.dispose(this.applicationQuitObserved ? "app_closed" : "plugin_disabled").catch(error => console.error("Conversation shutdown could not finalize", error));
    await this.knowledgeSystemService?.dispose(); this.knowledgeSystemService = null;
    this.accountService?.dispose();this.accountService=null;
    this.pdfReading?.api.cancel();
    this.pdfReading = null;
    this.englishDiary?.dispose();
    this.englishDiary = null;
    this.lifestyle?.dispose();
    await this.autoArchive?.dispose();
    this.autoArchive = null;
    this.quickChatWindow?.dispose();
    this.quickChatWindow = null;
    const activity = this.homeActivity;
    this.homeActivity = null;
    await activity?.dispose();
    this.developerMode.reset();
    this.clearEchoInkOnboardingWorkspaceCoachmark(false);
    this.onboardingRibbonAnchor = null;
    const cognitive = this.cognitiveSystem
      ?? await this.cognitiveSystemFlight?.catch(() => null)
      ?? null;
    await cognitive?.dispose();
    this.cognitiveSystem = null;
    this.cognitiveSystemFlight = null;
    await this.knowledgeBase?.unload();
    this.review?.unload();
    await this.cancelAllPiConversationActivations();
    await this.piRuntimeBundle?.runtime.shutdown();
    await this.usageStore?.flush().catch((error) => console.error("EchoInk usage statistics could not be saved", error));
    this.piActivatedConversationId = null;
    this.piRunConversations.clear();
    await this.persistPiNativeSettings();
    const localData = this.piLocalData
      ?? await this.piLocalDataFlight?.catch(() => null)
      ?? null;
    await localData?.dispose();
    this.piLocalData = null;
    this.piLocalDataFlight = null;
    await closeMcpBrokerConnectionPool();
  }

  async activateHomeAndSidebar(): Promise<void> { return this.getViewService().activateHomeAndSidebar(); }
  async openPaperGuideAfterOnboarding(manual = false): Promise<void> {
    if (!Platform.isDesktopApp) return;
    if (!this.paperGuide) {
      this.paperGuide = new PaperGuideController(this, () =>
        this.app.workspace.getActiveViewOfType(EchoInkWorkbenchView)?.contentEl
          ?? this.app.workspace.getActiveViewOfType(EchoInkHomeView)?.contentEl ?? null);
      this.register(() => { this.paperGuide?.dispose(); this.paperGuide = null; });
    }
    if (manual) await this.paperGuide.showManually();
    else await this.paperGuide.showAfterOnboarding();
  }
  async openEchoInkAccountSettings(target?: "login" | "benefits"): Promise<void> {
    await this.getViewService().openEchoInkSettings("account", target ? `account:${target}` : undefined);
  }
  applyAppearanceTheme(ownerDocument?: Document): void {
    if (ownerDocument) this.appearance?.applyToDocument(ownerDocument);
    this.appearance?.refresh();
  }
  async activateHomeView(options: { keepRightSidebar?: boolean } = {}): Promise<void> { return this.getViewService().activateHomeView(options); }
  refreshWorkbenchNavigation(): void { this.getViewService().refreshWorkbenchNavigation(); }
  async activateKnowledgeView(page: "overview" | "health" | "history" = "overview"): Promise<void> { return this.getViewService().activateKnowledgeView(page); }
  async activateMemoryView(request: MemoryPageRequest = {}): Promise<void> { return this.getViewService().activateMemoryView(request); }

  createMemoryPagePort(receipt: () => MemoryReceipt | undefined): MemoryPagePort { return createMemoryPagePort(this, () => this.ensurePiLocalData(), receipt); }

  private pdfNavigationFlight: Promise<string> | null = null;
  private pdfNavigationIndex: KnowledgeAgentIndex | null = null;
  async activatePdfReadingPage(): Promise<void> { return this.getViewService().activatePdfReadingPage(); }
  async activateNewsPage(): Promise<void> { return this.getViewService().activateNewsPage(); }
  pdfNavigationStartReason(options: PdfOptions): string {
    const host = this.pdfReading;
    if (!host || !this.settings.pdfReading.enabled) return "请先启用 PDF 精读。";
    if (!host.policy().canWrite) return joinErrorCopy(["PDF 精读未能开始，已有 PDF 和成果仍可查看。", "PDF reading could not start. Existing PDFs and results remain available."], CAUSE.proRequired, this.settings.settingsLanguage);
    if (host.api.isBusy()) return "已有一份 PDF 正在处理。";
    const owner = workbenchModuleOwner(this, "pdf-reading");
    if (!owner) return "PDF 精读尚未指定负责人。";
    const context = { settings: this.settings, agentId: owner.id, vaultRoot: this.getVaultPath(), resources: [], proAccess: this.accountService ?? unavailableCapabilityAccess };
    if (!checkAgentCapability(context, "pdf-reading", "resource").allowed) return `${owner.name}还不能处理 PDF。`;
    if ((options.reading || options.summary) && !checkAgentCapability(context, "knowledge", "resource").allowed) return `${owner.name}还不能整理知识库；请调整能力，或取消精读和摘要。`;
    if ((options.reading || options.summary) && knowledgeRoleStatus(this.getVaultPath(), "wiki") !== "ready") return "请先设置可用的知识成果位置，或取消精读和摘要。";
    return "";
  }
  async validatePdfNavigationStart(input: PdfNavigationStart): Promise<void> {
    const reason = this.pdfNavigationStartReason(input.options); if (reason) throw new Error(reason);
    if (input.attachment.type !== "file" || !/\.pdf$/iu.test(input.attachment.name) || !input.attachment.path) throw new Error("请选择一份 PDF。");
    if (!this.pdfReading!.originalDirectories().includes(input.originalDirectory)) throw new Error("请在 PDF 精读设置中重新选择原 PDF 保存位置。");
    if (input.options.wiki !== (input.options.reading || input.options.summary === true)) throw new Error("PDF 成果选项不一致，请重新选择。");
  }
  async startPdfNavigationTask(input: PdfNavigationStart): Promise<string> {
    if (this.pdfNavigationFlight) return this.pdfNavigationFlight;
    const frozen = structuredClone(input);
    const flight = (async () => {
      await this.validatePdfNavigationStart(frozen);
      await this.activateView();
      const view = this.getCodexView();
      if (!view || !await view.waitForTaskUiReady()) throw new Error("对话栏尚未就绪，请重试。");
      return view.startPdfNavigationTask(frozen);
    })();
    this.pdfNavigationFlight = flight;
    try { return await flight; } finally { if (this.pdfNavigationFlight === flight) this.pdfNavigationFlight = null; }
  }
  async verifyPdfTaskDelivery(request: Readonly<PdfTaskRequest> | string, noNewSourcePaths: readonly string[]): Promise<void> {
    const jobId = typeof request === "string" ? request : request.jobId;
    const data = await this.pdfReading?.navigationData(jobId);
    if (!data || data.errors.length) throw new Error(data?.errors[0] || "暂时无法读取 PDF 记录，已保存的成果不受影响。请稍后重试。");
    const entry = data.entries.find(entry => entry.job.id === jobId);
    if (!entry) throw new Error("暂时无法读取 PDF 任务记录，已保存的成果不受影响。请稍后重试。");
    assertPdfTaskDelivery(typeof request === "string" ? { jobId, sourceFingerprint: entry.job.sourceFingerprint ?? "", options: entry.job.options, requiresOriginal: !!entry.job.original } : request, entry, noNewSourcePaths);
  }
  async readPdfKnowledgeArtifacts(rawPath: string): Promise<PdfNavigationArtifact[]> {
    // Same local index and storage as Pi, with no Provider initialization or search disclosure.
    const local = await this.ensurePiLocalData();
    const index = this.piRuntimeBundle?.knowledgeAgentIndex ?? (this.pdfNavigationIndex ??= new KnowledgeAgentIndex({
      vaultPath: this.getVaultPath(), storageRootPath: path.join(local.piNativeStorageRootPath, "knowledge"),
      linkResolver: (linkpath, sourcePath) => this.app.metadataCache.getFirstLinkpathDest(linkpath, sourcePath)?.path
    }));
    index.invalidate();
    const result = await index.readReliableKnowledgeForRaw(rawPath);
    const artifacts: PdfNavigationArtifact[] = [];
    for (const entry of result?.entries ?? []) {
      artifacts.push({ kind: "wiki", path: entry.vaultRelativePath, label: entry.title || "知识成果" });
      for (const [kind, label] of [["reading", "精读"], ["summary", "摘要"]] as const) {
        const heading = pdfKnowledgeSection(entry.content, kind);
        if (heading) artifacts.push({ kind, path: `${entry.vaultRelativePath}#${heading}`, label });
      }
    }
    return artifacts;
  }

  async activateEnglishDiaryPage(page: "diary" | "expressions" = "diary", expressionId?: string): Promise<void> { return this.getViewService().activateEnglishDiaryPage(page, expressionId); }
  async validateEnglishDiaryTaskSource(sourcePath: string): Promise<void> {
    if (!this.settings.englishDiary.enabled || !this.englishDiary) throw new Error("英文日记已停用。");
    if (!normalizeEnglishDiarySourcePath(sourcePath)) throw new Error("英文日记原稿位置无效。");
    const native = readNativeJournalSettings(this.app, this.settings.journalDirectory, this.settings.knowledgeBase.folderBindings);
    const file = this.app.vault.getAbstractFileByPath(sourcePath);
    if (!native.available || !(file instanceof TFile) || !journalDateFromPath(sourcePath, native.folder, native.format, native.formatHistory)) throw new Error("原稿已移动或不在当前日记范围，请从英文日记页重新选择。");
  }
  async prepareEnglishDiaryNavigationToday(): Promise<{ path: string; hasContent: boolean; hasResult: boolean }> {
    const now = new Date();
    const data = new HomeWorkbenchDataService(this.app, () => this.settings.journalDirectory, this.homeActivity, undefined, () => this.settings.knowledgeBase.folderBindings);
    const native = await readNativeJournalContext(this.app, { now, legacyDirectory: this.settings.journalDirectory, bindings: this.settings.knowledgeBase.folderBindings });
    const file = data.existingJournalForDate(now), sourcePath = file?.path ?? data.journalPathForDate(now);
    const template = this.app.vault.getAbstractFileByPath(native.template);
    const baseline = (await workbenchStoreForApp(this.app)?.snapshot())?.journals[sourcePath];
    const hasContent = file ? hasEnglishDiarySourceContent(await this.app.vault.read(file), {
      template: template instanceof TFile ? await this.app.vault.read(template) : native.templateContent,
      now, title: file.basename, formats: native, baseline
    }) : false;
    const saved = await this.englishDiary?.api.repository.listSavedDiaries?.();
    return { path: sourcePath, hasContent, hasResult: saved?.entries.some(entry => entry.sourcePath === sourcePath && !entry.missingEnglish) ?? false };
  }
  async prefillEnglishDiaryTask(sourcePath: string): Promise<boolean> {
    await this.validateEnglishDiaryTaskSource(sourcePath);
    const owner = getModuleOwner(this.settings.agentRegistry, "english-diary");
    if (!owner) { this.openModuleOwnerPicker("english-diary", () => this.startModulePromptTask("english-diary", "请把今天的日记生成英文，沿用已确认的发送范围。", sourcePath)); return false; }
    return this.openAgentTaskList(owner.id,
      "请把今天的日记生成英文，沿用已确认的发送范围。", undefined, sourcePath);
  }
  createEnglishDiaryTaskGenerator() {
    return { generate: (input: { systemPrompt: string; userPrompt: string; signal: AbortSignal }) => this.generateEnglishDiaryTextInRun(input),
      providerLabel: () => this.englishDiaryProviderLabel(), skill: async () => { await this.requireAvailableEchoInkSkill("english-diary"); return (await this.readEchoInkBuiltinSkill("english-diary")).content; } };
  }

  async activateTodoView(): Promise<void> { return this.getViewService().activateTodoView(); }
  async activateProjectPage(projectId: string, deviceId?: string): Promise<void> { return this.getViewService().activateProjectPage(projectId, deviceId); }

  async activateJournalView(): Promise<void> { return this.getViewService().activateJournalView(); }
  getWorkbenchModuleOwner(moduleId: AgentModuleId): AgentDefinition | null { return workbenchModuleOwner(this, moduleId); }
  async prefillWorkbenchModule(moduleId: AgentModuleId, text: string): Promise<boolean> { return prefillWorkbenchModule(this, moduleId, text); }
  async startModulePromptTask(moduleId: AgentModuleId, prompt: string, englishDiarySourcePath?: string): Promise<string> {
    await this.activateView();
    const view = this.getCodexView();
    if (!view || !await view.waitForTaskUiReady()) throw new Error("对话栏尚未就绪，请重试。");
    return view.startModulePromptTask(moduleId, prompt, englishDiarySourcePath);
  }
  openModuleOwnerPicker(moduleId: AgentModuleId, run?: () => Promise<unknown>): void {
    new ModuleOwnerModal(this, moduleId, run).open();
  }
  async openModuleOwnerSettings(moduleId: AgentModuleId): Promise<void> {
    await this.getViewService().openEchoInkSettings("general", `agent:owner:${moduleId}`);
  }
  async openModuleAgentCreation(moduleId: AgentModuleId): Promise<void> {
    const leaf = this.app.workspace.getMostRecentLeaf();
    await this.getViewService().openEchoInkSettings("general", "agent:new");
    this.settingsTabInstance?.openModuleAgentCreation(moduleId, () => {
      (this.app as unknown as { setting?: { close?(): void } }).setting?.close?.();
      if (leaf) this.app.workspace.setActiveLeaf(leaf, { focus: true });
      this.notifyHomeSurfacesChanged();
    });
  }
  setSettingsTabInstance(tab: CodexSettingTab): void { this.settingsTabInstance = tab; }
  refreshFolderSettingsSurfaces(from?: string, to?: string): void {
    for (const tab of this.settingsNavigationTargets()) tab.refreshFolderPaths(from, to);
  }
  private settingsNavigationTargets(): CodexSettingTab[] {
    const targets = this.settingsTabInstance ? [this.settingsTabInstance] : [];
    // Native settings search may display a host-owned copy of the registered
    // tab. Route the visible copy too; otherwise external shortcuts update only
    // the detached registration while leaving the open page where it was.
    const active = (this.app as unknown as { setting?: { activeTab?: CodexSettingTab & { id?: string } } }).setting?.activeTab;
    if (Platform.isDesktopApp && active?.id === this.manifest.id && typeof active.openDesktopRoute === "function" && !targets.includes(active)) targets.push(active);
    return targets;
  }
  prepareDesktopSettingsRoute(route: import("./settings/desktop-settings-route").DesktopSettingsRoute): void {
    if (Platform.isDesktopApp) for (const tab of this.settingsNavigationTargets()) tab.openDesktopRoute(route);
  }
  async openLifestyleSettings(kind: LifestyleKind): Promise<void> {
    this.settings.settingsTab = "resources";
    this.settings.resourceManagementTab = "plugins";
    this.prepareDesktopSettingsRoute({ tab: "modules" });
    for (const tab of this.settingsNavigationTargets()) tab.openLifestyleDetail(kind);
    await this.saveSettings(true);
    const setting = (this.app as { setting?: { open?: () => void; openTabById?: (id: string) => void } }).setting;
    if (!setting?.open || !setting.openTabById) { new Notice("无法打开 EchoInk 设置页"); return; }
    setting.open();
    setting.openTabById(this.manifest.id);
  }
  /** Push settings-driven home changes (module visibility, todos) to open home views. */
  notifyHomeSurfacesChanged(): void {
    for (const leaf of [...this.app.workspace.getLeavesOfType(VIEW_TYPE_ECHOINK_HOME), ...this.app.workspace.getLeavesOfType("echoink-legacy-home")]) {
      if (leaf.view instanceof EchoInkHomeView) leaf.view.refreshHomeSurfaces();
      else if (leaf.view instanceof EchoInkWorkbenchView) leaf.view.refreshIfSettingsChanged();
    }
  }
  getTodoStore(options: { initialize?: boolean } = {}): EchoInkTodoStore {
    if (!this.todoStore) this.todoStore = new EchoInkTodoStore(this);
    if (options.initialize !== false) {
      void this.todoStore.initialize().catch((error) => {
        console.error("EchoInk todo store initialization failed", error);
      });
    }
    return this.todoStore;
  }
  getTodoReminderService(): TodoReminderService {
    if (!this.todoReminderService) this.todoReminderService = new TodoReminderService(this);
    return this.todoReminderService;
  }
  async activateView(options: { focusInput?: boolean } = {}): Promise<void> { return this.getViewService().activateView(options); }
  getQuickChatWindowController(): QuickChatWindowController | null { return this.quickChatWindow; }
  async toggleQuickChatWindow(): Promise<void> {
    const controller = this.quickChatWindow;
    if (!controller) {
      await this.activateView();
      return;
    }
    await controller.toggle();
  }
  async returnQuickChatToSidebar(): Promise<void> {
    const controller = this.quickChatWindow;
    if (!controller) {
      await this.activateView();
      return;
    }
    await controller.returnToSidebar();
  }
  applyQuickChatSettings(): QuickChatRegistrationResult {
    return this.quickChatWindow?.applySettings() ?? { ok: false, reason: "unavailable" };
  }
  async openPendingEchoInkOnboarding(): Promise<void> {
    if (!this.onboardingRequested) return;
    const step = this.settings.setup.tutorialStep;
    if (step === "sidebar" || step === "settings" || step === "colleague") {
      await this.showEchoInkOnboardingWorkspaceCoachmark(step);
      return;
    }
    await this.getViewService().openEchoInkSettings(
      echoInkOnboardingTab(step), step === "personality" ? "general:personality-template"
        : step === "knowledge" ? "knowledge:onboarding" : "providers:add"
    );
    this.clearEchoInkOnboardingWorkspaceCoachmark(false);
  }
  setEchoInkOnboardingRibbonAnchor(anchor: HTMLElement): void { this.onboardingRibbonAnchor = anchor; }
  async handleEchoInkOnboardingTargetActivated(_expectedStep: "sidebar" | "settings"): Promise<boolean> {
    // Ordinary ribbon/gear actions only navigate. Tutorial controls own progress.
    return false;
  }
  isEchoInkOnboardingRequested(): boolean { return this.onboardingRequested; }
  isWorkbenchStarBlocked(): boolean {
    return this.onboardingRequested || this.piRunConversations.size > 0 || this.piSubmittingConversations.size > 0
      || [...this.getConversationRunService().runs.values()].some(run => run.running || !!run.flight);
  }
  shouldAutoOpenEchoInkOnboarding(): boolean { return this.onboardingRequested; }
  async dismissEchoInkOnboarding(): Promise<void> {
    const previousRequested = this.onboardingRequested;
    const previousSetup = { ...this.settings.setup };
    this.onboardingRequested = false;
    dismissEchoInkOnboardingTutorial(this.settings.setup);
    try {
      await this.saveSettings(true);
    } catch (error) {
      this.onboardingRequested = previousRequested;
      Object.assign(this.settings.setup, previousSetup);
      throw error;
    }
    this.clearEchoInkOnboardingWorkspaceCoachmark(true);
  }
  getEchoInkOnboardingStep(): EchoInkOnboardingStep {
    return this.settings.setup.tutorialStep;
  }
  async advanceEchoInkOnboarding(
    expectedStep: EchoInkOnboardingStep
  ): Promise<EchoInkOnboardingStep | null> {
    if (!this.onboardingRequested) return null;
    if (expectedStep === "colleague" && !this.settings.agentRegistry.agents.some(agent => agent.id === this.settings.setup.onboardingAgentId))
      throw new Error(this.settings.settingsLanguage === "en" ? "Create your colleague first." : "请先创建这位同事。");
    const previousRequested = this.onboardingRequested;
    const previousSetup = { ...this.settings.setup };
    const result = advanceEchoInkOnboardingTutorial(
      this.settings.setup,
      expectedStep,
      Date.now()
    );
    if (result.completed) this.onboardingRequested = false;
    if (result.changed) {
      try {
        await this.saveSettings(true);
      } catch (error) {
        this.onboardingRequested = previousRequested;
        Object.assign(this.settings.setup, previousSetup);
        throw error;
      }
    }
    return result.nextStep;
  }
  async selectEchoInkOnboardingStep(
    expectedStep: EchoInkOnboardingStep,
    nextStep: EchoInkOnboardingStep
  ): Promise<boolean> {
    if (!this.onboardingRequested) return false;
    const previousSetup = { ...this.settings.setup };
    if (!selectEchoInkOnboardingStep(this.settings.setup, expectedStep, nextStep)) return false;
    try {
      await this.saveSettings(true);
    } catch (error) {
      Object.assign(this.settings.setup, previousSetup);
      throw error;
    }
    return true;
  }
  async restartEchoInkOnboarding(): Promise<void> {
    const previousRequested = this.onboardingRequested;
    const previousSetup = { ...this.settings.setup };
    prepareEchoInkOnboardingTutorial(this.settings.setup, { forceRestart: true });
    this.onboardingRequested = true;
    try {
      await this.saveSettings(true);
    } catch (error) {
      this.onboardingRequested = previousRequested;
      Object.assign(this.settings.setup, previousSetup);
      throw error;
    }
  }
  private async showEchoInkOnboardingWorkspaceCoachmark(step: "sidebar" | "settings" | "colleague"): Promise<void> {
    await this.activateHomeAndSidebar();
    const view = this.getCodexView();
    if (!view || !await view.waitForTaskUiReady()) throw new Error("Agent page is not ready");
    if (step === "colleague" && this.settings.agentRegistry.agents.some(agent => agent.id === this.settings.setup.onboardingAgentId)) {
      await this.advanceEchoInkOnboarding("colleague");
      this.showEchoInkOnboardingCompletion();
      return;
    }
    const anchor = step === "colleague" ? view.openOnboardingAgentEditor() : view.onboardingAgentAnchor;
    if (!anchor?.isConnected) throw new Error("Agent page is not ready");
    this.clearEchoInkOnboardingWorkspaceCoachmark(false);
    const copy = onboardingCoachmarkCopy(step, this.settings.settingsLanguage !== "en");
    let navigating = false;
    const leave = (action: () => Promise<void>): Promise<void> | undefined => {
      let pending: Promise<void> | undefined;
      const run = () => {
        if (navigating) return;
        navigating = true;
        const card = this.onboardingWorkspaceCoachmark?.element;
        card?.setAttribute("aria-busy", "true"); card?.querySelectorAll("button").forEach(button => { button.disabled = true; });
        pending = this.runEchoInkOnboardingNavigation(action).catch(error => { console.warn("EchoInk onboarding navigation failed", error); new Notice(this.settings.settingsLanguage === "en" ? "The page could not be opened. Try again." : "页面未能打开。请重试。"); })
          .finally(() => { navigating = false; card?.setAttribute("aria-busy", "false"); card?.querySelectorAll("button").forEach(button => { button.disabled = false; }); });
      };
      if (step === "colleague") view.requestOnboardingEditorLeave(run); else run();
      return pending;
    };
    this.onboardingWorkspaceCoachmark = mountEchoInkOnboardingCoachmark({
      app: this.app, anchor, stepClass: step, stepLabel: copy.step, title: copy.title,
      description: copy.description, actionLabel: copy.action,
      tip: copy.tip || undefined, icon: copy.icon, tone: copy.tone, steps: copy.steps,
      progressLabel: copy.progressLabel, previousLabel: copy.previousLabel, dismissLabel: copy.dismissLabel,
      restoreFocusEl: anchor,
      onDismiss: () => { void leave(() => this.dismissEchoInkOnboarding()); return false; },
      onPrevious: () => leave(async () => {
        if (step === "sidebar" || step === "settings") { await this.dismissEchoInkOnboarding(); return; }
        if (await this.selectEchoInkOnboardingStep(step, "personality")) await this.openPendingEchoInkOnboarding();
      }),
      onStep: next => leave(async () => { if (await this.selectEchoInkOnboardingStep(step, next)) await this.openPendingEchoInkOnboarding(); }),
      onAction: step === "colleague" ? () => view.submitOnboardingAgentEditor() : () => this.runEchoInkOnboardingNavigation(async () => { await this.advanceEchoInkOnboarding(step); await this.openPendingEchoInkOnboarding(); }),
      onActionError: error => { console.warn("EchoInk onboarding action failed", error); new Notice(this.settings.settingsLanguage === "en" ? "Tutorial progress could not be saved. Try again." : "引导进度保存失败，请重试。"); }
    });
  }
  async runEchoInkOnboardingNavigation(action: () => Promise<void>): Promise<void> {
    const previousSetup = { ...this.settings.setup }, previousRequested = this.onboardingRequested;
    try { await action(); }
    catch (error) {
      const changed = JSON.stringify(previousSetup) !== JSON.stringify(this.settings.setup);
      this.settings.setup = previousSetup; this.onboardingRequested = previousRequested;
      if (changed) {
        try { await this.saveSettings(true); }
        catch (saveError) { console.warn("EchoInk onboarding navigation rollback failed", saveError); }
      }
      throw error;
    }
  }
  hideEchoInkOnboardingWorkspaceCard(): void { this.clearEchoInkOnboardingWorkspaceCoachmark(false); }
  showEchoInkOnboardingCompletion(): void {
    this.clearEchoInkOnboardingWorkspaceCoachmark(false);
    const anchor = this.getCodexView()?.onboardingAgentAnchor ?? this.app.workspace.containerEl;
    const back = async () => { await this.activateHomeAndSidebar(); this.clearEchoInkOnboardingWorkspaceCoachmark(false); await this.openPaperGuideAfterOnboarding(); };
    this.onboardingWorkspaceCoachmark = mountEchoInkOnboardingCoachmark({
      app: this.app, anchor, stepClass: "complete", stepLabel: "", complete: true,
      ...onboardingCompletionCopy(this.settings.settingsLanguage !== "en"), restoreFocusEl: anchor,
      onPrevious: async () => { await this.restartEchoInkOnboarding(); await this.openPendingEchoInkOnboarding(); },
      onAction: back, onDismiss: back,
      onActionError: error => { console.warn("EchoInk onboarding completion failed", error); new Notice(this.settings.settingsLanguage === "en" ? "The action did not finish. Try again." : "操作未完成，请重试。"); }
    });
  }
  private findEchoInkOnboardingSettingsAnchor(): HTMLElement | null {
    return this.app.workspace.containerEl.ownerDocument.querySelector<HTMLElement>(
      '[data-echoink-onboarding-anchor="settings"]'
    );
  }
  private isEchoInkOnboardingDesktopReady(): boolean {
    const ownerDocument = this.app.workspace.containerEl.ownerDocument;
    const settingsModal = ownerDocument.querySelector<HTMLElement>(".modal.mod-settings");
    if (!settingsModal) return true;
    const computed = ownerDocument.defaultView?.getComputedStyle(settingsModal);
    return computed?.display === "none" || computed?.visibility === "hidden";
  }
  private waitForEchoInkOnboardingDesktop(): void {
    const ownerDocument = this.app.workspace.containerEl.ownerDocument;
    const MutationObserverCtor = ownerDocument.defaultView?.MutationObserver
      ?? MutationObserver;
    const observer = new MutationObserverCtor(() => {
      if (
        !this.onboardingRequested
        || this.settings.setup.tutorialStep !== "sidebar"
        || !this.isEchoInkOnboardingDesktopReady()
      ) return;
      observer.disconnect();
      this.onboardingDesktopWaitCleanup = null;
      void this.showEchoInkOnboardingWorkspaceCoachmark("sidebar");
    });
    observer.observe(ownerDocument.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "aria-hidden"]
    });
    this.onboardingDesktopWaitCleanup = () => observer.disconnect();
  }
  private clearEchoInkOnboardingWorkspaceCoachmark(restoreFocus: boolean): void {
    this.onboardingDesktopWaitCleanup?.();
    this.onboardingDesktopWaitCleanup = null;
    this.onboardingWorkspaceCoachmark?.destroy(restoreFocus);
    this.onboardingWorkspaceCoachmark = null;
  }
  applyComposerDefaultsToView(): void {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_CODEX)) {
      if (leaf.view instanceof CodexView) {
        leaf.view.applySavedComposerDefaults();
      }
    }
  }
  getCodexView(): CodexView | null { return this.getViewService().getCodexView(); }
  refreshKnowledgeBaseSurfaces(): void { this.getViewService().refreshKnowledgeBaseSurfaces(); }
  async refreshLanguageSurfaces(): Promise<void> { await this.getViewService().refreshLanguageSurfaces(); }
  async openWorkbenchSetup(target: "agent" | "knowledge" | "appearance" | "models" | "weather"): Promise<void> {
    await this.getViewService().openEchoInkSettings(target === "knowledge" ? "knowledgeBase" : target === "models" ? "providers" : "general",
      target === "agent" ? "general:personality-template" : target === "knowledge" ? "knowledge:onboarding" : target === "models" ? "models:default" : target === "weather" ? "general:weather" : "general:appearance");
  }
  async openArchivedConversations(): Promise<void> { await this.getViewService().openEchoInkSettings("review", "review:archives", false); }
  async openEchoInkGeneralSettings(): Promise<void> { await this.getViewService().openEchoInkSettings("general"); }
  async openWorkbenchModuleSettings(id: import("./agents/types").AgentModuleId): Promise<void> {
    if (id === "journal") return this.getViewService().openEchoInkSettings("general", "module:journal");
    if (id === "knowledge-base") return this.getViewService().openEchoInkSettings("knowledgeBase");
    if (id === "todos") return this.getViewService().openEchoInkSettings("todos");
    this.settings.resourceManagementTab = "plugins";
    await this.getViewService().openEchoInkSettings("resources", `${id === "pdf-reading" ? "pdf-reading" : id}:settings`);
  }
  async openEchoInkConversationContentSettings(): Promise<void> {
    await this.openEchoInkOutputLocationSettings("answer");
  }
  async openEchoInkOutputLocationSettings(kind: "answer" | "generation"): Promise<void> {
    await this.getViewService().openEchoInkSettings("knowledgeBase", `knowledge:collections:${kind}`);
  }
  async openEchoInkKnowledgeSettings(): Promise<void> {
    await this.getViewService().openEchoInkSettings("knowledgeBase");
  }
  async openEchoInkKnowledgeInitializationSettings(): Promise<void> {
    await this.getViewService().openEchoInkSettings("knowledgeBase", "knowledge:onboarding");
  }
  async openWorkspaceResourceSettings(tab: ResourceManagementTab = "plugins"): Promise<void> { return this.getViewService().openWorkspaceResourceSettings(tab); }
  async openReviewHtmlPreview(relativePath: string): Promise<void> { return this.getViewService().openReviewHtmlPreview(relativePath); }
  async listEchoInkMcpTools(resourceId: string, timeoutMs = 30000, signal?: AbortSignal): Promise<unknown[]> {
    return await this.getMcpBrokerService().listTools(resourceId, timeoutMs, signal);
  }
  async callEchoInkMcpTool(input: CallEchoInkMcpToolInput): Promise<unknown> {
    return await this.getMcpBrokerService().callTool(input);
  }
  async callEchoInkMcpToolFromResourceSnapshot(
    input: CallEchoInkMcpToolInput,
    snapshot: Readonly<CodexForObsidianSettings["resources"]>
  ): Promise<unknown> {
    return await this.getMcpBrokerService().callToolFromResourceSnapshot(input, snapshot);
  }
  async saveEchoInkMcpServer(draft: Readonly<EchoInkMcpServerDraft>): Promise<EchoInkResource> {
    return await this.getMcpSettingsService().saveServer(draft);
  }
  async deleteEchoInkMcpServer(resourceId: string): Promise<void> {
    await this.getMcpSettingsService().deleteServer(resourceId);
  }
  async refreshEchoInkMcpServer(resourceId: string, timeoutMs = 30_000, signal?: AbortSignal) {
    return await this.getMcpSettingsService().refreshServer(resourceId, timeoutMs, signal);
  }
  async setEchoInkMcpServerTrusted(resourceId: string, trusted: boolean): Promise<void> {
    await this.getMcpSettingsService().setServerTrusted(resourceId, trusted);
  }
  async setEchoInkMcpServerEnabled(resourceId: string, enabled: boolean): Promise<void> {
    await this.getMcpSettingsService().setServerEnabled(resourceId, enabled);
  }
  async setEchoInkMcpToolPolicy(resourceId: string, toolName: string, patch: { enabled?: boolean; trusted?: boolean }): Promise<void> {
    await this.getMcpSettingsService().setToolPolicy(resourceId, toolName, patch);
  }
  async setEchoInkSkillResourceEnabled(resourceId: string, enabled: boolean): Promise<void> {
    await this.withEchoInkResourceMutation(async () => {
      const previous = structuredClone(this.settings.resources);
      const resource = this.settings.resources.catalog.find((candidate) =>
        candidate.id === resourceId && candidate.kind === "skill"
      );
      if (!resource) throw new Error("skill_resource_not_found");
      if (resource.enabled === enabled) return;
      resource.enabled = enabled;
      await this.getSettingsStore().saveResourceMutation(previous);
    });
  }
  async listPiProviderModels(
    draft: PiProviderConfigurationDraft
  ): Promise<PiProviderModelListResult> {
    return await this.getPiProviderConfigurationService().listModels(draft);
  }
  async testPiProviderConnection(
    draft: PiProviderConfigurationDraft
  ): Promise<PiProviderConnectionTestResult> {
    return await this.getPiProviderConfigurationService()
      .testConnection(draft);
  }
  async getOpenAICodexAuthStatus(): Promise<OpenAICodexAuthStatus> {
    return await this.getOpenAICodexOAuthService().status();
  }
  async loginOpenAICodex(
    interaction: AuthInteraction
  ): Promise<OpenAICodexAuthStatus> {
    return await this.getOpenAICodexOAuthService().login(interaction);
  }
  async logoutOpenAICodex(): Promise<void> {
    const active = getActiveApiProvider(this.settings);
    const activeCodexOAuth = active?.authMode === "oauth"
      && normalizeApiProviderId(
        active.providerId,
        active.baseUrl,
        active.name
      ) === "openai-codex";
    await logoutOpenAICodexAfterRuntimeSuspension({
      active: activeCodexOAuth,
      suspendRuntime: async () => await this.suspendPiProductionRuntime(),
      logout: async () =>
        await this.getOpenAICodexOAuthService().logout()
    });
  }
  async resolveOpenAICodexAccessToken(): Promise<string> {
    return await this.getOpenAICodexOAuthService().resolveAccessToken();
  }
  async translateEditorSelectionToEnglish(selectedText: string): Promise<string> {
    return await this.withProductActivity(
      async () => await this.getEditorTranslationService().translate(selectedText)
    );
  }
  async cancelHarnessRun(runId: string): Promise<void> {
    const conversationId = this.piRunConversations.get(runId);
    if (conversationId && this.piRuntimeBundle) {
      await this.piRuntimeBundle.runtime.abort(conversationId);
    }
  }
  async prepareEchoInkKnowledgeMaintenanceScope(input: Readonly<{
    request: string;
    attachmentPaths: readonly string[];
  }>): Promise<Readonly<PiKnowledgeMaintenanceScope>> {
    const request = input.request.trim();
    if (input.attachmentPaths.length > 1) {
      throw new Error("/maintain 一次只能处理一篇资料笔记。请只保留一篇后重试。");
    }
    if (input.attachmentPaths.length && request) {
      throw new Error("/maintain 不能同时使用附件和笔记名称。请只保留其中一种后重试。");
    }
    const bundle = await this.ensurePiProductionRuntime();
    if (input.attachmentPaths.length === 1) {
      const vaultRoot = await fsp.realpath(this.getVaultPath());
      const candidate = await fsp.realpath(input.attachmentPaths[0] ?? "")
        .catch(() => "");
      const relative = candidate
        ? path.relative(vaultRoot, candidate).split(path.sep).join("/")
        : "";
      if (
        !candidate
        || !relative
        || relative.startsWith("../")
        || path.isAbsolute(relative)
        || knowledgePathRole(vaultRoot, relative) !== "raw"
        || !isRawMarkdownPath(relative)
      ) {
        throw new Error("/maintain 的附件必须是已绑定资料来源中的 Markdown 笔记。请重新选择后重试。");
      }
      await bundle.knowledgeAgentIndex.read({ vaultRelativePath: relative });
      return Object.freeze({
        mode: "exact" as const,
        sourcePaths: Object.freeze<[string]>([relative])
      });
    }
    return await bundle.resolveMaintenanceScope(request);
  }
  async submitPiChat(
    request: PiChatSubmitRequest
  ): Promise<PiChatRunHandle> {
    assertPiSubmissionActive(request.signal);
    const conversationId = request.conversationId;
    if (
      this.piSubmittingConversations.has(conversationId)
      || [...this.piRunConversations.values()].includes(conversationId)
    ) {
      throw new Error(pickErrorCopy(CAUSE.busyAnswering, this.settings.settingsLanguage));
    }
    this.piSubmittingConversations.add(conversationId);
    try {
      return await this.productActivity.run(async () => {
        assertPiSubmissionActive(request.signal);
        const entry = await this.readPiConversationCatalogEntry(conversationId);
        if (entry && this.conversationRunService?.isAgentBlocked(entry.agentId ?? GENERAL_ASSISTANT_ID)) throw new Error("agent_removal_in_progress");
        await waitForPiSubmission(this.waitForPiConversationActivation(conversationId), request.signal);
        const bundle = await waitForPiSubmission(this.ensurePiProductionRuntime(), request.signal);
        assertPiSubmissionActive(request.signal);
        const handle = await bundle.runtime.submit(request);
        void handle.result.then(async (result) => {
          if (result.terminalState === "completed") {
            try {
              await this.usageStore?.recordCompletedTurn(result.productRunId, result.settledAt ?? result.updatedAt);
            } catch (error) {
              console.error("EchoInk conversation usage could not be recorded", error);
            }
          }
        }, (error) => console.error("EchoInk conversation run could not settle", error));
        this.piRunConversations.set(
          handle.productRunId,
          handle.conversationId
        );
        return handle;
      }, { concurrent: true });
    } finally {
      this.piSubmittingConversations.delete(conversationId);
    }
  }

  subscribePiRun(
    productRunId: string,
    listener: PiChatRuntimeEventListener
  ): PiChatEventSubscription {
    if (!this.piRuntimeBundle) {
      throw new Error(pickErrorCopy(CAUSE.pluginStarting, this.settings.settingsLanguage));
    }
    return this.piRuntimeBundle.runtime.subscribeProductRun(
      productRunId,
      listener
    );
  }
  piAgentApprovalBinding(
    identity: Readonly<PiAgentApprovalIdentity>
  ): PiAgentApprovalDecisionBinding | null {
    return this.piRuntimeBundle?.approvalBroker.bindingFor(identity) ?? null;
  }
  piTurnInteractionBinding(
    identity: Readonly<PiTurnInteractionIdentity>
  ): PiTurnInteractionDecisionBinding | null {
    return this.piRuntimeBundle?.interactionBroker.bindingFor(identity) ?? null;
  }
  subscribePiAgentApproval(
    identity: Readonly<PiAgentApprovalRunIdentity>,
    listener: () => void
  ): PiAgentApprovalSubscription {
    return this.piRuntimeBundle?.approvalBroker.subscribeRun(identity, listener)
      ?? Object.freeze({ unsubscribe: () => undefined });
  }
  isPiProductionRun(runId: string): boolean {
    return this.piRunConversations.has(runId);
  }
  releasePiProductionRun(runId: string): void {
    this.piRunConversations.delete(runId);
    this.piRuntimeBundle?.runtime.releaseProductRun(runId);
  }
  async readPiConversationProjection(
    conversationId: string
  ): Promise<PiConversationProjection> {
    if (this.piRuntimeBundle) {
      return await this.piRuntimeBundle.runtime.readProjection(conversationId);
    }
    const localData = await this.ensurePiLocalData();
    const cwd = this.settings.sessions.find(
      (session) => session.id === conversationId
    )?.cwd;
    return await localData.readConversationProjection(conversationId, cwd);
  }
  async readPiConversationSupportState(
    conversationId: string
  ): Promise<PiConversationSupportState> {
    return await (await this.ensurePiLocalData())
      .readConversationSupportState(conversationId);
  }
  async recordPiAnswerSave(conversationId: string, messageId: string, path: string): Promise<void> {
    const recording = this.piConversationActivationLane.then(async () => {
      if (this.piRuntimeBundle) {
        await this.piRuntimeBundle.runtime.recordAnswerSave(conversationId, messageId, path);
        return;
      }
      const localData = await this.ensurePiLocalData();
      await recordDurablePiAnswerSave({
        catalog: localData.catalog, sessionApi: localData.sessionApi, conversationId, messageId, path,
        resolveConversationCwd: () => this.settings.sessions.find(session => session.id === conversationId)?.cwd
          || localData.vaultRootPath
      });
    });
    this.piConversationActivationLane = recording.catch(() => undefined);
    await recording;
    const local = await this.ensurePiLocalData(), entry = await local.catalog.get(conversationId);
    if (entry) await local.catalog.upsert({ ...entry, updatedAt: Math.max(Date.now(), entry.updatedAt) });
    this.conversationRunService?.refreshTask(conversationId); this.notifyHomeSurfacesChanged();
  }
  async discardPiConversationDraft(
    conversationId: string,
    draftId: string
  ): Promise<boolean> {
    return await (await this.ensurePiLocalData())
      .discardDraft(conversationId, draftId);
  }
  async recoverPiConversationFromVerifiedPrefix(
    input: RecoverPiNativeConversationInput
  ): Promise<Readonly<PiNativeConversationRecoveryResult>> {
    const bundle = await this.ensurePiProductionRuntime();
    return await bundle.runtime.recoverConversationFromVerifiedPrefix(input);
  }
  async readPiExperienceSourceRef(
    productRunId: string
  ): Promise<Readonly<ExperienceSourceRef> | null> {
    const bundle = await this.ensurePiProductionRuntime();
    return await bundle.runtime.readExperienceSourceRef(productRunId);
  }
  async listPiConversations(
    statuses?: readonly PiConversationCatalogStatus[]
  ): Promise<Readonly<PiConversationCatalogEntry>[]> {
    const localData = await this.ensurePiLocalData();
    let entries: Readonly<PiConversationCatalogEntry>[];
    try {
      entries = await this.readAndSyncPiConversationTaskMetadata(localData);
    } catch (error) {
      console.warn("EchoInk task metadata could not sync; loading the existing conversation list.", error);
      entries = await localData.listConversations(statuses);
    }
    return entries.filter(entry => (!statuses || statuses.includes(entry.status)) && !entry.conversationId.startsWith("knowledge-linking-"));
  }
  async openRunReport(conversationId = this.getViewService().getCodexView()?.openReportConversationId()): Promise<void> {
    const snapshot = await this.captureRunReport(conversationId);
    new RunReportModal(this.app, snapshot, this.getVaultPath(), this.accountService, this.settings.settingsLanguage === "en", this.reportLogin,
      () => this.getViewService().openEchoInkSettings("account", "account:login", false)).open();
  }
  async captureRunReport(conversationId?: string) {
    const environment = { pluginVersion: this.manifest.version, obsidianVersion: reportObsidianVersion,
      platform: process.platform === "darwin" ? "macos" : process.platform === "win32" ? "windows" : "linux", surface: "desktop" as const,
      language: this.settings.settingsLanguage === "en" ? "en" as const : "zh" as const, membership: this.accountService?.read().membership.planId || "free" };
    const redaction = { secrets: configuredReportSecrets(this.settings), vaultPath: this.getVaultPath(), homePath: reportHome() };
    if (!conversationId) return freezeReport(reportWithoutConversation(environment, runErrors.snapshot()), redaction);
    const root = pluginDataDir(this.getVaultPath(), this.getPluginDataDirName());
    const identity = this.piLocalData?.vaultIdentity ?? await readReportVaultIdentity(root);
    if (!identity) throw new Error("会话存储标识缺失，无法采集运行记录。");
    const storageRootPath = path.join(root, "pi-agent-product-v1");
    const catalog = this.piLocalData?.catalog ?? new ReportCatalog({ storageRootPath, vaultId: identity.vaultId });
    const productRuns = this.piLocalData?.productRuns ?? new ReportRuns({ storageRootPath, vaultId: identity.vaultId, catalog });
    const report = await collectDesktopRunReport({ catalog, productRuns, conversationId, recentErrors: runErrors.snapshot(),
      readMaintenanceRecords: () => readPrivateMaintenanceRecords(path.join(storageRootPath, "knowledge"), { vaultId: identity.vaultId }),
      environment });
    const diagnostic = await this.knowledgeSystemService?.diagnostic(conversationId);
    if (diagnostic) {
      report.diagnostics.push(diagnostic);
      if (diagnostic.error) report.missing = report.missing.filter(part => part !== "error_text_not_persisted");
    }
    return freezeReport(report, redaction);
  }
  async readPiConversationCatalogEntry(conversationId: string): Promise<Readonly<PiConversationCatalogEntry> | null> {
    return await (await this.ensurePiLocalData()).catalog.get(conversationId);
  }
  async readWorkbenchTaskReceipts(taskId: string): Promise<readonly Readonly<import("./harness/pi-native/domain-receipt-store").DomainReceipt>[]> {
    return (await this.ensurePiLocalData()).receipts.listReceipts({ conversationId: taskId, statuses: ["completed"] });
  }
  getConversationRunService(): ConversationRunService {
    if (!this.conversationRunService) {
      this.conversationRunService = new ConversationRunService(this);
      // Owned by the same service: dispose() clears this subscription on plugin unload.
      this.conversationRunService.subscribe({ refresh() {}, isTaskVisible: () => false,
        clearAcceptedDraft: item => this.consumeAcceptedTaskComposerDraft(item) });
    }
    return this.conversationRunService;
  }
  resumeTask(taskId: string, optionalMessage?: string, frozenItem?: QueuedTurnItem): Promise<import("./ui/codex-view/runner-context").QueuedTurnOutcome> {
    this.knowledgeBase?.linking.allowOrigin(taskId);
    if (this.knowledgeBase?.upgrade?.ownsTask(taskId)) return this.knowledgeBase.resumeUpgrade().then(snapshot => snapshot.status === "running" ? "running" : snapshot.status === "completed" ? "completed" : "failed");
    return this.getConversationRunService().resumeTask(taskId, optionalMessage, frozenItem);
  }
  isTaskResuming(taskId: string): boolean { return this.knowledgeBase?.upgrade?.ownsTask(taskId) ? this.knowledgeBase.upgrade.running : this.conversationRunService?.isResuming(taskId) ?? false; }
  /** The last resume failure in plain words; raw codes and English exceptions stay in the run report. */
  getTaskResumeError(taskId: string): string | undefined {
    const raw = this.conversationRunService?.getResumeError(taskId);
    return raw ? userFacingErrorText(raw, "", this.settings.settingsLanguage === "en" ? "en" : "zh") || undefined : undefined;
  }
  taskToolCallRecovery(taskId: string, info?: TaskInterruptionSummary | null) {
    const draft = this.settings.taskWorkspace?.replyDrafts[taskId];
    const selected = draft?.selectedProviderSettingsId && draft.selectedModel ? { providerSettingsId: draft.selectedProviderSettingsId, modelId: draft.selectedModel } : undefined;
    return toolCallRecoveryGuidance(info ?? undefined, this.settings.apiProviders, "desktop", selected);
  }
  get activeTaskResumeSafety(): ReadonlyMap<string, Readonly<TaskResumeContext>> {
    return this.getConversationRunService().activeResumeContexts;
  }
  async resumeTaskAndOpenDetail(taskId: string, optionalMessage?: string, frozenItem?: QueuedTurnItem): Promise<import("./ui/codex-view/runner-context").QueuedTurnOutcome> {
    const [opening, resumed] = await Promise.allSettled([this.openTaskDetail(taskId), this.resumeTask(taskId, optionalMessage, frozenItem)]);
    if (opening.status === "rejected") throw opening.reason;
    if (resumed.status === "rejected") throw resumed.reason;
    return resumed.value;
  }
  /** Workbench cards only show the last stop. Opening details or resuming
   * still inspects the current operations, approvals and file versions. */
  async readTaskInterruptionSummary(entry: Readonly<PiConversationCatalogEntry>): Promise<TaskInterruptionSummary | null> {
    return (await this.taskInterruptionHistory(entry.conversationId, entry))?.summary ?? null;
  }

  private async taskInterruptionHistory(taskId: string, listed?: Readonly<PiConversationCatalogEntry>) {
    const local = await this.ensurePiLocalData();
    const entry = listed ?? await local.catalog.get(taskId);
    if (!entry || entry.status === "deleted" || entry.taskStatus !== "interrupted") return null;
    const runs = await local.productRuns.listReadOnly(taskId);
    const last = latestTaskRun(runs);
    const stage = last?.interruption?.stage?.trim() || entry.taskStage?.trim()
      || (last ? readDurableTaskInterruptionStage({ catalogStore: local.catalog, catalog: entry, runs, productRunId: last.productRunId }) : "");
    const summary: TaskInterruptionSummary = {
      taskId, at: last?.interruption?.at ?? entry.taskInterruptedAt ?? last?.settledAt ?? last?.updatedAt ?? entry.updatedAt,
      reason: last?.interruption?.reason ?? (last?.terminalState === "failed" ? "run_failed" : "process_unknown"),
      ...(last?.interruption?.retryAttempts ? { retryAttempts: last.interruption.retryAttempts } : {}),
      ...toolCallFailureInfo(last?.interruption, last?.error),
      stage,
      ...(last?.interruption?.detail ? { detail: last.interruption.detail } : last?.error ? { detail: last.error } : {}),
    };
    return { local, entry, runs, last, summary };
  }

  async readTaskInterruption(taskId: string): Promise<TaskInterruptionInfo | null> {
    const history = await this.taskInterruptionHistory(taskId);
    if (!history) return null;
    const { local, entry, runs, last, summary } = history;
    const safety = last ? await readTaskResumeSafety(
      { ...local, conversationId: taskId, vaultRootPath: this.getVaultPath(), interruptedRunId: last.productRunId }, { catalog: entry, runs }
    ) : null;
    const detail = summary.detail;
    const recordedDenial = knownAgentCapabilityDenial(detail);
    const maintenanceResume = !!safety?.maintenanceContext || last?.knowledge?.workflow === "maintain";
    const requiredCapabilities = maintenanceResume ? ["knowledge", "vault-notes"]
      : recordedDenial ? [recordedDenial.capabilityId]
      : last?.knowledge?.workflow === "ask" || detail === "agent_capability_knowledge_denied" ? ["knowledge"] : [];
    let failureMessage = agentCapabilityErrorText(detail, this.settings.settingsLanguage);
    let resumeBlocked = false;
    if (last) {
      const reply = this.settings.taskWorkspace?.replyDrafts[taskId];
      try {
        await assertTaskResumeCapabilities(this, local.catalog, taskId, {
          permission: reply?.selectedPermission ?? this.settings.defaultPermission,
          mode: reply?.selectedMode === "plan" ? "plan" : "agent",
          memoryMode: this.settings.memory.useLongTermMemory === false ? "no_memory" : "normal"
        }, last.agentSnapshot, safety?.operations ?? [], requiredCapabilities);
      } catch (error) {
        // Only recognized policy denials change this read-only presentation.
        // Other checks stay on the explicit resume path.
        if (knownAgentCapabilityDenial(error)) {
          failureMessage = agentCapabilityErrorText(error, this.settings.settingsLanguage);
          resumeBlocked = true;
        }
      }
    }
    return {
      ...summary,
      ...(failureMessage ? { failureMessage, resumeBlocked } : {}),
      uncertainOperations: (safety?.operations ?? []).filter(operation => operation.status === "uncertain").map(operation => ({ id: operation.operationIdentity, label: operation.label }))
    };
  }
  async recordTaskInterruption(taskId: string, reason: TaskInterruptionReason): Promise<void> {
    await this.piRuntimeBundle?.runtime.recordTaskInterruption(taskId, reason);
  }
  /** Only the run service calls this after synchronously taking its resume lease. */
  async prepareTaskResume(taskId: string, message?: string, frozenItem?: QueuedTurnItem, signal?: AbortSignal): Promise<QueuedTurnItem> {
    assertPiSubmissionActive(signal);
    if (frozenItem && frozenItem.sessionId !== taskId) throw new Error("这份文字和附件不属于当前任务，请重新发送。");
    if (frozenItem && message !== undefined && message !== frozenItem.text) throw new Error("发送内容与已保存的快照不一致，请重新发送。");
    const reply = this.settings.taskWorkspace?.replyDrafts[taskId];
    const choice = reply ? { providerId: reply.selectedProviderSettingsId, model: reply.selectedModel, permission: reply.selectedPermission, mode: reply.selectedMode } : undefined;
    const local = await this.ensurePiLocalData();
    assertPiSubmissionActive(signal);
    const entry = await local.catalog.get(taskId);
    assertPiSubmissionActive(signal);
    if (!entry || entry.status === "deleted") throw new Error("该任务已删除，无法继续。");
    if (entry.taskStatus !== "interrupted") throw new Error("该任务当前未处于中断状态。请查看最新记录。");
    if (this.getConversationRunService().isAgentBlocked(entry.agentId ?? GENERAL_ASSISTANT_ID)) throw new Error("该 Agent 正在调整。请稍后继续。");
    // Loading this original JSONL validates its active branch and keeps native compaction intact.
    const projection = await this.readPiConversationProjection(taskId);
    assertPiSubmissionActive(signal);
    if (projection.catalog.piSessionId !== entry.piSessionId) throw new Error("任务的原始记录已变化，请重新打开后继续。");
    const last = latestTaskRun(await local.productRuns.listReadOnly(taskId));
    assertPiSubmissionActive(signal);
    if (!last) throw new Error("该任务缺少可核对的运行记录，暂时无法继续。已有文字和附件已保留。");
    const snapshotInput = { ...local, conversationId: taskId, vaultRootPath: this.getVaultPath(), ...(last ? { interruptedRunId: last.productRunId } : {}) };
    const inspected = await readTaskResumeSafety(snapshotInput);
    assertPiSubmissionActive(signal);
    const failure = toolCallFailureInfo(last.interruption, last.error);
    const selected = frozenItem ? { providerSettingsId: frozenItem.turnOptions.providerSettingsId, modelId: frozenItem.turnOptions.model }
      : choice?.providerId && choice.model ? { providerSettingsId: choice.providerId, modelId: choice.model } : undefined;
    const recoveryTarget = toolCallRecoveryTarget(failure, this.settings.apiProviders, selected);
    if (recoveryTarget && !this.settings.apiProviders.find(provider => provider.id === recoveryTarget.providerSettingsId)?.models.find(model => model.id === recoveryTarget.modelId)?.toolCalling) {
      await this.activateApiProviderSettings(settings => { assertPiSubmissionActive(signal); enableTargetToolCalling(settings.apiProviders, recoveryTarget); });
      assertPiSubmissionActive(signal);
    }
    let item: QueuedTurnItem;
    if (frozenItem) {
      item = cloneQueuedTurnItem(frozenItem);
    } else {
      // Unless the person switched models in this task, it resumes on its Agent's own model.
      const agentModel = !recoveryTarget && !reply?.selectedModelExplicit ? resolveAgentModelSelection(this.settings, entry.agentId) : null;
      const providerId = recoveryTarget?.providerSettingsId ?? agentModel?.providerSettingsId ?? choice?.providerId ?? this.settings.activeApiProviderId;
      const modelId = recoveryTarget?.modelId ?? agentModel?.modelId ?? choice?.model ?? this.settings.defaultModel;
      const provider = this.settings.apiProviders.find(provider => provider.id === providerId);
      const model = provider && getApiProviderModel(provider, modelId);
      if (!provider || !model) throw new Error(pickErrorCopy(CAUSE.providerModelRemoved, this.settings.settingsLanguage));
      item = { id: newId("task-resume"), sessionId: taskId, text: message?.trim() || (failure.toolCallTextFailure ? TOOL_CALL_RESUME_PROMPT : "请带着本任务已有上下文继续，先核对已经完成的内容和未完成步骤。"), attachments: [], skill: null, kind: "chat", createdAt: Date.now(),
        turnOptions: { cwd: this.getVaultPath(), providerSettingsId: provider.id, runtimeProviderId: provider.runtimeProviderId, model: model.id,
          reasoning: resolveComposerReasoningState(this.settings, provider.id, model.id, agentModel ? agentModel.reasoning : reply?.selectedReasoning)?.effort ?? "none",
          permission: choice?.permission ?? this.settings.defaultPermission, mode: choice?.mode ?? "agent", mcpEnabled: true }, clearComposerAfterPiAcceptance: false };
    }
    const selection = item.turnOptions;
    const provider = this.settings.apiProviders.find(provider => provider.id === selection.providerSettingsId);
    if (!provider || !getApiProviderModel(provider, selection.model)) throw new Error(pickErrorCopy(CAUSE.providerModelRemoved, this.settings.settingsLanguage));
    if (!apiProviderHasUsableCredential(provider, this.settings.openAICodexCredential)) throw new Error(pickErrorCopy(provider.authMode === "oauth" ? CAUSE.providerLoginExpired : CAUSE.providerAuth, this.settings.settingsLanguage));
    const validation = validateApiProvider(provider);
    if (validation.length) throw new Error(`当前模型配置不可用：${validation.join("；")}`);
    if (!frozenTurnReasoningSelectionIsValid(this.settings, selection)) throw new Error("当前模型或思考强度已变化，请重新选择后继续。");
    const requiredCapabilities = inspected.maintenanceContext || last.knowledge?.workflow === "maintain" ? ["knowledge", "vault-notes"] : last.knowledge?.workflow === "ask" ? ["knowledge"] : [];
    await assertTaskResumeCapabilities(this, local.catalog, taskId, { permission: selection.permission, mode: selection.mode === "plan" ? "plan" : "agent", memoryMode: this.settings.memory.useLongTermMemory === false ? "no_memory" : "normal" }, last?.agentSnapshot, inspected.operations, requiredCapabilities);
    assertPiSubmissionActive(signal);
    const safety = await prepareTaskResumeSafety({ ...snapshotInput, reconcileDiagram: async creation => {
      if (!(await getExcalidrawService(this.app).reconcile(creation)).verified) return null;
      const file = this.app.vault.getAbstractFileByPath(creation.path);
      if (!(file instanceof TFile)) return null;
      return getDesktopCrypto().createHash("sha256").update(new Uint8Array(await this.app.vault.readBinary(file))).digest("hex");
    } });
    assertPiSubmissionActive(signal);
    if (safety.fileConflicts.length) throw new Error(`文件已被修改，任务未继续执行，文件不会被覆盖：${safety.fileConflicts.map(conflict => conflict.relativePath).join("、")}`);
    if (safety.maintenanceContext && !frozenItem && !message?.trim()) {
      item.text = "/maintain 继续原维护清单";
    }
    const interruption = {
      ...failure,
      at: last?.interruption?.at ?? entry.taskInterruptedAt ?? last?.updatedAt ?? entry.updatedAt,
      reason: last?.interruption?.reason ?? (last?.terminalState === "failed" ? "run_failed" as const : "process_unknown" as const),
      stage: last?.interruption?.stage ?? entry.taskStage ?? "",
      ...(last?.interruption?.detail ? { detail: last.interruption.detail } : {})
    };
    item.resumeContext = { safety, interruption };
    const current = await local.catalog.get(taskId);
    assertPiSubmissionActive(signal);
    if (!current || current.status === "deleted" || current.agentId !== entry.agentId || current.piSessionId !== entry.piSessionId || current.taskStatus !== "interrupted") throw new Error("任务负责人或记录已变化，请重新打开后继续。");
    if (this.getConversationRunService().isAgentBlocked(current.agentId ?? GENERAL_ASSISTANT_ID)) throw new Error("该 Agent 正在调整。请稍后继续。");
    let session = this.settings.sessions.find(session => session.id === taskId);
    if (!session) {
      session = { id: taskId, piSessionId: entry.piSessionId, title: entry.title, cwd: this.getVaultPath(), messages: projection.messages,
        bodyAuthority: "pi_session_only", defaultMemoryMode: entry.defaultMemoryMode, ...(entry.defaultSkillId ? { defaultSkillId: entry.defaultSkillId } : {}), createdAt: entry.createdAt, updatedAt: entry.updatedAt };
      applyConversationTaskMetadata(session, entry);
      this.settings.sessions.push(session);
    }
    return item;
  }

  private consumeAcceptedTaskComposerDraft(item: Parameters<typeof consumeAcceptedTaskDraft>[2]): void {
    if (this.settings.taskWorkspace) consumeAcceptedTaskDraft(this.settings.taskWorkspace, item.sessionId, item);
  }
  /** Import unstamped P1 projections once. Afterwards Catalog only hydrates settings. */
  async syncPiConversationTaskMetadata(): Promise<void> {
    if (this.piLocalData && this.settings.sessions.length) await this.readAndSyncPiConversationTaskMetadata(this.piLocalData);
  }
  private async readAndSyncPiConversationTaskMetadata(localData: PiLocalDataService): Promise<Readonly<PiConversationCatalogEntry>[]> {
    const sync = this.piTaskMetadataSyncTail.then(async () => {
      // A catalog get() parses and validates the entire file. Hydrate the usual
      // stamped projections from one snapshot without awaiting between rows.
      const writesAtRead = new Set(this.piTaskMetadataWriteTails.keys());
      const snapshot = await localData.catalog.list();
      if (!this.settings.sessions.length) return snapshot;
      const entries = new Map(snapshot.map(entry => [entry.conversationId, entry]));
      const hydrateTaskMetadata = (shell: StoredSession, entry: Readonly<PiConversationCatalogEntry> | null | undefined): boolean => {
        if (!entry || entry.status === "deleted" || (shell.piSessionId && shell.piSessionId !== entry.piSessionId)) return false;
        if (entry.taskMetadataUpdatedAt === undefined) return true;
        if ((shell.taskMetadataUpdatedAt ?? -1) <= entry.taskMetadataUpdatedAt) applyConversationTaskMetadata(shell, entry);
        return false;
      };
      const needsLookup: StoredSession[] = [];
      for (const shell of this.settings.sessions) {
        const hasWrite = writesAtRead.has(shell.id) || this.piTaskMetadataWriteTails.has(shell.id);
        if (hasWrite || hydrateTaskMetadata(shell, entries.get(shell.id))) {
          needsLookup.push(shell);
        }
      }
      for (const shell of needsLookup) {
        // Recheck identity and state before importing or hydrating from a write.
        await this.piTaskMetadataWriteTails.get(shell.id)?.catch(() => undefined);
        const entry = await localData.catalog.get(shell.id);
        if (entry) entries.set(shell.id, entry);
        else entries.delete(shell.id);
        if (hydrateTaskMetadata(shell, entry)) {
          const { taskMetadataUpdatedAt: _revision, ...metadata } = normalizeConversationTaskMetadata(shell);
          const imported = await this.setPiConversationTaskMetadata(shell.id, metadata, { importOnlyIfUnstamped: true });
          entries.set(shell.id, imported);
        }
      }
      return needsLookup.length ? [...entries.values()].sort((left, right) =>
        right.updatedAt - left.updatedAt || left.conversationId.localeCompare(right.conversationId)) : snapshot;
    });
    this.piTaskMetadataSyncTail = sync.then(() => undefined, () => undefined);
    return await sync;
  }
  async setPiConversationTaskMetadata(
    conversationId: string,
    patch: ConversationTaskMetadataPatch,
    options: { importOnlyIfUnstamped?: boolean; markReadThrough?: number; onlyIfStatusMissing?: boolean } = {},
    metadataUpdatedAt = Date.now()
  ): Promise<Readonly<PiConversationCatalogEntry>> {
    const submitted = structuredClone(patch);
    const previous = this.piTaskMetadataWriteTails.get(conversationId) ?? Promise.resolve();
    const write = previous.catch(() => undefined).then(async () => {
      const localData = await this.ensurePiLocalData();
      const current = await localData.catalog.get(conversationId);
      if (!current) throw new Error(`Conversation ${conversationId} not found`);
      if (options.onlyIfStatusMissing && current.taskStatus !== undefined || options.importOnlyIfUnstamped && current.taskMetadataUpdatedAt !== undefined) {
        for (const shell of this.settings.sessions) if (shell.id === conversationId) applyConversationTaskMetadata(shell, current);
        return current;
      }
      if (options.markReadThrough !== undefined && current.unreadAnswerAt !== undefined && current.unreadAnswerAt > options.markReadThrough) delete submitted.unreadAnswerAt;
      const metadata = patchConversationTaskMetadata(current, submitted);
      const entry = this.piRuntimeBundle
        ? await this.piRuntimeBundle.runtime.setConversationTaskMetadata(conversationId, metadata, current.taskMetadataUpdatedAt, metadataUpdatedAt)
        : await localData.catalog.updateTaskMetadata(conversationId, metadata, current.taskMetadataUpdatedAt, metadataUpdatedAt);
      for (const shell of this.settings.sessions) {
        if (shell.id === conversationId) applyConversationTaskMetadata(shell, entry);
      }
      return entry;
    });
    this.piTaskMetadataWriteTails.set(conversationId, write);
    try { return await write; }
    finally { if (this.piTaskMetadataWriteTails.get(conversationId) === write) this.piTaskMetadataWriteTails.delete(conversationId); }
  }
  private async writeAgentRegistry(action: () => Promise<void>): Promise<void> {
    const write = (this.agentRegistryWriteTail ?? Promise.resolve()).catch(() => undefined).then(action);
    this.agentRegistryWriteTail = write.catch(() => undefined);
    await write;
    this.getCodexView()?.refreshAgentTasks();
    for (const listener of this.agentRegistryListeners ?? []) listener();
  }
  onAgentRegistryChanged(listener: () => void): () => void {
    this.agentRegistryListeners.add(listener);
    return () => { this.agentRegistryListeners.delete(listener); };
  }
  async setAgentModuleOwner(moduleId: AgentModuleId, agentId: string): Promise<void> {
    await this.writeAgentRegistry(async () => {
      const previous = this.settings.agentRegistry;
      if (agentId && !isAgentHired(previous.agents.find(agent => agent.id === agentId))) throw new Error("专家已解聘。");
      this.settings.agentRegistry = setModuleOwner(previous, moduleId, agentId);
      try { await this.saveSettings(true); }
      catch (error) { this.settings.agentRegistry = previous; throw error; }
    });
  }
  async readSavedStaffAgent(id: string): Promise<AgentDefinition | undefined> {
    return (await this.getSettingsStore().readAgentSettingsSnapshot()).agentRegistry.agents.find(agent => agent.id === id);
  }
  async saveAgentDefinition(agent: AgentDefinition, moduleIds: readonly AgentModuleId[], baseline?: { agent: AgentDefinition; moduleIds: readonly AgentModuleId[] }, onboarding = false, staffGuard?: () => Promise<void>): Promise<void> {
    agent = structuredClone(agent); moduleIds = [...moduleIds];
    baseline = baseline ? structuredClone(baseline) : undefined;
    if (this.conversationRunService?.isAgentBlocked(agent.id)) throw new Error("agent_removal_in_progress");
    await this.writeAgentRegistry(async () => {
      // Re-resolve resource grants, the module owner, names and editing rights inside the registry write queue.
      if (staffGuard) await staffGuard();
      const previous = this.settings.agentRegistry;
      const previousSetup = { ...this.settings.setup }, previousRequested = this.onboardingRequested;
      if (onboarding) {
        const created = previous.agents.find(entry => entry.id === this.settings.setup.onboardingAgentId);
        if (created) {
          if (created.id === agent.id) return;
          throw new Error(this.settings.settingsLanguage === "en" ? "Your colleague was already created." : "这位同事已经创建，请勿重复提交。");
        }
        if (!this.onboardingRequested || this.settings.setup.tutorialStep !== "colleague") throw new Error("Onboarding step changed");
      }
      const current = previous.agents.find(entry => entry.id === agent.id);
      assertExpertAgentLocks(current, agent);
      if (!baseline && current) throw new Error(this.settings.settingsLanguage === "en" ? "This Agent was already created. Reopen it to edit." : "这个 Agent 已经创建，请重新打开后编辑。你的输入已保留。");
      if (baseline && (!current || baseline.agent.id !== agent.id)) throw new Error(this.settings.settingsLanguage === "en" ? "This Agent was deleted. Your draft has been kept." : "这个 Agent 已被删除，你的输入已保留。");
      if (baseline && JSON.stringify(current) !== JSON.stringify(baseline.agent)) throw new Error(this.settings.settingsLanguage === "en" ? "This Agent changed elsewhere. Reopen it before saving." : "这个 Agent 已在别处修改，请重新打开后核对。你的输入已保留。");
      const edited = applyExpertIdentityOverrides(current, { ...agent, identityEdited: true });
      let candidate = normalizeAgentRegistry({ ...previous, agents: current ? previous.agents.map(entry => entry.id === agent.id ? edited : entry) : [...previous.agents, edited] });
      if (!candidate.agents.some(entry => entry.id === agent.id)) throw new Error("agent_definition_invalid");
      // Staff proposals cannot assign or replace module owners.
      if (!staffGuard) for (const id of AGENT_MODULE_IDS) {
        // Unchanged assignments belong to the current registry, not an old editor.
        if (baseline && baseline.moduleIds.includes(id) === moduleIds.includes(id)) continue;
        candidate = setModuleOwner(candidate, id, moduleIds.includes(id) ? agent.id
          : previous.moduleOwners[id] === agent.id ? "" : previous.moduleOwners[id]);
      }
      this.settings.agentRegistry = candidate;
      if (onboarding) {
        this.settings.setup.onboardingAgentId = agent.id;
        advanceEchoInkOnboardingTutorial(this.settings.setup, "colleague", Date.now());
        this.onboardingRequested = false;
      }
      try { await this.saveSettings(true); }
      catch (error) {
        // A refresh can fail after a durable registry save. Keep a verified write
        // visible, so the proposal can retry just the dispatch in this session.
        const saved = staffGuard ? await this.readSavedStaffAgent(agent.id).catch(() => undefined) : undefined;
        if (!saved || JSON.stringify(saved) !== JSON.stringify(candidate.agents.find(a => a.id === agent.id))) this.settings.agentRegistry = previous;
        if (onboarding) { this.settings.setup = previousSetup; this.onboardingRequested = previousRequested; }
        throw error;
      }
    });
  }
  async saveOnboardingAgentDefinition(agent: AgentDefinition, moduleIds: readonly AgentModuleId[]): Promise<void> {
    await this.saveAgentDefinition(agent, moduleIds, undefined, true);
  }
  getAgentCapabilityAvailability(id: string, resources: readonly EchoInkResource[] = []): { available: boolean; reason?: string } {
    const settings = this.settings, zh = settings.settingsLanguage !== "en";
    const enabled = id === "finance" ? settings.lifestyle.finance.enabled : id === "pdf-reading" ? settings.pdfReading.enabled
      : id === "english-diary" ? settings.englishDiary.enabled : id === "web-search" ? webSearchAvailable(settings.tavily, settings.apiProviders)
        : id === "journal" ? settings.knowledgeBase.folderBindings?.roles.journal.enabled !== false
          : id === "knowledge" ? !settings.knowledgeBase.folderBindings || ["raw", "wiki", "projects", "inbox"].some(role => settings.knowledgeBase.folderBindings!.roles[role as "raw"].enabled) : true;
    if (!enabled) return { available: false, reason: zh ? "对应功能尚未启用" : "This feature is disabled" };
    if (["finance", "pdf-reading", "english-diary"].includes(id) && !hasProPluginAccess(this.accountService ?? unavailableCapabilityAccess)) return { available: false, reason: pickErrorCopy(CAUSE.proRequired, settings.settingsLanguage) };
    if (id.startsWith("mcp:") || id.startsWith("vault-skill:")) {
      let resourceId: string; try { resourceId = decodeURIComponent(id.split(":")[1]); } catch { return { available: false, reason: zh ? "资源不可用" : "Resource unavailable" }; }
      const resource = resources.find(resource => resource.id === resourceId || resource.metadata?.resourceId === resourceId);
      if (!resource?.enabled) return { available: false, reason: zh ? "资源已禁用或不可用" : "Resource disabled or unavailable" };
    }
    return { available: true };
  }
  async listAgentTaskEntries(includeDeleted = false, source?: Promise<readonly Readonly<PiConversationCatalogEntry>[]>): Promise<Readonly<PiConversationCatalogEntry>[]> {
    const entries = (await (source ?? this.listPiConversations())).filter(entry => includeDeleted || entry.status !== "deleted");
    const localData = await this.ensurePiLocalData();
    const visible: Readonly<PiConversationCatalogEntry>[] = [];
    for (const entry of entries) {
      if (entry.taskStatus || includeDeleted && entry.status !== "active") { visible.push(entry); continue; }
      const runs = await localData.productRuns.list(entry.conversationId);
      const last = [...runs].sort((a, b) => b.createdAt - a.createdAt || b.updatedAt - a.updatedAt)[0];
      if (!last) {
        try {
          const projection = await localData.readConversationProjection(entry.conversationId);
          if (!projection.messages.some(message => message.role === "user")) continue;
        } catch {
          visible.push(await this.setPiConversationTaskMetadata(entry.conversationId, {
            taskStatus: "interrupted", taskInterruptedAt: entry.updatedAt, pendingResponse: undefined
          }, { onlyIfStatusMissing: true }));
          continue;
        }
      }
      const active = this.conversationRunService?.runs.get(entry.conversationId);
      visible.push(await this.setPiConversationTaskMetadata(entry.conversationId,
        active?.running ? { taskStatus: entry.pendingResponse ? "waiting" : "running", taskStartedAt: last?.createdAt ?? entry.updatedAt }
          : last?.terminalState === "completed" && !entry.pendingResponse
            ? { taskStatus: "completed", taskCompletedAt: last.settledAt ?? last.updatedAt }
            : { taskStatus: "interrupted", taskInterruptedAt: last?.settledAt ?? last?.updatedAt ?? entry.updatedAt, pendingResponse: undefined }, { onlyIfStatusMissing: true }));
    }
    return visible;
  }
  async getAgentDeleteCounts(agentId: string): Promise<{ total: number; running: number }> {
    const tasks = (await this.listAgentTaskEntries()).filter(entry => (entry.agentId ?? GENERAL_ASSISTANT_ID) === agentId);
    const service = this.getConversationRunService();
    return { total: tasks.length, running: tasks.filter(entry => {
      const run = service.runs.get(entry.conversationId);
      return service.isResuming(entry.conversationId) || run?.running || run?.queueStartInProgress || !!run?.flight || this.piSubmittingConversations.has(entry.conversationId)
        || [...this.piRunConversations.values()].includes(entry.conversationId);
    }).length };
  }
  async openTaskDetail(taskId: string): Promise<void> {
    await this.activateView();
    const view = this.getCodexView();
    if (view && await view.waitForTaskUiReady()) await view.openTaskDetail(taskId);
  }
  async openAgentPersonaEditor(agentId: string): Promise<boolean> {
    await this.activateView();
    const view = this.getCodexView();
    if (!view || !await view.waitForTaskUiReady()) return false;
    view.openAgentEditorField(agentId, "persona"); return true;
  }
  async openAgentTaskList(agentId: string, prefill?: string, prefillSource?: string, englishDiarySourcePath?: string): Promise<boolean> {
    await this.activateView();
    const view = this.getCodexView();
    return view && await view.waitForTaskUiReady() ? await view.openAgentTaskList(agentId, prefill, prefillSource, englishDiarySourcePath) : false;
  }
  /**
   * Continue another device's conversation here: a new general-assistant conversation whose history is the synced
   * transcript, opened in the chat panel. The original stays on its device untouched.
   */
  async continueSyncedConversation(summary: RemoteConversationSummary, messages: readonly SyncConversationMessage[]): Promise<boolean> {
    const seedMessages = messages.flatMap(message => message.role !== "tool" && message.text.trim() ? [{ role: message.role, text: message.text, at: message.at }] : []);
    if (!seedMessages.some(message => message.role === "assistant")) return await this.openAgentTaskList(GENERAL_ASSISTANT_ID, forkPrefillText(summary, messages), syncForkSource(summary.deviceId, summary.id));
    const entry = await this.createPiConversation({ conversationId: newId("conversation"), title: summary.title, titleSource: "automatic", agentId: GENERAL_ASSISTANT_ID,
      cwd: this.getVaultPath(), defaultMemoryMode: "normal", taskStatus: "completed", syncForkOf: `${summary.deviceId}:${summary.id}`, seedMessages });
    this.notifyHomeSurfacesChanged();
    await this.activateView();
    const view = this.getCodexView();
    if (!view || !await view.waitForTaskUiReady()) return false;
    await view.openTaskDetail(entry.conversationId);
    return true;
  }
  knowledgeSystemRecovery(id: string) {
    return this.knowledgeSystemService?.recoveryFor(id, this.settings.settingsLanguage === "en");
  }
  getKnowledgeSystemService(): KnowledgeSystemService {
    if (!this.knowledgeSystemService) {
      this.knowledgeSystemService = createProductionKnowledgeSystemService(this);
      this.getConversationRunService().setTaskLifecycle(this.knowledgeSystemService);
    }
    return this.knowledgeSystemService;
  }
  startKnowledgeSystem(domain: string): Promise<string> {
    if (!getModuleOwner(this.settings.agentRegistry, "knowledge-base")) { this.openModuleOwnerPicker("knowledge-base", () => this.startKnowledgeSystem(domain)); return Promise.resolve(""); }
    return this.getKnowledgeSystemService().launch(domain);
  }
  async startWorkbenchSignalTask(agentId: string, signal: import("./home/workbench-types").WorkbenchSignal): Promise<string> {
    await this.activateView();
    const view = this.getCodexView();
    if (!view || !await view.waitForTaskUiReady()) throw new Error(this.settings.settingsLanguage === "en" ? "The conversation panel is not ready. Try again." : "对话栏尚未就绪，请重试。");
    return view.startWorkbenchSignalTask(agentId, signal);
  }
  async startOnboardingRefinement(sourcePaths: readonly string[]): Promise<string> {
    if (!sourcePaths.length || sourcePaths.length > 20) throw new Error("无可提炼的资料，或资料数量超过 20 篇。请调整后重试。");
    const unique = [...new Set(sourcePaths)];
    const revision = this.settings.knowledgeBase.folderBindings?.revision ?? 0;
    const key = newId("onboarding-refinement");
    const prompt = `/maintain 请只提炼本次开局设置冻结的 ${unique.length} 篇资料，名单不能扩大：\n${unique.join("\n")}`;
    await this.activateView();
    const view = this.getCodexView();
    if (!view || !await view.waitForTaskUiReady()) throw new Error("对话栏尚未就绪，请重试。");
    return await view.startWorkbenchSignalTask(GENERALIST_AGENT_ID, { id: 7, key, moduleId: "knowledge-base", icon: "library", description: `提炼最近 ${unique.length} 篇资料`, prompt,
      source: { version: 1, signalId: 7, businessKey: key, moduleId: "knowledge-base", objects: unique, prompt, capturedAt: Date.now() } },
      { mode: "batch", sourcePaths: unique, folderBindingsRevision: revision });
  }
  async deleteAgent(agentId: string): Promise<void> {
    if (isExpertAgent(this.settings.agentRegistry.agents.find(agent => agent.id === agentId))) throw new Error("专家请使用解聘。 ");
    if (isUndeletableAgent(agentId)) throw new Error("general_assistant_cannot_be_deleted");
    if (!this.settings.agentRegistry.agents.some(agent => agent.id === agentId)) return;
    const service = this.getConversationRunService();
    if (service.isAgentBlocked(agentId)) throw new Error("agent_removal_in_progress");
    service.blockAgent(agentId);
    try {
      await this.writeAgentRegistry(async () => {
      const localData = await this.ensurePiLocalData();
      const tasks = (await localData.catalog.list()).filter(entry => entry.agentId === agentId && entry.status !== "deleted");
      const stopForHandoff = async (entries: readonly Readonly<PiConversationCatalogEntry>[]) => {
        await Promise.all(entries.map(entry => service.stopTask(entry.conversationId)));
        await this.requireKnowledgeSurfaceService().linking.stopForOrigins(entries.map(task => task.conversationId));
        // Rebuild fixed identity next turn, retaining the durable Pi Session.
        await Promise.all(entries.map(task => this.releasePiConversation(task.conversationId)));
      };
      await stopForHandoff(tasks);
      // A business write that was already in flight can finish creating its
      // internal judge Conversation while being drained. Include it as well.
      const known = new Set(tasks.map(task => task.conversationId));
      const late = (await localData.catalog.list()).filter(entry => entry.agentId === agentId && entry.status !== "deleted" && !known.has(entry.conversationId));
      if (late.length) { await stopForHandoff(late); tasks.push(...late); }
      await this.companyService?.transferAgentTasks(agentId, GENERALIST_AGENT_ID);
      for (const task of tasks) await this.setPiConversationTaskMetadata(task.conversationId, { agentId: GENERALIST_AGENT_ID });
      const previous = this.settings.agentRegistry;
      this.settings.agentRegistry = removeAgentDefinition(previous, agentId);
      try { await this.saveSettings(true); }
      catch (error) { this.settings.agentRegistry = previous; throw error; }
      });
    } finally { service.unblockAgent(agentId); }
  }
  async createPiConversation(
    input: CreatePiNativeConversationInput
  ): Promise<Readonly<PiConversationCatalogEntry>> {
    if (this.conversationRunService?.isAgentBlocked(input.agentId ?? GENERAL_ASSISTANT_ID)) throw new Error("agent_removal_in_progress");
    return await createPiLocalConversation(await this.ensurePiLocalData(), { ...input, ...(Platform.isDesktopApp && (input.agentId ?? GENERAL_ASSISTANT_ID) === GENERAL_ASSISTANT_ID ? { companyRole: "router" as const } : {}), ...(Platform.isDesktopApp ? { titleSource: input.titleSource ?? "pending" } : {}) });
  }
  /** Invoked only after the durable user entry has been accepted, independent of Views. */
  async onWorkbenchMessageAccepted(item: Readonly<QueuedTurnItem>): Promise<void> {
    if (!Platform.isDesktopApp) return;
    const local = await this.ensurePiLocalData();
    const entry = await local.catalog.get(item.sessionId);
    if (entry?.titleSource === "pending" && !(entry.companyRole === "router" && item.turnOptions.companyProgrammatic) && !item.maintenanceScope
      && !this.getKnowledgeActivitySource?.()?.snapshot().maintenance.some(activity => activity.originConversationId === item.sessionId)) {
      const requests = await this.readPiConversationProjection(item.sessionId).then(projection => conversationTitleRequests(projection.messages, entry?.companyRole)).catch(() => conversationTitleRequests([{ role: "user", text: item.text }], entry?.companyRole));
      await generateConversationTitle({ catalog: local.catalog, conversationId: item.sessionId,
        requests,
        changed: () => { void local.catalog.get(item.sessionId).then(updated => {
          const shell = this.settings.sessions.find(session => session.id === item.sessionId);
          if (updated && updated.titleSource !== "manual" && !this.manualTitleChanges.has(item.sessionId)) {
            if (shell) shell.title = updated.title;
            this.piRuntimeBundle?.runtime.syncConversationTitle(updated);
          }
          this.conversationRunService?.refreshTask(item.sessionId); this.notifyHomeSurfacesChanged();
        }).catch(() => undefined); }
      });
    }
  }
  async derivePiConversation(
    input: DerivePiNativeConversationInput
  ): Promise<Readonly<PiConversationDerivationResult>> {
    const bundle = await this.ensurePiProductionRuntime();
    return await bundle.runtime.deriveConversation(input);
  }
  async renamePiConversation(
    conversationId: string,
    title: string
  ): Promise<Readonly<PiConversationCatalogEntry>> {
    this.manualTitleChanges.add(conversationId);
    await this.settlePiRuntimeFlight();
    const renamed = this.piRuntimeBundle
      ? await this.piRuntimeBundle.runtime.renameConversation(
          conversationId,
          title
        )
      : await (await this.ensurePiLocalData()).renameConversation(
          conversationId,
          title
        );
    this.knowledgeSystemService?.refreshBlockers();
    return renamed;
  }
  async setPiConversationMemoryMode(
    conversationId: string,
    defaultMemoryMode: PiConversationMemoryMode
  ): Promise<Readonly<PiConversationCatalogEntry>> {
    await this.settlePiRuntimeFlight();
    return this.piRuntimeBundle
      ? await this.piRuntimeBundle.runtime.setConversationMemoryMode(
          conversationId,
          defaultMemoryMode
        )
      : await (await this.ensurePiLocalData()).setConversationMemoryMode(
          conversationId,
          defaultMemoryMode
        );
  }
  onConversationCatalogChanged(listener: () => void): () => void {
    this.conversationCatalogListeners.add(listener);
    return () => { this.conversationCatalogListeners.delete(listener); };
  }
  private isAutoArchiveProtected(id: string): boolean {
    const drafts = this.settings.taskWorkspace.replyDrafts;
    if (Object.hasOwn(drafts, id) && hasTaskDraftContent(drafts[id])) return true;
    const knowledge = this.knowledgeSystemService?.forConversation(id);
    if (knowledge && !["completed", "deferred", "interrupted"].includes(knowledge.phase)) return true;
    if (this.knowledgeBase?.linking.usesOrigin(id) || this.knowledgeBase?.upgrade?.ownsTask(id) && this.knowledgeBase.upgrade.running
      || this.piRuntimeBundle?.runtime.isConversationBusy(id)
      || this.conversationRunService?.usesConversationBody(id) || this.piSubmittingConversations.has(id)
      || this.piConversationActivationTasks.has(id)) return true;
    for (const active of this.piRunConversations.values()) if (active === id) return true;
    return this.settings.activeSessionId === id && this.app.workspace.getLeavesOfType(VIEW_TYPE_CODEX)
      .some(leaf => leaf.view instanceof CodexView);
  }
  private initializeAutoArchive(): void {
    if (this.autoArchive || !this.piLocalData) return;
    const data = this.piLocalData;
    this.autoArchive = new ConversationAutoArchive({
      days: () => this.settings.autoArchiveDays,
      catalog: data.catalog,
      runs: data.productRuns,
      isProtected: id => this.isAutoArchiveProtected(id),
      sync: async () => {
        await this.syncPiConversationTaskMetadata();
        await this.getKnowledgeSystemService().ready;
        await this.knowledgeBase?.linking.ready;
      },
      // Automatic maintenance only releases idle sessions. Never stop a
      // live task or persist an unrelated knowledge-linking job here.
      prepare: async (id, current) => {
        if (await this.piRuntimeBundle?.runtime.releaseConversationIfIdle(id, current)
          && this.piActivatedConversationId === id) this.piActivatedConversationId = null;
      },
      archived: async ids => {
        const archived = new Set(ids);
        this.settings.sessions = this.settings.sessions.filter(session => !archived.has(session.id));
        if (archived.has(this.settings.activeSessionId)) this.settings.activeSessionId = this.settings.sessions[0]?.id ?? "";
        if (this.piActivatedConversationId && archived.has(this.piActivatedConversationId)) this.piActivatedConversationId = null;
        const service = this.getConversationRunService();
        const results = await Promise.allSettled(ids.map(id => service.detachTask(id)));
        const failed = results.find(result => result.status === "rejected");
        if (failed) throw failed.reason;
      },
      changed: async () => {
        try { await this.saveSettings(true, { flushConversationStore: false }); }
        finally {
          // The catalog has already changed, even if saving the active tab failed.
          for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_CODEX)) {
            if (leaf.view instanceof CodexView) leaf.view.refreshAfterAutomaticArchive();
          }
          for (const listener of this.conversationCatalogListeners) listener();
        }
      },
      onError: () => console.warn("EchoInk automatic archive could not complete; it will retry next hour.")
    });
    this.autoArchive.configure();
    this.register(() => { void this.autoArchive?.dispose(); });
  }
  async setPiConversationStatus(
    conversationId: string,
    status: PiConversationCatalogStatus
  ): Promise<Readonly<PiConversationCatalogEntry>> {
    await this.syncPiConversationTaskMetadata();
    await this.getKnowledgeSystemService().prepareStatusChange(conversationId, status);
    const runtime = this.piRuntimeBundle;
    if (status !== "active") {
      await stopTaskSideWork(this, conversationId);
      // A task waiting for its Production Runtime has not created an
      // AgentSession yet, so cancel it without making local management join
      // that initialization. Once a runtime exists, wait for task cleanup.
      await this.cancelPiConversationActivation(
        conversationId,
        runtime !== null
      );
    }
    try {
      const entry = runtime
        ? await runtime.runtime.setConversationStatus(
            conversationId,
            status
          )
        : await (await this.ensurePiLocalData()).setConversationStatus(
            conversationId,
            status
          );
      if (status !== "active") await this.getConversationRunService().detachTask(conversationId);
      for (const listener of this.conversationCatalogListeners ?? []) listener();
      return entry;
    } finally {
      if (
        status !== "active"
        && this.piActivatedConversationId === conversationId
      ) {
        this.piActivatedConversationId = null;
      }
    }
  }
  async activatePiConversation(
    conversationId: string,
    options: PiConversationSelectionActivationOptions = {}
  ): Promise<PiConversationProjection> {
    // Start both sides of the selection before awaiting local history.
    const localProjection = this.readPiConversationProjection(
      conversationId
    );
    const { isStillCurrent, ...activationOptions } = options;
    if (isStillCurrent?.() !== false) {
      this.queuePiConversationActivation(
        null,
        conversationId,
        activationOptions,
        isStillCurrent
      );
    }
    return await localProjection;
  }
  async switchPiConversation(
    previousConversationId: string | null,
    nextConversationId: string,
    options: PiConversationSelectionActivationOptions = {}
  ): Promise<PiConversationProjection> {
    // Start both sides of the selection before awaiting local history.
    const localProjection = this.readPiConversationProjection(
      nextConversationId
    );
    const { isStillCurrent, ...activationOptions } = options;
    if (isStillCurrent?.() !== false) {
      this.queuePiConversationActivation(
        previousConversationId,
        nextConversationId,
        activationOptions,
        isStillCurrent
      );
    }
    return await localProjection;
  }
  async releasePiConversation(conversationId: string): Promise<void> {
    await this.cancelPiConversationActivation(conversationId);
    await this.settlePiRuntimeFlight();
    try {
      await this.piRuntimeBundle?.runtime.releaseConversation(conversationId);
    } finally {
      if (this.piActivatedConversationId === conversationId) {
        this.piActivatedConversationId = null;
      }
    }
  }
  async releasePiConversationIfInactive(
    conversationId: string,
    isStillInactive: () => boolean
  ): Promise<boolean> {
    const previousLane = this.piConversationActivationLane;
    let released = false;
    const release = previousLane.then(async () => {
      if (
        !isStillInactive()
        || this.piActivatedConversationId === conversationId
      ) return;
      await this.settlePiRuntimeFlight();
      if (
        !isStillInactive()
        || this.piActivatedConversationId === conversationId
      ) return;
      released = await this.piRuntimeBundle?.runtime
        .releaseConversationIfIdle(conversationId, isStillInactive) ?? false;
    });
    this.piConversationActivationLane = release.then(
      () => undefined,
      () => undefined
    );
    await release;
    return released;
  }
  async steerPiConversation(
    conversationId: string,
    text: string
  ): Promise<void> {
    const bundle = await this.ensurePiProductionRuntime();
    await bundle.runtime.steer(conversationId, text);
  }
  async followUpPiConversation(
    conversationId: string,
    text: string
  ): Promise<void> {
    const bundle = await this.ensurePiProductionRuntime();
    await bundle.runtime.followUp(conversationId, text);
  }
  async abortPiConversation(conversationId: string): Promise<void> {
    await this.cancelPiConversationActivation(conversationId, this.piRuntimeBundle !== null);
    await this.piRuntimeBundle?.runtime.abort(conversationId);
  }
  async transitionPiTaskPlan(
    request: Readonly<PiTaskPlanTransitionRequest>
  ): Promise<Readonly<PiTaskPlanTransitionResult>> {
    const bundle = await this.ensurePiProductionRuntime();
    return await bundle.runtime.transitionTaskPlan(request);
  }
  async navigatePiConversationBranch(
    conversationId: string,
    targetEntryId: string,
    options: {
      summarize?: boolean;
      customInstructions?: string;
      replaceInstructions?: boolean;
      label?: string;
    } = {}
  ): Promise<PiBranchNavigationResult> {
    const bundle = await this.ensurePiProductionRuntime();
    return await bundle.runtime.navigateBranch(
      conversationId,
      targetEntryId,
      options
    );
  }
  async compactPiConversation(
    conversationId: string,
    customInstructions?: string
  ): Promise<void> {
    const bundle = await this.ensurePiProductionRuntime();
    await bundle.runtime.compactConversation(
      conversationId,
      customInstructions
    );
  }
  async reloadPiProductionRuntime(): Promise<void> {
    await this.cancelAllPiConversationActivations();
    if (this.piRuntimeFlight) {
      await this.piRuntimeFlight.catch(() => undefined);
    }
    const current = this.piRuntimeBundle;
    this.piRuntimeBundle = null;
    this.piRuntimeFlight = null;
    this.piActivatedConversationId = null;
    this.piRunConversations.clear();
    await current?.runtime.shutdown();
    await this.ensurePiProductionRuntime();
  }
  async activateApiProviderSettings(
    applyCandidate: (settings: CodexForObsidianSettings) => void,
    runtimeMode: "replace" | "preserve" | "suspend" = "replace"
  ): Promise<void> {
    if (this.piRunConversations.size > 0) {
      throw new Error(pickErrorCopy(CAUSE.busyAnswering, this.settings.settingsLanguage));
    }
    this.productActivity.beginSwitch();
    try {
      const xiaoechoBefore = new Set(this.settings.apiProviders.filter(provider => provider.providerId === "xiaoecho").map(provider => provider.id));
      const candidateSettings = structuredClone(this.settings);
      applyCandidate(candidateSettings);
      if (runtimeMode === "replace") {
        createPiProductionModelDefinition(candidateSettings);
      }
      const candidateSnapshot = snapshotApiProviderSettings(candidateSettings);
      await this.cancelAllPiConversationActivations();
      await this.apiProviderActivation.run({
        isBusy: () => false,
        beginSwitch: () => undefined,
        endSwitch: () => undefined,
        snapshotMemory: () => snapshotApiProviderSettings(this.settings),
        readPersisted: async () =>
          await this.getSettingsStore().readPersistedApiProviderSettingsSnapshot(),
        applyCandidate: () => {
          // A remote catalog may arrive while activation waits for its save lane.
          for (const provider of candidateSnapshot.apiProviders) filterXiaoechoProviderDraft(provider, xiaoechoProviderModelConfig);
          restoreApiProviderSettings(this.settings, candidateSnapshot);
          repairSavedXiaoechoSelections(this.settings);
        },
        persistCandidate: async () => {
          await this.saveSettings(true);
        },
        createCandidateRuntime: async () => {
          if (runtimeMode === "preserve") return this.piRuntimeBundle;
          if (runtimeMode === "suspend") return null;
          return await createPiProductionRuntimeBundle(
            this,
            await this.ensurePiLocalData()
          );
        },
        currentRuntime: () => this.piRuntimeBundle,
        finalizeCandidate: async () => undefined,
        abortCandidate: async () => undefined,
        activateRuntime: (runtime) => {
          const changed = runtime !== this.piRuntimeBundle;
          this.piRuntimeBundle = runtime;
          this.piRuntimeFlight = null;
          if (changed) {
            this.piActivatedConversationId = null;
            this.piRunConversations.clear();
          }
        },
        shutdownRuntime: async (runtime) => await runtime.runtime.shutdown(),
        restoreMemory: (snapshot) => restoreApiProviderSettings(this.settings, snapshot),
        restorePersisted: async (snapshot) =>
          await this.getSettingsStore().restorePersistedApiProviderSettingsSnapshot(snapshot)
      });
      this.applyComposerDefaultsToView();
      if (this.settings.apiProviders.some(provider => provider.providerId === "xiaoecho" && !xiaoechoBefore.has(provider.id))) void this.refreshXiaoechoCatalog(true);
    } finally {
      this.productActivity.endSwitch();
    }
  }

  /** One-shot generation for note comments; no tools, no conversation. */
  private async generateNoteCommentText(input: Readonly<{ systemPrompt: string; userPrompt: string; timeoutMs: number }>): Promise<string> {
    requireProPlugin(this.accountService ?? unavailableCapabilityAccess);
    const active = getNoteCommentApiProviderModel(this.settings);
    if (!apiProviderHasUsableCredential(active.provider, this.settings.openAICodexCredential)) {
      throw new Error(pickErrorCopy(active.provider.authMode === "oauth" ? CAUSE.providerLoginExpired : CAUSE.providerAuth, this.settings.settingsLanguage));
    }
    return await this.withProductActivity(() => this.getPiProviderConfigurationService().generateText({
      draft: this.activePiProviderConfigurationDraft(active), systemPrompt: input.systemPrompt, userPrompt: input.userPrompt, timeoutMs: input.timeoutMs, maxTokens: 2_048
    }));
  }
  private async searchNoteCommentRelated(query: string, excludePath: string): Promise<{ path: string; title: string; excerpt: string }[]> {
    if (!this.noteCommentSearch) {
      const { VaultBodySearch, bindVaultBodySearchEvents } = await import("./knowledge-base/vault-body-search");
      const { getKnowledgeFolderBindings } = await import("./knowledge-base/root-paths");
      const vaultRoot = this.getVaultPath(), dataRoot = pluginDataDir(vaultRoot, this.getPluginDataDirName());
      const search = new VaultBodySearch(this.app, () => getKnowledgeFolderBindings(vaultRoot), { excludedRoots: () => [path.relative(vaultRoot, dataRoot).replace(/\\/gu, "/")] });
      const release = bindVaultBodySearchEvents(this.app, search);
      this.register(() => { release(); search.dispose(); });
      this.noteCommentSearch = search;
    }
    const result = await this.noteCommentSearch.search({ query, excludePaths: [excludePath], limit: 10 });
    return result.hits.map(hit => ({ path: hit.vaultRelativePath, title: hit.title, excerpt: hit.excerpt ?? "" }));
  }
  private async withProductActivity<T>(action: () => Promise<T>): Promise<T> {
    if (this.piRunConversations.size > 0 || this.productActivity.hasActivity) {
      // Tests call this with a bare host; settings may be absent there.
      throw new Error(pickErrorCopy(CAUSE.busyAnswering, (this.settings as Partial<CodexForObsidianSettings> | undefined)?.settingsLanguage));
    }
    return await this.productActivity.run(action);
  }

  getDeveloperModeService(): DeveloperModeService {
    if (!this.developerService) {
      this.developerService = new DeveloperModeService(this.developerMode, {
        getSystem: () => this.getCognitiveSystem(),
        vaultName: () => this.app.vault.getName(),
        foregroundBusy: () => this.developerMemoryChanging || this.piRunConversations.size > 0
          || this.piSubmittingConversations.size > 0 || this.productActivity.hasActivity,
        writable: () => this.settings.defaultPermission !== "read-only",
        withLocalActivity: (action) => this.withProductActivity(action),
        changeMemory: (action) => this.changeDeveloperMemory(action),
        latestBackup: async () => new MemoryDeveloperBackups(
          (await this.ensurePiLocalData()).personalMemory.layout.root
        ).latestResetPath()
      });
    }
    return this.developerService;
  }

  private async changeDeveloperMemory(action: "reset" | "restore"): Promise<DeveloperMemoryChange> {
    this.developerMode.require();
    if (this.developerMemoryChanging || this.piRunConversations.size > 0
      || this.piSubmittingConversations.size > 0 || this.cognitiveSystem?.engine.isRunning) {
      throw new Error("developer_mode_busy");
    }
    this.productActivity.beginSwitch();
    this.developerMemoryChanging = true;
    let stopped = false;
    try {
      const localData = this.piLocalData ?? await this.piLocalDataFlight;
      const cognitive = this.cognitiveSystem ?? await this.cognitiveSystemFlight;
      if (!localData || !cognitive) throw new Error("developer_memory_not_ready");
      if (cognitive.engine.isRunning) throw new Error("developer_mode_busy");
      await this.suspendPiProductionRuntime();
      await cognitive.dispose();
      stopped = true;
      this.cognitiveSystem = null;
      this.cognitiveSystemFlight = null;
      this.piLocalData = null;
      this.piLocalDataFlight = null;
      this.personalMemoryCorrection = null;
      const backups = new MemoryDeveloperBackups(localData.personalMemory.layout.root);
      this.developerMode.require();
      return await backups.change(action, async () => {
        const next = await PiLocalDataService.create(this, { recoverDeveloperChange: false });
        try {
          const system = await this.createCognitiveSystem(next);
          await system.dispose();
        } finally { await next.dispose(); }
      });
    } finally {
      // Failed backups/rolled-back changes still need fresh local references.
      // No Provider Runtime is started here; the next Chat builds it lazily.
      try {
        if (stopped && !this.piLocalData) {
          await this.recreateDeveloperMemoryReferences();
        }
      } finally {
        this.developerMemoryChanging = false;
        this.productActivity.endSwitch();
        this.getCodexView()?.refreshPersonalizationUi();
      }
    }
  }
  private async recreateDeveloperMemoryReferences(): Promise<void> {
    const next = await PiLocalDataService.create(this);
    try {
      this.cognitiveSystem = await this.createCognitiveSystem(next);
      this.piLocalData = next;
    } catch (error) {
      await next.dispose();
      throw error;
    }
  }
  async suspendPiProductionRuntime(): Promise<void> {
    await this.cancelAllPiConversationActivations();
    if (this.piRuntimeFlight) {
      await this.piRuntimeFlight.catch(() => undefined);
    }
    const current = this.piRuntimeBundle;
    this.piRuntimeBundle = null;
    this.piRuntimeFlight = null;
    this.piActivatedConversationId = null;
    this.piRunConversations.clear();
    await current?.runtime.shutdown();
  }
  async readEchoInkUserProfile() {
    return (await this.ensurePiLocalData()).personalMemory.readUserProfileControlSnapshot();
  }
  async saveEchoInkUserProfile(input: { profileKey: string; text: string; expectedRevision: number }) {
    const result = await (await this.ensurePiLocalData()).personalMemory.saveUserProfileFromUserControl(input);
    this.getCodexView()?.refreshPersonalizationUi();
    return result;
  }
  async deleteEchoInkUserProfile(input: { profileKey: string; expectedRevision: number }) {
    const result = await (await this.ensurePiLocalData()).personalMemory.deleteUserProfileFromUserControl(input);
    this.getCodexView()?.refreshPersonalizationUi();
    return result;
  }
  async getEchoInkPersonalMemoryState() {
    return await (await this.ensurePiLocalData()).personalMemory.readUserControlState();
  }
  async readEchoInkPersonalMemorySource(id: string, expectedRevision?: number) {
    return await (await this.ensurePiLocalData()).personalMemory.readUserControlSource(id, expectedRevision);
  }

  /** Desktop display identity comes only from the Agent registry. */
  getEchoInkAgentIdentityView(): AgentIdentityView {
    const registry = this.settings.agentRegistry;
    const page = this.settings.taskWorkspace.page;
    const id = page.kind === "list" ? page.agentId : this.settings.sessions.find(session => session.id === page.taskId)?.agentId;
    const agent = registry?.agents.find(agent => agent.id === (id ?? GENERAL_ASSISTANT_ID)) ?? registry?.agents[0];
    return Object.freeze({ displayName: agent?.name ?? DEFAULT_AGENT_DISPLAY_NAME, avatarUrl: agent ? resolveAgentAvatarUrl(agent.avatar) : null, personalityTemplateId: null });
  }

  async generateEchoInkPersonalMemoryCorrection(
    record: PersonalMemoryCorrectionRecord,
    correction: string,
    signal?: AbortSignal
  ) {
    return await this.withProductActivity(
      async () => await this.getPersonalMemoryCorrectionService()
        .generatePreview({ record, correction, signal })
    );
  }
  async applyEchoInkPersonalMemoryCorrection(input: Readonly<{
    targetId: string;
    title: string;
    content: string;
    recallWhen: string;
    recallUnless?: string;
    reason: string;
    expectedRevision: number;
  }>) {
    return await this.withProductActivity(async () =>
      await (await this.ensurePiLocalData()).personalMemory
        .supersedeFromUserCorrection(input)
    );
  }
  async exportEchoInkPersonalMemory() {
    return await (await this.ensurePiLocalData()).personalMemory.exportMemory();
  }
  async forgetEchoInkPersonalMemory(
    id: string,
    reason: string,
    expectedRevision: number
  ) {
    return await (await this.ensurePiLocalData()).personalMemory.forgetFromUserControl(
      id,
      reason,
      expectedRevision
    );
  }
  async restoreEchoInkPersonalMemory(id: string, expectedRevision: number) {
    return await (await this.ensurePiLocalData()).personalMemory.restoreForgotten(
      id,
      expectedRevision
    );
  }
  async getEchoInkKnowledgeMaintenancePreferenceState() {
    const stores = await this.resolveKnowledgeMaintenancePreferenceStores();
    return await stores.preferences.read();
  }
  async saveEchoInkKnowledgeMaintenancePreferences(
    content: string,
    expectedRevision: string
  ) {
    const stores = await this.resolveKnowledgeMaintenancePreferenceStores();
    return await stores.preferences.save({
      content,
      expectedRevision
    });
  }
  async buildRuntimeEchoInkResourceCatalog(use?: SkillCatalogUse): Promise<EchoInkResource[]> {
    return await this.getResourceCatalogService().buildRuntimeCatalog(use);
  }
  async requireAvailableEchoInkSkill(skillId: string, currentCatalog?: readonly EchoInkResource[]): Promise<Readonly<EchoInkResource>> {
    return requireAvailableEchoInkSkillResource(
      currentCatalog ?? await this.buildRuntimeEchoInkResourceCatalog("execution"),
      skillId
    );
  }
  async openEchoInkSkillSettings(skillId: string): Promise<void> {
    const resourceId = this.settings.resources.catalog.find((resource) =>
      resource.kind === "skill"
      && resource.metadata?.resourceId === skillId
    )?.id ?? `echoink-local:skill:${skillId}`;
    this.pendingSettingsResourceDetailId = resourceId;
    await this.openWorkspaceResourceSettings("skills");
  }
  consumeEchoInkSettingsResourceDetail(): string {
    const resourceId = this.pendingSettingsResourceDetailId;
    this.pendingSettingsResourceDetailId = "";
    return resourceId;
  }
  getSkillRuntimeCoordinator(): SkillRuntimeCoordinator {
    if (!this.skillRuntimeCoordinator) {
      this.skillRuntimeCoordinator = new SkillRuntimeCoordinator(
        this.getVaultPath(),
        { reviewLlm: () => this.createSkillReviewLlmPort(), content: this.getSkillContentResolver() }
      );
    }
    return this.skillRuntimeCoordinator;
  }
  getSkillContentResolver(): SkillContentResolver {
    if (!this.skillContentResolver) this.skillContentResolver = new SkillContentResolver({
      files: adapterSkillContentFiles(this.app.vault.adapter),
      cacheRoot: `${path.relative(this.getVaultPath(), pluginDataDir(this.getVaultPath(), this.getPluginDataDirName())).replace(/\\/gu, "/")}/skill-cache`,
      account: () => this.accountService, pluginVersion: this.manifest.version, platform: "desktop"
    });
    return this.skillContentResolver;
  }
  async readEchoInkBuiltinSkill(
    skillId: BuiltinSkillId
  ): Promise<BuiltinSkillRuntimeSnapshot> {
    return await this.getSkillRuntimeCoordinator().inspectBuiltinSkill(skillId);
  }
  async saveEchoInkBuiltinSkill(
    skillId: BuiltinSkillId,
    content: string
  ): Promise<BuiltinSkillRuntimeSnapshot> {
    return await this.getSkillRuntimeCoordinator()
      .saveBuiltinSkillContent(skillId, content);
  }
  async restoreEchoInkBuiltinSkill(
    skillId: BuiltinSkillId
  ): Promise<BuiltinSkillRuntimeSnapshot> {
    return await this.getSkillRuntimeCoordinator().restoreBuiltinSkill(skillId);
  }
  async readPersistedEchoInkResourceSnapshot(): Promise<
  CodexForObsidianSettings["resources"]> {
    return await this.getSettingsStore().readPersistedEchoInkResourceSnapshot();
  }
  async ensureEchoInkSkillResourcesLoaded(_force = false): Promise<EchoInkResource[]> {
    return enabledSkillResources(await this.buildRuntimeEchoInkResourceCatalog());
  }
  getVaultPath(): string { const adapter = this.app.vault.adapter as { basePath?: string; path?: string }; return adapter.basePath || adapter.path || ""; }
  getPluginDataDirName(): string {
    return pluginInstallDir(this.manifest, this.app.vault.configDir);
  }
  async loadSettings(): Promise<Readonly<SettingsLoadResult>> { return this.getSettingsStore().loadSettings(); }
  /** A sync tool rewrote data.json: take the shared settings, keep this device's own, refresh what is open. */
  async onExternalSettingsChange(): Promise<void> {
    try {
      if (!await this.getSettingsStore().reloadFromExternalChange()) return;
      this.notifyHomeSurfacesChanged();
      if (this.settingsTabInstance?.containerEl.isConnected) this.settingsTabInstance.display();
    } catch (error) { console.error("EchoInk external settings change could not be applied", error); }
  }
  private agentSettingsService?: AgentSettingsService;
  getAgentSettings(): AgentSettingsService { return this.agentSettingsService ??= new AgentSettingsService(this, this.getSettingsStore()); }
  async refreshAgentSettingsSurfaces(keys: readonly string[]): Promise<void> {
    if (keys.includes("selectionAsk")) this.selectionAskController?.refresh();
    if (keys.includes("noteComments")) this.noteComments?.refresh();
    if (keys.includes("autoArchiveDays")) this.autoArchive?.configure();
    if (keys.some(key => key.startsWith("show:") || key === "experts")) this.refreshWorkbenchNavigation();
    this.notifyHomeSurfacesChanged();
    for (const tab of this.settingsNavigationTargets()) if (tab.containerEl.isConnected) {
      if (keys.includes("settingsLanguage")) (tab as CodexSettingTab & { update?: () => void }).update?.();
      tab.display();
    }
  }
  async saveSettings(force = false, options: SettingsSaveOptions = {}): Promise<void> {
    await this.getSettingsStore().saveSettings(force, options);
    await this.life?.refreshCloudScope();
    this.selectionAskController?.refresh();
    this.noteComments?.refresh();
    this.autoArchive?.configure();
    await this.syncEchoInkMcp();
  }
  async persistPiNativeSettings(): Promise<void> {
    await this.getSettingsStore().saveSettings(true, {
      flushConversationStore: false
    });
  }
  async withEchoInkConversationMutation<R>(conversationId: string, action: () => Promise<R>): Promise<R> { return await this.getSettingsStore().withConversationMutation(conversationId, action); }
  async withEchoInkSettingsPersistenceAuthorityGate<R>(action: () => Promise<R>): Promise<R> { return await this.getSettingsStore().withSettingsPersistenceAuthorityGate(action); }
  async withEchoInkResourceMutation<R>(action: () => Promise<R>): Promise<R> { return await this.getSettingsStore().withResourceMutation(action); }
  async saveEchoInkResourceMutation(previous: CodexForObsidianSettings["resources"]): Promise<void> { await this.getSettingsStore().saveResourceMutation(previous); }
  async externalizeMessageText(message: ChatMessage, fullText: string): Promise<void> { return this.getSettingsStore().externalizeMessageText(message, fullText); }
  async readRawMessageText(rawRef: string): Promise<string> { return this.getSettingsStore().readRawMessageText(rawRef); }
  getKnowledgeSurfaceService(): EchoInkKnowledgeSurfaceService | null { return this.knowledgeBase; }
  readonly personalMemoryOptimization = createPersonalMemoryOptimization({
    repository: () => this.piLocalData?.personalMemory,
    canOptimize: () => this.settings.defaultPermission !== "read-only" && this.settings.defaultMode === "agent"
      && this.settings.mcpServer?.memory !== false && this.settings.memory?.useLongTermMemory !== false && !this.piLocalData?.memoryUnavailable,
    onCommitted: () => this.cognitiveSystem?.dreamStateStore.invalidate(),
    generate: (system, user, signal) => this.generateLifestyleText(system, user, 800, signal)
  });

  /** Local stores and the Vault journal are available without initializing a Provider. */
  getKnowledgeUpgradeLocalData(): Promise<PiLocalDataService> { return this.ensurePiLocalData(); }
  async readKnowledgeInitialActivities(): Promise<import("./knowledge-base/maintenance-activity").MaintenanceActivity[]> {
    const local = await this.ensurePiLocalData();
    const visible = new Set((await local.catalog.list({ statuses: ["active"] })).map(entry => entry.conversationId));
    return (await local.productRuns.listInitialMaintenanceRuns(visible))
      .map(run => projectMaintenanceInitialActivity(run.maintenanceActivity!, run.conversationId, run.productRunId));
  }
  private initializeKnowledgeActivityStatusBar(): void {
    if (!Platform.isDesktopApp) return;
    const source = this.getKnowledgeActivitySource();
    if (!source) return;
    const item = this.addStatusBarItem();
    item.classList.add("mod-clickable"); item.setAttribute("role", "button"); item.tabIndex = 0;
    let current: import("./knowledge-base/maintenance-activity").KnowledgeActivity | null = null;
    const open = () => {
      if (current?.originConversationId) void this.openTaskDetail(current.originConversationId);
      else if (current?.kind === "linking") void this.openKnowledgeLinkingDetails(current.id);
    };
    this.registerDomEvent(item, "click", open);
    this.registerDomEvent(item, "keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); } });
    this.register(source.subscribe(snapshot => {
      current = snapshot.primary;
      item.hidden = !current;
      if (!current) { item.textContent = ""; return; }
      const english = this.settings.settingsLanguage === "en";
      item.textContent = current.kind === "maintenance" ? maintenanceStatusBarText(current, english)
        : `EchoInk ${english ? "Knowledge links" : "知识关联"}：${maintenanceTaskStateLabel(current, english)}${current.task.total === null ? "" : ` ${current.task.processed}/${current.task.total}${english ? " pages" : " 页"}`}`;
      const detail = current.kind === "maintenance" ? maintenanceActivityText(current, english) : knowledgeLinkingProgressText(current.task, english);
      item.setAttribute("aria-label", detail);
    }));
  }
  getKnowledgeActivitySource(): import("./knowledge-base/maintenance-activity").KnowledgeActivitySource | undefined { return this.knowledgeBase?.activity; }
  async getKnowledgeLinkingIndex() { return (await this.ensurePiProductionRuntime()).knowledgeAgentIndex; }
  async queueKnowledgeLinking(targetPaths: readonly string[], sourcePaths: readonly string[] = [], taskId?: string, originConversationId?: string) { return await this.requireKnowledgeSurfaceService().linking.start("automatic", [...targetPaths], taskId, [...sourcePaths], originConversationId); }
  private pendingKnowledgeLinkingFocus = false;
  private pendingKnowledgeLinkingTaskId: string | null = null;
  async openKnowledgeLinkingDetails(taskId?: string): Promise<void> { this.pendingKnowledgeLinkingTaskId = taskId ?? null; this.pendingKnowledgeLinkingFocus = true; await this.openEchoInkKnowledgeSettings(); }
  consumeKnowledgeLinkingTaskId(): string | null { const id = this.pendingKnowledgeLinkingTaskId; this.pendingKnowledgeLinkingTaskId = null; return id; }
  consumeKnowledgeLinkingFocus(): boolean { const pending = this.pendingKnowledgeLinkingFocus; this.pendingKnowledgeLinkingFocus = false; return pending; }
  async getEchoInkKnowledgeInitializationState() {
    return await this.requireKnowledgeSurfaceService().getInitializationState();
  }
  async getEchoInkKnowledgeBaseStructure() {
    return await this.requireKnowledgeSurfaceService().getKnowledgeBaseStructure();
  }
  async restoreEchoInkKnowledgeBaseStructure(
    onProgress?: (progress: Readonly<KnowledgeBaseStructureRepairProgress>) => void
  ) {
    return await this.requireKnowledgeSurfaceService()
      .restoreKnowledgeBaseStructure(onProgress);
  }
  async startEchoInkKnowledgeInitialization(mode: KnowledgeInitializationMode) {
    return await this.requireKnowledgeSurfaceService().startInitialization(mode);
  }
  async assignEchoInkKnowledgeInitializationNote(
    sourcePath: string,
    role: KnowledgeInitializationRole
  ) {
    return await this.requireKnowledgeSurfaceService()
      .assignInitializationNote(sourcePath, role);
  }
  async assignManyEchoInkKnowledgeInitializationNotes(
    assignments: readonly KnowledgeInitializationAssignment[]
  ) {
    return await this.requireKnowledgeSurfaceService()
      .assignManyInitializationNotes(assignments);
  }
  async confirmEchoInkKnowledgeInitialization() {
    return await this.requireKnowledgeSurfaceService().confirmInitialization();
  }
  async continueEchoInkKnowledgeInitialization() {
    return await this.requireKnowledgeSurfaceService().continueInitialization();
  }
  async cancelEchoInkKnowledgeInitialization() {
    return await this.requireKnowledgeSurfaceService().cancelInitialization();
  }
  getReviewManager(): ReviewManager | null { return this.review; }
  private requireKnowledgeSurfaceService(): EchoInkKnowledgeSurfaceService {
    if (!this.knowledgeBase) throw new Error("知识库服务尚未就绪。");
    return this.knowledgeBase;
  }
  private getMcpBrokerService(): EchoInkMcpBrokerService {
    if (!this.mcpBrokerService) {
      this.mcpBrokerService = new EchoInkMcpBrokerService(this);
    }
    return this.mcpBrokerService;
  }
  private getMcpSettingsService(): EchoInkMcpSettingsService {
    if (!this.mcpSettingsService) {
      this.mcpSettingsService = new EchoInkMcpSettingsService(this);
    }
    return this.mcpSettingsService;
  }
  private getSettingsStore(): EchoInkSettingsStore {
    if (!this.settingsStore) this.settingsStore = new EchoInkSettingsStore(this);
    return this.settingsStore;
  }
  private getViewService(): EchoInkViewService {
    if (!this.viewService) this.viewService = new EchoInkViewService(this);
    return this.viewService;
  }
  private getResourceCatalogService(): EchoInkResourceCatalogService {
    if (!this.resourceCatalogService) {
      this.resourceCatalogService = new EchoInkResourceCatalogService(this);
    }
    return this.resourceCatalogService;
  }
  private getPiProviderConfigurationService():
  PiProviderConfigurationService {
    if (!this.piProviderConfigurationService) {
      this.piProviderConfigurationService =
        new PiProviderConfigurationService(this, {
          recordUsage: (event) => this.recordModelUsage(event),
          resolveOAuthAccessToken: async () =>
            await this.resolveOpenAICodexAccessToken(),
          resolveAccountToken: async () =>
            await this.resolveEchoInkAccountToken()
        });
    }
    return this.piProviderConfigurationService;
  }
  async recordModelUsage(event: UsageRequestEvent): Promise<void> {
    await this.usageStore?.recordUsage(event);
    // A 小echo turn changes the point balance; the server also tells us whether it fell back to auto.
    if (event.provider === "xiaoecho" && event.status === "completed") {
      const outcome = await this.accountService?.afterXiaoechoTurn(event.recordedAt).catch(() => null);
      if (outcome?.fallback && !event.xiaoechoFallback) new Notice(this.settings.settingsLanguage === "en"
        ? "The selected xiaoecho tier was unavailable; auto answered instead." : "增强线路暂不可用，已用 auto 回答。");
    }
  }
  /** Signed in ⇒ 小echo is listed; it becomes the default only when no usable default exists. */
  async ensureXiaoechoAfterSignIn(): Promise<void> {
    if (!this.accountService?.apiToken()) return;
    const probe = structuredClone(this.settings);
    if (!ensureXiaoechoProvider(probe)) return;
    const switched = probe.activeApiProviderId !== this.settings.activeApiProviderId || probe.defaultModel !== this.settings.defaultModel;
    try {
      await this.activateApiProviderSettings(settings => { ensureXiaoechoProvider(settings); }, switched ? "replace" : "preserve");
    } catch (error) { console.error("EchoInk could not add xiaoecho after sign-in", error); }
  }
  async refreshXiaoechoCatalog(force = false): Promise<void> {
    try { await this.xiaoechoCatalogService?.refresh(force); }
    catch (error) { console.error("EchoInk model catalog could not refresh", error); }
  }
  private startDecisionClient(): void {
    if (!membershipApiUrl || !this.accountService) return;
    const token = () => this.accountService?.apiToken() ?? null;
    const client = new DecisionClient({
      fetch: createDecisionFetch(membershipApiUrl), token,
      state: () => this.settings.smartJudgment,
      saveState: async state => { this.settings.smartJudgment = state; await this.saveSettings(); }
    });
    this.decisionClient = client;
    setDecisionClient(client);
    this.register(() => { setDecisionClient(null); this.decisionClient = null; });
    let lastToken = token();
    void client.refreshStatus();
    // Sign-in/out changes the entitlement; other account updates do not need a new /status.
    this.register(this.accountService.subscribe(() => { const next = token(); if (next !== lastToken) { lastToken = next; void client.refreshStatus(); } }));
  }
  /** 小echo signs requests with the EchoInk membership login; no API key is ever stored for it. */
  async resolveEchoInkAccountToken(): Promise<string> {
    const token = this.accountService?.apiToken();
    if (!token) throw new Error("provider_account_login_required");
    return token;
  }
  async generateWikiFolderNames(systemPrompt: string, userPrompt: string): Promise<string> {
    return await this.getPiProviderConfigurationService().generateText({
      draft: this.activePiProviderConfigurationDraft(), systemPrompt, userPrompt,
      timeoutMs: 60_000, maxTokens: 4_096
    });
  }
  createPdfReadingGenerator(draft: PiProviderConfigurationDraft = this.activePiProviderConfigurationDraft()) {
    const budget = Math.min(7000, Math.floor(Math.min(draft.contextWindow - draft.maxOutputTokens - 2000, draft.maxOutputTokens / 3)));
    if (budget < 500) throw new Error("当前模型的“单次输出上限”过低。请在 设置 → 模型服务 中打开该模型，调高“单次输出上限”。");
    return { maxSourceCharacters: budget, generate: async (systemPrompt: string, userPrompt: string, signal: AbortSignal) => {
      requireProPlugin(this.accountService ?? unavailableCapabilityAccess);
      // The current chat owns the activity; PdfReadingService serializes jobs.
      // Entering a second top-level activity here would reject our own Tool call.
      return this.getPiProviderConfigurationService().generateText({ draft, systemPrompt, userPrompt, signal, timeoutMs: 120_000, maxTokens: draft.maxOutputTokens });
    } };
  }
  englishDiaryProviderLabel(): string {
    try {
      const active = getEnglishDiaryApiProviderModel(this.settings);
      return `${active.provider.name} · ${active.model.id}`;
    } catch (error) {
      return error instanceof Error ? error.message : "请在英文日记设置中选择模型。";
    }
  }
  async setEnglishDiaryModel(providerSettingsId: string, modelId: string): Promise<void> {
    providerSettingsId = providerSettingsId.trim();
    modelId = modelId.trim();
    if (this.piRunConversations.size > 0 || this.piSubmittingConversations.size > 0) {
      throw new Error(pickErrorCopy(CAUSE.busyAnswering, this.settings.settingsLanguage));
    }
    this.productActivity.beginSwitch();
    try {
      if (providerSettingsId || modelId) {
        getEnglishDiaryApiProviderModel({ ...this.settings, englishDiary: {
          ...this.settings.englishDiary, providerSettingsId, modelId
        } });
      }
      const current = this.settings.englishDiary;
      if (current.providerSettingsId === providerSettingsId && current.modelId === modelId) return;
      const previous = { providerSettingsId: current.providerSettingsId, modelId: current.modelId,
        approvedProvider: current.approvedProvider };
      Object.assign(current, { providerSettingsId, modelId, approvedProvider: "" });
      try {
        await this.saveSettings(true, { flushConversationStore: false });
      } catch (error) {
        Object.assign(this.settings.englishDiary, previous);
        throw new Error(error instanceof SettingsPersistenceError && error.persistenceStatus === "unknown"
          ? "保存状态未能确认，请重载 EchoInk 后检查英文日记模型设置。"
          : "英文日记模型设置未保存，已保留原选择，请稍后重试。", { cause: error });
      }
    } finally {
      this.productActivity.endSwitch();
    }
  }
  async generateEnglishDiaryText(input: { systemPrompt: string; userPrompt: string; signal: AbortSignal }): Promise<string> {
    return this.withProductActivity(() => this.generateEnglishDiaryTextInRun(input));
  }
  private async generateEnglishDiaryTextInRun(input: { systemPrompt: string; userPrompt: string; signal: AbortSignal }): Promise<string> {
      requireProPlugin(this.accountService ?? unavailableCapabilityAccess);
      (this.accountService ?? unavailableCapabilityAccess).requireCapability("diary.explanation.generate");
      if (!this.settings.englishDiary.enabled) throw new Error("英文日记已停用。");
      if (input.signal.aborted) throw new Error("已取消，未发送日记内容。");
      const active = getEnglishDiaryApiProviderModel(this.settings);
      if (!apiProviderHasUsableCredential(active.provider, this.settings.openAICodexCredential)) {
        throw new Error(pickErrorCopy(active.provider.authMode === "oauth" ? CAUSE.providerLoginExpired : CAUSE.providerAuth, this.settings.settingsLanguage));
      }
      const draft = this.activePiProviderConfigurationDraft(active);
      const identity = JSON.stringify([draft.providerSettingsId, draft.providerId, draft.baseUrl, draft.modelId]);
      if (this.settings.englishDiary.approvedProvider !== identity) {
        let recipient: string = draft.providerId;
        try { if (draft.baseUrl) recipient = new URL(draft.baseUrl).origin; } catch { /* Provider validation reports invalid endpoints before sending. */ }
        const accepted = await confirmModal(this.app, "确认英文日记使用的模型", `本次使用 ${active.provider.name} · ${active.model.id}。\n接收方：${recipient}\n\n生成英文会发送你允许处理的日记段落；标记为“不发送”的段落始终留在本地。`, "确认并继续", "取消", { signal: input.signal });
        if (!accepted || input.signal.aborted) throw new Error("已取消，未发送日记内容。");
        requireProPlugin(this.accountService ?? unavailableCapabilityAccess);
        (this.accountService ?? unavailableCapabilityAccess).requireCapability("diary.explanation.generate");
        this.settings.englishDiary.approvedProvider = identity;
        await this.saveSettings(true);
      }
      if (input.signal.aborted || !this.settings.englishDiary.enabled) throw new Error("已取消，未发送日记内容。");
      requireProPlugin(this.accountService ?? unavailableCapabilityAccess);
      (this.accountService ?? unavailableCapabilityAccess).requireCapability("diary.explanation.generate");
      try {
        return await this.getPiProviderConfigurationService().generateText({
          draft, ...input, timeoutMs: 120_000, maxTokens: 12_000
        });
      } catch (error) {
        const failures: Record<string, string> = {
          provider_api_key_missing: pickErrorCopy(CAUSE.providerAuth, this.settings.settingsLanguage),
          provider_oauth_missing: pickErrorCopy(CAUSE.providerLoginExpired, this.settings.settingsLanguage),
          provider_model_invalid: pickErrorCopy(CAUSE.providerModelUnavailable, this.settings.settingsLanguage),
          provider_model_metadata_invalid: "英文日记所选模型的配置不完整。请在 设置 → 模型服务 中检查该模型。",
          provider_text_generation_aborted: "英文日记生成已取消。",
          provider_text_generation_timeout: pickErrorCopy(CAUSE.providerTimeout, this.settings.settingsLanguage)
        };
        throw new Error(failures[error instanceof Error ? error.message : ""]
          ?? "英文日记未能生成。请在 设置 → 模型服务 中点击“测试连接”排查后重试。", { cause: error });
      }
  }
  async prepareWikiFolderNamesForMaintenance(input: { initialization: boolean; assertActive(): void }): Promise<string> {
    if (this.settings.knowledgeBase.folderBindings) { input.assertActive(); return `当前目录用途：${JSON.stringify(projectedKnowledgeFolderRoles(this.settings.knowledgeBase.folderBindings, DESKTOP_KNOWLEDGE_ROOT_ROLES))}；维护只提炼本轮已选资料，不改名目录。${knowledgeFolderOrganizationPrompt(this.settings.knowledgeBase.folderBindings, DESKTOP_KNOWLEDGE_ROOT_ROLES)}`; }
    const result = await this.requireKnowledgeSurfaceService().optimizeFolderNames(undefined, input.initialization, { ...input, authorized: true });
    return `${result.message ?? `目录优化：改名 ${result.renamed.length}，跳过 ${result.skipped.length}。`}${JSON.stringify(result.skipped)}`;
  }
  private activePiProviderConfigurationDraft(
    active = getActiveApiProviderModel(this.settings)
  ): PiProviderConfigurationDraft {
    if (!active) throw new Error(pickErrorCopy(CAUSE.providerNotConfigured, this.settings.settingsLanguage));
    const { provider, model } = active;
    return {
      providerSettingsId: provider.id,
      providerId: normalizeApiProviderId(
        provider.providerId,
        provider.baseUrl,
        provider.name
      ),
      runtimeProviderId: provider.runtimeProviderId,
      apiProtocol: provider.apiProtocol,
      authMode: provider.authMode,
      baseUrl: provider.baseUrl,
      modelId: model.id,
      apiKey: "",
      toolCalling: model.toolCalling,
      imageInput: apiProviderModelSupportsImage(model),
      reasoning: model.reasoning,
      contextWindow: model.contextWindow,
      modelMaxTokens: model.modelMaxTokens,
      maxOutputTokens: model.maxOutputTokens
    };
  }
  private getOpenAICodexOAuthService(): OpenAICodexOAuthService {
    if (!this.openAICodexOAuthService) {
      this.openAICodexOAuthService = new OpenAICodexOAuthService(this);
    }
    return this.openAICodexOAuthService;
  }
  private getEditorTranslationService(): EditorTranslationService {
    if (!this.editorTranslation) {
      this.editorTranslation = new EditorTranslationService({
        generateEnglishTranslation: async (input) => {
          return await this.getPiProviderConfigurationService().generateText({
            draft: this.activePiProviderConfigurationDraft(),
            systemPrompt: input.systemPrompt,
            userPrompt: input.userPrompt,
            timeoutMs: input.timeoutMs,
            maxTokens: 4_096
          });
        }
      });
    }
    return this.editorTranslation;
  }

  /**
   * Cognitive system facade: personality templates, dreaming scheduler and
   * secondary facts. Created once per Vault against the Personal Memory repo.
   */
  async getCognitiveSystem(): Promise<CognitiveSystem> {
    if (this.developerMemoryChanging) throw new Error("developer_memory_changing");
    if (this.cognitiveSystem) return this.cognitiveSystem;
    if (!this.cognitiveSystemFlight) {
      const flight = (async () => {
        const localData = await this.ensurePiLocalData();
        const system = await this.createCognitiveSystem(localData);
        this.cognitiveSystem = system;
        this.getCodexView()?.refreshPersonalizationUi();
        return system;
      })();
      let tracked: Promise<CognitiveSystem>;
      tracked = flight.catch((error) => {
        if (this.cognitiveSystemFlight === tracked) this.cognitiveSystemFlight = null;
        throw error;
      });
      this.cognitiveSystemFlight = tracked;
    }
    return await this.cognitiveSystemFlight;
  }

  private async createCognitiveSystem(localData: PiLocalDataService): Promise<CognitiveSystem> {
    localData.assertMemoryAvailable();
    let mobileQuoteReader: MobileMemoryQuoteReader | undefined;
    const mobileQuotes = () => mobileQuoteReader ??= new MobileMemoryQuoteReader(this.app.vault.adapter,
      `${this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`}/mobile`, localData.catalog.vaultId);
    const system = await CognitiveSystem.create({
      repository: localData.personalMemory,
      originalQuotes: new MemoryOriginalQuoteReader(localData.catalog, localData.productRuns, {
        source: source => mobileQuotes().source(source), experience: experience => mobileQuotes().experience(experience)
      }),
      llm: () => this.createDreamLlmPort(),
      // The same Memory/Dream gates apply to scheduled and manual runs.
      getDreamConfig: () => ({
        enabled: !this.developerMemoryChanging && this.settings.memory.dreamEnabled && this.settings.memory.useLongTermMemory,
        runsPerDay: this.settings.memory.dreamRunsPerDay
      }),
      registerInterval: (handle) => this.registerInterval(handle)
    });
    system.startDreamScheduler();
    return system;
  }

  /** One-shot dream LLM port; null when no Provider is configured. */
  private createDreamLlmPort(): DreamLlmPort | null {
    const active = getActiveApiProviderModel(this.settings);
    if (!active) return null;
    return {
      inputTokenBudget: active.model.contextWindow,
      call: async (input) => await this.getPiProviderConfigurationService().generateText({
        draft: this.activePiProviderConfigurationDraft(),
        systemPrompt: input.systemPrompt,
        userPrompt: input.userPrompt,
        timeoutMs: 120_000,
        signal: input.signal,
        reportRateLimit: true,
        requestId: input.requestId,
        runId: input.runId,
        stepId: input.stepId,
        turn: input.turn,
        onUsage: input.onUsage,
        maxTokens: input.maxTokens
      })
    };
  }

  /** Independent post-task Skill review; unavailable without a configured Provider. */
  createSkillReviewLlmPort(): DreamLlmPort | null {
    return this.createDreamLlmPort();
  }

  diaryOrganizerBusy(): boolean {
    return this.developerMemoryChanging || this.piRunConversations.size > 0
      || this.piSubmittingConversations.size > 0 || this.productActivity.hasActivity
      || this.cognitiveSystem?.engine.isRunning === true;
  }

  async generateDiaryOrganizerText(systemPrompt: string, userPrompt: string, signal: AbortSignal): Promise<string> {
    if (!getActiveApiProviderModel(this.settings)) throw new Error(pickErrorCopy(CAUSE.providerNotConfigured, this.settings.settingsLanguage));
    return this.getPiProviderConfigurationService().generateText({
      draft: this.activePiProviderConfigurationDraft(), systemPrompt, userPrompt,
      timeoutMs: 120_000, maxTokens: 6000, signal
    });
  }

  async generateLifestyleText(systemPrompt: string, userPrompt: string, maxTokens = 1400, signal?: AbortSignal): Promise<string> {
    if (!getActiveApiProviderModel(this.settings)) throw Object.assign(
      new Error(pickErrorCopy(CAUSE.providerNotConfigured, this.settings.settingsLanguage)), { generationCode: "provider_not_configured" });
    return await this.withProductActivity(async () => await this.getPiProviderConfigurationService().generateText({
      draft: this.activePiProviderConfigurationDraft(),
      systemPrompt,
      userPrompt,
      timeoutMs: 120_000,
      maxTokens,
      signal
    }));
  }

  private getPersonalMemoryCorrectionService(): PersonalMemoryCorrectionService {
    if (!this.personalMemoryCorrection) {
      this.personalMemoryCorrection = new PersonalMemoryCorrectionService({
        generateCorrection: async (input) => {
          return await this.getPiProviderConfigurationService().generateText({
            draft: this.activePiProviderConfigurationDraft(),
            systemPrompt: input.systemPrompt,
            userPrompt: input.userPrompt,
            timeoutMs: input.timeoutMs,
            maxTokens: 2_048,
            signal: input.signal
          });
        }
      });
    }
    return this.personalMemoryCorrection;
  }

  private async resolveKnowledgeMaintenancePreferenceStores() {
    const vaultRootPath = await fsp.realpath(this.getVaultPath());
    const rawPluginDataRootPath = pluginDataDir(
      vaultRootPath,
      this.getPluginDataDirName()
    );
    await fsp.mkdir(rawPluginDataRootPath, { recursive: true, mode: 0o700 });
    const pluginDataRootPath = await fsp.realpath(rawPluginDataRootPath);
    const privateKnowledgeRootPath = path.join(
      pluginDataRootPath,
      "pi-agent-product-v1",
      "knowledge"
    );
    return Object.freeze({
      preferences: new KnowledgeMaintenancePreferenceRepository(
        privateKnowledgeRootPath
      )
    });
  }

  private async initializePiLocalData(): Promise<void> {
    try {
      await this.ensurePiLocalData();
    } catch (error) {
      console.error("EchoInk 本地数据初始化失败", error);
    }
  }

  private queuePiConversationActivation(
    previousConversationId: string | null,
    conversationId: string,
    options: ActivatePiNativeConversationOptions = {},
    isStillCurrent?: () => boolean
  ): PiConversationActivationTask {
    const task: PiConversationActivationTask = {
      generation: ++this.piConversationActivationGeneration,
      ...(isStillCurrent ? { isStillCurrent } : {}),
      cancelled: false,
      promise: Promise.resolve()
    };
    const previousLane = this.piConversationActivationLane;
    task.promise = previousLane
      .then(async () => {
        if (!this.isCurrentPiConversationActivation(task)) return;
        const previousActiveConversationId =
          this.piActivatedConversationId
          ?? (
            previousConversationId
            && previousConversationId !== conversationId
              ? previousConversationId
              : null
          );
        if (!this.piProviderCanActivateAgentSession()) {
          const bundle = this.piRuntimeBundle;
          if (previousActiveConversationId && bundle) {
            try {
              await bundle.runtime.releaseConversationIfIdle(
                previousActiveConversationId
              );
            } finally {
              if (
                this.piActivatedConversationId
                === previousActiveConversationId
              ) {
                this.piActivatedConversationId = null;
              }
            }
          } else if (
            this.piActivatedConversationId === previousActiveConversationId
          ) {
            this.piActivatedConversationId = null;
          }
          return;
        }

        const bundle = await this.ensurePiProductionRuntime();
        if (!this.isCurrentPiConversationActivation(task)) return;

        if (
          previousActiveConversationId
          && previousActiveConversationId !== conversationId
        ) {
          this.piActivatedConversationId = null;
          await bundle.runtime.switchConversation(
            previousActiveConversationId,
            conversationId,
            options
          );
        } else {
          await bundle.runtime.activateConversation(conversationId, options);
        }
        this.piActivatedConversationId = conversationId;

        if (!this.isCurrentPiConversationActivation(task)) {
          try {
            await bundle.runtime.releaseConversationIfIdle(conversationId);
          } finally {
            if (this.piActivatedConversationId === conversationId) {
              this.piActivatedConversationId = null;
            }
          }
        }
      })
      .finally(() => {
        if (this.piConversationActivationTasks.get(conversationId) === task) {
          this.piConversationActivationTasks.delete(conversationId);
        }
      });
    this.piConversationActivationTasks.set(conversationId, task);
    this.piConversationActivationLane = task.promise.then(
      () => undefined,
      () => undefined
    );
    void task.promise.catch(() => undefined);
    return task;
  }

  private isCurrentPiConversationActivation(
    task: Readonly<PiConversationActivationTask>
  ): boolean {
    return !task.cancelled
      && task.generation === this.piConversationActivationGeneration
      && task.isStillCurrent?.() !== false;
  }

  private async waitForPiConversationActivation(
    conversationId: string
  ): Promise<void> {
    // Selection activation is an optimization, not permission to send. A
    // background queue may submit after the user has opened another conversation.
    const pending = this.piConversationActivationTasks.get(conversationId);
    if (pending) await pending.promise.catch(() => undefined);
  }

  private async cancelPiConversationActivation(
    conversationId: string,
    waitForSettlement = true
  ): Promise<void> {
    const task = this.piConversationActivationTasks.get(conversationId);
    if (!task) return;
    task.cancelled = true;
    if (waitForSettlement) {
      await task.promise.catch(() => undefined);
    }
  }

  private async cancelAllPiConversationActivations(): Promise<void> {
    for (const task of this.piConversationActivationTasks.values()) {
      task.cancelled = true;
    }
    await this.piConversationActivationLane;
  }

  private async ensurePiLocalData(): Promise<PiLocalDataService> {
    if (this.developerMemoryChanging) throw new Error("developer_memory_changing");
    if (this.piLocalData) return this.piLocalData;
    if (this.piLocalDataFlight) return await this.piLocalDataFlight;
    const flight = PiLocalDataService.create(this)
      .then(async (localData) => {
        this.piLocalData = localData;
        for (const entry of await localData.catalog.list()) {
          if (!["running", "waiting"].includes(entry.taskStatus ?? "") || entry.status === "deleted") continue;
          await this.setPiConversationTaskMetadata(entry.conversationId, { taskStatus: "interrupted", taskInterruptedAt: entry.taskInterruptedAt ?? entry.taskMetadataUpdatedAt ?? entry.updatedAt, taskCompletedAt: undefined, pendingResponse: undefined })
            .catch(error => console.warn("Interrupted conversation state could not be saved", error));
        }
        return localData;
      })
      .finally(() => {
        if (this.piLocalDataFlight === flight) {
          this.piLocalDataFlight = null;
        }
      });
    this.piLocalDataFlight = flight;
    return await flight;
  }

  async getVaultMemoryNotice() { return (await this.ensurePiLocalData()).memoryNotice; }

  async getVaultMemoryError() { return (await this.ensurePiLocalData()).memoryError; }

  async resolveVaultMemory(action: "adopt" | "reset" | "retry"): Promise<void> {
    const local = await this.ensurePiLocalData();
    const cognitive = this.cognitiveSystem ?? await this.cognitiveSystemFlight?.catch(() => null);
    if (this.developerMemoryChanging || this.piRunConversations.size || this.piSubmittingConversations.size
      || this.productActivity.hasActivity || cognitive?.engine.isRunning) {
      throw new Error(pickErrorCopy(CAUSE.busyAnswering, this.settings.settingsLanguage));
    }
    this.productActivity.beginSwitch();
    this.developerMemoryChanging = true;
    try {
      await this.suspendPiProductionRuntime();
      await cognitive?.dispose();
      this.cognitiveSystem = null;
      this.cognitiveSystemFlight = null;
      this.personalMemoryCorrection = null;
      if (action === "retry") await local.retryMemory();
      else await local.resolveMemory(action);
      this.cognitiveSystem = await this.createCognitiveSystem(local);
    } finally {
      this.developerMemoryChanging = false;
      this.productActivity.endSwitch();
      this.getCodexView()?.refreshPersonalizationUi();
      this.notifyHomeSurfacesChanged();
    }
  }

  private async settlePiRuntimeFlight(): Promise<void> {
    await this.piRuntimeFlight?.catch(() => undefined);
  }

  private piProviderCanActivateAgentSession(): boolean {
    const provider = getActiveApiProvider(this.settings);
    return Boolean(provider && apiProviderHasUsableCredential(
      provider,
      this.settings.openAICodexCredential
    ));
  }

  private async ensurePiProductionRuntime(): Promise<PiProductionRuntimeBundle> {
    if (this.developerMemoryChanging) throw new Error("developer_memory_changing");
    if (this.piRuntimeBundle) return this.piRuntimeBundle;
    if (this.piRuntimeFlight) return await this.piRuntimeFlight;
    const flight = this.ensurePiLocalData()
      .then(async (localData) => {
        localData.assertMemoryAvailable();
        return await createPiProductionRuntimeBundle(this, localData);
      })
      .then((bundle) => {
        this.piRuntimeBundle = bundle;
        return bundle;
      })
      .finally(() => {
        if (this.piRuntimeFlight === flight) {
          this.piRuntimeFlight = null;
        }
      });
    this.piRuntimeFlight = flight;
    return await flight;
  }
}
