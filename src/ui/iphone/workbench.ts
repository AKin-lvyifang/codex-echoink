import { settingsErrorText } from "../../core/error-copy";
import { runErrors } from "../../run-reports/recent-errors";
import { Notice } from "obsidian";
import { MobileTaskFileChanged } from "../../mobile/store";
import { isMobileXiaoechoPointsError } from "../../mobile/xiaoecho-request";
import { createTaskFileRecovery } from "../mobile/task-file-recovery";
import { iphoneButton } from "./workbench-elements";
import { SETTINGS_FALLBACK } from "../../core/error-copy/codes/settings";
import { IPhoneShell } from "./shell";
import { createAgentPage, createHomePage } from "./workbench-pages";
import { createAgentFormPage } from "./agent-form";
import { createTaskPage } from "./task-detail";
import { createProjectPage, createRemoteConversationPage } from "./company-pages";
import type { IPhonePageContext, IPhoneRoute, IPhoneWorkbenchHost } from "./workbench-contract";
import type { MobileSettingsRoute } from "../mobile/settings-pages";
import type { AgentModuleId } from "../../agents/types";
import { MobileUI } from "../mobile/mobile-ui";
import { shellElement } from "../mobile/shell-controls";
import { IPhoneSettingsPages } from "./settings-pages";
import { mobileModuleEnabled } from "../../mobile/module-settings";
import { openIPhoneJournal } from "./journal-pages";
import { openIPhoneTodos, openIPhoneTodoSettings } from "./todo-pages";
import { openIPhoneFinance } from "./finance-pages";
import { openIPhoneFinanceSettings } from "./finance-settings-pages";
import { openIPhoneKnowledgeSettings } from "./knowledge-settings-pages";
import { openIPhoneKnowledge } from "./knowledge-pages";
import { openIPhoneEnglishDiary, openIPhoneEnglishDiarySettings } from "./english-diary-pages";

/** iPhone page composition. iPad never instantiates this controller. */
export class IPhoneWorkbench {
  readonly shell: IPhoneShell;
  private readonly context: IPhonePageContext;
  private serial = Promise.resolve();
  private closed = false;
  private readonly settingsPages: IPhoneSettingsPages;
  private readonly recovery: ReturnType<typeof createTaskFileRecovery>;
  constructor(private readonly root: HTMLElement, private readonly host: IPhoneWorkbenchHost) {
    this.recovery = createTaskFileRecovery(root.ownerDocument, host, (label, action) => iphoneButton(root.ownerDocument, label, action, "is-primary"));
    this.shell = new IPhoneShell(root, { onError: error => this.error(error),
      pageNotice: id => /^(iphone-home$|iphone-agent-(?!form)|task:)/u.test(id) ? this.recovery?.element : undefined });
    this.context = { host: { ...host, openLegacy: page => this.openLegacy(page) }, document: root.ownerDocument, shell: this.shell,
      navigate: (route, replace) => this.navigate(route, replace), error: error => this.error(error) };
    this.settingsPages = new IPhoneSettingsPages(this.context, page => this.openLegacy(page));
  }
  async mount(): Promise<void> {
    this.shell.mount(createHomePage(this.context));
    const page = this.host.store.state.page;
    if (page.kind === "detail" && !this.host.store.taskFileChanged) {
      const task = this.host.store.state.sessions.find(task => task.id === page.taskId);
      if (task && (task.messages.length || task.draft)) {
        await this.navigate({ kind: "agent", agentId: task.agentId });
        await this.navigate({ kind: "task", taskId: task.id });
      }
    }
  }
  navigate(route: IPhoneRoute, replace = false): Promise<void> {
    if (this.host.store.unavailableReason && route.kind === "task") return this.navigate({ kind: "agent", agentId: "sol" }, replace);
    const next = this.serial.catch(() => {}).then(async () => {
      if (this.closed) return;
      if (route.kind === "task" && this.shell.activePageId !== `task:${route.taskId}`) {
        const task = this.host.store.getSession(route.taskId);
        if (!task) throw new Error("任务已不存在。");
        const list = createAgentPage(this.context, task.agentId);
        if (this.shell.activePageId !== list.id) {
          if (this.shell.hasPage(list.id)) {
            list.dispose?.();
            if (!await this.shell.backTo(list.id)) return;
          } else if (!await this.shell.push(list)) { list.dispose?.(); return; }
        } else list.dispose?.();
      }
      const page = route.kind === "home" ? createHomePage(this.context)
        : route.kind === "agent" ? createAgentPage(this.context, route.agentId)
        : route.kind === "task" ? createTaskPage(this.context, route.taskId)
        : route.kind === "project" ? createProjectPage(this.context, route.projectId, route.deviceId)
        : route.kind === "remote-conversation" ? createRemoteConversationPage(this.context, route.deviceId, route.conversationId)
        : createAgentFormPage(this.context, route.agentId, route.creation);
      if (page.id === this.shell.activePageId) { page.dispose?.(); return; }
      const existing = this.shell.hasPage(page.id);
      const moved = existing ? await this.shell.backTo(page.id) : replace ? await this.shell.replace(page) : await this.shell.push(page);
      if (existing) page.dispose?.();
      if (!moved) { if (!existing) page.dispose?.(); return; }
      try {
        if (route.kind === "agent" && !this.host.store.unavailableReason) await this.host.store.update(state => { state.page = { kind: "list", agentId: route.agentId }; });
        if (route.kind === "task") await this.host.store.update(state => {
          state.activeSessionId = route.taskId; state.page = { kind: "detail", taskId: route.taskId };
          const task = state.sessions.find(task => task.id === route.taskId);
          if (task) task.lastReadAt = Date.now();
        });
      } catch (error) { if (!(error instanceof MobileTaskFileChanged)) throw error; }
      if (route.kind === "task") this.host.workbench.refreshTasks?.();
    });
    this.serial = next;
    return next;
  }
  async openLegacy(page: MobileSettingsRoute): Promise<void> {
    if (page === "settings") return this.settingsPages.open();
    if (page === "providers") return this.settingsPages.open("model");
    if (page === "account") return this.settingsPages.open("account");
    if (page === "knowledge") return openIPhoneKnowledgeSettings(this.context);
    if (page === "english-diary-settings") return openIPhoneEnglishDiarySettings(this.context, () => this.settingsPages.refresh());
    if (page === "todos" || page === "todos-settings") return openIPhoneTodoSettings(this.context);
    if (page === "finance-settings") return openIPhoneFinanceSettings(this.context);
    if (page === "finance-merchants") return openIPhoneFinanceSettings(this.context, "merchants");
    if (page === "finance-accounts") return openIPhoneFinanceSettings(this.context, "accounts");
    if (page === "finance-categories") return openIPhoneFinanceSettings(this.context, "categories");
    const content = shellElement(this.root.ownerDocument, "div", "ip-legacy");
    const ui = new MobileUI(content, {
      app: this.host.app, store: this.host.store, runtime: this.host.runtime, services: this.host.services,
      settings: this.host.settings, saveSettings: this.host.saveSettings, settingsOnly: true,
      accountService: this.host.accountService, version: this.host.version,
      settingsRoot: page, onSettingsRootBack: async () => { await this.shell.back(); },
      openChat: async () => { await this.shell.back(); }, openNote: this.host.openNote,
      beginRender: () => {}, renderMarkdown: this.host.renderMarkdown
    });
    ui.mount();
    const accepted = await this.shell.push({ id: `legacy:${page}`, title: "设置", header: "content", content, dispose: () => { ui.destroy(); this.settingsPages.refresh(); } });
    if (!accepted) ui.destroy();
  }
  async openModule(module: AgentModuleId): Promise<void> {
    if (!mobileModuleEnabled(this.host.settings(), module)) throw new Error("此模块已停用。");
    if (module === "journal") return openIPhoneJournal(this.context);
    if (module === "todos") return openIPhoneTodos(this.context);
    if (module === "knowledge-base") return openIPhoneKnowledge(this.context);
    if (module === "finance") return openIPhoneFinance(this.context);
    if (module === "english-diary") return openIPhoneEnglishDiary(this.context);
  }
  private error(error: unknown): void {
    if (error instanceof MobileTaskFileChanged) return;
    runErrors.record("mobile.page", error, { conversationId: this.shell.activePageId?.startsWith("task:") ? this.shell.activePageId.slice(5) : undefined });
    if (!isMobileXiaoechoPointsError(error)) new Notice(settingsErrorText(error, SETTINGS_FALLBACK.mobilePage, this.host.settings().settingsLanguage));
  }
  dispose(): void { this.closed = true; this.recovery?.dispose(); this.shell.dispose(); }
}
