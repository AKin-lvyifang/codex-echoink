import { pendingDiaryWrite } from "../diary-organizer/journal-writer";
import { CAUSE } from "../core/error-copy";
import { isUndeletableAgent } from "../agents/types";
import { JournalFormatService } from "../home/journal-format-service";
import { loadNativeJournalSettings } from "../home/native-journal";
import type { MobileEnglishDiaryPort } from "./english-diary-contracts";
import { MobileEnglishDiaryService } from "./english-diary-service";
import type { MobileKnowledgePagePort } from "./knowledge-page-contracts";
import { MobileKnowledgePageService } from "./knowledge-page-service";
import type { MobileKnowledgeFoldersPort } from "./knowledge-folders-contracts";
import { MobileKnowledgeFoldersService } from "./knowledge-folders-service";
import type { MobileModulePort } from "./module-contracts";
import { MobileModuleService } from "./module-service";
import { classifyKnowledgePath, emptyKnowledgeFolderBindings, knowledgeFolderIssues, normalizeKnowledgeFolderBindings, type KnowledgeFolderBindings } from "../knowledge-base/folder-bindings";
import type { KnowledgeMaintenanceRecord } from "../knowledge-base/maintenance-record";
import { sha256Hex } from "../utils/sha256";
import { ECHOINK_DEFAULT_KNOWLEDGE_MAINTENANCE_PREFERENCES } from "../core/knowledge-preferences-default";
import { TFolder, TFile, type App, type EventRef } from "obsidian";
import type { HomeHost } from "../home/home-host";
import { EchoInkTodoStore } from "../home/todo-store";
import { HomeActivityCore } from "../home/home-activity-core";
import { subscribeVaultFileChanges } from "../platform/vault-events";
import { BUILTIN_SKILLS } from "../harness/resources/builtin-skills";
import { SkillContentResolver, adapterSkillContentFiles, SKILL_PRODUCT_RULES } from "../harness/resources/skill-content";
import type { AccountService } from "../membership/account-service";
import { Platform } from "obsidian";
import { resolveKnowledgePathFromRoots } from "../knowledge-base/root-paths-core";
import type { MobileSettings } from "./settings";
import type { AgentModuleId, AgentRegistry } from "../agents/types";
import type { MobileQueuedTurn } from "./task-contracts";
import { MobileCapabilityPolicy } from "./capability-policy";
import { isMobileDataConflict, MobileDataConflictError, MobileTaskFileChanged, type MobileStore } from "./store";
import type { MobileExpertRunContext, MobileRuntime } from "./runtime";
import type { MobileWorkspace } from "./workspace";
import type { CapabilityAccess } from "../membership/types";
import { mobileGenerateText } from "./transport";
import { selectedModel, validateMobileProvider } from "./settings";
import { requestUrl } from "obsidian";
import { EchoInkHomeView, VIEW_TYPE_ECHOINK_HOME } from "../home/home-view";
import { MobileLifestyleService } from "./finance";
import type { MobileSettingsRoute } from "../ui/mobile/settings-pages";
import type { MobileAgentProfile } from "../harness/memory/mobile-profile-protocol";
import { MobileAgentRegistryService } from "./agent-registry-service";
import { getDecisionClient } from "../membership/decision-client";
import { judgeMobileTurn, mobileSkillDecision, recentMessageTexts } from "./decision-turn";
import { reportPreparation, type PreparationObserver } from "../types/composer-submission";
import type { AgentTemplateId } from "../harness/memory/agent-templates";
import type { AgentAvatarState } from "../harness/memory/agent-identity-model";
import { defaultAgentIdentityState } from "../harness/memory/agent-identity-model";
import { MobileCapabilitiesService } from "./capabilities";
import type { MobileRequest, MobileUsageObserver } from "./transport";
import { MobileMemoryService } from "./memory-service";
import { ExpertContentService, adapterExpertContentFiles } from "../experts/service";
import { expertLocalSkillPrompt, expertSkillOptions, planExpertSkills } from "../experts/prompt";
import { redactEchoInkLocalSecretsV1 } from "../security/local-secrets";
import { hireExpert, dismissExpert, rememberExpertConversation } from "../agents/expert-lifecycle";
import { isCommunityExpertAgent } from "../agents/types";
import { isAgentHired, isExpertAgent } from "../agents/persona";
import { createObsidianWorkspaceService, type WorkspaceService } from "../workspace/service";

export interface MobileServicesHost {
  app: App;
  settings: MobileSettings;
  store: MobileStore;
  runtime: MobileRuntime;
  navigation: MobileWorkspace;
  accountService?: CapabilityAccess;
  getSkillAccountService?(): AccountService | undefined;
  manifest?: { version: string };
  /** Test transports are explicit; production always uses Obsidian requestUrl. */
  capabilityRequest?: MobileRequest;
  saveSettings(candidateRegistry?: AgentRegistry): Promise<void>;
  registerEvent(event: EventRef): void;
  showPage(page: MobileSettingsRoute): Promise<void>;
  openModule?(module: AgentModuleId): Promise<void>;
  openExpertHall?(aboutId?: string): Promise<void>;
  openExpertConversation?(agentId: string, conversationId: string): Promise<void>;
  openWorkspacePreview?(path: string): Promise<void>;
}
export class MobileServices implements HomeHost {
  readonly modules: MobileModulePort;
  readonly knowledgeFolders: MobileKnowledgeFoldersPort;
  readonly knowledgePage: MobileKnowledgePagePort;
  readonly englishPage: MobileEnglishDiaryPort;
  readonly app: App;
  readonly homeActivity: HomeActivityCore;
  private disposeActivityVault?: () => void;
  private preferenceRoot: string;
  private readonly todos: EchoInkTodoStore;
  private capabilitiesService?: MobileCapabilitiesService;
  private memoryService?: MobileMemoryService;
  private skillContentResolver?: SkillContentResolver;
  private expertContentService?: ExpertContentService;
  private workspaceService?: WorkspaceService;
  get experts(): ExpertContentService {
    return this.expertContentService ??= new ExpertContentService({ files: adapterExpertContentFiles(this.app.vault.adapter),
      cacheRoot: `${this.preferenceRoot}/expert-cache`, account: () => this.host.getSkillAccountService?.(),
      pluginVersion: this.host.manifest?.version ?? "0.0.0", platform: Platform.isIosApp ? "ios" : "android" });
  }
  get workspace(): WorkspaceService { return this.workspaceService ??= createObsidianWorkspaceService(this.app); }
  async openExpertHall(): Promise<void> {
    if (!this.host.openExpertHall) throw new Error("专家入口尚未就绪，请重新打开插件。");
    await this.host.openExpertHall();
  }
  async showExpertAbout(agentId: string): Promise<void> {
    const agent = this.settings.agentRegistry.agents.find(agent => agent.id === agentId);
    if (!isExpertAgent(agent) || !this.host.openExpertHall) throw new Error("专家不存在。");
    await this.host.openExpertHall(agent.expert.expertId);
  }
  async openWorkspacePreview(path: string): Promise<void> {
    if (!this.host.openWorkspacePreview) throw new Error("预览入口尚未就绪，请重新打开插件。");
    await this.host.openWorkspacePreview(path);
  }
  async hireExpert(expertId: string): Promise<void> {
    const report = this.experts.hireReporter(expertId);
    const pack = await this.experts.resolve(expertId); pack.assertAvailable();
    const before = await this.profileProtocol.snapshot();
    await this.profileProtocol.updateExpert(registry => { pack.assertAvailable(); hireExpert(registry, pack); }, before.version);
    report();
    this.host.runtime.unblockAgent(`expert-${expertId}`); await this.refreshAgentIdentity();
  }
  async openExpert(agentId: string): Promise<void> {
    if (!this.host.openExpertConversation) throw new Error("专家对话入口尚未就绪，请重新打开插件。");
    const before = await this.profileProtocol.snapshot();
    const agent = before.registry.agents.find(agent => agent.id === agentId);
    if (!isExpertAgent(agent) || !isAgentHired(agent)) throw new Error("此专家已解聘，请重新聘请。");
    const previous = agent.expert.lastConversationId ? this.host.store.getSession(agent.expert.lastConversationId) : undefined;
    const recent = previous?.agentId === agentId && !previous.archivedAt ? previous
      : this.host.store.state.sessions.filter(task => task.agentId === agentId && !task.archivedAt).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    const session = recent ?? await this.host.store.createSession(agentId);
    await this.profileProtocol.updateExpert(registry => {
      const current = registry.agents.find(agent => agent.id === agentId);
      if (!isExpertAgent(current) || !isAgentHired(current)) throw new Error("此专家已解聘，请重新聘请。");
      current.expert.lastConversationId = session.id;
      for (const event of current.expert.events) if (event.id !== "disclosure" && !event.conversationId) event.conversationId = session.id;
    }, before.version);
    await this.host.openExpertConversation(agentId, session.id);
  }
  async dismissExpert(agentId: string, version?: string): Promise<void> {
    const before = await this.profileProtocol.snapshot();
    if (version && before.version !== version) throw new Error("Agent 配置已变化，请重新读取后再编辑。");
    if (!isExpertAgent(before.registry.agents.find(agent => agent.id === agentId))) throw new Error("专家不存在。");
    try {
      await this.host.runtime.stopAgent(agentId);
      const stopped = await this.profileProtocol.snapshot();
      await this.profileProtocol.updateExpert(registry => { dismissExpert(registry, agentId); }, stopped.version);
      await this.refreshAgentIdentity();
    } finally { this.host.runtime.unblockAgent(agentId); }
  }
  private async prepareExpertContext(sessionId: string, turn: MobileQueuedTurn): Promise<MobileExpertRunContext | undefined> {
    const agent = this.settings.agentRegistry.agents.find(agent => agent.id === turn.agentSnapshot.agentId);
    if (!isExpertAgent(agent)) return undefined;
    if (!isAgentHired(agent) || agent.expert.expertId !== turn.agentSnapshot.expertId) throw new Error("专家身份已变化或已解聘。");
    const pack = await this.experts.resolve(agent.expert.expertId, isCommunityExpertAgent(agent)); pack.assertAvailable();
    const current = await this.profileProtocol.snapshot();
    const live = current.registry.agents.find(item => item.id === agent.id);
    if (!isExpertAgent(live) || !isAgentHired(live)) throw new Error("专家已解聘。");
    if (live.expert.packageVersion !== pack.version || live.expert.disclosure !== pack.disclosure || pack.meta.source === "community" && live.expert.source !== "community") await this.profileProtocol.updateExpert(registry => {
      const latest = registry.agents.find(item => item.id === agent.id);
      if (!isExpertAgent(latest) || !isAgentHired(latest)) throw new Error("专家已解聘。");
      pack.assertAvailable(); hireExpert(registry, pack);
    }, current.version);
    const assertAvailable = () => {
      pack.assertAvailable();
      const latest = this.settings.agentRegistry.agents.find(item => item.id === agent.id);
      if (!isExpertAgent(latest) || !isAgentHired(latest) || latest.expert.expertId !== pack.id || latest.expert.packageVersion !== pack.version) throw new Error("专家身份、版本或聘用状态已变化，本次任务已停止。");
    };
    assertAvailable();
    const options = expertSkillOptions(pack.skillOptions(), await this.capabilities.skillDecisionOptions(agent.id).catch(() => []));
    const judged = getDecisionClient()?.ready() ? await judgeMobileTurn({ turnId: turn.id, sessionId, text: turn.text,
      recent: this.decisionRecent(this.host.store.getSession(sessionId)?.messages ?? [], turn.text), skills: options }) : null;
    const { selectedPackageSkillIds, localSkillIds } = planExpertSkills(options, { text: turn.text, decidedSkillId: judged?.skill?.id });
    const skills = localSkillIds.length ? await this.capabilities.resolveRunSkills(sessionId, agent.id, turn.text, localSkillIds) : [];
    const localPrompt = expertLocalSkillPrompt(skills.map(({ id, content }) => ({ id, content: redactEchoInkLocalSecretsV1(content) })));
    assertAvailable();
    return { prompt: `${pack.buildTransientPrompt({ text: turn.text, selectedPackageSkillIds })}${localPrompt}\n首次视角声明由产品在会话中展示，不重复声明。`, packageVersion: pack.version, assertAvailable,
      recordConversation: async () => {
        assertAvailable(); const snapshot = await this.profileProtocol.snapshot();
        await this.profileProtocol.updateExpert(registry => { assertAvailable(); rememberExpertConversation(registry, agent.id, sessionId, turn.createdAt); }, snapshot.version);
      } };
  }
  get skillContent(): SkillContentResolver {
    return this.skillContentResolver ??= new SkillContentResolver({ files: adapterSkillContentFiles(this.app.vault.adapter),
      cacheRoot: `${this.preferenceRoot}/skill-cache`, account: () => this.host.getSkillAccountService?.(),
      pluginVersion: this.host.manifest?.version ?? "0.0.0", platform: Platform.isIosApp ? "ios" : "android" });
  }
  private usage?: MobileUsageObserver;
  get usageObserver(): MobileUsageObserver | undefined { return this.usage; }
  setUsage(observer: MobileUsageObserver): void { this.usage = observer; this.memory.setUsage(observer); }
  get memory(): MobileMemoryService {
    if (!this.memoryService) {
      this.memoryService = new MobileMemoryService({ adapter: this.app.vault.adapter, storageRoot: `${this.preferenceRoot}/pi-agent-product-v1`, store: this.host.store, settings: () => this.settings,
        saveSettings: () => this.host.saveSettings(), request: this.host.capabilityRequest ?? requestUrl, changed: () => this.host.runtime.onChange(), isBusy: id => this.host.runtime.isBusy(id) });
      this.host.store.bindCanonicalMemory(() => this.memoryService!.recordsForRuntime());
    }
    return this.memoryService;
  }
  get capabilities(): MobileCapabilitiesService {
    return this.capabilitiesService ??= new MobileCapabilitiesService({ adapter: this.app.vault.adapter, settings: () => this.settings,
      saveSettings: () => this.host.saveSettings(), agents: this.profileProtocol, request: this.host.capabilityRequest, skillContent: this.skillContent,
      policy: agentId => new MobileCapabilityPolicy({ app: this.app, store: this.host.store, settings: () => this.settings, agentId, proAccess: () => this.host.accountService }) });
  }
  agentIdentity = defaultAgentIdentityState();
  private readonly identityListeners = new Set<() => void>();
  private profileProtocol: MobileAgentRegistryService;
  /** The existing serialized Registry writer, shared by both device adapters. */
  get agents(): MobileAgentRegistryService { return this.profileProtocol; }
  subscribeIdentity(listener: () => void) { this.identityListeners.add(listener); return () => { this.identityListeners.delete(listener); }; }
  async readAgentProfile(): Promise<MobileAgentProfile> { return this.profileProtocol.profile(); }
  async saveAgentProfile(change: { identity?: { displayName: string; avatar: AgentAvatarState }; templateId?: AgentTemplateId }, version: string) {
    const profile = await this.profileProtocol.save(change, version); this.agentIdentity = profile.identity;
    this.identityListeners.forEach(listener => listener()); this.host.runtime.onChange(); return profile;
  }
  async removeAgent(agentId: string, version: string): Promise<void> {
    if (isUndeletableAgent(agentId)) throw new Error("总助和通才不能删除。");
    const before = await this.profileProtocol.snapshot();
    if (isExpertAgent(before.registry.agents.find(agent => agent.id === agentId))) throw new Error("专家请使用解聘，聊天记录会保留。");
    if (before.version !== version) throw new Error("Agent 配置已变化，请重新读取后再编辑。");
    try {
      await this.host.runtime.stopAgent(agentId);
      if ((await this.profileProtocol.snapshot()).version !== version) throw new Error("Agent 配置已变化，请重新读取后再编辑。");
      await this.host.store.handoffAgentTasks(agentId);
      await this.profileProtocol.removeAgent(agentId, version);
      await this.refreshAgentIdentity();
    } finally { this.host.runtime.unblockAgent(agentId); }
  }
  async refreshAgentIdentity() {
    this.agentIdentity = (await this.profileProtocol.profile()).identity;
    this.identityListeners.forEach(listener => listener()); this.host.runtime.onChange();
  }
  readonly homeUnavailableReason = "移动端尚未接通知识健康扫描；笔记数量来自当前笔记库";
  constructor(private host: MobileServicesHost, readonly directory: string) {
    this.app = host.app; this.preferenceRoot = directory.replace(/\/mobile$/u, "");
    host.runtime.setCapabilities(() => this.capabilities);
    host.runtime.setMemory?.(() => this.memory);
    host.runtime.setModules?.(() => this.modules);
    const adapter = this.app.vault.adapter; this.profileProtocol = new MobileAgentRegistryService(adapter, host.settings, registry => host.saveSettings(registry), () => `${this.preferenceRoot}/pi-agent-product-v1/.echoink`);
    host.runtime.setExpertContext?.((id, turn) => this.prepareExpertContext(id, turn));
    this.homeActivity = new HomeActivityCore({ read: async () => await adapter.exists(`${directory}/home-activity.json`) ? adapter.read(`${directory}/home-activity.json`) : null,
      write: bytes => adapter.write(`${directory}/home-activity.json`, bytes) });
    this.todos = new EchoInkTodoStore(this, () => this.settings.mobileUi.todoSourcePath);
    this.modules = new MobileModuleService(this, host.store);
    this.knowledgeFolders = new MobileKnowledgeFoldersService(this);
    this.knowledgePage = new MobileKnowledgePageService(this);
    this.englishPage = new MobileEnglishDiaryService(this, this.host.capabilityRequest ?? requestUrl);
  }
  private journalFormatService?: JournalFormatService;
  get journalFormats(): JournalFormatService {
    return this.journalFormatService ??= new JournalFormatService(this.app, {
      directory: this.preferenceRoot, settings: () => this.settings,
      model: () => { const active = selectedModel(this.settings); return active && (active.provider.apiKey || active.provider.authMode !== "api-key") ? active.model.displayName || active.model.id : null; },
      generate: (system, user, signal) => this.generateLifestyleText(system, user, 1200, signal),
      changed: () => { this.settingsChanged(); this.notifyHomeSurfacesChanged(); }
    });
  }
  get settings() { return this.host.settings; }
  registerEvent(event: EventRef) { this.host.registerEvent(event); }
  async saveSettings() { await this.host.saveSettings(); this.settingsChanged(); }
  settingsChanged(): void { (this.knowledgePage as MobileKnowledgePageService).invalidate(); (this.englishPage as MobileEnglishDiaryService).settingsChanged(); }
  suspendEnglishDiary(): void { (this.englishPage as MobileEnglishDiaryService).cancelWorkspace(); }
  getTodoStore() { return this.todos; }
  getKnowledgeSurfaceService() { return null; }
  private async initializeTaskData(initialize: () => Promise<void>): Promise<void> {
    try { await initialize(); }
    catch (error) {
      if (error instanceof MobileTaskFileChanged) return;
      // The legacy Registry reader predates the typed storage boundary. Match
      // only its explicit format/version refusal, never arbitrary I/O failures.
      const conflict: unknown = error instanceof Error && error.message === "旧 Agent 资料损坏或版本不支持，无法切换身份；原资料已保留。"
        ? new MobileDataConflictError(error.message) : error;
      if (!isMobileDataConflict(conflict)) throw conflict;
      this.host.store.disableWrites(conflict.message);
    }
  }
  async initializeTaskMemory(): Promise<void> {
    if (this.host.store.unavailableReason || this.host.store.taskFileChanged) return;
    await this.initializeTaskData(async () => {
      await this.memory.initialize();
      await this.memory.archiveCompleted();
    });
  }
  async initialize() {
    await loadNativeJournalSettings(this.app);
    await this.initializeTaskMemory();
    await this.initializeTaskData(() => this.refreshAgentIdentity());
    await this.homeActivity.initialize(); await this.todos.initialize();
    this.registerEvent(this.app.workspace.on("editor-change", (_editor, context) => {
      if (context.file && !pendingDiaryWrite(this.app, context.file.path)) this.homeActivity.touch(context.file.path);
    }));
    this.homeActivity.restoreOpen(this.app.workspace.getActiveFile()?.path ?? null);
    this.registerEvent(this.app.workspace.on("file-open", file => this.homeActivity.open(file?.path ?? null)));
    this.disposeActivityVault?.();
    this.disposeActivityVault = subscribeVaultFileChanges(this.app.vault, event => {
      if (event.kind === "rename") this.homeActivity.rename(event.oldPath, event.path, event.isFile);
      else if (event.kind === "delete") this.homeActivity.delete(event.path, event.isFile);
      else if (event.isFile) {
        const record = () => this.homeActivity.record(event.path, event.kind === "create" ? "created" : "modified");
        if (this.host.runtime.life) this.host.runtime.life.recordChange(event.path, record); else record();
      }
    });
  }
  async dispose() { this.disposeActivityVault?.(); this.disposeActivityVault = undefined; this.journalFormatService?.dispose(); (this.englishPage as MobileEnglishDiaryService).dispose(); (this.knowledgePage as MobileKnowledgePageService).dispose(); (this.modules as MobileModuleService).dispose(); this.todos.dispose(); this.lifestyle?.dispose(); await this.memoryService?.suspend(); await this.homeActivity.dispose(); }
  lifestyle!: MobileLifestyleService;
  get accountService() { return this.host.accountService; }
  async initializeFinance() { this.lifestyle = new MobileLifestyleService(this, this.preferenceRoot); await this.lifestyle.initialize(); }
  notifyHomeSurfacesChanged() { for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_ECHOINK_HOME)) if (leaf.view instanceof EchoInkHomeView) leaf.view.refreshHomeSurfaces(); }
  openLifestyleSettings(_kind: "finance") { return this.host.showPage("finance-settings"); }
  getSkillRuntimeCoordinator() {
    return { resolveById: (id: string) => this.requireAvailableEchoInkSkill(id), recordUse: (id: string) => this.capabilities.recordSkillUse(id) };
  }
  async readEchoInkBuiltinSkill(id: string) { return { fileStatus: "ready", content: await this.requireAvailableEchoInkSkill(id) }; }
  generateKnowledgeMaintenanceText(system: string, user: string, maxTokens: number, signal: AbortSignal) {
    const selected = selectedModel(this.settings);
    if (!selected) throw new Error(CAUSE.providerNotConfigured[0]);
    validateMobileProvider(selected.provider);
    const id = crypto.randomUUID();
    return mobileGenerateText(selected.provider, selected.model, this.host.capabilityRequest ?? requestUrl, system, user, maxTokens, signal,
      this.usage, "background", undefined, { conversationId: id, turnId: id, purpose: "other" });
  }
  async generateLifestyleText(system: string, user: string, maxTokens: number, signal: AbortSignal) {
    const selected = selectedModel(this.settings);
    if (!selected) throw new Error(CAUSE.providerNotConfigured[0]);
    return mobileGenerateText(selected.provider, selected.model, this.host.capabilityRequest ?? requestUrl, system, user, maxTokens, signal, this.usage);
  }
  async saveFinanceCsv(name: string, content: string, guard: () => void = () => {}) {
    guard();
    const directory = "EchoInk/财务导出";
    for (const path of ["EchoInk", directory]) if (!await this.app.vault.adapter.exists(path)) { guard(); await this.app.vault.createFolder(path); }
    const stem = name.replace(/\.csv$/u, ""); let path = `${directory}/${name}`, index = 1;
    while (await this.app.vault.adapter.exists(path)) path = `${directory}/${stem}-${index++}.csv`;
    guard(); await this.app.vault.create(path, content); return path;
  }
  get englishDiary() { return {
    api: this.englishPage.api,
    enabled: () => this.settings.englishDiary.enabled,
    setHomeShortcut: async (choice: "english-diary" | "quick-record") => { this.settings.englishDiary.homeShortcut = choice; await this.saveSettings(); },
    openToday: async () => { if (!this.host.openModule) throw new Error("英文日记入口尚未就绪，请重新打开工作台。"); await this.host.openModule("english-diary"); },
    openDiary: async (path: string) => { const file = this.app.vault.getAbstractFileByPath(path); if (file instanceof TFile) await this.host.navigation.openNote(file); else throw new Error("日记原稿不存在。"); }
  }; }
  openEchoInkKnowledgeSettings() { return this.host.showPage("knowledge"); }
  openEchoInkGeneralSettings() { return this.host.showPage("settings"); }
  openEchoInkSkillSettings(_id: string) { return this.host.showPage("resources"); }
  activateView() { return this.host.navigation.open(); }
  getCodexView() { return {
    startHomeConversation: async (input: { title: string; message: string; defaultSkillId?: string }) => input.defaultSkillId === "daily-journal" ? this.prepareJournal(input.title, true) : this.start(input.title, input.message, input.defaultSkillId),
    createAndStartGuidedSession: async (input: { title: string; prompt: string; defaultSkillId: string }) => input.defaultSkillId === "daily-journal" ? this.prepareJournal(input.title, true) : this.start(input.title, input.prompt, input.defaultSkillId)
  }; }
  async prepareJournal(title?: string, newSession = false, sessionId = this.host.store.session.id) {
    await this.requireAvailableEchoInkSkill("daily-journal");
    const id = newSession ? (await this.host.store.createSession()).id : sessionId;
    await this.host.store.updateSession(id, session => {
      if (title) session.title = title;
      session.skillId = "daily-journal";
      if (session.draftContext) delete session.draftContext.selectedSkill;
    }); this.host.runtime.onChange();
  }
  private async start(title: string, prompt: string, skill?: string) {
    if (skill) await this.requireAvailableEchoInkSkill(skill);
    const session = await this.host.store.createSession();
    await this.host.store.patchSession(session.id, { title, draft: prompt, skillId: skill });
    this.host.runtime.onChange();
    const accepted = await this.host.runtime.submit(prompt, session.id);
    void accepted.completion.catch(() => { /* The task owns and displays its run error. */ });
  }
  skills() {
    const saved = this.settings.resources.catalog.filter(item => item.kind === "skill");
    const record = (id: string) => saved.find(item => item.id === id || item.metadata?.resourceId === id);
    return [...BUILTIN_SKILLS.map(skill => ({ id: skill.id, name: skill.title, description: skill.description, enabled: record(skill.id)?.enabled ?? this.settings.resources.legacyEnabledOverrides?.[skill.id] ?? this.settings.resources.legacyEnabledOverrides?.[`echoink-local:skill:${skill.id}`] ?? true,
      content: "", contentPath: record(skill.id)?.contentPath })),
      ...saved.filter(item => !BUILTIN_SKILLS.some(skill => skill.id === item.id || skill.id === item.metadata?.resourceId)).map(item => ({ ...item, content: "" }))];
  }
  async requireAvailableEchoInkSkill(id: string): Promise<string> {
    const skill = this.skills().find(item => item.id === id);
    if (!skill?.enabled) throw new Error(`Skill ${id} 已停用或不存在。`);
    const snapshot = await this.capabilities.readSkill(id);
    if (!snapshot.mobileAvailable) throw new Error(snapshot.unavailableReason ?? "此 Skill 尚未接通移动端。");
    return snapshot.content;
  }
  roots() {
    return this.app.vault.getRoot().children.map(file => file.name);
  }
  knowledgePath(kind: "wiki" | "raw" | "inbox") {
    const config = this.settings.knowledgeBase.folderBindings;
    if (!config) return resolveKnowledgePathFromRoots(this.settings.mobileUi.knowledgePaths[kind], this.roots());
    const binding = config.roles[kind];
    if (config.migrationIssues.some((issue) => issue.startsWith(`${kind}：`)) || !binding.enabled || !binding.writePath || !(this.app.vault.getAbstractFileByPath(binding.writePath) instanceof TFolder)) throw new Error(`${kind} 位置未启用、尚未绑定或已失效，请在知识库目录中选择。`);
    return binding.writePath;
  }
  knowledgeBindingDescription(kind: "wiki" | "raw" | "inbox"): string {
    const binding = this.settings.knowledgeBase.folderBindings?.roles[kind];
    if (!binding) return this.knowledgePath(kind);
    if (!binding.enabled) return "未启用";
    if (!binding.readPaths.length) return "尚未绑定";
    const invalid = binding.readPaths.filter(directory => !(this.app.vault.getAbstractFileByPath(directory) instanceof TFolder));
    return invalid.length ? `位置失效：${invalid.join("、")}` : binding.readPaths.join("、");
  }
  async saveKnowledgeBindings(next: KnowledgeFolderBindings, expectedRevision: number): Promise<void> {
    const previous = this.settings.knowledgeBase.folderBindings;
    if ((previous?.revision ?? 0) !== expectedRevision) throw new Error("目录配置已更新，请重新打开后编辑。");
    const normalized = normalizeKnowledgeFolderBindings(next) ?? emptyKnowledgeFolderBindings();
    const existingIssues = previous ? knowledgeFolderIssues(previous) : [];
    const issues = knowledgeFolderIssues(normalized).filter(issue => !existingIssues.includes(issue));
    if (issues.length) throw new Error(issues.join("；"));
    for (const [role, binding] of Object.entries(normalized.roles)) {
      if (JSON.stringify(binding) === JSON.stringify(previous?.roles[role as keyof typeof previous.roles])) continue;
      if (!binding.enabled || binding.native) continue;
      for (const directory of binding.readPaths) if (!(this.app.vault.getAbstractFileByPath(directory) instanceof TFolder)) throw new Error(`目录不存在：${directory}；请选择已有目录。`);
    }
    normalized.revision = expectedRevision + 1;
    this.settings.knowledgeBase.folderBindings = normalized;
    try { await this.host.saveSettings(); }
    catch (error) { this.settings.knowledgeBase.folderBindings = previous; throw error; }
    this.notifyHomeSurfacesChanged();
  }
  async readMaintenanceRecord(recordId: string): Promise<KnowledgeMaintenanceRecord> {
    if (!/^maintenance-[a-f0-9]{32}$/u.test(recordId)) throw new Error("维护记录身份无效。");
    const adapter = this.app.vault.adapter;
    const target = `${this.preferenceRoot}/pi-agent-product-v1/knowledge/records/${recordId}.json`;
    if (!await adapter.exists(target)) throw new Error("维护记录不存在或尚未同步。");
    const raw: unknown = JSON.parse(await adapter.read(target));
    const envelope = raw && typeof raw === "object" ? raw as Record<string, unknown> : null;
    const stable = (value: unknown): string => value === null || typeof value !== "object" ? JSON.stringify(value) : Array.isArray(value) ? `[${value.map(stable).join(",")}]` : `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable((value as Record<string, unknown>)[key])}`).join(",")}}`;
    const record = envelope?.payload as KnowledgeMaintenanceRecord;
    if (envelope?.schemaVersion !== 1 || envelope.kind !== "record" || typeof envelope.vaultId !== "string" || envelope.payloadDigest !== sha256Hex(stable(record)) || record?.schemaVersion !== 1 || record.recordId !== recordId || !Array.isArray(record.sources) || !Array.isArray(record.result?.notes)) throw new Error("维护记录损坏，请重新同步。");
    return record;
  }
  knowledgeFiles(kind: "wiki" | "raw" | "inbox") {
    const config = this.settings.knowledgeBase.folderBindings;
    const prefixes = config ? config.roles[kind].enabled ? config.roles[kind].readPaths.map((directory) => `${directory}/`) : [] : [`${this.knowledgePath(kind)}/`];
    return this.app.vault.getMarkdownFiles().filter(file => prefixes.some((prefix) => file.path.startsWith(prefix)) && (!config || classifyKnowledgePath(config, file.path) === kind)).sort((a, b) => b.stat.mtime - a.stat.mtime);
  }
  safePath(path: string): string {
    const normalized = path.trim().replace(/\\/gu, "/");
    if (!normalized || normalized.startsWith("/") || /^[a-z]:/iu.test(normalized) || normalized.split("/").some(part => !part || part === "." || part === "..")) throw new Error("请填写当前笔记库内的相对路径。");
    return normalized;
  }
  async readProfile(kind: "agent" | "user"): Promise<string | null> {
    const path = kind === "agent" ? ".echoink/agents/echoink/AGENT.md" : ".echoink/shared-user/USER.md";
    return await this.app.vault.adapter.exists(path) ? this.app.vault.adapter.read(path) : null;
  }
  usePluginDataRoot(root: string) { this.preferenceRoot = root; }
  get preferencesPath() { return `${this.preferenceRoot}/pi-agent-product-v1/knowledge/preferences.md`; }
  async readPreferences(): Promise<string | null> { return await this.app.vault.adapter.exists(this.preferencesPath) ? this.app.vault.adapter.read(this.preferencesPath) : null; }
  async savePreferences(content: string, expected: string | null) {
    if (await this.readPreferences() !== expected) throw new Error("偏好已在其他页面更新，请重新打开后编辑。");
    if (!content.trim() || new TextEncoder().encode(content).length > 64 * 1024) throw new Error("偏好不能为空，且不能超过 64 KiB。");
    const parent = this.preferencesPath.slice(0, this.preferencesPath.lastIndexOf("/"));
    if (!await this.app.vault.adapter.exists(parent)) await this.app.vault.adapter.mkdir(parent);
    await this.app.vault.adapter.write(this.preferencesPath, content);
  }
  async restorePreferences(expected: string | null) {
    if (await this.readPreferences() !== expected) throw new Error("偏好已更新，请重新打开后操作。");
    if (expected === null) return;
    await this.app.vault.adapter.write(`${this.preferencesPath}.mobile-backup`, expected);
    await this.app.vault.adapter.remove(this.preferencesPath);
  }
  readonly defaultPreferences = ECHOINK_DEFAULT_KNOWLEDGE_MAINTENANCE_PREFERENCES;
  /** Previous lines only: the queued text itself may already be the last message. */
  private decisionRecent(messages: readonly unknown[], text: string): string[] {
    const recent = recentMessageTexts(messages, 4);
    if (recent.at(-1) === text.trim()) recent.pop();
    return recent.slice(-3);
  }
  async context(sessionId = this.host.store.session.id, turn?: MobileQueuedTurn, preparation?: PreparationObserver): Promise<string> {
    await this.memory.initialize();
    const session = this.host.store.getSession(sessionId);
    if (!session && !turn) throw new Error("会话不存在，未读取运行上下文。");
    const agentId = turn?.agentSnapshot.agentId ?? session!.agentId;
    const expert = isExpertAgent(this.settings.agentRegistry.agents.find(agent => agent.id === agentId));
    const policy = new MobileCapabilityPolicy({ app: this.app, store: this.host.store, settings: () => this.settings,
      agentId, permission: turn?.permission, proAccess: () => this.host.accountService });
    policy.assertTool("task_update");
    let memoryAllowed = this.host.store.state.memoryEnabled;
    if (memoryAllowed) { try { policy.assertTool("memory_search"); } catch { memoryAllowed = false; } }
    const skillId = turn ? turn.skillId : session?.skillId;
    if (skillId && !expert) policy.assertSkill(skillId);
    const identity = await this.profileProtocol.context(false, agentId, turn?.agentSnapshot);
    // 智能判断：/turn 与 /memory 同时发、带同一个 turnId；拿不到时下面全部走原来的规则。
    const recent = turn ? this.decisionRecent(session?.messages ?? [], turn.text) : [];
    if (turn && (getDecisionClient()?.ready() || memoryAllowed)) reportPreparation(preparation, { stage: "thinking", status: "completed" });
    if (turn && getDecisionClient()?.ready()) reportPreparation(preparation, { stage: "judgment", status: "active" });
    const judging = turn && !expert ? (async () => judgeMobileTurn({ turnId: turn.id, sessionId, text: turn.text, recent,
      skills: skillId || !getDecisionClient()?.ready() ? [] : await this.capabilities.skillDecisionOptions(agentId).catch(() => []) }))() : Promise.resolve(null);
    const judged = await judging;
    if (turn && getDecisionClient()?.ready()) reportPreparation(preparation, { stage: "judgment", status: "completed" });
    reportPreparation(preparation, { stage: "thinking", status: "active" });
    if (memoryAllowed) policy.assertTool("memory_search");
    const profile = identity;
    const skills = expert ? [] : await this.capabilities.resolveRunSkills(sessionId, agentId, turn?.text ?? "", skillId, !!turn, mobileSkillDecision(judged));
    const skill = skills.map(item => `<skill id="${item.id}" version="${item.version}" revision="${item.revision}">\n${item.content}\n</skill>`).join("\n");
    const preference = await this.readPreferences() ?? this.defaultPreferences;
    return `${profile}\n${SKILL_PRODUCT_RULES}${skill ? `\n本次已选择的 Skill（不能增加权限或工具）：\n${skill}` : ""}${preference ? `\n用户的知识提炼偏好：\n${preference}` : ""}\n知识目录：${JSON.stringify(this.settings.knowledgeBase.folderBindings?.roles ?? this.settings.mobileUi.knowledgePaths)}`;
  }
  plugins() {
    return [{ id: "echoink:finance", name: "财务", description: "账目、预算、专项预算与月度结账", enabled: this.settings.lifestyle.finance.enabled, mobileStatus: "复用当前笔记库的财务账本" },
      { id: "echoink:english-diary", name: "English Diary", description: "英文日记与表达积累", enabled: this.settings.englishDiary.enabled, mobileStatus: "移动端尚未接通英文日记工作区与纠错服务" },
      ...this.settings.resources.catalog.filter(item => item.kind === "tool-bundle" && !["echoink:english-diary", "echoink:finance"].includes(item.id)).map(item => ({ ...item, mobileStatus: "移动工具桥接尚未接通，资源配置已保留" }))];
  }
}
