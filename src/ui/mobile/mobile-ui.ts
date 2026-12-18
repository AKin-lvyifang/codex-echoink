import { settingsErrorText } from "../../core/error-copy";
import { MobileSubmissionScroller } from "./submission-scroll";
import { renderComposerSubmission } from "../composer-submission-renderer";
import { renderMobilePreparation, renderMobileSearchResult } from "./preparation";
import { messageRunIds } from "../../mobile/task-recovery";
import { TOOL_ROUND_STOP_MESSAGE } from "../../agents/tool-round-budget";
import { getDecisionClient } from "../../membership/decision-client";
import { smartJudgmentExhaustedActions, smartJudgmentExhaustedText, smartJudgmentIntroText } from "../smart-judgment-copy";
import { formatMobileDateTime } from "../../mobile/date-display";
import { SETTINGS_FALLBACK } from "../../core/error-copy/codes/settings";
import { setIcon, type App } from "obsidian";
import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { ToolResultMessage } from "@earendil-works/pi-ai";
import type { ApiProviderConfig } from "../../settings/settings";
import { renderProviderBrandIcon } from "../../settings/provider-brand-icons";
import { renderAnimatedSettingsTabIcon } from "../../settings/animated-settings-tab-icon";
import { MOBILE_DEFAULT_WELCOME, mobileModel, mobilePresets, mobileProvider, selectedModel, supportedProvider, validateMobileProvider, type MobileSettings } from "../../mobile/settings";
import { memoryCategories } from "../../mobile/tools";
import { type MobilePermission, MobileStore } from "../../mobile/store";
import { MobileRuntime } from "../../mobile/runtime";
import type { MobileServices } from "../../mobile/services";
import { MobileViewport } from "./viewport";
import { MobileSettingsPages, type MobileSettingsPage, type MobileSettingsRoute } from "./settings-pages";
import { defaultAgentIdentityState } from "../../harness/memory/agent-identity-model";
import { resolveAgentAvatarUrl } from "../agent-avatar-presets";
import { renderSettingsGearIcon } from "../codex-icon";
import { ownedEl } from "../owned-dom";
import { bindProviderHttpWarning } from "../provider-http-warning";
import type { AccountService } from "../../membership/account-service";
import type { MobileResumeSnapshot, MobileTaskInteraction } from "../../mobile/task-contracts";
import type { EchoInkQuestionAnswer } from "../../types/conversation-turn";

export interface MobileUIHost {
  app: App;
  isTablet?: boolean;
  settingsOnly?: boolean;
  settingsRoot?: MobileSettingsRoute;
  onSettingsRootBack?(): Promise<void>;
  openSettings?(page: MobileSettingsRoute): Promise<void>;
  openChat?(): Promise<void>;
  services?: MobileServices;
  version?: string;
  accountService?: AccountService;
  applyAppearance?(): void;
  store: MobileStore;
  runtime: MobileRuntime;
  settings(): MobileSettings;
  saveSettings(): Promise<void>;
  openNote(path: string): Promise<void>;
  beginRender(): void;
  renderMarkdown(text: string, element: HTMLElement, sourcePath?: string): void;
}
type Page = MobileSettingsPage | "chat" | "settings" | "basic" | "providers" | "provider" | "models" | "permissions" | "history" | "review" | "memories" | "memory" | "notes";
const permissions: [MobilePermission, string, string][] = [
  ["read-only", "只读", "读取笔记，不新建文档"],
  ["workspace-write", "工作区可写", "读取并新建当前笔记库的文档"],
  ["full-access", "完全访问权限", "使用当前笔记库中已接通的工具"]
];
const toolNames: Record<string, string> = { vault_search: "查找笔记", note_read: "读取笔记", note_create: "保存文档", memory_search: "查找记忆", memory_read: "读取记忆", memory_write: "保存记忆" };
function el<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, className = "", text?: string): HTMLElementTagNameMap[K] {
  const node = ownedEl(parent.ownerDocument, tag); node.className = className;
  if (text !== undefined) node.textContent = text;
  parent.append(node); return node;
}
function icon(parent: HTMLElement, name: string) { const node = el(parent, "span", "em-icon"); node.setAttribute("aria-hidden", "true"); setIcon(node, name); return node; }
function contentText(message: AgentMessage): string {
  if (!("content" in message)) return "";
  return typeof message.content === "string" ? message.content : (message.content ?? []).filter(c => c.type === "text").map(c => c.text).join("\n");
}
function detailRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

/** The same DOM controller is used by the ItemView and browser host fixture. */
export class MobileUI {
  private providerPickerBack?: () => void;
  private viewport?: MobileViewport;
  private overlay?: HTMLElement;
  private sheetRestore?: HTMLElement;
  private settingPages: MobileSettingsPages;
  private page: Page = "chat";
  private stack: Page[] = [];
  private scroll = new Map<string, number>();
  private sidebarScroll = new Map<string, number>();
  private providerDraft?: ApiProviderConfig;
  private memoryId = "";
  private memoryDrafts = new Map<string, { title: string; content: string; revision: number }>();
  private memoryEditing = false;
  private memoryCategory = "all";
  private memoryQuery = "";
  private noteQuery = "";
  private expandedTools = new Set<string>();
  private error = "";
  private saving = false;
  private mounted = false;
  private content!: HTMLElement;
  private timer?: number;
  private unsubscribeIdentity?: () => void;
  private unsubscribeRuntime?: () => void;
  private submissionScroll: MobileSubmissionScroller;
  private chatSessionId?: string;
  private chatBinding?: { sessionId: string };
  private draftEdits = new Map<string, { text: string }>();
  private sendingTasks = new Set<string>();
  private stoppingTasks = new Set<string>();
  private taskErrors = new Map<string, string>();
  private questionDrafts = new Map<string, Map<string, { selected: Set<string>; supplement: string }>>();
  private answeringQuestions = new Set<string>();
  private questionSheet?: { taskId: string; key: string; overlay: HTMLElement; updatePending: () => void };
  private resumingTasks = new Set<string>();
  private smartJudgmentExhausted?: { resetAt: string; sessionId: string };
  private cancelledResumes = new Set<string>();
  private resumeSheet?: { taskId: string; fingerprint: string; overlay: HTMLElement };
  private onRuntimeChange = (taskId: string) => {
    if (taskId !== this.chatSessionId && this.chatSessionId === this.host.store.session.id) return;
    if (this.page === "chat" || (this.host.isTablet && this.page === "history")) this.refreshChat();
  };
  constructor(private root: HTMLElement, private host: MobileUIHost) { this.submissionScroll = new MobileSubmissionScroller(host.runtime, () => this.chatSessionId ?? host.store.session.id, () => root.querySelector<HTMLElement>(".em-messages"), () => root.querySelector<HTMLElement>(".em-messages"), root.ownerDocument); this.host.applyAppearance = () => this.applyAppearance(); this.settingPages = new MobileSettingsPages(host, { go: page => this.go(page), back: () => this.back(), captureScroll: key => this.captureScroll(key), restoreScroll: key => this.restoreScroll(key), updateHeader: () => this.syncHeader(), sheet: (title, render) => this.openSheet(title, render), closeSheet: () => this.closeSheet(), row: (parent, title, desc, name, action) => this.row(parent, title, desc, name, action), button: (parent, title, action, name, cls) => this.button(parent, title, action, name, cls), field: (parent, title, value, update, type) => this.field(parent, title, value, update, type), act: action => this.act(action) }); }
  showPage(page: MobileSettingsRoute) { if (page === "english-diary-settings") { if (this.host.openSettings) void this.act(() => this.host.openSettings!(page)); return; } this.go(page, page === "settings"); }
  showChat() { if (this.host.settingsOnly) return; if (this.page !== "chat") this.go("chat"); else this.refreshChat(); }
  mount() {
    this.mounted = true; this.root.classList.add("echoink-mobile"); this.root.classList.toggle("em-tablet", !!this.host.isTablet); this.root.classList.toggle("em-settings-surface", !!this.host.settingsOnly);
    if (this.host.settingsOnly) this.page = this.host.settingsRoot === "english-diary-settings" ? "settings" : this.host.settingsRoot ?? "settings";
    else { this.unsubscribeRuntime = this.host.runtime.subscribe(this.onRuntimeChange); this.unsubscribeSubmissions = this.host.runtime.composerSubmissions.subscribe(() => { if (this.mounted && this.chatSessionId) this.refreshChat(); }); this.timer = window.setInterval(() => this.updateTimers(), 250); }
    this.unsubscribeIdentity = this.host.services?.subscribeIdentity(() => { this.syncHeader(); this.settingPages.refreshIdentity(); });
    this.render(); this.viewport = new MobileViewport(this.root); this.applyAppearance();
  }
  refreshSettings() { this.applyAppearance(); this.updateComposerLabels(); if (!this.host.settingsOnly) this.refreshChat(); }
  private unsubscribeSubmissions?: () => void;
  destroy() { this.submissionScroll.dispose(); this.unsubscribeSubmissions?.(); this.unsubscribeRuntime?.(); this.unsubscribeRuntime = undefined; this.unsubscribeIdentity?.(); this.unsubscribeIdentity = undefined; this.viewport?.dispose(); this.settingPages.dispose(); this.closeSheet(false); this.mounted = false; window.clearInterval(this.timer); this.root.replaceChildren(); }
  private async act(action: () => void | Promise<void>) {
    try { this.error = ""; this.showError(); await action(); }
    catch (error) { this.error = error instanceof Error ? error.message : String(error); if (this.mounted) this.showError(); }
  }
  private button(parent: HTMLElement, label: string, action: () => void | Promise<void>, iconName?: string, className = "") {
    const button = el(parent, "button", className); button.type = "button";
    if (iconName) icon(button, iconName);
    if (label) el(button, "span", "", label);
    button.addEventListener("click", () => { void this.act(action); });
    return button;
  }
  private iconButton(parent: HTMLElement, label: string, name: string, action: () => void | Promise<void>) {
    const button = this.button(parent, "", action, name, "em-icon-button"); button.setAttribute("aria-label", label); return button;
  }
  private scrollKey() { return this.settingPages.navigationKey() ?? (this.page === "memory" ? `memory:${this.memoryId}` : this.page); }
  private captureScroll(key = this.scrollKey()) { const body = this.root.querySelector<HTMLElement>(".em-body"); if (body) this.scroll.set(key, body.scrollTop); }
  private restoreScroll(key = this.scrollKey()) { const body = this.root.querySelector<HTMLElement>(".em-body"); if (body) body.scrollTop = this.scroll.get(key) ?? 0; }
  private isSettingsPage(page: Page) { return page === "settings" || page === "provider" || this.settingPages.categories.some(item => item.page === this.settingPages.categoryPage(page)); }
  private go(page: Page, fromHome = false) {
    if (page !== this.page) this.submissionScroll.leave();
    if (this.host.settingsOnly && page === "chat") { this.closeSheet(false); if (this.host.openChat) void this.act(() => this.host.openChat!()); return; }
    if (!this.host.settingsOnly && this.host.isTablet && this.host.openSettings && page !== "provider" && this.isSettingsPage(page)) { this.closeSheet(false); void this.act(() => this.host.openSettings!(page as MobileSettingsRoute)); return; }
    this.captureScroll();
    if (fromHome) this.stack = [this.host.settingsOnly ? "settings" : "chat"]; else if (page !== this.page) this.stack.push(this.page);
    this.page = page; this.error = "";
    if (this.host.isTablet && this.root.clientWidth >= 760) {
      if (page === "settings") { this.stack.push("settings"); this.page = "basic"; }
      if (page === "memories" && this.host.store.state.memories.length) {
        if (!this.host.store.state.memories.some(record => record.id === this.memoryId)) this.memoryId = this.host.store.state.memories[0].id;
        this.memoryEditing = this.memoryDrafts.has(this.memoryId); this.stack.push("memories"); this.page = "memory";
      }
    }
    this.closeSheet(false); this.render();
  }
  private back() { if (this.overlay) { this.closeSheet(); return; } this.captureScroll(); if (this.settingPages.back()) return; if (this.host.onSettingsRootBack && this.page === (this.host.settingsRoot ?? "settings") && !this.stack.length) { void this.act(() => this.host.onSettingsRootBack!()); return; } this.page = this.stack.pop() ?? (this.host.settingsOnly ? "settings" : "chat"); this.error = ""; this.render(); }
  private bindFinanceBackGesture(content: HTMLElement) {
    if (!this.settingPages.navigationKey()) return;
    let start: { identifier: number; x: number; y: number } | undefined;
    content.addEventListener("touchstart", event => {
      start = undefined;
      if (!this.mounted || !content.isConnected || event.touches.length !== 1 || this.overlay) return;
      const target = event.target as Element | null;
      if (typeof target?.closest === "function" && target.closest("input,textarea,select,button,[contenteditable=true]")) return;
      const touch = event.touches[0];
      const left = content.getBoundingClientRect().left;
      if (touch.clientX < left || touch.clientX - left > 28) return;
      start = { identifier: touch.identifier, x: touch.clientX, y: touch.clientY };
    }, { passive: true });
    content.addEventListener("touchmove", event => {
      if (!start) return;
      const touch = Array.from(event.touches).find(item => item.identifier === start?.identifier);
      if (!touch || event.touches.length !== 1 || Math.abs(touch.clientY - start.y) > Math.max(20, Math.abs(touch.clientX - start.x))) { start = undefined; return; }
      const distance = touch.clientX - start.x;
      if (distance > 12 && Math.abs(touch.clientY - start.y) < distance / 2) { event.preventDefault(); event.stopPropagation(); }
    }, { passive: false });
    content.addEventListener("touchend", event => {
      const origin = start; start = undefined;
      if (!origin || !this.mounted || !content.isConnected || this.overlay) return;
      const touch = Array.from(event.changedTouches).find(item => item.identifier === origin.identifier);
      if (touch && touch.clientX - origin.x >= 72 && Math.abs(touch.clientY - origin.y) <= (touch.clientX - origin.x) / 2) { event.stopPropagation(); this.back(); }
    }, { passive: true });
    content.addEventListener("touchcancel", () => { start = undefined; }, { passive: true });
  }
  private showError() {
    const text = this.error ? settingsErrorText(this.error, SETTINGS_FALLBACK.mobileTask, this.host.settings().settingsLanguage) : "";
    this.root.querySelectorAll<HTMLElement>(".em-error,.em-sheet-error").forEach(box => { box.textContent = text; box.hidden = !text; });
  }
  private syncHeader() {
    const header = this.root.querySelector<HTMLElement>(".em-header") ?? el(this.root, "header", "em-header");
    header.replaceChildren();
    if (this.page !== "chat" && (!(this.host.settingsOnly && this.page === "settings") || this.host.onSettingsRootBack)) this.iconButton(header, this.settingPages.backLabel() ?? "返回", "chevron-left", () => this.back());
    else if (this.page === "chat") el(header, "span", "em-agent-avatar"); else icon(header, "settings-2");
    const titles: Record<Page, string> = { ...this.settingPages.titles, "profile-agent": `${(this.host.services?.agentIdentity ?? defaultAgentIdentityState()).displayName} 档案`, chat: (this.host.services?.agentIdentity ?? defaultAgentIdentityState()).displayName, settings: "设置", basic: "基础设置", providers: "模型服务", provider: "配置模型服务", models: "选择模型", permissions: "工作区权限", history: "历史对话", review: "复盘", memories: "记忆", memory: "记忆详情", notes: "引用笔记" };
    el(header, "h2", "em-title", this.settingPages.navigationTitle() ?? (this.host.settingsOnly && this.page === "settings" ? "EchoInk 设置" : titles[this.page]));
    if (this.page === "chat") {
      this.updateIdentity();
      this.iconButton(header, "历史对话", "history", () => this.openSheet("历史对话", body => this.history(body)));
      const settingsButton = this.iconButton(header, "设置", "settings-2", () => this.go("settings")); settingsButton.replaceChildren(); renderSettingsGearIcon(settingsButton);
    }
  }
  private render() {
    if (this.chatSessionId && this.chatSessionId !== this.host.store.session.id) this.submissionScroll.leave();
    this.settingPages.dispose();
    const previousSidebar = this.root.querySelector<HTMLElement>(".em-sidebar");
    if (previousSidebar) this.sidebarScroll.set(previousSidebar.getAttribute("aria-label") ?? "", previousSidebar.scrollTop);
    this.host.beginRender(); this.root.replaceChildren();
    this.root.dataset.page = this.page;
    this.syncHeader();
    const error = el(this.root, "div", "em-error"); error.setAttribute("role", "alert"); this.showError();
    const workspace = el(this.root, "div", "em-workspace");
    if (this.host.isTablet && !this.host.settingsOnly) {
      const navigation = el(workspace, "nav", "em-navigation"); navigation.setAttribute("aria-label", "EchoInk 导航");
      for (const [page, label, name] of [["chat", "对话", "message-square"], ["memories", "记忆", "brain"], ["settings", "设置", "settings-2"]] as const) {
        const button = this.button(navigation, label, () => this.go(page), name);
        const selected = page === "chat" ? this.page === "chat" || this.page === "history" : page === "memories" ? this.page === "memories" || this.page === "memory" : this.isSettingsPage(this.page);
        button.setAttribute("aria-current", selected ? "page" : "false");
      }
    }
    const panels = el(workspace, "div", "em-panels");
    this.content = el(panels, "section", "em-content");
    // If a narrow list was widened, keep the revealed detail once interacted with.
    const retainDetail = () => {
      if (!this.host.isTablet || this.root.clientWidth < 760) return;
      if (this.page !== "settings" && this.page !== "memories") return;
      this.stack.push(this.page); this.page = this.page === "settings" ? "basic" : "memory";
      this.root.dataset.page = this.page; this.syncHeader();
    };
    this.content.addEventListener("pointerdown", retainDetail);
    this.content.addEventListener("focusin", retainDetail);
    const body = el(this.content, "main", "em-body");
    if (this.host.isTablet && this.tabletPanels(panels, body)) {
      body.addEventListener("scroll", retainDetail);
      const aside = panels.querySelector<HTMLElement>(".em-sidebar");
      if (aside) aside.scrollTop = this.sidebarScroll.get(aside.getAttribute("aria-label") ?? "") ?? 0;
      body.scrollTop = this.scroll.get(this.scrollKey()) ?? 0;
      this.bindFinanceBackGesture(this.content);
      return;
    }
    switch (this.page) {
      case "chat": this.chat(body); break;
      case "settings": this.settings(body); break;
      case "basic": this.basic(body); break;
      case "providers": this.providers(body); break;
      case "provider": this.provider(body); break;
      case "models": this.models(body); break;
      case "permissions": this.permissionPage(body); break;
      case "history": this.history(body); break;
      case "review": this.settingPages.render("review", body); break;
      case "memories": this.memories(body); break;
      case "memory": this.memory(body); break;
      case "notes": this.notes(body); break;
      default: this.settingPages.render(this.page, body); break;
    }
    body.scrollTop = this.scroll.get(this.scrollKey()) ?? 0;
    this.bindFinanceBackGesture(this.content);
  }
  private tabletPanels(panels: HTMLElement, body: HTMLElement): boolean {
    const sidebar = (label: string) => {
      const aside = ownedEl(panels.ownerDocument, "aside"); aside.className = "em-sidebar"; aside.setAttribute("aria-label", label);
      panels.prepend(aside); el(aside, "h3", "em-sidebar-title", label); return aside;
    };
    if (this.page === "chat" || this.page === "history") {
      this.history(sidebar("历史对话")); this.chat(body); return true;
    }
    if (this.page === "memories" || this.page === "memory") {
      if (!this.host.store.state.memories.some(record => record.id === this.memoryId)) {
        this.memoryId = this.host.store.state.memories[0]?.id ?? "";
        this.memoryEditing = this.memoryDrafts.has(this.memoryId);
      }
      this.memories(sidebar("记忆"));
      if (this.memoryId) this.memory(body); else el(body, "p", "em-empty", "还没有记忆");
      return true;
    }
    if (this.isSettingsPage(this.page)) {
      const navigation = sidebar("设置"); this.settings(navigation);
      if (this.page === "providers") this.providers(body);
      else if (this.page === "provider") this.provider(body);
      else if (this.page === "settings" || this.page === "basic") this.basic(body);
      else this.settingPages.render(this.page as MobileSettingsPage, body);
      const category = this.page === "settings" ? "基础设置" : this.page === "provider" ? "模型服务" : this.settingPages.categories.find(item => item.page === this.settingPages.categoryPage(this.page))?.title ?? "基础设置";
      navigation.querySelectorAll<HTMLButtonElement>(".em-row").forEach(row => row.setAttribute("aria-current", row.querySelector("strong")?.textContent === category ? "page" : "false"));
      return true;
    }
    return false;
  }
  private row(parent: HTMLElement, title: string, description: string, iconName: string, action: () => void | Promise<void>) {
    const row = this.button(parent, "", action, undefined, "em-row"); icon(row, iconName);
    const label = el(row, "span", "em-row-label"); el(label, "strong", "", title); if (description) el(label, "small", "", description);
    icon(row, "chevron-right"); return row;
  }
  private confirmAction(parent: HTMLElement, message: string, label: string, action: () => Promise<void>) {
    parent.querySelector(".em-confirm")?.remove();
    const group = el(parent, "div", "em-confirm"); group.setAttribute("role", "group"); group.setAttribute("aria-label", message);
    el(group, "p", "", message);
    this.button(group, "取消", () => group.remove());
    this.button(group, label, async () => { await action(); group.remove(); }, undefined, "em-danger");
    group.scrollIntoView({ block: "nearest" });
  }
  private chat(body: HTMLElement) {
    const session = this.host.store.session;
    const chatSessionId = session.id;
    this.chatSessionId = chatSessionId;
    const binding = { sessionId: chatSessionId }; this.chatBinding = binding;
    body.classList.add("em-messages"); this.messages(body, chatSessionId); this.submissionScroll.refresh();
    const compose = el(this.content, "footer", "em-compose");
    const quick = el(compose, "div", "em-quick");
    this.button(quick, "新对话", async () => { const agentId = this.host.store.getSession(binding.sessionId)?.agentId; await this.host.store.createSession(agentId); this.scroll.delete("chat"); this.render(); }, "square-pen");
    this.button(quick, "引用笔记", () => { const sessionId = binding.sessionId; this.openSheet("引用笔记", body => this.notes(body, sessionId)); }, "file-text");
    const journal = async (sessionId: string) => { if (!this.host.services) throw new Error("日记服务尚未就绪。"); await this.host.services.prepareJournal(undefined, false, sessionId); this.closeSheet(); this.root.querySelector<HTMLTextAreaElement>(".em-input")?.focus(); };
    this.button(quick, "写日记", () => journal(binding.sessionId), "notebook-pen");
    const context = el(compose, "div", "em-context");
    this.refreshContext(context, chatSessionId);
    const composer = el(compose, "div", "em-composer");
    const input = el(composer, "textarea", "em-input"); input.placeholder = `和 ${this.sessionIdentity(chatSessionId).displayName} 说说你的想法…`; input.setAttribute("aria-label", "消息草稿"); input.rows = 2; input.value = this.draftEdits.get(chatSessionId)?.text ?? session.draft;
    input.addEventListener("input", () => { const sessionId = binding.sessionId; const text = input.value; void this.updateDraft(sessionId, text).catch(error => this.taskFailure(sessionId, error)); });
    const controls = el(composer, "div", "em-composer-tools");
    this.iconButton(controls, "添加到对话", "plus", () => { const sessionId = binding.sessionId; this.openSheet("添加到对话", body => { this.row(body, "引用笔记", "", "file-text", () => this.openSheet("引用笔记", part => this.notes(part, sessionId))); this.row(body, "写日记", "", "notebook-pen", () => journal(sessionId)); this.row(body, "选择 Skill", "", "sparkles", () => this.go("resources")); }); });
    this.iconButton(controls, `工作区权限：${permissions.find(p => p[0] === this.taskPermission(chatSessionId))?.[1]}`, "shield-check", () => { const sessionId = binding.sessionId; this.openSheet("工作区权限", body => this.permissionPage(body, sessionId)); });
    const model = this.taskModel(chatSessionId);
    const picker = this.button(controls, "", () => { const sessionId = binding.sessionId; this.openSheet("选择模型", body => this.models(body, sessionId)); }, undefined, "em-model"); picker.setAttribute("aria-label", "选择模型");
    if (model) renderProviderBrandIcon(el(picker, "span", "em-brand"), model.provider.providerId === "openai" ? "openai-codex" : model.provider.providerId ?? "custom");
    el(picker, "span", "em-model-label", model?.model.displayName || "配置模型"); icon(picker, "chevron-down");
    const stop = this.iconButton(controls, "停止回答", "square", async () => {
      const taskId = binding.sessionId;
      const pending = [...this.host.runtime.composerSubmissions.records.values()].find(record => record.owner === taskId && record.phase === "preparing");
      if (pending) { await this.host.runtime.cancelComposerSubmission(pending.id); this.draftEdits.delete(taskId); this.refreshChat(); return; }
      if (this.stoppingTasks.has(taskId)) return;
      this.stoppingTasks.add(taskId); this.updateTaskStatus();
      try { if (this.host.runtime.stateFor(taskId).resuming || this.resumingTasks.has(taskId)) await this.cancelTaskResume(taskId); else await this.host.runtime.stopTask(taskId); }
      catch (error) { this.taskFailure(taskId, error); }
      finally { this.stoppingTasks.delete(taskId); this.updateTaskStatus(); }
    }); stop.classList.add("em-task-stop");
    const send = this.iconButton(controls, "发送消息", "arrow-up", async () => {
      const chatSessionId = binding.sessionId;
      if (this.sendingTasks.has(chatSessionId)) return;
      const draft = input.value;
      if (!draft.trim()) return;
      const task = this.host.store.getSession(chatSessionId);
      const submissionId = this.host.runtime.beginComposerSubmission({ taskId: chatSessionId }, { text: draft, attachments: [], ...task?.draftContext });
      input.value = "";
      this.sendingTasks.add(chatSessionId); this.cancelledResumes.delete(chatSessionId); this.taskErrors.delete(chatSessionId); this.updateTaskStatus();
      try {
        await this.updateDraft(chatSessionId, "");
        const submission = await this.host.runtime.submitComposerSubmission(submissionId);
        void submission.completion.catch(error => this.taskFailure(chatSessionId, error));
      } catch (error) {
        const review = this.host.runtime.stateFor(chatSessionId).resumeReview;
        if (review?.issues.length) this.showResumeReview(chatSessionId, draft);
        else this.host.runtime.composerSubmissions.fail(submissionId, settingsErrorText(error, SETTINGS_FALLBACK.mobileTask, this.host.settings().settingsLanguage));
      } finally { this.sendingTasks.delete(chatSessionId); this.updateTaskStatus(); }
    }); send.classList.add("em-send");
    const status = el(compose, "div", "em-status em-task-status"); status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite");
    this.updateTaskStatus();
  }
  private refreshContext(container = this.root.querySelector<HTMLElement>(".em-context"), sessionId = this.chatSessionId ?? this.host.store.session.id) {
    if (!container) return;
    const session = this.host.store.getSession(sessionId);
    const notePath = session?.draftContext?.noteMentions !== undefined ? session.draftContext.noteMentions[0]?.vaultRelativePath ?? "" : session?.notePath ?? "";
    if (container.dataset.sessionId === sessionId && container.dataset.notePath === notePath) return;
    container.dataset.sessionId = sessionId; container.dataset.notePath = notePath; container.replaceChildren();
    container.hidden = !notePath;
    if (!notePath) return;
    this.button(container, notePath, () => this.host.openNote(notePath), "file-text");
    this.iconButton(container, "移除笔记引用", "x", async () => { await this.updateNoteReference(sessionId, ""); if (this.chatSessionId === sessionId) this.refreshContext(container, sessionId); });
  }
  private updateNoteReference(sessionId: string, path: string) {
    return this.host.store.updateSession(sessionId, session => {
      session.notePath = path;
      if (session.draftContext) delete session.draftContext.noteMentions;
    });
  }
  private async updateDraft(sessionId: string, text: string) {
    const edit = { text }; this.draftEdits.set(sessionId, edit);
    await this.host.store.patchSession(sessionId, { draft: text });
    if (this.draftEdits.get(sessionId) === edit) this.draftEdits.delete(sessionId);
  }
  private sessionIdentity(sessionId = this.host.store.session.id) {
    const agentId = this.host.store.getSession(sessionId)?.agentId ?? "sol";
    const agent = this.host.settings().agentRegistry.agents.find(agent => agent.id === agentId);
    const fallback = this.host.services?.agentIdentity ?? defaultAgentIdentityState();
    return { displayName: agent?.name ?? (agentId === "sol" ? fallback.displayName : "Agent"), avatar: agent?.avatar ?? fallback.avatar };
  }
  private taskModel(sessionId = this.chatSessionId ?? this.host.store.session.id) {
    const settings = this.host.settings();
    const draft = this.host.store.getSession(sessionId)?.draftContext;
    if (draft?.selectedProviderSettingsId === undefined && draft?.selectedModel === undefined) return selectedModel(settings);
    const provider = settings.apiProviders.find(provider => provider.id === (draft.selectedProviderSettingsId ?? settings.activeApiProviderId));
    if (!provider || !supportedProvider(provider)) return null;
    const model = provider.models.find(model => model.id === (draft.selectedModel ?? provider.defaultModelId));
    return model ? { provider, model } : null;
  }
  private taskPermission(sessionId = this.chatSessionId ?? this.host.store.session.id): MobilePermission {
    const draft = this.host.store.getSession(sessionId)?.draftContext;
    const workspacePermission = this.host.store.state.permission;
    const requested = draft?.selectedMode === "plan" ? "read-only" : draft?.selectedPermission === "danger-full-access" ? "full-access" : draft?.selectedPermission ?? workspacePermission;
    return requested === "read-only" || workspacePermission === "read-only" ? "read-only" : requested === "workspace-write" || workspacePermission === "workspace-write" ? "workspace-write" : "full-access";
  }
  private taskFailure(taskId: string, error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    this.taskErrors.set(taskId, message);
    if (this.mounted && this.chatSessionId === taskId) { this.error = message; this.showError(); }
  }
  private updateTaskStatus() {
    const taskId = this.chatSessionId;
    if (!taskId) return;
    const state = this.host.runtime.stateFor(taskId);
    const stop = this.root.querySelector<HTMLButtonElement>(".em-task-stop");
    const resuming = state.resuming || this.resumingTasks.has(taskId);
    if (stop) { stop.hidden = !state.busy && !resuming && ![...this.host.runtime.composerSubmissions.records.values()].some(record => record.owner === taskId && record.phase === "preparing"); stop.disabled = this.stoppingTasks.has(taskId); stop.setAttribute("aria-busy", String(stop.disabled)); stop.setAttribute("aria-label", resuming ? "取消继续" : "停止回答"); }
    const send = this.root.querySelector<HTMLButtonElement>(".em-send");
    if (send) { send.disabled = this.sendingTasks.has(taskId) || resuming; send.setAttribute("aria-busy", String(send.disabled)); }
    this.root.querySelectorAll<HTMLButtonElement>(".em-task-resume-button").forEach(button => { button.disabled = state.busy || resuming; button.setAttribute("aria-busy", String(!!resuming)); button.querySelector("span")!.textContent = resuming ? "准备中…" : "从这里继续"; });
    const status = this.root.querySelector<HTMLElement>(".em-task-status");
    if (!status) return;
    status.replaceChildren();
    if (resuming) el(status, "span", "", "准备中…");
    else if (state.busy && state.interaction?.status === "pending") {
      const interaction = structuredClone(state.interaction);
      this.button(status, "等你回应", () => this.openTaskQuestion(interaction), "message-circle", "em-task-question-entry em-task-compact");
    } else if (state.busy) el(status, "span", "", "进行中");
    else if (!state.interruption && this.host.store.getSession(taskId)?.taskStatus === "interrupted") el(status, "span", "", "已中断");
    if (state.queuedCount) el(status, "span", "", state.paused ? `已暂停${state.queuedCount}条` : `排队${state.queuedCount}条`);
  }
  private async resumeTask(taskId: string, text?: string, fingerprint?: string) {
    if (this.resumingTasks.has(taskId) || this.host.runtime.stateFor(taskId).resuming) return;
    this.resumingTasks.add(taskId); this.cancelledResumes.delete(taskId); this.taskErrors.delete(taskId); this.updateTaskStatus();
    try {
      if (!fingerprint && text !== undefined) await this.updateDraft(taskId, text);
      if (this.cancelledResumes.has(taskId)) return;
      const pending = [...this.host.runtime.composerSubmissions.records.values()].find(record => record.owner === taskId && record.phase === "review" && record.snapshot.text === text);
      const submission = pending ? await this.host.runtime.submitComposerSubmission(pending.id, fingerprint) : await this.host.runtime.resumeTask(taskId, text?.trim() ? text : undefined, fingerprint);
      void submission.completion.catch(error => this.taskFailure(taskId, error));
      if (this.resumeSheet?.taskId === taskId) { this.resumeSheet = undefined; this.closeSheet(); }
      const input = this.root.querySelector<HTMLTextAreaElement>(".em-input");
      if (this.chatSessionId === taskId && input && (text === undefined || input.value === text)) input.value = this.draftEdits.get(taskId)?.text ?? this.host.store.getSession(taskId)?.draft ?? "";
    } catch (error) {
      this.taskFailure(taskId, error);
      if (!this.cancelledResumes.has(taskId)) this.showResumeReview(taskId, text);
    } finally { this.resumingTasks.delete(taskId); this.updateTaskStatus(); }
  }
  private async cancelTaskResume(taskId: string) { this.cancelledResumes.add(taskId); await this.host.runtime.cancelResume(taskId); }
  private showResumeReview(taskId: string, text?: string) {
    const snapshot = this.host.runtime.stateFor(taskId).resumeReview;
    if (!snapshot || !snapshot.issues.length || !this.mounted || this.chatSessionId !== taskId || this.host.store.session.id !== taskId) return;
    this.openResumeReview(structuredClone(snapshot), text);
  }
  private openResumeReview(snapshot: MobileResumeSnapshot, text?: string) {
    this.openSheet("继续前核对", body => {
      const overlay = this.overlay!; this.resumeSheet = { taskId: snapshot.taskId, fingerprint: snapshot.fingerprint, overlay };
      body.classList.add("em-task-resume-review");
      for (const issue of snapshot.issues) {
        const row = el(body, "section", "em-task-resume-issue");
        const memory = this.host.store.state.memories.find(memory => issue.target === memory.id || issue.target === `memory:${memory.id}`);
        const memoryTarget = snapshot.operations.some(operation => operation.id === issue.operationId && operation.toolName === "memory_write") || /(?:原|旧)记忆/u.test(issue.label) || /^memory:/u.test(issue.target);
        const target = memory ? `记忆：${memory.title}` : memoryTarget || /^[0-9a-f]{8}-[0-9a-f-]{27,}$/iu.test(issue.target) ? "长期记忆" : issue.target;
        el(row, "strong", "em-task-resume-target", target);
        el(row, "span", "em-task-resume-result", issue.status === "conflict" ? "内容有冲突" : "结果未确认");
        const explanation = issue.operationId.startsWith("legacy-") ? "上次保存记录不完整，无法确认是否已完成。" : issue.label;
        if (explanation && explanation !== target) el(row, "p", "em-task-resume-label", explanation);
      }
      const actions = el(overlay.querySelector<HTMLElement>(".em-sheet")!, "div", "em-task-question-actions");
      this.button(actions, "暂不继续", async () => { await this.cancelTaskResume(snapshot.taskId); if (this.overlay === overlay) { this.resumeSheet = undefined; this.closeSheet(); } }, undefined, "em-task-compact");
      const confirm = this.button(actions, "我已核对，请基于现状继续", async () => {
        if (confirm.disabled) return;
        confirm.disabled = true; confirm.setAttribute("aria-busy", "true");
        try { await this.resumeTask(snapshot.taskId, text, snapshot.fingerprint); }
        finally { confirm.disabled = false; confirm.setAttribute("aria-busy", "false"); }
      }, undefined, "em-primary em-task-resume-confirm em-task-compact");
    });
  }
  private taskInterruption(body: HTMLElement, taskId: string) {
    const state = this.host.runtime.stateFor(taskId);
    if (!state.interruption || (state.busy && !state.resuming)) return;
    const interruption = state.interruption;
    const reasons = { app_backgrounded: "应用进入后台时中断", app_closed: "关闭 Obsidian 时中断", user_stopped: "已手动停止", plugin_disabled: "插件停用时中断", run_failed: "执行失败后中断", process_unknown: "中断原因未确认", tool_loop_limit: "工具调用达到上限，已自动停止", watchdog: "等待超时后中断" };
    const stages: Record<string, string> = { preparing: "准备上下文", context: "准备上下文", search: "检索资料", searching: "检索资料", summary: "整理历史", summarizing: "整理历史", model: "等待模型", tool: "执行工具", saving: "保存结果", question: "等待回应" };
    const group = el(body, "section", "em-task-interruption"); group.setAttribute("aria-label", "任务中断记录");
    el(group, "strong", "", "已中断"); el(group, "p", "em-task-interruption-reason", interruption.reason === "tool_loop_limit" ? TOOL_ROUND_STOP_MESSAGE : reasons[interruption.reason]);
    const at = el(group, "time", "em-task-interruption-time", formatMobileDateTime(interruption.at)); at.dateTime = new Date(interruption.at).toISOString();
    el(group, "p", "em-task-interruption-stage", `停在：${stages[interruption.stage] ?? (/[\u4e00-\u9fff]/u.test(interruption.stage) ? interruption.stage : "阶段未确认")}`);
    this.button(group, "从这里继续", () => {
      const input = this.root.querySelector<HTMLTextAreaElement>(".em-input");
      const text = this.chatSessionId === taskId ? input?.value : this.host.store.getSession(taskId)?.draft;
      return this.resumeTask(taskId, text);
    }, undefined, "em-primary em-task-resume-button em-task-compact");
  }
  private openTaskQuestion(interaction: MobileTaskInteraction) {
    const current = this.host.runtime.stateFor(interaction.taskId);
    if (!current.busy || current.interaction?.status !== "pending" || current.interaction.runId !== interaction.runId || current.interaction.questionId !== interaction.questionId) {
      this.taskFailure(interaction.taskId, new Error("问题已过期，请先从这里继续。")); return;
    }
    const key = `${interaction.taskId}:${interaction.runId}:${interaction.questionId}`;
    let drafts = this.questionDrafts.get(key);
    if (!drafts) { drafts = new Map(); this.questionDrafts.set(key, drafts); }
    const answers = drafts;
    this.openSheet("等你回应", body => {
      const overlay = this.overlay!;
      body.classList.add("em-task-questions");
      const fields: (HTMLButtonElement | HTMLTextAreaElement)[] = [];
      for (const question of interaction.questions) {
        let answer = answers.get(question.questionId);
        if (!answer) { answer = { selected: new Set(), supplement: "" }; answers.set(question.questionId, answer); }
        const draft = answer;
        const group = el(body, "section", "em-task-question");
        const prompt = el(group, "h3", "em-task-prompt", question.prompt);
        const choices = el(group, "div", "em-task-options");
        choices.setAttribute("role", "group"); choices.setAttribute("aria-label", prompt.textContent ?? "问题选项");
        const sync = () => {
          choices.querySelectorAll<HTMLButtonElement>(".em-task-option").forEach(option => {
            const selected = draft.selected.has(option.dataset.optionId!);
            option.setAttribute(question.selection === "multiple" ? "aria-checked" : "aria-pressed", String(selected));
            const mark = option.querySelector<HTMLElement>(".em-icon")!;
            mark.replaceChildren(); setIcon(mark, selected ? question.selection === "multiple" ? "square-check" : "circle-check" : question.selection === "multiple" ? "square" : "circle");
          });
        };
        for (const option of question.options) {
          const row = this.button(choices, "", () => {
            if (this.answeringQuestions.has(key)) return;
            if (question.selection === "single") draft.selected = new Set([option.optionId]);
            else if (draft.selected.has(option.optionId)) draft.selected.delete(option.optionId); else draft.selected.add(option.optionId);
            sync();
          }, undefined, "em-row em-task-option");
          row.dataset.optionId = option.optionId;
          if (question.selection === "multiple") row.setAttribute("role", "checkbox");
          icon(row, "circle"); const label = el(row, "span", "em-row-label"); el(label, "strong", "", option.label);
          if (option.description) el(label, "small", "", option.description);
          fields.push(row);
        }
        sync();
        if (question.allowSupplement) {
          const label = el(group, "label", "em-field"); el(label, "span", "", "补充");
          const input = el(label, "textarea", "em-task-supplement"); input.rows = 2; input.value = draft.supplement;
          input.addEventListener("input", () => { draft.supplement = input.value; }); fields.push(input);
        }
      }
      const actions = el(overlay.querySelector<HTMLElement>(".em-sheet")!, "div", "em-task-question-actions");
      this.button(actions, "取消", () => this.closeSheet(), undefined, "em-task-compact");
      const submit = this.button(actions, "提交回答", async () => {
        if (this.answeringQuestions.has(key)) return;
        this.answeringQuestions.add(key); updatePending();
        const submitted: EchoInkQuestionAnswer[] = interaction.questions.map(question => {
          const draft = answers.get(question.questionId)!;
          return { questionId: question.questionId, selectedOptionIds: [...draft.selected], ...(question.allowSupplement && draft.supplement ? { supplement: draft.supplement } : {}) };
        });
        try {
          await this.host.runtime.answerQuestion(interaction.taskId, interaction.runId, interaction.questionId, submitted);
          this.questionDrafts.delete(key);
          if (this.questionSheet?.key === key) this.closeSheet();
        } catch (error) {
          if (this.questionSheet?.key === key) {
            const errorBox = this.questionSheet.overlay.querySelector<HTMLElement>(".em-sheet-error")!;
            errorBox.textContent = settingsErrorText(error, SETTINGS_FALLBACK.mobileTask, this.host.settings().settingsLanguage); errorBox.hidden = false;
          }
        } finally {
          this.answeringQuestions.delete(key); updatePending();
          if (this.questionSheet?.key === key) this.questionSheet.updatePending();
        }
      }, undefined, "em-primary em-task-question-submit em-task-compact");
      const updatePending = () => {
        const pending = this.answeringQuestions.has(key);
        const current = this.host.runtime.stateFor(interaction.taskId);
        const expired = !current.busy || current.interaction?.status !== "pending" || current.interaction.runId !== interaction.runId || current.interaction.questionId !== interaction.questionId;
        fields.forEach(field => { field.disabled = pending || expired; }); submit.disabled = pending || expired;
        submit.setAttribute("aria-busy", String(pending)); submit.querySelector("span")!.textContent = pending ? "提交中…" : "提交回答";
      };
      this.questionSheet = { taskId: interaction.taskId, key, overlay, updatePending }; updatePending();
    });
  }
  private updateIdentity() {
    const avatar = this.root.querySelector<HTMLElement>(".em-agent-avatar"); if (!avatar) return;
    const identity = this.sessionIdentity();
    const title = this.root.querySelector<HTMLElement>(".em-header .em-title"); if (title) title.textContent = identity.displayName;
    const input = this.root.querySelector<HTMLTextAreaElement>(".em-input"); if (input) input.placeholder = `和 ${identity.displayName} 说说你的想法…`;
    const url = resolveAgentAvatarUrl(identity.avatar);
    if (avatar.dataset.avatarUrl === (url ?? "")) return;
    avatar.dataset.avatarUrl = url ?? ""; avatar.replaceChildren();
    if (url) { const image = el(avatar, "img"); image.src = url; image.alt = ""; image.draggable = false; image.decoding = "async"; }
    else icon(avatar, "bot");
  }
  private refreshChat() {
    if (!this.mounted) return;
    this.updateIdentity();
    // Preserve keyboard focus and draft while only message and status regions change.
    const body = this.root.querySelector<HTMLElement>(".em-messages");
    if (!body) return;
    const changedSession = this.chatSessionId !== this.host.store.session.id;
    if (changedSession) {
      this.submissionScroll.leave();
      if (this.questionSheet && this.questionSheet.taskId !== this.host.store.session.id) this.closeSheet(false);
      if (this.resumeSheet && this.resumeSheet.taskId !== this.host.store.session.id) this.closeSheet(false);
      this.chatSessionId = this.host.store.session.id;
      if (this.chatBinding) this.chatBinding.sessionId = this.chatSessionId;
      this.scroll.delete("chat"); this.refreshContext();
      this.root.querySelectorAll<HTMLElement>(".em-session-list").forEach(list => { list.replaceChildren(); this.history(list); });
    }
    const nearBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 90;
    this.submissionScroll.capture(); this.host.beginRender(); body.replaceChildren(); this.messages(body);
    if ((nearBottom || changedSession) && !this.submissionScroll.active) body.scrollTop = body.scrollHeight;
    this.submissionScroll.refresh();
    const input = this.root.querySelector<HTMLTextAreaElement>(".em-input");
    const draft = this.draftEdits.get(this.chatSessionId!)?.text ?? this.host.store.getSession(this.chatSessionId!)?.draft ?? "";
    if (input && input.value !== draft) input.value = draft;
    this.refreshContext();
    this.updateComposerLabels();
    this.updateTaskStatus();
    this.root.querySelectorAll<HTMLButtonElement>(".em-session-row").forEach(row => {
      row.setAttribute("aria-current", row.dataset.sessionId === this.host.store.state.activeSessionId ? "page" : "false");
      const session = this.host.store.state.sessions.find(item => item.id === row.dataset.sessionId);
      if (session) { const title = row.querySelector("strong"); const time = row.querySelector("small"); if (title) title.textContent = session.title; if (time) time.textContent = formatMobileDateTime(session.updatedAt); }
    });
    this.error = this.host.runtime.stateFor(this.chatSessionId!).error || this.taskErrors.get(this.chatSessionId!) || ""; this.showError();
    if (this.questionSheet) {
      const state = this.host.runtime.stateFor(this.questionSheet.taskId);
      const interaction = state.interaction;
      const key = interaction ? `${interaction.taskId}:${interaction.runId}:${interaction.questionId}` : "";
      if (!state.busy || interaction?.status !== "pending" || key !== this.questionSheet.key) {
        this.questionSheet.overlay.querySelectorAll<HTMLButtonElement | HTMLTextAreaElement>(".em-task-option,.em-task-supplement,.em-task-question-submit").forEach(field => { field.disabled = true; });
        const error = this.questionSheet.overlay.querySelector<HTMLElement>(".em-sheet-error")!;
        error.textContent = "问题已过期，请先从这里继续。"; error.hidden = false;
      }
    }
  }
  private updateTimers() {
    if (!this.chatSessionId || !this.host.runtime.isBusy(this.chatSessionId) || (this.page !== "chat" && !(this.host.isTablet && this.page === "history"))) return;
    const session = this.chatSessionId ? this.host.store.getSession(this.chatSessionId) : undefined;
    if (!session) return;
    for (const element of Array.from(this.root.querySelectorAll<HTMLElement>(".em-tool-timer"))) {
      const timing = element.dataset.sessionId === session.id ? session.tools[element.dataset.callId ?? ""] : undefined;
      if (timing && timing.elapsedMs === undefined) element.textContent = `${((Date.now() - timing.startedAt) / 1000).toFixed(1)} 秒 · 进行中`;
    }
  }
  private messages(body: HTMLElement, sessionId = this.chatSessionId ?? this.host.store.session.id) {
    const session = this.host.store.getSession(sessionId);
    if (!session) return;
    if (!session.messages.length) {
      this.renderComposerSubmissions(body, sessionId);
      if ([...this.host.runtime.composerSubmissions.records.values()].some(record => record.owner === sessionId && record.phase !== "accepted")) return;
      const welcome = el(body, "section", "em-welcome");
      const settings = this.host.settings();
      const title = settings.customWelcomeEnabled ? settings.customWelcomeTitle.trim() : "";
      const subtitle = settings.customWelcomeEnabled ? settings.customWelcomeSubtitle.trim() : "";
      el(welcome, "h1", "", title || MOBILE_DEFAULT_WELCOME.title);
      el(welcome, "p", "", subtitle || MOBILE_DEFAULT_WELCOME.subtitle);
      if (!this.taskModel(sessionId)) this.button(welcome, "添加模型服务", () => this.go("providers"), "plus", "em-text-action");
      this.smartJudgmentCard(body, sessionId);
      return;
    }
    const runIds = messageRunIds(session), runs = new Map(session.runs?.map(run => [run.id, run]));
    for (const [index, message] of session.messages.entries()) {
      if (message.role === "toolResult") continue;
      const text = contentText(message);
      if (text) {
        const bubble = el(body, "article", message.role === "user" ? "em-user-message" : "em-answer markdown-rendered");
        bubble.dataset.messageRole = message.role;
        if (message.role === "user") { bubble.textContent = text; bubble.dataset.submissionTurn = runIds.get(index) ?? ""; renderMobilePreparation(body, runs.get(runIds.get(index) ?? ""), this.host.settings().settingsLanguage ?? "zh", path => this.host.openNote(path)); } else this.host.renderMarkdown(text, bubble, session.notePath);
      }
      if (message.role !== "assistant") continue;
      if (message.stopReason === "aborted" || message.stopReason === "error") el(body, "p", "em-message-state", message.stopReason === "aborted" ? "已停止，可继续发送消息。" : message.errorMessage ?? "回答失败，可继续发送消息。");
      if (message.stopReason === "length") el(body, "p", "em-message-state", "回答达到输出上限，可继续提问。");
      for (const call of message.content.filter(c => c.type === "toolCall")) {
        if (call.type !== "toolCall") continue;
        const receipt = session.messages.find((m): m is ToolResultMessage => m.role === "toolResult" && m.toolCallId === call.id);
        const timing = session.tools[call.id];
        const details = el(body, "details", "em-tool"); details.open = this.expandedTools.has(call.id);
        details.addEventListener("toggle", () => { if (details.open) this.expandedTools.add(call.id); else this.expandedTools.delete(call.id); });
        const summary = el(details, "summary"); icon(summary, receipt?.isError ? "circle-alert" : receipt ? "check" : "ellipsis");
        el(summary, "span", "", toolNames[call.name] ?? "工具操作");
        const timer = el(summary, "small", "em-tool-timer", timing?.elapsedMs !== undefined ? `${(timing.elapsedMs / 1000).toFixed(1)} 秒` : this.host.runtime.isBusy(sessionId) ? timing ? `${((Date.now() - timing.startedAt) / 1000).toFixed(1)} 秒 · 进行中` : "等待执行" : "未完成");
        timer.dataset.callId = call.id; timer.dataset.sessionId = sessionId;
        const content = el(details, "div", "em-tool-content"); this.toolContent(content, call.name, call.arguments, receipt, session.notePath);
        const record = receipt?.details as { saved?: boolean; path?: string } | undefined;
        if (record?.saved && record.path) this.button(body, `打开 ${record.path}`, () => this.host.openNote(record.path!), "file-text", "em-note-link");
      }
    }
    this.renderComposerSubmissions(body, sessionId);
    this.taskInterruption(body, sessionId);
    this.smartJudgmentCard(body, sessionId);
  }
  /**
   * 智能判断在对话里只说两次话：第一次开启（知道了 / 设置），本月用完（只在当时那个对话里说一次）。
   * 平时不显示次数；卡片只在界面上，不进会话记录。
   */
  private smartJudgmentCard(body: HTMLElement, sessionId: string) {
    const client = getDecisionClient();
    if (!client) return;
    const resetAt = client.takeExhaustedNotice();
    if (resetAt) this.smartJudgmentExhausted = { resetAt, sessionId };
    if (this.smartJudgmentExhausted && !client.exhausted()) this.smartJudgmentExhausted = undefined;
    const exhausted = this.smartJudgmentExhausted?.sessionId === sessionId ? this.smartJudgmentExhausted : undefined;
    if (!exhausted && !client.shouldShowIntro()) return;
    const card = el(body, "section", "em-task-interruption em-smart-judgment-card"); card.setAttribute("aria-label", "智能判断");
    el(card, "p", "", exhausted ? smartJudgmentExhaustedText(exhausted.resetAt, client.status()?.quota?.showCount === true, false) : smartJudgmentIntroText(false));
    const actions = el(card, "div", "em-smart-judgment-actions");
    const done = () => { if (exhausted) this.smartJudgmentExhausted = undefined; else void client.dismissIntro(); };
    if (exhausted) {
      // 升级 PRO：滚到账号页订阅管理（和智能判断分组里的升级按钮同一做法）。
      const next = { upgrade: () => { this.go("account"); this.root.querySelector<HTMLElement>(".em-settings-page .membership-section")?.scrollIntoView({ block: "start", behavior: "smooth" }); },
        usage: () => this.go("account"), dismiss: () => this.refreshChat() };
      for (const item of smartJudgmentExhaustedActions(client.status()?.quota?.showCount === true, false))
        this.button(actions, item.text, () => { done(); next[item.action](); }, undefined, item.primary ? "em-primary em-task-compact" : "em-task-compact");
      return;
    }
    this.button(actions, "设置", () => { done(); this.go("account"); }, undefined, "em-task-compact");
    this.button(actions, "知道了", () => { done(); this.refreshChat(); }, undefined, "em-primary em-task-compact");
  }
  private renderComposerSubmissions(parent: HTMLElement, taskId: string) {
    for (const record of this.host.runtime.composerSubmissions.records.values()) {
      if (record.owner !== taskId || record.phase === "accepted") continue;
      if (record.phase === "preparing" && this.host.runtime.isRunning?.(taskId)
        && this.host.runtime.isComposerSubmissionRunning?.(record.id) === false) continue;
      renderComposerSubmission(parent, record, { text: record.snapshot.text, language: this.host.settings().settingsLanguage ?? "zh", userClass: "em-user-message",
        button: (parent, label, action) => { this.button(parent, label, action, undefined, "em-task-compact"); },
        retry: async () => { if (!this.host.runtime.retryComposerSubmission(record.id)) return; try { const result = await this.host.runtime.submitComposerSubmission(record.id); void result.completion.catch(error => this.taskFailure(taskId, error)); } catch { /* Runtime retains failure. */ } },
        edit: async () => { if (!await this.host.runtime.restoreComposerSubmission(record.id)) this.taskFailure(taskId, new Error("输入框中已有新的草稿，该消息已保留。请先处理当前草稿。")); else { this.draftEdits.delete(taskId); this.refreshChat(); } }
      });
    }
  }
  private toolContent(parent: HTMLElement, name: string, args: Record<string, unknown>, receipt?: ToolResultMessage, sourcePath?: string) {
    if (receipt?.isError) { el(parent, "p", "", contentText(receipt)); return; }
    const data: unknown = receipt?.details;
    const result = detailRecord(data);
    const note = (path: string) => this.button(parent, path, () => this.host.openNote(path), "file-text", "em-note-link");
    const markdown = (text: string) => { const article = el(parent, "article", "markdown-rendered"); this.host.renderMarkdown(text, article, sourcePath); };
    if (name === "note_read") {
      if (typeof result?.path === "string") note(result.path); else if (typeof args.path === "string") el(parent, "p", "", args.path);
      if (typeof result?.content === "string") markdown(result.content);
    } else if (name === "note_create") {
      if (result?.saved && typeof result.path === "string") { note(result.path); if (typeof args.content === "string") markdown(args.content); }
      else el(parent, "p", "", typeof args.path === "string" ? args.path : "等待保存结果");
    } else if (name === "vault_search") {
      if (receipt) { renderMobileSearchResult(parent, receipt, this.host.settings().settingsLanguage ?? "zh", path => this.host.openNote(path)); return; }
      if (Array.isArray(data)) { if (!data.length) el(parent, "p", "", "没有找到相关笔记"); for (const item of data) { const record = detailRecord(item); if (typeof record?.path === "string") note(record.path); } }
      else if (typeof args.query === "string") el(parent, "p", "", args.query);
    } else if (name.startsWith("memory_") && toolNames[name]) {
      const records: unknown[] = Array.isArray(data) ? data : data ? [data] : [];
      if (receipt && !records.length) el(parent, "p", "", "没有找到相关记忆");
      for (const item of records) { const record = detailRecord(item); if (typeof record?.title === "string") el(parent, "strong", "", record.title); if (typeof record?.content === "string") markdown(record.content); }
      if (!receipt && typeof args.title === "string") el(parent, "p", "", args.title);
    } else {
      el(parent, "pre", "", JSON.stringify(args, null, 2)); if (receipt) el(parent, "pre", "", contentText(receipt));
    }
  }
  private settings(body: HTMLElement) {
    for (const category of this.settingPages.categories) {
      const row = this.row(body, category.title, "", category.icon, () => this.go(category.page));
      const leadingIcon = row.querySelector<HTMLElement>(".em-icon")!;
      // Reuse the desktop static layers and their CSS, without animation listeners.
      leadingIcon.classList.add("codex-settings-tab-icon");
      renderAnimatedSettingsTabIcon(leadingIcon, category.icon, null);
    }
  }
  private basic(body: HTMLElement) {
    el(body, "h3", "em-section-title", "长期记忆");
    const memory = this.settingPages.group(body);
    const label = el(memory, "label", "em-row"); const text = el(label, "span", "em-row-label"); el(text, "strong", "", "使用长期记忆"); el(text, "small", "", "保存值得保留的信息，在后续对话中召回");
    const toggle = el(label, "input"); toggle.type = "checkbox"; toggle.checked = this.host.store.state.memoryEnabled; toggle.setAttribute("role", "switch"); toggle.setAttribute("aria-label", "长期记忆");
    toggle.addEventListener("change", () => { const enabled = toggle.checked; void this.act(() => this.host.store.setMemoryEnabled(enabled)); });
    el(memory, "p", "em-help", "关闭后保留已有记忆，停止自动召回和写入。记忆查看与忘记仍可使用。");

    this.settingPages.basicEntries(body, memory);
    const settings = this.host.settings();
    el(body, "h3", "em-section-title", "欢迎语");
    const welcome = this.settingPages.group(body);
    const welcomeLabel = el(welcome, "label", "em-row");
    const welcomeText = el(welcomeLabel, "span", "em-row-label");
    el(welcomeText, "strong", "", "自定义欢迎语");
    el(welcomeText, "small", "", "自定义空对话的标题和问候语");
    const welcomeToggle = el(welcomeLabel, "input"); welcomeToggle.type = "checkbox";
    welcomeToggle.checked = settings.customWelcomeEnabled;
    welcomeToggle.setAttribute("role", "switch"); welcomeToggle.setAttribute("aria-label", "自定义欢迎语");
    const fields = el(welcome, "div", "em-setting-content"); fields.hidden = !settings.customWelcomeEnabled;
    welcomeLabel.classList.toggle("em-row-terminal", fields.hidden);
    el(fields, "p", "em-help", "输入后自动保存。留空时使用默认文案；关闭后保留自定义内容。");
    const title = this.field(fields, "欢迎标题", settings.customWelcomeTitle, value => {
      settings.customWelcomeTitle = value;
      void this.act(() => this.host.saveSettings());
    });
    title.maxLength = 80; title.placeholder = MOBILE_DEFAULT_WELCOME.title;
    const subtitle = this.field(fields, "问候语", settings.customWelcomeSubtitle, value => {
      settings.customWelcomeSubtitle = value;
      void this.act(() => this.host.saveSettings());
    });
    subtitle.maxLength = 240; subtitle.placeholder = MOBILE_DEFAULT_WELCOME.subtitle;
    welcomeToggle.addEventListener("change", () => {
      settings.customWelcomeEnabled = welcomeToggle.checked;
      fields.hidden = !welcomeToggle.checked;
      welcomeLabel.classList.toggle("em-row-terminal", fields.hidden);
      void this.act(() => this.host.saveSettings());
    });
    this.settingPages.basicGeneral(body);
  }
  private permissionPage(body: HTMLElement, sessionId = this.chatSessionId ?? this.host.store.session.id) {
    for (const [id, title, description] of permissions) {
      const active = this.taskPermission(sessionId) === id;
      const row = this.row(body, title, description, active ? "circle-check" : "circle", async () => {
        await this.host.store.update(state => {
          const session = state.sessions.find(session => session.id === sessionId);
          if (!session) throw new Error("会话不存在，未修改权限。");
          state.permission = id;
          (session.draftContext ??= { attachments: [] }).selectedPermission = id === "full-access" ? "danger-full-access" : id;
        });
        this.closeSheet(); this.updateComposerLabels();
      }); row.setAttribute("aria-pressed", String(active));
    }
    el(body, "p", "em-help", "三种权限均限定于当前笔记库。长期记忆由基础设置中的开关独立控制。");
  }
  private providers(body: HTMLElement) {
    const providers = this.host.settings().apiProviders.filter(supportedProvider);
    const group = providers.length ? this.settingPages.group(body) : body;
    for (const provider of providers) {
      const row = this.row(group, provider.name, `${provider.models.map(m => m.displayName || m.id).join("、")}${provider.id === this.host.settings().activeApiProviderId ? " · 当前" : ""}`, "cpu", () => { this.providerDraft = structuredClone(provider); this.openSheet("编辑模型", body => this.provider(body)); });
      const mark = row.querySelector<HTMLElement>(".em-icon")!; mark.replaceChildren(); renderProviderBrandIcon(mark, provider.providerId === "openai" ? "openai-codex" : provider.providerId ?? "custom");
    }
    this.button(body, "添加模型服务", () => { this.providerDraft = mobileProvider("deepseek"); this.openSheet("添加模型", body => this.provider(body)); }, "plus", "em-wide-action");
  }
  private field(parent: HTMLElement, title: string, value: string, update: (value: string) => void, type = "text") {
    const label = el(parent, "label", "em-field"); el(label, "span", "", title); const input = el(label, "input"); input.type = type; input.value = value; input.setAttribute("aria-label", title); input.autocomplete = "off"; input.spellcheck = false;
    input.addEventListener("input", () => update(input.value)); return input;
  }
  private provider(body: HTMLElement) {
    const draft = this.providerDraft!;
    const form = el(body, "div", "em-form em-provider-form");
    const presetLabel = el(form, "div", "em-field"); el(presetLabel, "span", "", "模型服务");
    const presets = this.button(presetLabel, "", () => {
      const scroll = body.scrollTop;
      form.hidden = true; presets.setAttribute("aria-expanded", "true");
      const picker = el(body, "section", "em-provider-picker");
      const close = () => { this.providerPickerBack = undefined; picker.remove(); form.hidden = false; presets.setAttribute("aria-expanded", "false"); body.scrollTop = scroll; presets.focus({ preventScroll: true }); };
      this.providerPickerBack = close;
      this.button(picker, "返回配置", close, "chevron-left", "em-provider-back");
      el(picker, "h3", "em-section-title", "选择模型服务");
      const list = el(picker, "div"); list.setAttribute("role", "listbox"); list.setAttribute("aria-label", "模型服务");
      for (const preset of mobilePresets) {
        const row = this.row(list, preset.name.split(" / ")[0], "", "cpu", () => {
          close();
          if (draft.providerId === preset.id) return;
          const replacement = mobileProvider(preset.id);
          // The streaming choice belonged to the previous service.
          const kept = { ...draft }; delete kept.mobileStreaming;
          this.providerDraft = { ...kept, ...replacement, id: draft.id, apiKey: draft.providerId === replacement.providerId ? draft.apiKey : "" };
          body.replaceChildren(); this.provider(body); body.scrollTop = scroll;
          body.querySelector<HTMLElement>(".em-provider-trigger")?.focus({ preventScroll: true });
        });
        const art = row.querySelector<HTMLElement>(".em-icon")!; renderProviderBrandIcon(art, preset.id); art.classList.add("em-provider-brand");
        row.setAttribute("role", "option"); row.setAttribute("aria-selected", String(draft.providerId === preset.id)); row.dataset.provider = preset.id;
        row.lastElementChild?.remove();
        if (draft.providerId === preset.id) icon(row, "check");
      }
      picker.addEventListener("keydown", event => {
        if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); return; }
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        event.preventDefault(); const options = Array.from(list.querySelectorAll<HTMLButtonElement>("button")), index = options.indexOf(picker.ownerDocument.activeElement as HTMLButtonElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1 : (index + (event.key === "ArrowUp" ? -1 : 1) + options.length) % options.length;
        options[next]?.focus();
      });
      list.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
    }, undefined, "em-provider-trigger");
    presets.setAttribute("aria-label", `模型服务：${mobilePresets.find(item => item.id === draft.providerId)?.name.split(" / ")[0] ?? draft.name}`); presets.setAttribute("aria-haspopup", "listbox"); presets.setAttribute("aria-expanded", "false");
    const brand = el(presets, "span", "em-provider-brand"); brand.setAttribute("aria-hidden", "true"); renderProviderBrandIcon(brand, draft.providerId === "openai" ? "openai-codex" : draft.providerId ?? "custom");
    el(presets, "span", "", mobilePresets.find(item => item.id === draft.providerId)?.name.split(" / ")[0] ?? draft.name); icon(presets, "chevron-down");
    this.field(form, "显示名称", draft.name, value => { draft.name = value; });
    const key = this.field(form, "API Key", draft.apiKey, value => { draft.apiKey = value; }, "password");
    const reveal = this.button(form, "显示 API Key", () => { const visible = key.type === "password"; key.type = visible ? "text" : "password"; reveal.setAttribute("aria-pressed", String(visible)); }, "eye"); reveal.setAttribute("aria-pressed", "false");
    const url = this.field(form, "接口地址", draft.baseUrl, value => { draft.baseUrl = value; }, "url");
    bindProviderHttpWarning(url, this.host.settings().settingsLanguage, "em-help");
    const protocolLabel = el(form, "label", "em-field"); el(protocolLabel, "span", "", "协议"); const protocols = el(protocolLabel, "select"); protocols.setAttribute("aria-label", "协议");
    for (const [value, name] of [["openai-completions", "Chat Completions"], ["openai-responses", "OpenAI Responses"]]) { const option = el(protocols, "option", "", name); option.value = value; } protocols.value = draft.apiProtocol;
    protocols.addEventListener("change", () => { if (protocols.value === "openai-completions" || protocols.value === "openai-responses") draft.apiProtocol = protocols.value; });
    this.field(form, "模型 ID（多个用逗号分隔）", draft.models.map(m => m.id).join(", "), value => {
      const ids = [...new Set(value.split(/[,，\n]/u).map(id => id.trim()).filter(Boolean))];
      draft.models = ids.map(id => mobileModel(id, draft.models.find(m => m.id === id))); draft.defaultModelId = ids.includes(draft.defaultModelId) ? draft.defaultModelId : ids[0] ?? "";
    });
    el(form, "p", "em-help", "API Key 保存在本地插件配置中。保存只检查填写；发送消息时才请求模型。");
    const persist = async (activate: boolean) => {
      if (this.saving) return;
      validateMobileProvider(draft); this.saving = true;
      try {
        const settings = this.host.settings(); const index = settings.apiProviders.findIndex(p => p.id === draft.id);
        if (index < 0) settings.apiProviders.push(structuredClone(draft)); else settings.apiProviders[index] = structuredClone(draft);
        if (activate || !settings.activeApiProviderId) { settings.activeApiProviderId = draft.id; settings.defaultModel = draft.defaultModelId; settings.providerMode = "api"; }
        else if (settings.activeApiProviderId === draft.id && !draft.models.some(m => m.id === settings.defaultModel)) settings.defaultModel = draft.defaultModelId;
        await this.host.saveSettings(); this.closeSheet(); this.render();
      } finally { this.saving = false; }
    };
    this.button(form, "检查填写", () => { validateMobileProvider(draft); let feedback = form.querySelector<HTMLElement>(".em-provider-feedback"); if (!feedback) feedback = el(form, "p", "em-provider-feedback"); feedback.setAttribute("role", "status"); feedback.textContent = "填写检查通过；尚未请求模型服务。"; }, "check", "em-wide-action");
    const actions = el(form, "div", "em-provider-actions");
    this.button(actions, "保存并设为当前", () => persist(true), "check", "em-primary");
    this.button(actions, "保存", () => persist(false));
    if (this.host.settings().apiProviders.some(p => p.id === draft.id)) {
      this.button(form, "删除模型服务", () => this.confirmAction(form, `删除「${draft.name}」的本地配置？`, "确认删除", async () => {
        const settings = this.host.settings(); settings.apiProviders = settings.apiProviders.filter(p => p.id !== draft.id);
        if (settings.activeApiProviderId === draft.id) { settings.activeApiProviderId = ""; settings.defaultModel = ""; }
        await this.host.saveSettings(); this.closeSheet(); this.render();
      }), "trash-2", "em-danger em-wide-action");
    }
  }
  private models(body: HTMLElement, sessionId = this.chatSessionId ?? this.host.store.session.id) {
    const settings = this.host.settings();
    const selected = this.taskModel(sessionId);
    for (const provider of settings.apiProviders.filter(supportedProvider)) for (const model of provider.models) {
      const active = provider.id === selected?.provider.id && model.id === selected?.model.id;
      const row = this.row(body, model.displayName || model.id, provider.name, active ? "check" : "cpu", async () => {
        await this.host.store.updateSession(sessionId, session => {
          const draft = session.draftContext ??= { attachments: [] };
          draft.selectedProviderSettingsId = provider.id; draft.selectedModel = model.id;
        });
        this.closeSheet(); this.updateComposerLabels();
      }); row.setAttribute("aria-pressed", String(active));
      const mark = row.querySelector<HTMLElement>(".em-icon")!; mark.replaceChildren(); renderProviderBrandIcon(mark, provider.providerId === "openai" ? "openai-codex" : provider.providerId ?? "custom");
      if (active) { const check = row.querySelector<HTMLElement>(".em-icon:last-child")!; check.replaceChildren(); setIcon(check, "check"); }
    }
    this.button(body, "模型服务设置", () => this.go("providers"), "settings-2", "em-wide-action");
  }
  private history(body: HTMLElement) {
    body.classList.add("em-session-list");
    if (!this.host.store.state.sessions.length) el(body, "p", "em-empty", "还没有历史对话");
    for (const session of this.host.store.state.sessions.filter(item => !item.archivedAt)) {
      const row = this.row(body, session.title, formatMobileDateTime(session.updatedAt), "message-square", async () => { this.captureScroll(); await this.host.store.selectSession(session.id); this.stack = []; this.page = "chat"; this.scroll.delete("chat"); this.closeSheet(false); this.render(); });
      row.classList.add("em-session-row"); row.dataset.sessionId = session.id; row.setAttribute("aria-current", session.id === this.host.store.state.activeSessionId ? "page" : "false");
    }
  }
  private search(parent: HTMLElement, label: string, value: string, update: (value: string) => void) {
    const input = el(parent, "input", "em-search"); input.type = "search"; input.placeholder = label; input.setAttribute("aria-label", label); input.value = value;
    input.addEventListener("input", () => update(input.value)); return input;
  }
  private memories(body: HTMLElement) {
    const search = this.search(body, "搜索记忆", this.memoryQuery, value => { this.memoryQuery = value; renderRows(); });
    const tabs = el(body, "div", "em-tabs"); tabs.setAttribute("role", "tablist"); tabs.setAttribute("aria-label", "记忆分类");
    for (const category of memoryCategories) {
      const button = this.button(tabs, category.label, () => {
        this.memoryCategory = category.id; tabs.querySelectorAll("button").forEach(tab => tab.setAttribute("aria-selected", String(tab === button))); renderRows();
      }); button.setAttribute("role", "tab"); button.setAttribute("aria-selected", String(category.id === this.memoryCategory));
    }
    const rows = el(body, "div", "em-memory-list");
    const renderRows = () => {
      rows.replaceChildren(); const category = memoryCategories.find(c => c.id === this.memoryCategory)!;
      const items = this.host.store.state.memories.filter(r => (category.id === "all" || (category.kinds as readonly string[]).includes(r.kind)) && `${r.title}\n${r.content}`.toLocaleLowerCase().includes(this.memoryQuery.toLocaleLowerCase()));
      if (!items.length) el(rows, "p", "em-empty", search.value ? "没有找到相关记忆" : "还没有记忆");
      for (const record of items) {
        const row = this.row(rows, record.title, memoryCategories.find(c => (c.kinds as readonly string[]).includes(record.kind))?.label ?? "", "brain", () => { this.captureScroll(); this.memoryId = record.id; this.memoryEditing = this.memoryDrafts.has(record.id); this.stack.push(this.page); this.page = "memory"; this.error = ""; this.render(); });
        row.setAttribute("aria-current", record.id === this.memoryId ? "page" : "false");
      }
    }; renderRows();
  }
  private memory(body: HTMLElement) {
    const record = this.host.store.state.memories.find(r => r.id === this.memoryId);
    if (!record) { el(body, "p", "em-empty", "这条记忆已不存在。"); return; }
    const toolbar = el(body, "div", "em-detail-toolbar"); el(toolbar, "span", "", memoryCategories.find(c => (c.kinds as readonly string[]).includes(record.kind))?.label ?? "记忆");
    this.button(toolbar, this.memoryEditing ? "查看原文" : this.memoryDrafts.has(record.id) ? "继续编辑" : "编辑", () => { this.memoryEditing = !this.memoryEditing; this.render(); }, this.memoryEditing ? "book-open" : "pencil");
    if (this.memoryEditing) {
      const draft = this.memoryDrafts.get(record.id) ?? { title: record.title, content: record.content, revision: record.revision }; this.memoryDrafts.set(record.id, draft);
      this.field(body, "标题", draft.title, value => { draft.title = value; });
      const label = el(body, "label", "em-field"); el(label, "span", "", "内容"); const input = el(label, "textarea", "em-memory-editor"); input.value = draft.content; input.setAttribute("aria-label", "记忆内容"); input.addEventListener("input", () => { draft.content = input.value; });
      this.button(body, "预览修改", () => {
        if (!this.host.store.state.memoryEnabled) throw new Error("请先在基础设置中开启长期记忆。");
        if (!draft.title.trim() || !draft.content.trim()) throw new Error("标题和内容不能为空。");
        if (draft.title.trim() === record.title && draft.content.trim() === record.content) throw new Error("内容未发生变化。");
        this.openSheet("记忆修改预览", part => {
          el(part, "h3", "em-section-title", "修改前"); el(part, "strong", "", record.title); const before = el(part, "article", "em-memory-content markdown-rendered"); this.host.renderMarkdown(record.content, before);
          el(part, "h3", "em-section-title", "修改后"); el(part, "strong", "", draft.title.trim()); const after = el(part, "article", "em-memory-content markdown-rendered"); this.host.renderMarkdown(draft.content.trim(), after);
          this.button(part, "应用修改", async () => {
            const title = draft.title.trim(); const content = draft.content.trim();
            await this.host.store.update(latest => {
              if (!latest.memoryEnabled) throw new Error("请先在基础设置中开启长期记忆。");
              const current = latest.memories.find(item => item.id === record.id);
              if (!current || current.revision !== draft.revision) throw new Error("记忆已更新，请重新打开后编辑。");
              Object.assign(current, { title, content, date: new Date().toISOString(), revision: current.revision + 1, basis: "explicit", contentOrigin: "user_edit" });
            });
            this.memoryDrafts.delete(record.id); this.memoryEditing = false; this.closeSheet(false); this.render();
          }, "check", "em-primary em-wide-action");
        });
      }, "check", "em-primary em-wide-action");
    } else {
      el(body, "h1", "em-memory-title", record.title); const article = el(body, "article", "em-memory-content markdown-rendered"); this.host.renderMarkdown(record.content, article);
      el(body, "p", "em-help", `${formatMobileDateTime(record.date)} · ${record.basis === "explicit" ? "明确陈述" : record.basis === "observed" ? "对话观察" : "推测"}`);
    }
    this.button(body, "忘记这条记忆", () => this.confirmAction(body, `忘记「${record.title}」？此操作会删除这条本地记忆。`, "确认忘记", async () => {
      await this.host.store.update(latest => {
        const current = latest.memories.find(item => item.id === record.id);
        if (!current || current.revision !== record.revision) throw new Error("记忆已更新，请重新打开后编辑。");
        latest.memories = latest.memories.filter(item => item.id !== record.id);
      });
      this.memoryDrafts.delete(record.id); this.back();
    }), "trash-2", "em-danger em-wide-action");
  }
  private notes(body: HTMLElement, sessionId = this.chatSessionId ?? this.host.store.session.id) {
    const active = this.host.app.workspace.getActiveFile();
    if (active?.extension === "md") this.row(body, "当前笔记", active.path, "file-text", async () => { await this.updateNoteReference(sessionId, active.path); this.closeSheet(); this.refreshContext(); });
    this.search(body, "按标题或路径查找笔记", this.noteQuery, value => { this.noteQuery = value; renderRows(); });
    const rows = el(body, "div");
    const renderRows = () => {
      rows.replaceChildren();
      const files = this.host.app.vault.getMarkdownFiles().filter(f => !f.path.split("/").some(p => p.startsWith(".")) && f.path.toLocaleLowerCase().includes(this.noteQuery.toLocaleLowerCase())).slice(0, 60);
      if (!files.length) el(rows, "p", "em-empty", "没有找到笔记");
      for (const file of files) this.row(rows, file.basename, file.path, "file-text", async () => { await this.updateNoteReference(sessionId, file.path); this.closeSheet(); this.refreshContext(); });
    }; renderRows();
  }

  private updateComposerLabels() {
    const model = this.taskModel();
    const label = this.root.querySelector(".em-model-label"); if (label) label.textContent = model?.model.displayName || "配置模型";
    const picker = this.root.querySelector<HTMLElement>(".em-model"); let brand = picker?.querySelector<HTMLElement>(".em-brand");
    if (!model) brand?.remove();
    else if (picker) { if (!brand) { brand = el(picker, "span", "em-brand"); picker.prepend(brand); } renderProviderBrandIcon(brand, model.provider.providerId === "openai" ? "openai-codex" : model.provider.providerId ?? "custom"); }
    const permission = this.root.querySelector<HTMLButtonElement>('button[aria-label^="工作区权限："]'); if (permission) permission.setAttribute("aria-label", `工作区权限：${permissions.find(item => item[0] === this.taskPermission())?.[1]}`);
  }
  private applyAppearance() {
    this.root.dataset.appearance = this.host.settings().mobileUi.appearance;
    this.root.classList.toggle("em-large-text", this.host.settings().mobileUi.largeText);
  }
  private openSheet(title: string, render: (body: HTMLElement) => void) {
    const prior = this.sheetRestore ?? this.root.ownerDocument.activeElement as HTMLElement;
    this.closeSheet(false); this.sheetRestore = prior;
    for (const child of Array.from(this.root.children)) (child as HTMLElement).inert = true;
    const overlay = el(this.root, "div", "em-sheet-overlay"); this.overlay = overlay;
    const scrim = this.button(overlay, "", () => this.closeSheet(), undefined, "em-sheet-scrim"); scrim.setAttribute("aria-label", "关闭弹层");
    const sheet = el(overlay, "section", "em-sheet"); sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-modal", "true"); sheet.setAttribute("aria-label", title); sheet.tabIndex = -1;
    const grabber = el(sheet, "div", "em-sheet-grabber"); let dragY: number | undefined;
    grabber.addEventListener("pointerdown", event => { dragY = event.clientY; grabber.setPointerCapture(event.pointerId); });
    grabber.addEventListener("pointerup", event => { if (dragY !== undefined && event.clientY - dragY > 65) this.closeSheet(); dragY = undefined; });
    const header = el(sheet, "header"); el(header, "h2", "", title); this.iconButton(header, "关闭弹层", "x", () => this.closeSheet());
    const error = el(sheet, "p", "em-sheet-error"); error.setAttribute("role", "alert"); error.hidden = true;
    const body = el(sheet, "main", "em-sheet-body"); render(body);
    sheet.addEventListener("keydown", event => {
      if (event.key === "Escape") { event.preventDefault(); this.closeSheet(); }
      if (event.key === "Tab") {
        const nodes = Array.from(sheet.querySelectorAll<HTMLElement>('button,input,textarea,select,[tabindex="0"]')).filter(node => !node.hidden && !(node as HTMLButtonElement).disabled && !node.closest('[hidden]'));
        const first = nodes[0], last = nodes.at(-1); const active = this.root.ownerDocument.activeElement;
        if (event.shiftKey && (active === first || active === sheet)) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && (active === last || active === sheet)) { event.preventDefault(); first?.focus(); }
      }
    });
    sheet.focus({ preventScroll: true });
  }
  private closeSheet(restore = true) {
    if (restore && this.providerPickerBack) { this.providerPickerBack(); return; }
    this.providerPickerBack = undefined;
    this.overlay?.remove(); this.overlay = undefined;
    this.questionSheet = undefined;
    if (restore && this.resumeSheet) {
      const taskId = this.resumeSheet.taskId;
      void this.cancelTaskResume(taskId).catch(error => this.taskFailure(taskId, error));
    }
    this.resumeSheet = undefined;
    for (const child of Array.from(this.root.children)) (child as HTMLElement).inert = false;
    if (restore && this.sheetRestore?.isConnected) this.sheetRestore.focus({ preventScroll: true });
    this.sheetRestore = undefined; this.applyAppearance();
  }
}
