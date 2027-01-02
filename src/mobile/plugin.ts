import { mobileLifeService, saveMobileLifeProfile } from "./life-service";
import { LifeDeviceMirror } from "../home/life/sync";
import { WorkbenchNotices } from "../membership/workbench-notices";
import { registerStylesheetCheck } from "../ui/stylesheet-check";
import { subscribeVaultFileChanges } from "../platform/vault-events";
import { settingsErrorText } from "../core/error-copy";
import { ReleaseUpdateController } from "../settings/release-update";
import { isEmptyEchoInkPluginData } from "../settings/plugin-data";
import { createCloudSyncController } from "../sync/cloud/host";
import type { CloudSyncController } from "../sync/cloud/controller";
import { MOBILE_DEVICE_SETTING_KEYS, deviceSettingsSnapshot, mergeExternalSettings, overlayDeviceSettings, readDeviceSettings, writeDeviceSettings } from "../sync/device-settings";
import type { AgentEditorCreationOptions } from "../ui/codex-view/agent-editor-contract";
import { settingsReportNoticeContent } from "../run-reports/notice";
import { ownedEl, ownedFragment } from "../ui/owned-dom";
import { openMobileRunReport } from "../run-reports/mobile-ui";
import { RunReportLogin } from "../run-reports/login";
import { runErrors } from "../run-reports/recent-errors";
import { SETTINGS_FALLBACK } from "../core/error-copy/codes/settings";
import { configuredReportSecrets } from "../run-reports/report";
import { registerGalleryFeature } from "../gallery/controller";
import { normalizeMarkdownMath } from "../core/markdown-math";
import { migrateKnowledgeFolderBindings } from "../knowledge-base/folder-bindings";
import { View, ItemView, MarkdownRenderer, Component, Notice, Platform, Plugin, requestUrl, TFile, type App, type Menu, type WorkspaceLeaf } from "obsidian";
import { isMobileDataConflict, MobileDataConflictError, MobileStore, MobileTaskFileChanged } from "./store";
import type { AgentRegistry } from "../agents/types";
import { getMobileTaskInstanceId } from "./task-identity";
import { loadMobileSettings, mobileAgentRegistrySource, type MobileSettings } from "./settings";
import { MobileRuntime } from "./runtime";
import { startMobileCompany, type MobileCompany } from "./company-host";
import { createMobileCompanyFolders } from "./company-folders";
import { MobileUsageStore } from "./usage-store";
import { MobileUI } from "../ui/mobile/mobile-ui";
import { MobileWorkspace, MOBILE_VIEW, MOBILE_SETTINGS_VIEW } from "./workspace";
import { mobilePluginDataRoot } from "./data-root";
import { MobileServices } from "./services";
import { EchoInkHomeView, VIEW_TYPE_ECHOINK_HOME } from "../home/home-view";
import { MobileViewport } from "../ui/mobile/viewport";
import { createMobileAccountService } from "./account";
import type { AccountService } from "../membership/account-service";
import { LifestyleView, LIFE_VIEW_TYPES } from "../lifestyle/view";
import type { MobileSettingsRoute } from "../ui/mobile/settings-pages";
import { IPHONE_SHELL_VIEW, IPhoneShellWorkspace, IPAD_SHELL_HOME_VIEW, IPAD_SHELL_AGENT_VIEW, IPAD_SHELL_SETTINGS_VIEW, IPadShellWorkspace } from "./shell-workspace";
import { MobileWorkbenchService } from "./workbench";
import { IPhoneWorkbench } from "../ui/iphone/workbench";
import { EchoInkAppearance, ECHOINK_THEME_ATTRIBUTE } from "../ui/appearance-theme";
import type { IPhoneRoute } from "../ui/iphone/workbench-contract";
import { IPadWorkbench } from "../ui/ipad/workbench";
import { IPadAgentPane } from "../ui/ipad/agent-pane";
import type { IPadAgentRoute, IPadWorkbenchHost } from "../ui/ipad/workbench-contract";
import type { AgentModuleId } from "../agents/types";
import { XiaoechoCatalogService } from "../plugin/xiaoecho-catalog-service";
import { repairXiaoechoModelSelection, subscribeXiaoechoCatalogChanges } from "../membership/xiaoecho-catalog-state";
import { XIAOECHO_API_BASE_URL } from "../settings/provider-presets";
import { ensureMobileXiaoecho, mobileXiaoechoModelConfig } from "./settings";
import { createMobileXiaoechoRequest, mobileXiaoechoLoginError } from "./xiaoecho-request";
import { xiaoechoFailureText } from "../membership/xiaoecho-catalog";
import { webviewFetch, type MobileRequest, type MobileStreamFetch } from "./transport";
import { DecisionClient, setDecisionClient } from "../membership/decision-client";
import { createDecisionFetch, membershipApiUrl } from "../membership/transport";
import { IPadSettings } from "../ui/ipad/settings-pages";
import { ExpertHallView, EXPERT_HALL_VIEW_TYPE } from "../experts/view";
import { registerWorkspacePreviewExtension, WorkspacePreviewView, WORKSPACE_PREVIEW_VIEW_TYPE } from "../workspace/view";
import { workspacePath } from "../workspace/service";

export { MOBILE_VIEW } from "./workspace";
export default class EchoInkMobilePlugin extends Plugin {
  readonly reportLogin = new RunReportLogin();
  readonly releaseUpdate = new ReleaseUpdateController();
  workbenchNotices?: WorkbenchNotices;
  store!: MobileStore;
  settings!: MobileSettings;
  runtime!: MobileRuntime;
  /** Null when the store is unavailable or the company record cannot load; the classic assistant keeps working. */
  company: MobileCompany | null = null;
  /** EchoInk cloud sync; null until the company layer is up. */
  cloudSync: CloudSyncController | null = null;
  usage!: MobileUsageStore;
  navigation!: MobileWorkspace;
  services!: MobileServices;
  accountService!: AccountService;
  /** 智能判断（PRO）；没有会员服务地址时为 null，全部走原来的逻辑。 */
  decisionClient: DecisionClient | null = null;
  getSkillAccountService(): AccountService | undefined { return this.accountService; }
  private appearance?: EchoInkAppearance;
  applyAppearanceTheme(doc?: Document): void { if (doc) this.appearance?.applyToDocument(doc); this.appearance?.refresh(); }
  iphoneNavigation?: IPhoneShellWorkspace;
  ipadNavigation?: IPadShellWorkspace;
  workbench?: MobileWorkbenchService;
  life?: ReturnType<typeof mobileLifeService>;
  lifeProfile?: LifeDeviceMirror;
  modelRequest?: MobileRequest;
  private xiaoechoCatalog?: XiaoechoCatalogService;
  get capabilityRequest(): MobileRequest | undefined { return this.modelRequest; }
  /** Streaming transport; absent where the WebView has no fetch. */
  modelFetch?: MobileStreamFetch;
  private settingsWrites: Promise<void> = Promise.resolve();
  private reloadFlight?: Promise<void>;
  private taskUsageStarted = false;
  private usageWarningShown = false;
  private reportedSettingsSaveFailure = false;
  private retainedRegistry?: { present: boolean; value: unknown };
  private taskLifecycleRegistered = false;
  private unloaded = false;
  async onload(): Promise<void> {
    runErrors.reset(() => ({ secrets: configuredReportSecrets(this.settings ?? {}), vaultPath: (this.app.vault.adapter as typeof this.app.vault.adapter & { getBasePath?: () => string }).getBasePath?.() }));
    try {
      const saved: unknown = await this.loadData();
      this.releaseUpdate.initialize(this.app, this.manifest.version, isEmptyEchoInkPluginData(saved));
      this.settings = loadMobileSettings(saved);
      overlayDeviceSettings(this.settings, readDeviceSettings(this.app), MOBILE_DEVICE_SETTING_KEYS);
      const savedRecord = saved && typeof saved === "object" ? saved as Record<string, unknown> : {};
      const migratedOwners = JSON.stringify(savedRecord.agentRegistry) !== JSON.stringify(this.settings.agentRegistry);
      const migratedTheme = savedRecord.colorTheme !== this.settings.colorTheme;
      const migratedToolCalling = JSON.stringify(savedRecord.apiProviders ?? []) !== JSON.stringify(this.settings.apiProviders);
      const appearanceDocument = this.app.workspace.containerEl?.ownerDocument ?? document;
      this.appearance = new EchoInkAppearance(this.app, () => this.settings.colorTheme, () => this.accountService);
      this.applyAppearanceTheme(appearanceDocument);
      this.register(() => this.appearance?.dispose());
      if (mobileAgentRegistrySource(this.settings) !== "existing") {
        const raw = saved && typeof saved === "object" ? saved as Record<string, unknown> : {};
        this.retainedRegistry = { present: Object.hasOwn(raw, "agentRegistry"), value: raw.agentRegistry };
      }
      const migratedBindings = !this.settings.knowledgeBase.folderBindings;
      if (migratedBindings) {
        this.settings.knowledgeBase.folderBindings = migrateKnowledgeFolderBindings(this.app.vault.getRoot().children.filter((file) => "children" in file).map((file) => file.path), this.settings.mobileUi.knowledgePaths);
      }
      const mobileDirectory = `${this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`}/mobile`;
      let instanceId: string, taskStorageIssue: string | undefined;
      let secretStorage: App["secretStorage"] | undefined;
      try { secretStorage = this.app.secretStorage; } catch { /* The device-local fallback remains available. */ }
      try {
        instanceId = await getMobileTaskInstanceId(secretStorage, `${this.manifest.id}:${mobileDirectory}`, {
          loadLocalStorage: key => this.app.loadLocalStorage(key) as unknown,
          saveLocalStorage: (key, value) => this.app.saveLocalStorage(key, value)
        });
      } catch {
        taskStorageIssue = "本机任务标识无法保存，任务暂不可用；请恢复设备本地存储后重新打开插件。";
        // Only for the non-persistent disabled shell; never reads or creates this partition.
        instanceId = crypto.randomUUID();
      }
      this.store = new MobileStore(this.app.vault.adapter, mobileDirectory, instanceId, taskStorageIssue);
      await this.initializeTaskData(() => this.store.load());
      this.usage = new MobileUsageStore(this.app.vault.adapter, mobileDirectory, instanceId);
      this.modelRequest = createMobileXiaoechoRequest(this.modelRequest ?? requestUrl, () => this.accountService,
        () => this.settings.settingsLanguage, kind => this.showXiaoechoNotice(kind));
      this.runtime = new MobileRuntime(this.app, this.store, () => this.settings, this.modelRequest,
        (id, turn, preparation) => this.services.context(id, turn, preparation), () => this.saveSettings(), () => this.accountService, () => this.accountService?.checkInSession());
      this.modelFetch ??= webviewFetch(); this.runtime.setStreamFetch(this.modelFetch);
      this.navigation = new MobileWorkspace(this.app.workspace, Platform.isTablet);
      this.services = new MobileServices(this, `${this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`}/mobile`);
      this.services.usePluginDataRoot(await mobilePluginDataRoot(this.app.vault.adapter, this.services.directory.replace(/\/mobile$/u, ""), this.manifest.id, this.app.vault.configDir, this.manifest.dir));
      if (!this.store.unavailableReason && !this.store.taskFileChanged) await this.startTaskUsage();
      await this.services.initialize();
      if (migratedBindings || migratedTheme || migratedToolCalling || migratedOwners) await this.saveSettings();
      this.accountService = await createMobileAccountService(this.app, () => this.settings);
      this.workbenchNotices = new WorkbenchNotices(this.accountService, this.manifest.version);
      this.register(() => this.workbenchNotices?.dispose());
      this.register(this.accountService.onSignInReturned(() => this.reportLogin.returned()));
      this.accountService.setStatisticsSource({ read: () => this.usage.readStatistics(), subscribe: listener => this.usage.subscribe(listener) });
      this.startDecisionClient();
      this.startXiaoechoCatalog();
      await this.initializeTaskData(() => this.startTaskServices());
      this.registerTaskLifecycle();
      this.register(subscribeVaultFileChanges(this.app.vault, event => {
        this.life?.note(event.path);
        this.lifeProfile?.note(event.path);
        if (event.kind === "rename") this.lifeProfile?.note(event.oldPath);
        this.company?.overview?.noteVaultChange(event.path);
        this.company?.requests?.noteVaultChange(event.path);
        this.cloudSync?.noteVaultChange(event.path, event.kind, event.kind === "rename" ? event.oldPath : undefined, event.isFile);
      }));
      await this.services.initializeFinance();
      if (!this.store.unavailableReason) {
        this.life = mobileLifeService(this);
        this.runtime.life = this.life;
        this.app.workspace.onLayoutReady(() => { void this.life?.start(); });
        if (this.settings.syncMirrorEnabled) {
          this.lifeProfile = new LifeDeviceMirror(this.app.vault.adapter, instanceId, () => this.settings.workbenchLife,
            change => saveMobileLifeProfile(this, change), () => console.warn("EchoInk Life profile refresh failed"));
          this.lifeProfile.schedule();
        }
      }
      this.applyAppearanceTheme();
      this.register(this.accountService.subscribe(() => { this.applyAppearanceTheme(); this.services.lifestyle.refresh(); this.services.notifyHomeSurfacesChanged(); }));
      this.addCommand({ id: "open-lifestyle-finance", name: "打开 财务", callback: () => void this.services.lifestyle.open("finance") });
      this.app.workspace.onLayoutReady(() => {
        if (this.settings.lifestyle.finance.enabled || this.services.lifestyle.store.snapshot().financeEntries.length)
          void this.services.lifestyle.finance.initialize().catch(error => this.failureNotice(error, "财务账本未能初始化，原有数据未受影响。请重新打开“财务”后重试。", "The finance ledger could not be initialized; your data is unaffected. Reopen Finance and try again."));
      });
      this.registerDomEvent(window, "focus", () => { void this.accountService.refresh(); this.refreshXiaoechoCatalog(); this.cloudSync?.wake(); });
      this.registerInterval(window.setInterval(() => { void this.accountService.refresh(); this.archiveMobileTasks(); }, 300000));
      registerGalleryFeature(this);
      this.registerWorkspaceViews();
      this.registerStartupWorkbench();
      this.addRibbonIcon("bot", "打开 EchoInk", () => { void this.open().catch(error => this.openFailureNotice(error)); }).classList.add("echoink-ribbon-icon");
      this.registerEvent(this.app.workspace.on("css-change", () => this.applyAppearanceTheme()));
      this.addCommand({ id: "open-echoink-mobile", name: "打开移动对话", callback: () => { void this.open().catch(error => this.openFailureNotice(error)); } });
      this.addCommand({ id: "open-echoink-mobile-home", name: "打开首页", callback: () => { void (Platform.isTablet ? this.navigation.openHome() : this.open()).catch(error => this.openFailureNotice(error)); } });
      this.addCommand({ id: "echoink-mobile-current-note", name: "在 EchoInk 中引用当前笔记", callback: () => {
        const file = this.app.workspace.getActiveFile();
        if (!Platform.isTablet) {
          void this.store.update(state => {
            const draft = state.newTaskDrafts.sol ?? { text: "", attachments: [] };
            if (file?.extension === "md") draft.noteMentions = [{ vaultRelativePath: file.path, fileName: file.basename }];
            state.newTaskDrafts.sol = draft;
          }).then(() => this.openIPhoneRoute({ kind: "agent", agentId: "sol" })).catch(error => this.openFailureNotice(error));
          return;
        }
        const page = this.store.state.page;
        const agentId = page.kind === "list" ? page.agentId : this.store.session.agentId;
        void this.store.update(state => {
          const draft = state.newTaskDrafts[agentId] ?? { text: "", attachments: [] };
          if (file?.extension === "md") draft.noteMentions = [{ vaultRelativePath: file.path, fileName: file.basename }];
          state.newTaskDrafts[agentId] = draft;
        }).then(() => this.openIPadAgent({ kind: "agent", agentId })).catch(error => this.openFailureNotice(error));
      } });
      registerStylesheetCheck(this, this.settings.settingsLanguage);
    } catch (error) { this.failureNotice(error, "EchoInk 未能启动。请在 Obsidian 设置 → 第三方插件 中关闭并重新开启 EchoInk；如问题持续，请重新安装插件。", "EchoInk could not start. In Obsidian Settings → Community plugins, turn EchoInk off and on again; if the problem persists, reinstall the plugin.", 10000); throw error; }
  }
  /** Fixed plain sentence for the user; the raw error goes to the run report. */
  private failureNotice(error: unknown, zh: string, en: string, timeout?: number): void {
    runErrors.record("mobile.plugin", error);
    if (error instanceof MobileTaskFileChanged) return;
    new Notice((this.settings as MobileSettings | undefined)?.settingsLanguage === "en" ? en : zh, timeout);
  }
  /** Opening a page: keep user-written reasons (e.g. a disabled module), hide raw exceptions. */
  private openFailureNotice(error: unknown): void {
    runErrors.record("mobile.plugin", error);
    if (error instanceof MobileTaskFileChanged) return;
    new Notice(settingsErrorText(error, SETTINGS_FALLBACK.mobilePage, (this.settings as MobileSettings | undefined)?.settingsLanguage));
  }
  private async initializeTaskData(initialize: () => Promise<void>): Promise<void> {
    try { await initialize(); }
    catch (error) {
      if (error instanceof MobileTaskFileChanged) return;
      if (!isMobileDataConflict(error)) throw error;
      this.store.disableWrites(error.message);
      new Notice(this.store.unavailableReason!, 10000);
    }
  }
  private async startTaskUsage(): Promise<void> {
    if (this.taskUsageStarted) return;
    const warn = () => {
      if (this.usageWarningShown) return;
      this.usageWarningShown = true; new Notice("使用统计未能完整保存，本次统计可能有缺口；任务记录不受影响。");
    };
    await this.usage.initialize().catch(warn);
    this.runtime.setUsage(this.usage);
    this.services.setUsage({ recordUsage: event => this.usage.recordUsage(event), onRecordError: warn });
    this.taskUsageStarted = true;
  }
  private async startTaskServices(): Promise<void> {
    if (this.unloaded || this.store.unavailableReason || this.store.taskFileChanged) return;
    await this.runtime.initialize();
    const { instanceId } = this.store;
    const deviceName = Platform.isTablet ? "iPad" : "iPhone", deviceKind = Platform.isTablet ? "tablet" : "phone";
    if (!this.company) {
      const company = await startMobileCompany({ runtime: this.runtime, store: this.store, settings: () => this.settings,
        adapter: this.app.vault.adapter, file: `${this.services.directory}/devices/${instanceId}/company.v1.json`,
        sync: { fs: this.app.vault.adapter, deviceId: instanceId, deviceName, deviceKind, enabled: this.settings.syncMirrorEnabled !== false },
        folders: createMobileCompanyFolders(this.app, () => this.settings, () => this.saveSettings()),
        changed: () => { this.workbench?.invalidate(); this.services.notifyHomeSurfacesChanged(); this.runtime.onChange(); } });
      if (this.unloaded) { company?.dispose(); return; }
      this.company = company;
    }
    if (this.cloudSync || this.unloaded) return;
    const cloud = createCloudSyncController({ app: this.app, pluginDir: this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`, deviceId: instanceId, deviceKind,
      defaultDeviceName: deviceName, account: () => this.accountService, settings: () => this.settings.cloudSync, saveSettings: () => this.saveSettings(), onLocalWrite: path => { this.life?.note(path); this.lifeProfile?.note(path); this.workbench?.invalidate(); this.services.notifyHomeSurfacesChanged(); } });
    this.cloudSync = cloud;
    this.register(this.accountService.subscribe(() => { void cloud.accountChanged(); }));
    this.registerDomEvent(window, "online", () => cloud.wake());
    this.register(() => { cloud.dispose(); this.cloudSync = null; });
    void cloud.start().catch(error => console.error("EchoInk cloud sync could not start", error));
  }
  reloadTaskFile(): Promise<void> {
    return this.reloadFlight ??= (async () => {
      await this.runtime.reloadTaskFile();
      await this.startTaskUsage();
      await this.services.initializeTaskMemory();
      await this.startTaskServices();
      this.workbench?.invalidate();
      this.services.notifyHomeSurfacesChanged();
      if (this.store.taskFileChanged) throw new MobileTaskFileChanged();
    })().finally(() => { this.reloadFlight = undefined; });
  }
  registerStartupWorkbench(): void {
    this.app.workspace.onLayoutReady(() => {
      if (this.unloaded || !this.settings.autoOpenHome) return;
      void (Platform.isTablet ? this.ipadNavigation!.openHome() : this.iphoneNavigation!.open())
        .catch(error => this.failureNotice(error, "工作台未能打开。请点击 EchoInk 图标重试。", "The workbench could not be opened. Tap the EchoInk icon to try again."));
    });
  }
  /** Visibility belongs to the app document, never to a particular workspace tab. */
  registerTaskLifecycle(): void {
    if (this.taskLifecycleRegistered) return;
    this.taskLifecycleRegistered = true;
    const suspend = (reason: "app_backgrounded" | "app_closed") => {
      this.life?.visibility(false); void this.life?.flush();
      this.services?.suspendEnglishDiary();
      void this.runtime.shutdown(reason).catch(error => this.failureNotice(error, "中断记录未能保存，原有内容未受影响。请重新打开 EchoInk。", "The interruption record could not be saved; your content is unaffected. Reopen EchoInk."));
    };
    const foreground = () => {
      this.life?.schedule(); this.lifeProfile?.schedule(); this.life?.visibility(true);
      this.applyAppearanceTheme();
      this.workbench?.invalidate();
      this.archiveMobileTasks();
      void this.runtime.foreground().then(() => this.company?.service.initialize()).catch(error => this.failureNotice(error, "中断记录尚未保存，原有内容未受影响。请重新打开 EchoInk 后点击“继续”。", "The interruption record has not been saved yet; your content is unaffected. Reopen EchoInk, then tap Continue."));
    };
    this.registerDomEvent(document, "visibilitychange", () => {
      if (document.visibilityState === "hidden") suspend("app_backgrounded");
      else { foreground(); void this.accountService.refresh(); }
    });
    this.registerDomEvent(window, "pagehide", () => suspend("app_closed"));
    this.registerDomEvent(window, "pageshow", () => { if (document.visibilityState === "visible") foreground(); });
    if (document.visibilityState === "hidden") suspend("app_backgrounded");
    else if (this.services && !this.store.taskFileChanged) void this.services.memory.resumeDream().catch(() => {});
  }
  private archiveMobileTasks(): void {
    if (this.unloaded || !this.services || document.visibilityState !== "visible") return;
    void this.services.memory.archiveCompleted().catch(error => this.failureNotice(error, "自动归档未完成，原有会话未受影响。系统将稍后自动重试。", "Auto-archive could not be completed; your conversations are unaffected. It will be retried automatically."));
  }
  openRunReport(): void {
    const types = Platform.isTablet ? [IPAD_SHELL_AGENT_VIEW, IPAD_SHELL_HOME_VIEW] : [IPHONE_SHELL_VIEW];
    const leaves = types.flatMap(type => this.app.workspace.getLeavesOfType(type));
    const active = this.app.workspace.getActiveViewOfType(View)?.leaf;
    leaves.sort((left, right) => Number(right === active) - Number(left === active));
    let taskId: string | undefined;
    for (const leaf of leaves) {
      const page = leaf.view.containerEl.querySelector<HTMLElement>('[data-page-id^="task:"]:not([hidden])');
      if (page && !page.closest("[hidden]")) { taskId = page.dataset.pageId?.slice(5); break; }
    }
    openMobileRunReport({ app: this.app, store: this.store, runtime: this.runtime, settings: () => this.settings,
      version: this.manifest.version, accountService: this.accountService, reportLogin: this.reportLogin, openLegacy: page => this.showPage(page) }, taskId, Platform.isTablet ? "ipad" : "iphone");
  }
  async saveSettings(candidateRegistry?: AgentRegistry): Promise<void> {
    const registry = candidateRegistry ? structuredClone(candidateRegistry) : undefined;
    const write = this.settingsWrites.catch(() => {}).then(async () => {
      if (registry && mobileAgentRegistrySource(this.settings) === "invalid") throw new MobileDataConflictError("Agent 配置版本无法读取，原资料已保留。");
      const candidate: Record<string, unknown> = { ...this.settings, ...(registry ? { agentRegistry: registry } : {}) };
      // Independent settings saves must not publish normalized fallback Agents
      // over an unreadable Registry or an unfinished legacy identity migration.
      if (!registry && this.retainedRegistry) {
        if (this.retainedRegistry.present) candidate.agentRegistry = this.retainedRegistry.value;
        else delete candidate.agentRegistry;
      }
      const snapshot: unknown = JSON.parse(JSON.stringify(candidate));
      await this.saveData(snapshot);
      writeDeviceSettings(this.app, deviceSettingsSnapshot(candidate, MOBILE_DEVICE_SETTING_KEYS));
      // Publish in the same queue slot: the next ordinary settings save must see
      // either this verified Registry or the previous one after a failed write.
      if (registry) { this.settings.agentRegistry = registry; this.retainedRegistry = undefined; }
    });
    this.settingsWrites = write;
    try { await write; this.reportedSettingsSaveFailure = false; } catch (error) {
      runErrors.record("settings.save", error, { code: "settings_save_failed" });
      if (!this.reportedSettingsSaveFailure) {
        this.reportedSettingsSaveFailure = true;
        const english = this.settings.settingsLanguage === "en";
        new Notice(settingsReportNoticeContent(this.app.workspace.containerEl?.ownerDocument ?? document,
          english ? "EchoInk could not save settings. Check whether a sync or antivirus app is locking the plugin folder."
            : "EchoInk 设置多次保存失败，请检查同步或杀毒软件是否占用了插件文件夹",
          () => this.openRunReport(), english, true), 15000);
      }
      throw error;
    }
    await this.life?.refreshCloudScope();
    this.refreshSettingsSurfaces();
  }
  /** Every open surface re-reads `this.settings`; used after a save and after an external data.json change. */
  refreshSettingsSurfaces(): void {
    this.services?.settingsChanged();
    for (const leaf of this.app.workspace.getLeavesOfType(MOBILE_VIEW)) if (leaf.view instanceof EchoInkMobileView) leaf.view.refreshSettings();
    this.workbench?.invalidate();
    for (const type of [IPAD_SHELL_HOME_VIEW, IPAD_SHELL_AGENT_VIEW]) for (const leaf of this.app.workspace.getLeavesOfType(type)) if (leaf.view instanceof EchoInkIPadView) leaf.view.refreshSettings();
    for (const leaf of this.app.workspace.getLeavesOfType(IPAD_SHELL_SETTINGS_VIEW)) if (leaf.view instanceof EchoInkIPadSettingsView) leaf.view.refreshSettings();
    for (const leaf of this.app.workspace.getLeavesOfType(IPHONE_SHELL_VIEW)) if (leaf.view instanceof EchoInkIPhoneView) leaf.view.refreshSettings();
  }
  registerWorkspaceViews(): void {
    this.registerView(EXPERT_HALL_VIEW_TYPE, leaf => new ExpertHallView(leaf, {
      content: this.services.experts, getAgents: () => this.settings.agentRegistry.agents,
      hire: async id => { await this.services.hireExpert(id); await this.services.openExpert(`expert-${id}`); },
      dismiss: async id => { await this.services.dismissExpert(id); }, open: id => this.services.openExpert(id), upgrade: () => this.showPage("account"),
      english: () => this.settings.settingsLanguage === "en"
    }));
    this.registerView(WORKSPACE_PREVIEW_VIEW_TYPE, leaf => new WorkspacePreviewView(leaf, { service: this.services.workspace }));
    registerWorkspacePreviewExtension(this);
    this.registerView(LIFE_VIEW_TYPES.finance, leaf => new EchoInkMobileFinanceView(leaf, this.services.lifestyle, "finance"));
    this.workbench = new MobileWorkbenchService(this.app, this.store, () => this.settings, () => this.services, this.runtime);
    if (!Platform.isTablet) {
      this.iphoneNavigation = new IPhoneShellWorkspace(this.app.workspace);
      this.registerView(IPHONE_SHELL_VIEW, leaf => new EchoInkIPhoneView(leaf, this));
    } else {
      this.ipadNavigation = new IPadShellWorkspace(this.app.workspace);
      this.registerView(IPAD_SHELL_HOME_VIEW, leaf => new EchoInkIPadView(leaf, this, "home"));
      this.registerView(IPAD_SHELL_AGENT_VIEW, leaf => new EchoInkIPadView(leaf, this, "agent"));
      this.registerView(IPAD_SHELL_SETTINGS_VIEW, leaf => new EchoInkIPadSettingsView(leaf, this));
      this.navigation.useWorkbenchRoutes({
        home: async () => { await this.ipadNavigation!.openHome(); },
        open: async () => {
          const page = this.store.state.page;
          const task = page.kind === "detail" ? this.store.getSession(page.taskId) : undefined;
          await this.openIPadAgent(task && (task.taskStatus || task.messages.length || task.draft)
            ? { kind: "task", taskId: task.id }
            : { kind: "agent", agentId: page.kind === "list" ? page.agentId : task?.agentId ?? "sol" });
        }
      });
    }
    this.registerView(MOBILE_VIEW, leaf => new EchoInkMobileView(leaf, this));
    this.registerView(MOBILE_SETTINGS_VIEW, leaf => new EchoInkMobileView(leaf, this, true));
    this.registerView(VIEW_TYPE_ECHOINK_HOME, leaf => new EchoInkMobileHomeView(leaf, this.services));
  }
  async open(): Promise<void> {
    if (!Platform.isTablet) {
      const leaf = await this.iphoneNavigation!.open();
      if (leaf.view instanceof EchoInkIPhoneView) await leaf.view.whenReady();
      return;
    }
    if (Platform.isTablet) await this.navigation.openHome();
    await this.navigation.open();
  }
  async openIPhoneRoute(route: IPhoneRoute): Promise<void> {
    const leaf = await this.iphoneNavigation!.open();
    if (leaf.view instanceof EchoInkIPhoneView) await leaf.view.navigate(route);
  }
  async openIPadAgent(route: IPadAgentRoute): Promise<void> {
    const leaf = await this.ipadNavigation!.openAgent();
    if (leaf.view instanceof EchoInkIPadView) await leaf.view.navigate(route);
  }
  async openExpertHall(aboutId?: string): Promise<void> {
    const leaf = this.app.workspace.getLeavesOfType(EXPERT_HALL_VIEW_TYPE)[0] ?? this.app.workspace.getLeaf("tab");
    await leaf.setViewState({ type: EXPERT_HALL_VIEW_TYPE, active: true, state: aboutId ? { aboutId } : {} });
    await this.app.workspace.revealLeaf(leaf);
  }
  async openExpertConversation(_agentId: string, conversationId: string): Promise<void> {
    if (Platform.isTablet) await this.openIPadAgent({ kind: "task", taskId: conversationId });
    else await this.openIPhoneRoute({ kind: "task", taskId: conversationId });
  }
  async openWorkspacePreview(path: string): Promise<void> {
    const target = workspacePath(path);
    if (!/\.html$/iu.test(target)) throw new Error("请选择工作区内的 HTML 文件进行预览。");
    const leaf = this.app.workspace.getLeavesOfType(WORKSPACE_PREVIEW_VIEW_TYPE).find(leaf => leaf.view instanceof WorkspacePreviewView && leaf.view.getState().path === target) ?? this.app.workspace.getLeaf("tab");
    await leaf.setViewState({ type: WORKSPACE_PREVIEW_VIEW_TYPE, active: true, state: { file: target } });
    await this.app.workspace.revealLeaf(leaf);
  }
  async resumeIPadTask(taskId: string): Promise<void> {
    const leaf = await this.ipadNavigation!.openAgent();
    if (leaf.view instanceof EchoInkIPadView) await leaf.view.resumeTask(taskId);
  }
  async openModule(module: AgentModuleId): Promise<void> {
    if (Platform.isTablet) { await this.openIPadModule(module); return; }
    const leaf = await this.iphoneNavigation!.open();
    if (leaf.view instanceof EchoInkIPhoneView) await leaf.view.openModule(module);
  }
  async openIPadModule(module: AgentModuleId): Promise<void> {
    const leaf = await this.ipadNavigation!.openHome();
    if (leaf.view instanceof EchoInkIPadView) await leaf.view.openModule(module);
  }
  async openIPadProject(projectId: string): Promise<void> {
    const leaf = await this.ipadNavigation!.openHome();
    if (leaf.view instanceof EchoInkIPadView) await leaf.view.openProject(projectId);
  }
  async openIPadSearch(): Promise<void> {
    const leaf = await this.ipadNavigation!.openHome();
    if (leaf.view instanceof EchoInkIPadView) await leaf.view.openSearch();
  }
  async openIPadSettings(category?: string, creation?: AgentEditorCreationOptions): Promise<void> {
    const leaf = await this.ipadNavigation!.openSettings();
    if (leaf.view instanceof EchoInkIPadSettingsView) await leaf.view.openCategory(category, creation);
  }
  async showPage(page: MobileSettingsRoute): Promise<void> {
    if (Platform.isTablet) {
      if (page === "knowledge" || page === "english-diary-settings") { await this.openIPadSettings(page); return; }
      if (page === "settings" || page === "providers" || page === "account") {
        await this.openIPadSettings(page === "providers" ? "model" : page === "account" ? "account" : undefined);
        return;
      }
      const leaf = await this.navigation.openSettings();
      if (leaf.view instanceof EchoInkMobileView) leaf.view.showPage(page);
      return;
    }
    const leaf = await this.iphoneNavigation!.open();
    if (leaf.view instanceof EchoInkIPhoneView) await leaf.view.showPage(page);
  }
  /** A sync tool rewrote data.json: shared settings come in, the mobile look and this device's switches stay. */
  async onExternalSettingsChange(): Promise<void> {
    try {
      const incoming = loadMobileSettings(await this.loadData());
      if (!mergeExternalSettings(this.settings, incoming, MOBILE_DEVICE_SETTING_KEYS)) return;
      overlayDeviceSettings(this.settings, readDeviceSettings(this.app), MOBILE_DEVICE_SETTING_KEYS);
      this.applyAppearanceTheme();
      this.refreshSettingsSurfaces();
    } catch (error) { console.error("EchoInk external settings change could not be applied", error); }
  }
  private startXiaoechoCatalog(): void {
    const readSettings = () => this.settings;
    const token = () => this.accountService.apiToken();
    const service = new XiaoechoCatalogService({
      get settings() { return readSettings(); }, token,
      persist: () => this.saveSettings(),
      notifyModelRetired: () => new Notice(this.settings.settingsLanguage === "en"
        ? "The model was retired. Switched to auto." : "所选模型已下架，已切换到 auto。")
    }, async (url, init) => {
      if (url !== `${XIAOECHO_API_BASE_URL}/models` || init.signal?.aborted) throw new Error("Invalid xiaoecho catalog request");
      const response = await requestUrl({ url, method: "GET", headers: { ...init.headers as Record<string, string> }, throw: false });
      if (init.signal?.aborted || (init.headers as Record<string, string>).authorization !== `Bearer ${token()}`) throw new Error("Xiaoecho session changed");
      if (response.status === 401) void this.accountService.refresh(true).catch(() => undefined);
      return { status: response.status, json: async () => response.json as unknown };
    }, mobileXiaoechoModelConfig);
    this.xiaoechoCatalog = service;
    this.register(() => { service.dispose(); this.xiaoechoCatalog = undefined; });
    this.register(subscribeXiaoechoCatalogChanges(() => this.repairMobileXiaoechoDrafts()));
    let previous: number | null | undefined;
    const changed = () => {
      // AccountService publishes its generation after verifying the saved or new identity.
      const current = this.accountService.read().identity ? this.accountService.checkInSession() : null;
      if (current === previous) return;
      previous = current;
      if (current === null) return;
      const added = ensureMobileXiaoecho(this.settings);
      if (added) void this.saveSettings().catch(() => undefined);
      this.repairMobileXiaoechoDrafts();
      this.refreshXiaoechoCatalog(true);
    };
    this.register(this.accountService.subscribe(changed));
    changed();
  }

  private refreshXiaoechoCatalog(force = false): void {
    void this.xiaoechoCatalog?.refresh(force).catch(() => undefined);
  }

  private repairMobileXiaoechoDrafts(): void {
    const settings = this.settings;
    const repair = (draft: { selectedModel?: string; selectedProviderSettingsId?: string }) => {
      if (draft.selectedModel === undefined) return;
      const resolved = repairXiaoechoModelSelection(settings, { providerSettingsId: draft.selectedProviderSettingsId, modelId: draft.selectedModel });
      if (resolved.modelId === draft.selectedModel) return;
      draft.selectedModel = resolved.modelId;
      draft.selectedProviderSettingsId = resolved.providerSettingsId;
    };
    const diary = settings.englishDiary;
    if (diary.providerSettingsId && diary.modelId) {
      const choice = { selectedProviderSettingsId: diary.providerSettingsId, selectedModel: diary.modelId };
      repair(choice);
      if (choice.selectedModel !== diary.modelId) {
        diary.modelId = choice.selectedModel;
        // Consent stays bound to the original model; the user can approve auto on the diary page.
        void this.saveSettings().catch(() => undefined);
      }
    }
    if (this.store.unavailableReason || this.store.taskFileChanged) return;
    void this.store.update(state => {
      for (const draft of Object.values(state.newTaskDrafts ?? {})) repair(draft);
      for (const task of state.sessions) if (task.draftContext) repair(task.draftContext);
    }, { skipUnchanged: true }).then(() => this.runtime.onChange()).catch(() => undefined);
  }

  private showXiaoechoNotice(kind: "login" | "points" | "temporary-fallback"): void {
    if (this.unloaded) return;
    const language = this.settings.settingsLanguage;
    const english = language === "en";
    if (kind === "temporary-fallback") {
      new Notice(english ? "The selected route was busy. Auto answered this time." : "所选线路暂不可用，本次由 auto 回答。");
      return;
    }
    const doc = this.app.workspace.containerEl?.ownerDocument ?? document;
    const content = ownedFragment(doc), message = ownedEl(doc, "p"), button = ownedEl(doc, "button");
    message.textContent = kind === "login" ? mobileXiaoechoLoginError(language).message : xiaoechoFailureText("POINTS_INSUFFICIENT", language);
    button.type = "button";
    button.textContent = kind === "login" ? english ? "Sign in" : "去登录" : english ? "Account & membership" : "账号与会员";
    content.append(message, button);
    const notice = new Notice(content, 12000);
    button.onclick = () => { notice.hide(); void this.showPage("account").catch(() => undefined); };
  }

  private startDecisionClient(): void {
    if (!membershipApiUrl) return;
    const token = () => this.accountService?.apiToken() ?? null;
    const client = new DecisionClient({ fetch: createDecisionFetch(membershipApiUrl), token, state: () => this.settings.smartJudgment,
      saveState: async state => { this.settings.smartJudgment = state; await this.saveSettings(); } });
    this.decisionClient = client;
    setDecisionClient(client);
    this.register(() => { setDecisionClient(null); this.decisionClient = null; });
    let lastToken = token();
    void client.refreshStatus();
    this.register(this.accountService.subscribe(() => { const next = token(); if (next !== lastToken) { lastToken = next; void client.refreshStatus(); } }));
  }
  onunload(): void {
    this.unloaded = true;
    this.lifeProfile?.dispose(); void this.life?.dispose(); this.life = undefined;
    this.reportLogin.dispose();
    this.company?.dispose(); this.company = null;
    (this.app.workspace.containerEl?.ownerDocument ?? document).body.removeAttribute(ECHOINK_THEME_ATTRIBUTE);
    this.workbench?.dispose();
    this.iphoneNavigation?.dispose();
    this.ipadNavigation?.dispose();
    this.accountService?.dispose();
    const stopped = this.runtime?.shutdown("plugin_disabled");
    if (stopped !== undefined) this.store.trackShutdown(stopped);
    this.runtime?.dispose();
    void stopped?.catch(error => this.failureNotice(error, "中断记录未能保存，原有内容未受影响。请重新打开 EchoInk。", "The interruption record could not be saved; your content is unaffected. Reopen EchoInk."));
    void this.services?.dispose();
  }
}

async function flushTaskView(store: MobileStore): Promise<void> {
  await store.flush().catch(error => { if (!(error instanceof MobileTaskFileChanged)) throw error; });
}

// A native tab switch keeps the inner page mounted, so its onShow does not run.
function refreshAccountOnTabReturn(view: ItemView, account: AccountService, showingAccount: () => boolean): void {
  let away = false;
  view.registerEvent(view.app.workspace.on("active-leaf-change", leaf => {
    if (leaf !== view.leaf) { away = true; return; }
    if (!away) return;
    away = false;
    if (showingAccount()) void account.refresh();
  }));
}

export class EchoInkIPhoneView extends ItemView {
  private ui?: IPhoneWorkbench;
  private mounting?: Promise<void>;
  private markdown = new Component();
  constructor(leaf: WorkspaceLeaf, private readonly plugin: EchoInkMobilePlugin) { super(leaf); }
  getViewType(): string { return IPHONE_SHELL_VIEW; }
  onPaneMenu(menu: Menu, source: string): void {
    super.onPaneMenu(menu, source);
    const language = this.plugin.settings.settingsLanguage;
    menu.addItem(item => item.setTitle(language === "en" ? "EchoInk settings" : "EchoInk 设置").setIcon("settings")
      .onClick(() => this.showPage("settings").catch(error => new Notice(settingsErrorText(error, SETTINGS_FALLBACK.mobilePage, language)))));
  }
  getDisplayText(): string { return "EchoInk"; }
  getIcon(): string { return "bot"; }
  refreshSettings(): void {
    this.plugin.applyAppearanceTheme(this.contentEl.ownerDocument);
    this.contentEl.dataset.appearance = this.plugin.settings.mobileUi.appearance;
    this.contentEl.classList.toggle("em-large-text", this.plugin.settings.mobileUi.largeText);
  }
  onOpen(): Promise<void> {
    if (this.mounting) return this.mounting;
    this.contentEl.replaceChildren(); this.addChild(this.markdown); this.refreshSettings();
    this.ui = new IPhoneWorkbench(this.contentEl, {
      app: this.app, store: this.plugin.store, runtime: this.plugin.runtime, services: this.plugin.services,
      reloadTaskFile: () => this.plugin.reloadTaskFile(),
      releaseUpdate: this.plugin.releaseUpdate, workbenchNotices: this.plugin.workbenchNotices,
      agents: this.plugin.services.agents, workbench: this.plugin.workbench!, company: () => this.plugin.company?.service ?? null, syncOverview: () => this.plugin.company?.overview ?? null, syncRequests: () => this.plugin.company?.requests ?? null, cloudSync: () => this.plugin.cloudSync,
      accountService: this.plugin.accountService, reportLogin: this.plugin.reportLogin, version: this.plugin.manifest.version,
      modelRequest: this.plugin.modelRequest, modelFetch: this.plugin.modelFetch,
      settings: () => this.plugin.settings, saveSettings: () => this.plugin.saveSettings(),
      openNote: async path => {
        const file = this.app.vault.getAbstractFileByPath(path);
        if (!(file instanceof TFile)) throw new Error("笔记不存在。");
        await this.plugin.iphoneNavigation!.openNote(file);
      },
      openLegacy: page => this.showPage(page), openModule: module => this.openModule(module),
      renderMarkdown: (text, element, sourcePath) => { void MarkdownRenderer.render(this.app, normalizeMarkdownMath(text), element, sourcePath ?? "", this.markdown); }
    });
    refreshAccountOnTabReturn(this, this.plugin.accountService, () => this.ui?.shell.activePageId === "iphone-settings-account");
    return this.mounting = this.ui.mount();
  }
  async whenReady(): Promise<void> { await this.mounting; }
  private async ready(): Promise<IPhoneWorkbench | undefined> {
    const ui = this.ui; await this.whenReady(); return this.ui === ui ? ui : undefined;
  }
  async openModule(module: AgentModuleId): Promise<void> { await (await this.ready())?.openModule(module); }
  async navigate(route: IPhoneRoute): Promise<void> { await (await this.ready())?.navigate(route); }
  async showPage(page: MobileSettingsRoute): Promise<void> { await (await this.ready())?.openLegacy(page); }
  async onClose(): Promise<void> {
    const ui = this.ui; this.ui = undefined; this.mounting = undefined; ui?.dispose();
    this.removeChild(this.markdown); await flushTaskView(this.plugin.store);
  }
}

/** A native central tab or native right leaf; only data and services are shared. */
export class EchoInkIPadView extends ItemView {
  private ui?: IPadWorkbench | IPadAgentPane;
  private mounting?: Promise<void>;
  private markdown = new Component();
  constructor(leaf: WorkspaceLeaf, private readonly plugin: EchoInkMobilePlugin, private readonly area: "home" | "agent") { super(leaf); }
  getViewType(): string { return this.area === "home" ? IPAD_SHELL_HOME_VIEW : IPAD_SHELL_AGENT_VIEW; }
  getDisplayText(): string { return this.area === "home" ? "工作台" : "EchoInk"; }
  getIcon(): string { return this.area === "home" ? "layout-dashboard" : "bot"; }
  refreshSettings(): void {
    this.plugin.applyAppearanceTheme(this.contentEl.ownerDocument);
    for (const root of [this.contentEl, ...Array.from(this.contentEl.querySelectorAll<HTMLElement>(".echoink-ipad"))]) {
      root.dataset.appearance = this.plugin.settings.mobileUi.appearance;
      root.classList.toggle("em-large-text", this.plugin.settings.mobileUi.largeText);
    }
  }
  onOpen(): Promise<void> {
    if (this.mounting) return this.mounting;
    this.contentEl.replaceChildren(); this.addChild(this.markdown); this.refreshSettings();
    const host: IPadWorkbenchHost = {
      app: this.app, store: this.plugin.store, runtime: this.plugin.runtime, services: this.plugin.services,
      reloadTaskFile: () => this.plugin.reloadTaskFile(),
      releaseUpdate: this.plugin.releaseUpdate, workbenchNotices: this.plugin.workbenchNotices,
      agents: this.plugin.services.agents, workbench: this.plugin.workbench!, company: () => this.plugin.company?.service ?? null, syncOverview: () => this.plugin.company?.overview ?? null, syncRequests: () => this.plugin.company?.requests ?? null, cloudSync: () => this.plugin.cloudSync,
      accountService: this.plugin.accountService, reportLogin: this.plugin.reportLogin, version: this.plugin.manifest.version,
      modelRequest: this.plugin.modelRequest, modelFetch: this.plugin.modelFetch,
      settings: () => this.plugin.settings, saveSettings: () => this.plugin.saveSettings(),
      openHome: async (resetRoute = false) => {
        const leaf = await this.plugin.ipadNavigation!.openHome();
        if (resetRoute && leaf.view instanceof EchoInkIPadView) { const ui = await leaf.view.ready(); if (ui instanceof IPadWorkbench) await ui.navigate({ kind: "home" }); }
      },
      openAgent: route => this.plugin.openIPadAgent(route), openProject: projectId => this.plugin.openIPadProject(projectId),
      openLegacy: page => this.plugin.showPage(page), openModule: module => this.plugin.openIPadModule(module),
      openSearch: () => this.plugin.openIPadSearch(),
      openSettings: (category, creation) => this.plugin.openIPadSettings(category, creation),
      resumeTask: taskId => this.plugin.resumeIPadTask(taskId),
      openNote: async path => {
        const file = this.app.vault.getAbstractFileByPath(path);
        if (!(file instanceof TFile)) throw new Error("笔记不存在。");
        await this.plugin.ipadNavigation!.openNote(file);
      },
      renderMarkdown: (text, element, sourcePath) => { void MarkdownRenderer.render(this.app, normalizeMarkdownMath(text), element, sourcePath ?? "", this.markdown); }
    };
    this.ui = this.area === "home" ? new IPadWorkbench(this.contentEl, host) : new IPadAgentPane(this.contentEl, host);
    const ui = this.ui;
    return this.mounting = ui.mount().then(() => { if (this.ui === ui) this.refreshSettings(); });
  }
  private async ready(): Promise<IPadWorkbench | IPadAgentPane | undefined> {
    const ui = this.ui; await this.mounting; return this.ui === ui ? ui : undefined;
  }
  async navigate(route: IPadAgentRoute): Promise<void> { const ui = await this.ready(); if (ui instanceof IPadAgentPane) await ui.navigate(route); }
  async resumeTask(taskId: string): Promise<void> { const ui = await this.ready(); if (ui instanceof IPadAgentPane) await ui.resumeTask(taskId); }
  async openModule(module: AgentModuleId): Promise<void> { const ui = await this.ready(); if (ui instanceof IPadWorkbench) await ui.openModule(module); }
  async openSearch(): Promise<void> { const ui = await this.ready(); if (ui instanceof IPadWorkbench) await ui.openSearch(); }
  async openProject(projectId: string): Promise<void> { const ui = await this.ready(); if (ui instanceof IPadWorkbench) await ui.openProject(projectId); }
  async onClose(): Promise<void> {
    const ui = this.ui; this.ui = undefined; this.mounting = undefined; ui?.dispose();
    this.removeChild(this.markdown); await flushTaskView(this.plugin.store);
  }
}

export class EchoInkIPadSettingsView extends ItemView {
  private ui?: IPadSettings;
  private mounting?: Promise<void>;
  private markdown = new Component();
  constructor(leaf: WorkspaceLeaf, private readonly plugin: EchoInkMobilePlugin) { super(leaf); }
  getViewType(): string { return IPAD_SHELL_SETTINGS_VIEW; }
  getDisplayText(): string { return "EchoInk 设置"; }
  getIcon(): string { return "settings"; }
  refreshSettings(): void {
    this.plugin.applyAppearanceTheme(this.contentEl.ownerDocument);
    for (const root of [this.contentEl, ...Array.from(this.contentEl.querySelectorAll<HTMLElement>(".echoink-ipad"))]) {
      root.dataset.appearance = this.plugin.settings.mobileUi.appearance;
      root.classList.toggle("em-large-text", this.plugin.settings.mobileUi.largeText);
    }
  }
  onOpen(): Promise<void> {
    if (this.mounting) return this.mounting;
    this.contentEl.replaceChildren(); this.addChild(this.markdown); this.refreshSettings();
    this.ui = new IPadSettings(this.contentEl, {
      app: this.app, store: this.plugin.store, runtime: this.plugin.runtime, services: this.plugin.services,
      agents: this.plugin.services.agents, workbench: this.plugin.workbench!, company: () => this.plugin.company?.service ?? null, syncOverview: () => this.plugin.company?.overview ?? null, syncRequests: () => this.plugin.company?.requests ?? null, cloudSync: () => this.plugin.cloudSync,
      accountService: this.plugin.accountService, reportLogin: this.plugin.reportLogin, version: this.plugin.manifest.version, modelRequest: this.plugin.modelRequest, modelFetch: this.plugin.modelFetch,
      settings: () => this.plugin.settings, saveSettings: () => this.plugin.saveSettings(),
      openHome: async () => { await this.plugin.ipadNavigation!.openHome(); },
      openAgent: route => this.plugin.openIPadAgent(route),
      openLegacy: page => this.plugin.showPage(page), openModule: module => this.plugin.openIPadModule(module),
      openSearch: () => this.plugin.openIPadSearch(), resumeTask: id => this.plugin.resumeIPadTask(id),
      openSettings: (category, creation) => this.plugin.openIPadSettings(category, creation),
      openNote: async path => {
        const file = this.app.vault.getAbstractFileByPath(path);
        if (!(file instanceof TFile)) throw new Error("笔记不存在。");
        await this.plugin.ipadNavigation!.openNote(file);
      },
      renderMarkdown: (text, element, sourcePath) => { void MarkdownRenderer.render(this.app, normalizeMarkdownMath(text), element, sourcePath ?? "", this.markdown); }
    });
    refreshAccountOnTabReturn(this, this.plugin.accountService, () => this.ui?.shell.activePageId === "ipad-settings-account");
    const ui = this.ui;
    return this.mounting = ui.mount().then(() => { if (this.ui === ui) this.refreshSettings(); });
  }
  async openCategory(category?: string, creation?: AgentEditorCreationOptions): Promise<void> {
    const ui = this.ui; await this.mounting; if (this.ui === ui) await ui?.open(category, creation);
  }
  async onClose(): Promise<void> {
    const ui = this.ui; this.ui = undefined; this.mounting = undefined; ui?.dispose();
    this.removeChild(this.markdown); await flushTaskView(this.plugin.store);
  }
}

class EchoInkMobileFinanceView extends LifestyleView {
  private viewport?: MobileViewport;
  async onOpen(): Promise<void> { this.contentEl.addClass("echoink-mobile-finance"); this.viewport = new MobileViewport(this.contentEl); await super.onOpen(); }
  async onClose(): Promise<void> { await super.onClose(); this.viewport?.dispose(); this.contentEl.removeClass("echoink-mobile-finance"); }
}

export class EchoInkMobileView extends ItemView {
  private ui?: MobileUI;
  private requestedPage?: MobileSettingsRoute;
  private markdown = new Component();
  constructor(leaf: WorkspaceLeaf, private plugin: EchoInkMobilePlugin, private settingsOnly = false) { super(leaf); }
  getViewType() { return this.settingsOnly ? MOBILE_SETTINGS_VIEW : MOBILE_VIEW; }
  getDisplayText() { return this.settingsOnly ? "EchoInk 设置" : "EchoInk"; }
  getIcon() { return this.settingsOnly ? "settings-2" : "bot"; }
  showPage(page: MobileSettingsRoute) {
    if (this.settingsOnly && page === "settings") return;
    if (page !== "settings") this.requestedPage = page;
    this.ui?.showPage(page);
  }
  refreshSettings() { this.ui?.refreshSettings(); }
  showChat() { this.ui?.showChat(); }
  async onOpen(): Promise<void> {
    this.addChild(this.markdown);
    this.ui = new MobileUI(this.contentEl, {
      app: this.app, store: this.plugin.store, runtime: this.plugin.runtime,
      isTablet: Platform.isTablet,
      settingsOnly: this.settingsOnly,
      openSettings: page => this.plugin.showPage(page),
      openChat: async () => { await this.plugin.navigation.open(); for (const leaf of this.app.workspace.getLeavesOfType(MOBILE_VIEW)) if (leaf.view instanceof EchoInkMobileView) leaf.view.showChat(); },
      services: this.plugin.services, version: this.plugin.manifest.version, accountService: this.plugin.accountService,
      settings: () => this.plugin.settings,
      saveSettings: () => this.plugin.saveSettings(),
      openNote: async path => {
        const file = this.app.vault.getAbstractFileByPath(path);
        if (!(file instanceof TFile)) throw new Error("笔记不存在。");
        await this.plugin.navigation.openNote(file, this.leaf);
      },
      beginRender: () => { this.removeChild(this.markdown); this.markdown = new Component(); this.addChild(this.markdown); },
      renderMarkdown: (text, element, sourcePath) => { void MarkdownRenderer.render(this.app, normalizeMarkdownMath(text), element, sourcePath ?? this.plugin.store.session.notePath, this.markdown); }
    });
    this.ui.mount();
    if (this.requestedPage) this.ui.showPage(this.requestedPage);
  }
  async onClose(): Promise<void> {
    this.ui?.destroy();
    this.ui = undefined;
    await flushTaskView(this.plugin.store);
  }
}

class EchoInkMobileHomeView extends EchoInkHomeView {
  private mobileViewport?: MobileViewport;
  async onOpen(): Promise<void> { await super.onOpen(); this.contentEl.addClass("echoink-mobile-home"); this.mobileViewport = new MobileViewport(this.contentEl); }
  async onClose(): Promise<void> { this.mobileViewport?.dispose(); this.contentEl.removeClass("echoink-mobile-home"); await super.onClose(); }
}
