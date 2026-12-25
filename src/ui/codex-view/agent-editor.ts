import { grantModuleCapabilities, getModuleOwner, moduleCapability } from "../../agents/registry";
import { agentReasoningChoices, defaultAgentReasoning } from "../../agents/agent-model";
import { apiProviderHasUsableCredential, getApiProviderModel } from "../../settings/settings";
import { apiProviderConfiguredDisplayName, normalizeApiProviderId, providerBrandForIdentity } from "../../settings/provider-presets";
import { renderProviderBrandIcon } from "../../settings/provider-brand-icons";
import { xiaoechoSelectableModels } from "../../membership/xiaoecho-catalog-state";
import { xiaoechoDesktopModelName } from "../../membership/xiaoecho-points";
import type { ReasoningEffort } from "../../types/app-server";
import { ownedEl } from "../owned-dom";
import { attachNativeTooltip } from "../native-tooltip";
import type { AgentEditorCreationOptions, AgentEditorHost, AgentEditorSaveBaseline } from "./agent-editor-contract";
import { setIcon } from "obsidian";
import { AGENT_MODULE_IDS, GENERAL_ASSISTANT_ID, hasAgentCapabilityGrant, isBasicAgentCapability, isCommunityExpertAgent, isUndeletableAgent, setAgentCapabilityGrant, type AgentDefinition, type AgentModuleId } from "../../agents/types";
import { AGENT_PRESETS } from "../../agents/presets";
import { agentPositionDescription } from "../../agents/identity";
import { AGENT_STYLES } from "../../agents/styles";
import { AGENT_PERSONA_MAX_LENGTH, agentPersonaLength, getAgentPersonaTemplate, hasCustomAgentPersona, isExpertAgent, normalizeAgentPersona } from "../../agents/persona";
import { mcpToolCapabilityId, vaultSkillCapabilityId } from "../../agents/capability-policy";
import { isLocalUserSkill, resourceSkillCapabilityIds } from "../../agents/capability-core";
import { pasteAgentPersona } from "../agent-persona-paste";
import { normalizeAgentDisplayName } from "../../harness/memory/agent-identity-model";
import { AGENT_AVATAR_PRESETS, resolveAgentAvatarUrl } from "../agent-avatar-presets";
import { AvatarProcessingError, createBrowserAvatarRenderer, processAgentAvatar } from "../agent-avatar-processor";
import { createOriginButton, createOriginCheck, createOriginPagination, createOriginInput, createOriginRadioGroup, createOriginSelect, disposeOriginControls, type OriginCheckElement } from "../../settings/origin-controls";
import { applyAmicroButton, applyDeleteButton, setAmicroButtonPending } from "../../settings/amicro-buttons";
import { applySettingsBackButton, createSettingsNavigationRow, createSettingsPage, showSettingsInlineConfirmation } from "../../settings/settings-v2";
import { renderExpertSubmission } from "../../experts/submission-view";
import { resolveMcpConnectionRecord } from "../../resources/mcp-connections";
import type { EchoInkResource } from "../../resources/types";
import { userFacingErrorText } from "../../core/error-copy";

const MODULE_NAMES: Record<AgentModuleId, string> = { journal: "日记", todos: "待办", finance: "财务", "knowledge-base": "知识库", "english-diary": "英文日记", "pdf-reading": "PDF 精读", review: "复盘" };
const CAPABILITIES = [
  ["conversation", "对话", "Conversation"], ["memory", "记忆", "Memory"], ["vault-notes", "库内笔记", "Vault notes"],
  ["journal", "日记", "Journal"], ["todos", "待办", "To-dos"], ["finance", "财务", "Finance"], ["knowledge", "知识整理", "Knowledge organization"],
  ["english-diary", "英文日记", "English diary"], ["pdf-reading", "PDF 精读", "PDF reading"], ["review", "复盘", "Review"],
  ["web-search", "联网搜索", "Web search"], ["obsidian-plugins", "Obsidian 插件管理", "Obsidian plugin management"]
] as const;
const EFFORT_LABELS: Record<ReasoningEffort, [string, string]> = {
  none: ["关闭", "Off"], minimal: ["低", "Minimal"], low: ["低", "Low"], medium: ["中", "Medium"], high: ["高", "High"], xhigh: ["极高", "Extra high"], max: ["最高", "Maximum"]
};
const modelChoiceValue = (providerSettingsId: string, modelId: string) => JSON.stringify([providerSettingsId, modelId]);
const MODULE_NAMES_EN: Record<AgentModuleId, string> = { journal: "Journal", todos: "To-dos", finance: "Finance", "knowledge-base": "Knowledge base", "english-diary": "English diary", "pdf-reading": "PDF reading", review: "Review" };
const PRESET_NAMES_EN: Record<string, string> = { organizer: "Organizer", bookkeeper: "Bookkeeper", researcher: "Researcher", "journal-companion": "Journal companion", reviewer: "Reviewer" };
const STYLE_COPY_EN: Record<AgentDefinition["styleId"], { name: string; thinking: string; tone: string; responseStructure: string }> = {
  execution: { name: "Direct execution", thinking: "Focus on the goal, constraints and acceptance criteria, then reduce them to the shortest action path. Move ahead when information is sufficient; use a small check when needed.", tone: "Brief, confident and direct", responseStructure: "Conclusion → actions → risks" },
  analysis: { name: "Careful analysis", thinking: "Check assumptions, evidence and omissions; give the strongest case for each option before deciding.", tone: "Measured, calm and evidence-led", responseStructure: "Judgment → evidence → uncertainty" },
  companion: { name: "Gentle companion", thinking: "Acknowledge feelings and circumstances, clarify the problem and constraints, then suggest one small practical step.", tone: "Warm, thoughtful and considerate", responseStructure: "Response → clarity → one suggestion" },
  creative: { name: "Creative exploration", thinking: "Explore distinct directions, then narrow them to an option that fits the goal and constraints.", tone: "Relaxed, lively and vivid", responseStructure: "Several directions → recommendation → next step" }
};
interface EditorDraft { agent: AgentDefinition; moduleIds: AgentModuleId[]; baseline?: AgentEditorSaveBaseline; presetId: string; dirty: boolean; revision: number }
// No DOM, View, host callback, promise or runtime is retained across View instances.
const formDrafts = new WeakMap<object, Map<string, EditorDraft>>();
let editorSequence = 0;

export class AgentEditorController {
  private readonly instanceId = `echoink-agent-editor-${++editorSequence}`;
  private root: HTMLElement | null = null;
  private submission: ReturnType<typeof renderExpertSubmission> | null = null;
  private draft: EditorDraft | null = null;
  private editingId: string | undefined;
  private cacheKey = "new";
  private resources: readonly EchoInkResource[] = [];
  private loadingResources = false;
  private submittedWhileLoading = false;
  private resourceError = "";
  private error = "";
  private avatarError = "";
  private disposed = false;
  private avatarExpanded = false;
  private presetModules: readonly AgentModuleId[] = [];
  private generation = 0;
  private busy: "save" | "delete" | "avatar" | null = null;
  private onboardingSubmission: Promise<void> | null = null;
  private saveButton: HTMLButtonElement | null = null;
  private status: HTMLElement | null = null;
  private nameError: HTMLElement | null = null;
  private nameInput: HTMLInputElement | null = null;
  private resourceArea: HTMLElement | null = null;
  private deleteArea: HTMLElement | null = null;
  private ownership = new Map<AgentModuleId, HTMLElement>();
  private capabilityChecks = new Map<string, OriginCheckElement>();
  private mcpChecks: Array<{ check: OriginCheckElement; ids: string[] }> = [];
  private deleteCounts: { total: number; running: number } | null = null;
  private deleteLoading = false;
  private deleteError = "";

  constructor(private readonly host: AgentEditorHost) {}

  get element(): HTMLElement | null { return this.root; }
  hasUnsavedChanges(): boolean {
    return !!this.draft && (this.draft.dirty || !this.editingId && !!(this.draft.presetId || this.draft.agent.name.trim() || this.draft.agent.position.trim() || this.draft.agent.positionDescription?.trim()));
  }
  isPending(): boolean { return this.busy !== null || this.submission?.canLeave() === false; }
  public submitOnboarding(): Promise<void> {
    if (!this.isOnboardingCreation() || this.disposed || !this.draft) return Promise.resolve();
    if (this.onboardingSubmission) return this.onboardingSubmission;
    const submission = this.save();
    this.onboardingSubmission = submission;
    const release = () => { if (this.onboardingSubmission === submission) this.onboardingSubmission = null; };
    void submission.then(release, release);
    return submission;
  }
  requestLeave(done: () => void): void {
    if (this.isPending()) return;
    if (this.submission) {
      this.submission.dispose(); this.submission = null;
      if (this.root) this.render(this.root);
    }
    if (!this.hasUnsavedChanges()) { formDrafts.get(this.host.draftCacheKey)?.delete(this.cacheKey); this.draft = null; done(); return; }
    const root = this.root;
    const trigger = root?.querySelector<HTMLButtonElement>(".echoink-agent-editor-back");
    if (!root || !trigger || !root.isConnected) return;
    showSettingsInlineConfirmation(root, trigger, {
      message: this.t("Agent 还有未保存的修改。", "This Agent has unsaved changes."),
      confirmLabel: this.t("放弃修改", "Discard changes"), cancelLabel: this.t("继续编辑", "Keep editing"),
      onConfirm: async () => {
        if (this.busy) return;
        formDrafts.get(this.host.draftCacheKey)?.delete(this.cacheKey);
        this.draft = null;
        done();
      }
    });
    const panel = root.querySelector<HTMLElement>(".echoink-settings-inline-confirm");
    root.ownerDocument.defaultView?.requestAnimationFrame(() => { if (panel?.isConnected) panel.scrollIntoView?.({ block: "nearest" }); });
  }

  private t(zh: string, en: string): string { return this.host.settings.settingsLanguage === "en" ? en : zh; }
  private isOnboardingCreation(): boolean { return this.host.onboarding === true && !this.editingId; }
  private canUseOnboardingPreset(): boolean { return this.isOnboardingCreation() && !!this.draft && !this.draft.dirty && !this.draft.presetId; }
  private moduleName(id: AgentModuleId): string { return this.t(MODULE_NAMES[id], MODULE_NAMES_EN[id]); }
  private capabilityName(id: string): string {
    const copy = CAPABILITIES.find(([capability]) => capability === id);
    return copy ? this.t(copy[1], copy[2]) : id;
  }
  private availabilityReason(reason: string): string {
    if (this.host.settings.settingsLanguage !== "en") return reason;
    // Only known system status copy is localized. Resource names, tool names,
    // user identity fields and arbitrary source/error text remain verbatim.
    const copy: Record<string, string> = {
      "对应功能尚未启用": "This feature is not enabled",
      "资源已禁用或不可用": "Resource disabled or unavailable",
      "资源不可用": "Resource unavailable",
      "PRO 已到期": "PRO membership has expired"
    };
    return copy[reason] ?? reason;
  }

  open(agentId?: string, options: AgentEditorCreationOptions = {}): void {
    this.presetModules = options.moduleIds ?? [];
    this.avatarExpanded = false;
    this.generation++;
    this.editingId = agentId;
    this.cacheKey = agentId ?? (this.presetModules.length ? `new:${this.presetModules.join(",")}` : "new");
    this.disposed = false;
    this.busy = null; this.onboardingSubmission = null; this.submittedWhileLoading = false; this.error = ""; this.avatarError = ""; this.deleteError = "";
    this.deleteCounts = null; this.deleteLoading = false;
    const current = this.host.settings.agentRegistry.agents.find(agent => agent.id === agentId);
    const saved = formDrafts.get(this.host.draftCacheKey)?.get(this.cacheKey);
    this.draft = saved ? structuredClone(saved) : { agent: current ? structuredClone(current) : {
      id: `agent-${window.crypto.randomUUID()}`, name: "", avatar: { kind: "default" }, position: "", positionDescription: "", styleId: "execution", capabilityIds: []
    }, moduleIds: current ? AGENT_MODULE_IDS.filter(id => getModuleOwner(this.host.settings.agentRegistry, id)?.id === current.id) : [...this.presetModules],
    baseline: current ? { agent: structuredClone(current), moduleIds: AGENT_MODULE_IDS.filter(id => getModuleOwner(this.host.settings.agentRegistry, id)?.id === current.id) } : undefined,
    presetId: "", dirty: false, revision: 0 };
    this.syncRequiredCapabilities();
    this.persistDraft();
    this.loadingResources = false;
    if (this.draft.agent.id !== GENERAL_ASSISTANT_ID) void this.reloadResources();
  }

  render(root: HTMLElement): void {
    if (!this.draft || this.disposed) return;
    if (this.submission && root === this.root) return;
    this.submission?.dispose(); this.submission = null;
    if (this.root) disposeOriginControls(this.root);
    this.root = root;
    root.replaceChildren(); root.lang = this.host.settings.settingsLanguage === "en" ? "en" : "zh-CN"; root.classList.add("echoink-agent-editor", "echoink-theme-boundary");
    root.classList.toggle("is-onboarding", this.host.onboarding === true);
    const settingsPresentation = root.classList.contains("echoink-agent-settings-editor");
    const expert = isExpertAgent(this.draft.agent);
    root.classList.toggle("is-settings", settingsPresentation);
    this.saveButton = null;
    this.ownership.clear(); this.capabilityChecks.clear(); this.mcpChecks = [];
    const header = this.el(root, "header", "echoink-agent-editor-header");
    const back = this.button(settingsPresentation ? root : header, "", "tertiary", () => this.host.confirmLeave || this.isOnboardingCreation() ? this.requestLeave(() => this.close(false)) : this.close(false));
    back.classList.add("echoink-agent-editor-back"); setIcon(back, "arrow-left");
    back.setAttribute("aria-label", this.host.backLabel ?? this.t("返回 Agent 任务", "Back to Agent tasks"));
    if (settingsPresentation) {
      applySettingsBackButton(back, "Agent");
      back.setAttribute("aria-label", this.host.backLabel ?? this.t("返回 Agent 设置", "Back to Agent settings"));
      root.appendChild(header);
    }
    const avatar = this.el(header, "span", "echoink-agent-editor-avatar-preview"); avatar.setAttribute("aria-hidden", "true"); this.renderAvatar(avatar);
    const heading = this.el(header, "div", "echoink-agent-editor-heading");
    this.el(heading, "h2", "echoink-agent-editor-title", this.editingId ? this.draft.agent.name : this.t("新建 Agent", "New Agent"));

    const body = this.el(root, "div", "echoink-agent-editor-body");
    const fields = this.el(body, "fieldset", "echoink-agent-editor-fields");
    if (!this.editingId) this.renderPresets(fields);
    this.renderIdentity(fields);
    this.renderModel(fields);
    this.renderPersona(fields);
    if (!root.ownerDocument.body.classList.contains("is-mobile") && !this.isOnboardingCreation()
      && !expert && this.draft.agent.id !== GENERAL_ASSISTANT_ID) this.renderRoleKnowledge(fields);
    this.renderCompanyApproval(fields);
    if (this.draft.agent.id !== GENERAL_ASSISTANT_ID) this.renderResponsibilities(fields);
    this.resourceArea = null;
    if (this.draft.agent.id !== GENERAL_ASSISTANT_ID) {
      this.resourceArea = this.el(fields, "section", "echoink-agent-editor-resources echoink-agent-editor-major");
      this.renderResources();
    }
    if (this.editingId && !expert && this.host.expertSubmission?.service.owner()) {
      const title = this.host.expertSubmission.service.canSubmit()
        ? this.t("投稿到专家团", "Submit to Expert Hall") : this.t("投稿回执", "Submission receipts");
      const row = createSettingsNavigationRow(body, { title, onActivate: () => this.openSubmission(title) });
      row.dataset.action = "expert-submission";
    }
    this.deleteArea = expert ? null : this.el(body, "section", "echoink-agent-editor-delete");
    if (!expert) this.renderDelete();
    const footer = this.el(root, "footer", "echoink-agent-editor-footer");
    this.status = this.el(footer, "div", "echoink-agent-editor-status");
    this.status.setAttribute("role", "status"); this.status.setAttribute("aria-live", "polite");
    const actions = this.el(footer, "div", "echoink-agent-editor-actions");
    if (expert) {
      this.deleteArea = this.el(actions, "div", "echoink-agent-editor-expert-actions");
      this.renderDelete();
    }
    this.button(actions, this.t("取消", "Cancel"), "secondary", () => this.isOnboardingCreation() ? this.requestLeave(() => this.close(true)) : this.close(true));
    if (!this.isOnboardingCreation()) {
      this.saveButton = this.button(actions, this.editingId ? this.t("保存", "Save") : this.t("创建", "Create"), "primary", () => { void this.save(); });
      this.saveButton.dataset.action = "save-agent";
    }
    this.refresh();
  }

  dispose(): void {
    this.submission?.dispose(); this.submission = null;
    this.persistDraft(); this.disposed = true; this.generation++;
    if (this.root) {
      disposeOriginControls(this.root); this.root.replaceChildren();
      this.root.classList.remove("echoink-agent-editor", "echoink-theme-boundary", "is-onboarding", "is-settings"); this.root.removeAttribute("lang");
    }
    this.root = null; this.status = null; this.saveButton = null; this.nameInput = null; this.nameError = null;
    this.resourceArea = null; this.deleteArea = null; this.ownership.clear(); this.capabilityChecks.clear(); this.mcpChecks = [];
  }

  private openSubmission(title: string): void {
    const root = this.root, draft = this.draft, portal = this.host.expertSubmission;
    if (!root || !draft || !portal?.service.owner() || this.busy || this.submission) return;
    const scroll = root.querySelector<HTMLElement>(".echoink-agent-editor-body")?.scrollTop ?? 0;
    disposeOriginControls(root); root.replaceChildren();
    const page = createSettingsPage(root, { title, detail: true, backLabel: draft.agent.name, onBack: () => {
      if (!this.submission?.canLeave()) return;
      this.submission.dispose(); this.submission = null; this.render(root);
      const body = root.querySelector<HTMLElement>(".echoink-agent-editor-body");
      root.querySelector<HTMLElement>('[data-action="expert-submission"]')?.focus({ preventScroll: true });
      if (body) body.scrollTop = scroll;
    } });
    page.classList.add("echoink-agent-submission-page");
    const body = this.el(page, "div");
    this.submission = renderExpertSubmission(body, { ...portal, agent: structuredClone(draft.agent),
      language: this.host.settings.settingsLanguage, resources: () => this.host.loadResources(),
      button: (parent, label, action, primary) => this.button(parent, label, primary ? "primary" : "secondary", action),
      input: createOriginInput, checkbox: createOriginCheck, pagination: createOriginPagination, clearControls: disposeOriginControls });
    page.focus();
  }

  private el<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, cls = "", text?: string): HTMLElementTagNameMap[K] {
    const element = ownedEl(parent.ownerDocument, tag);
    if (cls) element.className = cls;
    if (text !== undefined) element.textContent = text;
    parent.append(element); return element;
  }
  private button(parent: HTMLElement, text: string, variant: "primary" | "secondary" | "tertiary" | "danger", action: () => void): HTMLButtonElement {
    const button = createOriginButton(parent, { text, cls: `echoink-agent-editor-button${variant === "primary" ? " mod-cta" : ""}`, attr: { type: "button" } });
    applyAmicroButton(button, { variant, motion: "none" });
    button.onclick = () => { if (!button.disabled && !this.busy) action(); }; return button;
  }
  private section(parent: HTMLElement, title: string): HTMLElement {
    const section = this.el(parent, "section", "echoink-agent-editor-section");
    this.el(section, "h3", "echoink-agent-editor-section-title", title); return section;
  }
  private changed(): void {
    if (!this.draft) return;
    this.draft.dirty = true; this.draft.revision++; this.error = ""; this.persistDraft(); this.refresh();
  }
  private onboardingInteraction(): void {
    if (!this.disposed && !this.busy && this.isOnboardingCreation() && this.draft && !this.draft.dirty) this.changed();
  }
  private persistDraft(): void {
    if (!this.draft) return;
    let drafts = formDrafts.get(this.host.draftCacheKey);
    if (!drafts) { drafts = new Map(); formDrafts.set(this.host.draftCacheKey, drafts); }
    drafts.set(this.cacheKey, structuredClone(this.draft));
  }
  private close(discard: boolean): void {
    if (this.busy) return;
    if (discard) { formDrafts.get(this.host.draftCacheKey)?.delete(this.cacheKey); this.draft = null; }
    else this.persistDraft();
    this.dispose();
    this.host.onClose();
  }
  private invalidAgent(): boolean { return !!this.editingId && !this.host.settings.agentRegistry.agents.some(agent => agent.id === this.editingId); }

  private applyPreset(presetId: string): void {
    const preset = AGENT_PRESETS.find(item => item.presetId === presetId);
    if (!preset || !this.draft) return;
    const id = this.draft.agent.id;
    this.draft = { agent: { ...structuredClone(preset.agent), id }, moduleIds: [...new Set([...preset.moduleIds, ...this.presetModules])], presetId, dirty: false, revision: this.draft.revision + 1 };
    this.syncRequiredCapabilities(); this.persistDraft(); if (this.root) this.render(this.root);
  }

  private renderCompanyApproval(parent: HTMLElement): void {
    const agent = this.draft!.agent;
    if (agent.id !== GENERAL_ASSISTANT_ID) return;
    const section = this.section(parent, this.t("员工审批", "Employee approvals"));
    section.classList.add("echoink-agent-company-approval");
    section.dataset.echoinkFocusKey = "agent:employee-approval";
    section.tabIndex = -1;
    const choices = createOriginRadioGroup(section, agent.companyApprovalMode ?? "user", this.t("员工审批", "Employee approvals"), value => {
      agent.companyApprovalMode = value === "assistant" ? "assistant" : "user";
      this.changed();
    });
    for (const [value, label] of [["user", this.t("我来审批", "I approve")], ["assistant", this.t("总助审批", "Assistant approves")]] as const) {
      const row = this.el(choices.element, "label", "echoink-agent-approval-choice");
      choices.addItem(row, value, false).setAttribute("aria-label", label);
      const copy = this.el(row, "span", "", label);
      if (value === "assistant") this.el(copy, "div", "echoink-agent-editor-availability", this.t("删除仍由你来批", "You still approve deletions"));
    }
  }

  private renderPresets(parent: HTMLElement): void {
    const section = this.section(parent, this.t("从预设开始", "Start from a preset"));
    const group = createOriginRadioGroup(section, this.draft!.presetId, this.t("从预设开始", "Start from a preset"), value => {
      const preset = AGENT_PRESETS.find(item => item.presetId === value); if (!preset || this.busy) return;
      const apply = () => this.applyPreset(value);
      const trigger = section.querySelector<HTMLButtonElement>(`[data-preset="${value}"]`)!;
      if (this.draft!.dirty) {
        showSettingsInlineConfirmation(section, trigger, { message: this.t("用预设替换当前未保存的表单？", "Replace the unsaved form with this preset?"), confirmLabel: this.t("使用预设", "Use preset"), cancelLabel: this.t("保留修改", "Keep changes"), onConfirm: async () => { apply(); } });
        section.querySelector<HTMLButtonElement>(".echoink-settings-inline-confirm button")?.addEventListener("click", () => queueMicrotask(() => { if (this.root && !this.disposed) this.render(this.root); }));
      }
      else queueMicrotask(() => { if (this.root && !this.disposed) apply(); });
    });
    group.element.classList.add("echoink-agent-editor-presets");
    for (const preset of AGENT_PRESETS) {
      const row = this.el(group.element, "label", "echoink-agent-editor-preset");
      const radio = group.addItem(row, preset.presetId, false); radio.dataset.preset = preset.presetId; radio.setAttribute("aria-label", this.t(preset.agent.name, PRESET_NAMES_EN[preset.presetId]));
      const image = this.el(row, "img"); image.alt = "";
      const url = resolveAgentAvatarUrl(preset.agent.avatar); if (url) image.src = url;
      this.el(row, "span", "", this.t(preset.agent.name, PRESET_NAMES_EN[preset.presetId]));
    }
  }

  private renderIdentity(parent: HTMLElement): void {
    const settingsPresentation = this.root?.classList.contains("is-settings");
    const outer = this.section(parent, this.t("身份", "Identity"));
    outer.classList.add("echoink-agent-editor-identity");
    const section = this.el(outer, "div", "echoink-agent-editor-identity-group");
    const avatar = this.el(section, "div", "echoink-agent-editor-section echoink-agent-editor-avatar-field");
    this.el(avatar, "div", "echoink-agent-editor-label", this.t("头像", "Avatar"));
    const nameField = this.el(section, "div", "echoink-agent-editor-identity-field");
    const nameId = `${this.instanceId}-name`;
    const label = this.el(nameField, "label", "echoink-agent-editor-label", this.t("名字", "Name")); label.htmlFor = nameId;
    this.nameInput = createOriginInput(nameField, { value: this.draft!.agent.name, attr: { id: nameId, autocomplete: "off", maxlength: "96", required: "true", placeholder: this.t("例如：小林", "e.g., Alex"), "aria-describedby": `${nameId}-error` } });
    this.nameInput.dataset.field = "name";
    this.nameError = this.el(nameField, "div", "echoink-agent-editor-error"); this.nameError.id = `${nameId}-error`; this.nameError.setAttribute("aria-live", "polite");
    this.nameInput.oninput = () => { this.draft!.agent.name = this.nameInput!.value; this.changed(); };
    const summary = this.el(avatar, "div", "echoink-agent-editor-avatar-summary");
    const currentImage = this.el(summary, "span", "echoink-agent-editor-avatar-preview"); currentImage.setAttribute("aria-hidden", "true"); this.renderAvatar(currentImage);
    const change = this.button(summary, this.t("更换", "Change"), "secondary", () => { this.avatarExpanded = !this.avatarExpanded; details.hidden = !this.avatarExpanded; change.setAttribute("aria-expanded", String(this.avatarExpanded)); });
    change.setAttribute("aria-expanded", String(this.avatarExpanded));
    const details = this.el(avatar, "div", "echoink-agent-editor-avatar-details"); details.hidden = !this.avatarExpanded;
    const grid = this.el(details, "div", "echoink-agent-editor-avatar-grid");
    const selected = this.draft!.agent.avatar;
    const choices = [...(this.isOnboardingCreation() ? [{ value: "default", label: this.t("默认头像", "Default avatar"), avatar: { kind: "default" as const } }] : []), ...AGENT_AVATAR_PRESETS.map(preset => ({ value: `preset:${preset.id}`, label: this.t(preset.labelZh, preset.labelEn), avatar: { kind: "preset" as const, presetId: preset.id } })),
      ...(selected.kind === "custom" ? [{ value: "custom", label: this.t("自定义头像", "Custom avatar"), avatar: selected }] : [])];
    const value = selected.kind === "preset" ? `preset:${selected.presetId}` : selected.kind;
    const radios = createOriginRadioGroup(grid, value, this.t("选择头像", "Choose an avatar"), value => {
      const choice = choices.find(choice => choice.value === value); if (!choice) return;
      this.draft!.agent.avatar = structuredClone(choice.avatar); this.avatarError = "";
      this.root?.querySelectorAll<HTMLElement>(".echoink-agent-editor-avatar-preview").forEach(image => this.renderAvatar(image)); this.changed();
    });
    radios.element.classList.add("echoink-agent-editor-avatar-grid-inner");
    for (const choice of choices) {
      const tile = this.el(radios.element, "label", "echoink-agent-editor-avatar-option");
      const radio = radios.addItem(tile, choice.value, false); radio.setAttribute("aria-label", choice.label);
      radio.addEventListener("click", () => this.onboardingInteraction());
      const picture = this.el(tile, "span", "echoink-agent-editor-avatar-option-picture"); picture.setAttribute("aria-hidden", "true");
      this.renderAvatar(picture, choice.avatar);
    }
    const fileInput = this.el(details, "input"); fileInput.type = "file"; fileInput.accept = "image/svg+xml"; fileInput.hidden = true; fileInput.dataset.field = "avatar-file";
    this.button(details, this.t("上传 SVG", "Upload SVG"), "secondary", () => fileInput.click());
    const avatarError = this.el(settingsPresentation ? avatar : section, "div", "echoink-agent-editor-error"); avatarError.setAttribute("role", "status");
    fileInput.onchange = () => {
      const file = fileInput.files?.[0]; if (!file || this.busy) return;
      // A rejected custom upload must not turn a later empty-name submit into a preset.
      this.onboardingInteraction();
      const generation = this.generation; this.busy = "avatar"; this.refresh();
      void processAgentAvatar(file, file.type, file.size, createBrowserAvatarRenderer()).then(value => {
        if (this.disposed || generation !== this.generation) return;
        this.draft!.agent.avatar = value; this.avatarError = ""; this.changed();
      }).catch(error => {
        if (this.disposed || generation !== this.generation) return;
        this.avatarError = error instanceof AvatarProcessingError && error.code === "unsupported_type" ? this.t("只支持 SVG 头像。", "Only SVG avatars are supported.") : this.t("头像处理失败，请选择安全的正方形 SVG（不超过 4MB）。", "Could not process the avatar. Choose a safe, square SVG under 4MB.");
        avatarError.textContent = this.avatarError;
      }).finally(() => {
        fileInput.value = "";
        if (!this.disposed && generation === this.generation) { this.busy = null; if (this.root) this.render(this.root); }
      });
    };
    avatarError.textContent = this.avatarError;
    // The avatar field precedes the name, while preserving its existing draft handlers.
    section.prepend(avatar);
    if (this.draft!.agent.id === GENERAL_ASSISTANT_ID) return;
    if (isExpertAgent(this.draft!.agent)) {
      const agent = this.draft!.agent;
      for (const [field, label, value] of [
        ["position", this.t("职位", "Role"), agent.position],
        ["positionDescription", this.t("一句话简介", "Short description"), agentPositionDescription(agent)]
      ]) {
        const row = this.el(section, "div", "echoink-agent-editor-section");
        this.el(row, "div", "echoink-agent-editor-label", label);
        const copy = this.el(row, "div", "echoink-agent-editor-readonly", value || "—");
        copy.dataset.identityField = field;
      }
      return;
    }
    const positionField = this.el(section, "div", "echoink-agent-editor-identity-field");
    const positionId = `${this.instanceId}-position`;
    const positionLabel = this.el(positionField, "label", "echoink-agent-editor-label", this.t("职位", "Role")); positionLabel.htmlFor = positionId;
    const position = createOriginInput(positionField, { value: this.draft!.agent.position, attr: { id: positionId, placeholder: this.t("例如：选题编辑", "e.g., Topic Editor") } }); position.classList.add("echoink-agent-editor-position");
    position.dataset.field = "position"; position.oninput = () => { this.draft!.agent.position = position.value; this.changed(); };
    const descriptionField = this.el(section, "div", "echoink-agent-editor-identity-field");
    const descriptionId = `${this.instanceId}-position-description`;
    const descriptionLabel = this.el(descriptionField, "label", "echoink-agent-editor-label", this.t("一句话简介", "Short description")); descriptionLabel.htmlFor = descriptionId;
    const description = createOriginInput(descriptionField, { value: agentPositionDescription(this.draft!.agent), attr: { id: descriptionId, placeholder: this.t("一句话：负责什么", "In one sentence: what it handles") } });
    description.dataset.field = "positionDescription"; description.oninput = () => { this.draft!.agent.positionDescription = description.value; this.changed(); };
  }
  private renderAvatar(parent: HTMLElement, avatar = this.draft!.agent.avatar): void {
    parent.replaceChildren();
    const url = resolveAgentAvatarUrl(avatar);
    if (url) { const image = this.el(parent, "img"); image.src = url; image.alt = ""; }
    else setIcon(parent, "bot");
  }

  private renderModel(parent: HTMLElement): void {
    const agent = this.draft!.agent, settings = this.host.settings;
    const section = this.section(parent, this.t("模型", "Model"));
    section.classList.add("echoink-agent-editor-major", "echoink-agent-editor-model");
    const box = this.el(section, "div", "echoink-agent-editor-model-box");
    const choices: Parameters<typeof createOriginSelect>[2][number][] = [{ value: "", label: this.t("跟随当前对话", "Follow the conversation") }];
    for (const provider of settings.apiProviders) {
      if (!apiProviderHasUsableCredential(provider, settings.openAICodexCredential)) continue;
      const providerId = normalizeApiProviderId(provider.providerId, provider.baseUrl, provider.name);
      const providerName = apiProviderConfiguredDisplayName(providerId, provider.name, settings.settingsLanguage);
      const brand = providerBrandForIdentity(provider.providerId, provider.baseUrl, provider.name);
      for (const model of xiaoechoSelectableModels(provider)) choices.push({ value: modelChoiceValue(provider.id, model.id), group: providerName,
        label: provider.providerId === "xiaoecho" ? xiaoechoDesktopModelName(provider.providerId, model) : model.displayName || model.id,
        renderIcon: container => { renderProviderBrandIcon(container, brand); } });
    }
    const value = agent.model ? modelChoiceValue(agent.model.providerSettingsId, agent.model.modelId) : "";
    if (value && !choices.some(choice => choice.value === value)) choices.push({ value, label: this.t("原模型不可用", "Saved model unavailable") });
    const select = createOriginSelect(box, { attr: { "aria-label": this.t("模型", "Model"), "data-field": "model" } }, choices, value, this.host.app);
    const effort = this.el(box, "div", "echoink-agent-editor-model-effort");
    select.element.addEventListener("change", () => {
      const next = select.element.value;
      const [providerSettingsId, modelId] = next ? JSON.parse(next) as [string, string] : ["", ""];
      const provider = settings.apiProviders.find(item => item.id === providerSettingsId);
      const model = provider ? getApiProviderModel(provider, modelId) : null;
      if (!provider || !model) delete agent.model;
      else {
        const reasoning = defaultAgentReasoning(settings, provider, model, agent.model?.reasoning);
        agent.model = { providerSettingsId, modelId, ...(reasoning ? { reasoning } : {}) };
      }
      this.renderModelEffort(effort); this.changed();
    });
    this.renderModelEffort(effort);
  }
  /** Multi-level models show 思考强度, on/off models 深度思考; unsupported models say so. */
  private renderModelEffort(area: HTMLElement): void {
    disposeOriginControls(area); area.replaceChildren();
    const preference = this.draft!.agent.model, settings = this.host.settings;
    const provider = preference && settings.apiProviders.find(item => item.id === preference.providerSettingsId);
    const model = provider && preference ? getApiProviderModel(provider, preference.modelId) : null;
    area.hidden = !provider || !model;
    if (!provider || !model || !preference) return;
    const choices = agentReasoningChoices(provider, model);
    if (choices.kind === "none") { this.el(area, "div", "echoink-agent-editor-model-note", this.t("此模型不支持深度思考。", "This model does not support deep reasoning.")); return; }
    const label = choices.kind === "toggle" ? this.t("深度思考", "Deep reasoning") : this.t("思考强度", "Reasoning effort");
    this.el(area, "div", "echoink-agent-editor-label", label);
    const current = preference.reasoning && choices.options.includes(preference.reasoning) ? preference.reasoning : defaultAgentReasoning(settings, provider, model) ?? choices.options[0];
    const place = (value: string) => {
      const index = Math.max(0, choices.options.indexOf(value as ReasoningEffort));
      group.element.setCssProps({ "--echoink-agent-effort-index": String(index) });
      group.element.querySelectorAll<HTMLElement>(".echoink-agent-editor-effort-option").forEach((item, at) => item.classList.toggle("is-selected", at === index));
    };
    const group = createOriginRadioGroup(area, current, label, value => { preference.reasoning = value as ReasoningEffort; place(value); this.changed(); });
    group.element.classList.add("echoink-agent-editor-effort");
    group.element.setCssProps({ "--echoink-agent-effort-count": String(choices.options.length) }); place(current);
    for (const option of choices.options) {
      const text = choices.kind === "toggle" ? option === "none" ? this.t("关闭", "Off") : this.t("开启", "On") : this.t(...EFFORT_LABELS[option]);
      const item = this.el(group.element, "div", "echoink-agent-editor-effort-option");
      this.el(item, "span", "", text).setAttribute("aria-hidden", "true");
      group.addItem(item, option, false).setAttribute("aria-label", text);
    }
    place(current);
  }

  private renderResponsibilities(parent: HTMLElement): void {
    const section = this.section(parent, this.t("负责的模块", "Responsible for"));
    section.classList.add("echoink-agent-editor-major");
    const options = this.el(section, "div", "echoink-agent-editor-options");
    for (const id of AGENT_MODULE_IDS) {
      const row = this.el(options, "label", "echoink-agent-editor-module");
      const check = createOriginCheck(row, { attr: { "aria-label": this.t(`负责${MODULE_NAMES[id]}`, `Responsible for ${MODULE_NAMES_EN[id]}`), "data-module-id": id } });
      check.checked = this.draft!.moduleIds.includes(id);
      const copy = this.el(row, "span", "echoink-agent-editor-choice-copy"); this.el(copy, "span", "", this.moduleName(id));
      this.ownership.set(id, this.el(copy, "span", "echoink-agent-editor-ownership"));
      check.onchange = () => { this.draft!.moduleIds = check.checked ? [...new Set([...this.draft!.moduleIds, id])] : this.draft!.moduleIds.filter(value => value !== id); this.syncRequiredCapabilities(); this.changed(); };
    }
  }
  /** Only experts keep per-module grants; every other Agent can already do any module's work. */
  private syncRequiredCapabilities(): void {
    if (!this.draft || this.draft.agent.id === GENERAL_ASSISTANT_ID || !isExpertAgent(this.draft.agent)) return;
    for (const id of this.draft.moduleIds) grantModuleCapabilities(this.draft.agent, id);
  }
  private requiredCapability(id: string): boolean { return isExpertAgent(this.draft!.agent) && !isBasicAgentCapability(id) && this.draft!.moduleIds.some(module => moduleCapability(module) === id); }
  private selected(id: string): boolean {
    const skill = this.resources.find(resource => resource.kind === "skill" && vaultSkillCapabilityId(resource.id) === id);
    if (skill) {
      const aliases = resourceSkillCapabilityIds(skill), agent = this.draft!.agent;
      return !aliases.some(alias => agent.disabledCapabilityIds?.includes(alias)) && aliases.some(alias => hasAgentCapabilityGrant(agent, alias));
    }
    return hasAgentCapabilityGrant(this.draft!.agent, id);
  }
  private setCapability(id: string, enabled: boolean): void {
    const agent = this.draft!.agent;
    const skill = this.resources.find(resource => resource.kind === "skill" && vaultSkillCapabilityId(resource.id) === id);
    if (skill) {
      const aliases = resourceSkillCapabilityIds(skill);
      agent.capabilityIds = (agent.capabilityIds ?? []).filter(alias => !aliases.includes(alias));
      agent.disabledCapabilityIds = (agent.disabledCapabilityIds ?? []).filter(alias => !aliases.includes(alias));
      id = aliases[0];
    }
    setAgentCapabilityGrant(agent, id, enabled);
  }
  private capability(parent: HTMLElement, id: string, name: string, resource?: EchoInkResource, extraReason?: string): void {
    const row = this.el(parent, "label", "echoink-agent-editor-choice");
    const check = createOriginCheck(row, { attr: { "aria-label": name, "data-capability-id": id } });
    check.checked = this.selected(id); this.capabilityChecks.set(id, check);
    const copy = this.el(row, "span", "echoink-agent-editor-choice-copy"); this.el(copy, "span", "", name);
    const availability = this.host.getCapabilityAvailability?.(id);
    const reasons = [...new Set([availability?.available === false ? this.availabilityReason(availability.reason ?? this.t("当前不可用", "Currently unavailable")) : "", resource?.enabled === false ? this.t("资源未启用", "Resource disabled") : "", extraReason ?? ""].filter(Boolean))];
    if (reasons.length) {
      row.classList.add("is-unavailable"); const reason = reasons.join(this.t("；", "; "));
      check.setAttribute("aria-description", reason);
    }
    if (reasons.length) attachNativeTooltip(row, () => reasons.join(this.t("；", "; ")));
    check.onchange = () => { this.setCapability(id, check.checked); this.changed(); };
  }
  private renderResources(): void {
    const area = this.resourceArea; if (!area) return;
    disposeOriginControls(area); area.replaceChildren(); this.capabilityChecks.clear(); this.mcpChecks = [];
    const title = this.el(area, "h3", "echoink-agent-editor-section-title", this.t("能用的能力", "Capabilities"));
    title.id = `${this.instanceId}-capabilities`;
    const group = this.el(area, "div", "echoink-agent-editor-resource-group");
    group.setAttribute("role", "group"); group.setAttribute("aria-labelledby", title.id);
    // Experts keep their existing per-module limits; every other Agent has all module work built in.
    if (isExpertAgent(this.draft!.agent)) {
      const builtIn = this.el(group, "section", "echoink-agent-editor-resource-section");
      this.el(builtIn, "h4", "echoink-agent-editor-resource-heading", this.t("模块工具", "Module tools"));
      this.button(builtIn, this.t("刷新", "Refresh"), "tertiary", () => { void this.reloadResources(); }).classList.add("echoink-agent-resource-refresh");
      const base = this.el(builtIn, "div", "echoink-agent-editor-capabilities");
      for (const [id] of CAPABILITIES) {
        if (!isBasicAgentCapability(id) || (id === "web-search" && isCommunityExpertAgent(this.draft!.agent))
          || this.draft!.baseline?.agent.disabledCapabilityIds?.includes(id)) this.capability(base, id, this.capabilityName(id));
      }
    }
    const customGroup = this.el(group, "section", "echoink-agent-editor-resource-section");
    const bar = this.el(customGroup, "div", "echoink-agent-editor-resource-heading"); this.el(bar, "h4", "", this.t("技能", "Skills"));
    const reload = this.button(bar, this.loadingResources ? this.t("正在读取…", "Loading…") : this.t("刷新", "Refresh"), "tertiary", () => { void this.reloadResources(); }); reload.disabled = this.loadingResources;
    if (this.resourceError) this.el(customGroup, "div", "echoink-agent-editor-error", this.resourceError).setAttribute("role", "alert");
    const custom = this.resources.filter(isLocalUserSkill);
    if (custom.length) {
      const skills = this.el(customGroup, "div", "echoink-agent-editor-options");
      for (const resource of custom) this.capability(skills, vaultSkillCapabilityId(resource.id), resource.name, resource);
    }
    if (!custom.length && !this.loadingResources && !this.resourceError) this.el(customGroup, "div", "echoink-agent-editor-empty", this.t("暂无技能", "No skills"));
    const mcpGroup = this.el(group, "section", "echoink-agent-editor-resource-section");
    this.el(mcpGroup, "h4", "echoink-agent-editor-resource-heading", "MCP");
    this.button(mcpGroup, this.t("刷新", "Refresh"), "tertiary", () => { void this.reloadResources(); }).classList.add("echoink-agent-resource-refresh");
    const servers = this.resources.filter(resource => resource.kind === "mcp-server");
    const services = servers.length ? this.el(mcpGroup, "div", "echoink-agent-editor-services") : null;
    for (const resource of servers) {
      const record = resolveMcpConnectionRecord(resource, this.host.settings.resources);
      const service = this.el(services!, "div", "echoink-agent-editor-service");
      const details = this.el(service, "details", "echoink-agent-editor-mcp"); details.dataset.resourceId = resource.id;
      const head = this.el(details, "div", "echoink-agent-editor-mcp-heading");
      const label = this.el(head, "label", "echoink-agent-editor-choice");
      const check = createOriginCheck(label, { attr: { "aria-label": this.t(`MCP 服务：${resource.name}`, `MCP service: ${resource.name}`) } });
      this.el(label, "span", "", resource.name);
      const summary = this.el(details, "summary", "echoink-agent-editor-mcp-summary", this.t(`${record?.tools.length ?? 0} 个工具`, `${record?.tools.length ?? 0} ${record?.tools.length === 1 ? "tool" : "tools"}`));
      // Keep summary the first child for native details keyboard semantics;
      // the service checkbox has its own non-toggling sibling header.
      details.before(head); details.prepend(summary);
      const ids = (record?.tools ?? []).map(tool => mcpToolCapabilityId(resource.id, tool.name));
      this.mcpChecks.push({ check, ids }); check.disabled = !ids.length;
      const reason = !record ? this.t("尚未连接服务", "Service not connected") : !record.tools.length ? this.t("尚未发现可用工具", "No tools discovered") : !record.trusted ? this.t("服务尚未信任", "Service not trusted") : !resource.enabled ? this.t("服务未启用", "Service disabled") : "";
      if (reason) { head.classList.add("is-unavailable"); check.setAttribute("aria-description", reason); attachNativeTooltip(head, reason); }
      check.onchange = () => { for (const id of ids) this.setCapability(id, check.checked); this.changed(); };
      let rendered = false;
      details.ontoggle = () => {
        if (!details.open || rendered || this.disposed) return;
        rendered = true;
        for (const tool of record?.tools ?? []) this.capability(details, mcpToolCapabilityId(resource.id, tool.name), tool.name, resource,
          !record?.toolPolicies[tool.name]?.enabled ? this.t("工具未启用", "Tool disabled") : !record.toolPolicies[tool.name].trusted ? this.t("工具尚未信任", "Tool not trusted") : "");
        this.refresh();
      };
    }
    if (!servers.length && !this.loadingResources && !this.resourceError) this.el(mcpGroup, "div", "echoink-agent-editor-empty", this.t("暂无已连接的 MCP 服务", "No connected MCP services"));
    this.refresh();
  }
  private async reloadResources(): Promise<void> {
    const generation = this.generation; this.loadingResources = true; this.resourceError = "";
    if (this.resourceArea) this.renderResources();
    try {
      const resources = await this.host.loadResources();
      if (this.disposed || generation !== this.generation) return;
      this.resources = resources;
    } catch (error) {
      if (this.disposed || generation !== this.generation) return;
      this.resourceError = userFacingErrorText(error, this.t("资源读取失败，请重试。", "Could not load resources. Please retry."), this.host.settings.settingsLanguage === "en" ? "en" : "zh");
    } finally {
      if (!this.disposed && generation === this.generation) { this.loadingResources = false; this.submittedWhileLoading = false; this.renderResources(); this.refresh(); }
    }
  }

  private renderPersona(parent: HTMLElement): void {
    if (isExpertAgent(this.draft!.agent)) return;
    const section = this.section(parent, this.t("人格", "Persona"));
    section.classList.add("echoink-agent-editor-major", "echoink-agent-editor-persona-section");
    const frame = this.el(section, "div", "echoink-agent-editor-persona-frame");
    const templates = this.el(frame, "div", "echoink-agent-editor-persona-templates");
    templates.setAttribute("role", "group"); templates.setAttribute("aria-label", this.t("人格模板", "Persona templates"));
    for (const style of AGENT_STYLES) {
      const name = this.t(style.name, STYLE_COPY_EN[style.id].name);
      const button = this.button(templates, name, "secondary", () => {
        const apply = () => {
          this.draft!.agent.styleId = style.id;
          this.draft!.agent.persona = getAgentPersonaTemplate(style.id, this.host.settings.settingsLanguage === "en" ? "en" : "zh");
          this.changed(); if (this.root) { this.render(this.root); this.root.querySelector<HTMLTextAreaElement>("[data-field=persona]")?.focus(); }
        };
        if (hasCustomAgentPersona(this.draft!.agent.persona)) {
          showSettingsInlineConfirmation(section, button, { message: this.t("用模板替换当前人格？", "Replace this persona with the template?"), confirmLabel: this.t("替换", "Replace"), cancelLabel: this.t("保留修改", "Keep changes"), onConfirm: async () => { apply(); } });
        } else apply();
      });
      button.dataset.personaTemplate = style.id;
      button.classList.toggle("is-selected", this.draft!.agent.styleId === style.id);
      button.setAttribute("aria-pressed", String(this.draft!.agent.styleId === style.id));
    }
    const input = this.el(frame, "textarea", "echoink-agent-editor-persona"); frame.prepend(input);
    input.dataset.field = "persona"; input.value = this.draft!.agent.persona ?? "";
    input.placeholder = this.t("写下它是谁、怎么想、怎么说话、什么事不做", "Who it is, how it thinks and speaks, and what it avoids");
    input.setAttribute("aria-label", this.t("人格正文", "Persona text"));
    const counter = this.el(templates, "div", "echoink-agent-editor-persona-count");
    counter.id = `${this.instanceId}-persona-count`; input.setAttribute("aria-describedby", counter.id);
    const update = () => {
      const value = this.editingId ? normalizeAgentPersona(input.value) : input.value;
      if (input.value !== value) input.value = value;
      this.draft!.agent.persona = value; updateCount(); this.changed();
    };
    const updateCount = () => {
      const length = agentPersonaLength(input.value), overLimit = length > AGENT_PERSONA_MAX_LENGTH;
      counter.textContent = `${length} / ${AGENT_PERSONA_MAX_LENGTH}${overLimit ? this.t(" · 请缩短到 4000 字以内", " · Shorten to 4,000 characters or fewer") : ""}`;
      input.setAttribute("aria-invalid", String(overLimit));
    };
    updateCount();
    if (!this.editingId) {
      const paste = this.button(frame, this.t("粘贴导入", "Paste to import"), "secondary", () => {
        void pasteAgentPersona(input, text => { input.value = text; update(); }, () => {
          this.error = this.t("请在下方人格框内粘贴。", "Paste into the persona field.");
          this.refresh();
        });
      });
      paste.dataset.action = "paste-persona";
      frame.prepend(paste);
    }
    input.addEventListener("input", event => { if (!(event as InputEvent).isComposing) update(); });
    input.addEventListener("compositionend", update);
  }

  private renderRoleKnowledge(parent: HTMLElement): void {
    const label = this.t("岗位知识", "Role knowledge");
    const section = this.section(parent, label);
    section.classList.add("echoink-agent-editor-major");
    const input = this.el(section, "textarea", "echoink-agent-editor-persona");
    input.dataset.field = "knowledgeInstructions";
    input.setAttribute("aria-label", label);
    input.placeholder = this.t("输入工作方法、规范或标准", "Enter work methods, guidelines, or standards");
    input.value = this.draft!.agent.knowledgeInstructions ?? "";
    input.oninput = () => {
      this.draft!.agent.knowledgeInstructions = input.value;
      input.setAttribute("aria-invalid", String(this.roleKnowledgeTooLong()));
      this.changed();
    };
  }

  private roleKnowledgeTooLong(): boolean {
    return agentPersonaLength(this.draft?.agent.knowledgeInstructions ?? "") > AGENT_PERSONA_MAX_LENGTH;
  }

  private refresh(): void {
    if (!this.root || !this.draft) return;
    const invalidName = !normalizeAgentDisplayName(this.draft.agent.name);
    if (this.nameError) this.nameError.textContent = invalidName && this.draft.dirty ? this.t("名字需为 1–24 个字符，不能包含换行或制表符。", "Use 1–24 characters without line breaks or tabs.") : "";
    this.nameInput?.setAttribute("aria-invalid", String(invalidName && this.draft.dirty));
    if (this.status) this.status.textContent = this.invalidAgent() ? this.t("这个 Agent 已不存在，请返回。", "This Agent no longer exists. Go back to the task list.") : this.error || (this.submittedWhileLoading && this.loadingResources ? this.t("资源正在读取，请稍后再试。", "Resources are loading. Please try again shortly.") : this.busy === "save" ? this.isOnboardingCreation() ? this.t("正在创建…", "Creating…") : this.t("正在保存…", "Saving…") : this.busy === "avatar" ? this.t("正在处理头像…", "Processing avatar…") : this.busy === "delete" ? this.t("正在停止任务并交通才…", "Stopping tasks and transferring them to the generalist…") : this.hasUnsavedChanges() ? this.t("有未保存的修改", "Unsaved changes") : "");
    const fields = this.root.querySelector("fieldset"); if (fields) fields.disabled = !!this.busy;
    this.root.setAttribute("aria-busy", String(!!this.busy));
    for (const button of Array.from(this.root.querySelectorAll<HTMLButtonElement>(".echoink-agent-editor-back,.echoink-agent-editor-header button,.echoink-agent-editor-footer button"))) button.disabled = !!this.busy;
    const overLimit = this.roleKnowledgeTooLong();
    if (overLimit && this.status) this.status.textContent = this.t("请将岗位知识缩短到 4000 字以内。", "Shorten role knowledge to 4,000 characters or fewer.");
    if (this.saveButton) { this.saveButton.disabled = !!this.busy || overLimit || agentPersonaLength(this.draft.agent.persona ?? "") > AGENT_PERSONA_MAX_LENGTH || invalidName && !this.canUseOnboardingPreset() || this.invalidAgent() || this.loadingResources || !!this.deleteCounts; setAmicroButtonPending(this.saveButton, this.busy === "save"); }
    for (const [id, element] of this.ownership) {
      const selected = this.draft.moduleIds.includes(id);
      const owner = getModuleOwner(this.host.settings.agentRegistry, id);
      element.textContent = !owner || owner.id === this.draft.agent.id ? "" : selected ? this.t(`将从${owner.name}接管`, `Takes over from ${owner.name}`) : owner.name;
      element.classList.toggle("is-takeover", !!owner && owner.id !== this.draft.agent.id && selected);
    }
    for (const [id, check] of this.capabilityChecks) {
      check.checked = this.selected(id); check.disabled = !!this.busy || this.requiredCapability(id);
    }
    for (const { check, ids } of this.mcpChecks) { const count = ids.filter(id => this.selected(id)).length; check.checked = !!ids.length && count === ids.length; check.indeterminate = count > 0 && count < ids.length; }
  }
  private async save(): Promise<void> {
    if (!this.draft || this.busy || this.invalidAgent() || this.roleKnowledgeTooLong()) return;
    if (agentPersonaLength(this.draft.agent.persona ?? "") > AGENT_PERSONA_MAX_LENGTH) {
      this.root?.querySelector<HTMLTextAreaElement>("[data-field=persona]")?.focus();
      return;
    }
    if (this.loadingResources) { this.submittedWhileLoading = true; this.error = ""; this.refresh(); return; }
    if (this.canUseOnboardingPreset()) this.applyPreset("organizer");
    const name = normalizeAgentDisplayName(this.draft.agent.name);
    if (!name) { this.draft.dirty = true; this.refresh(); this.nameInput?.focus(); return; }
    const generation = this.generation, key = this.cacheKey, revision = this.draft.revision;
    const agent = { ...structuredClone(this.draft.agent), name };
    if (!isExpertAgent(agent)) {
      agent.position = agent.position.trim();
      agent.positionDescription = agentPositionDescription(agent).trim();
      if (agent.knowledgeInstructions?.trim()) agent.knowledgeInstructions = agent.knowledgeInstructions.trim();
      else delete agent.knowledgeInstructions;
    }
    this.busy = "save"; this.error = ""; this.refresh();
    try {
      await this.host.saveAgent(agent, [...this.draft.moduleIds], this.draft.baseline ? structuredClone(this.draft.baseline) : undefined);
      if (formDrafts.get(this.host.draftCacheKey)?.get(key)?.revision === revision) formDrafts.get(this.host.draftCacheKey)?.delete(key);
      if (!this.disposed && generation === this.generation) { this.draft = null; this.dispose(); this.host.onClose(agent.id); }
    } catch (error) {
      if (!this.disposed && generation === this.generation) this.error = userFacingErrorText(error, this.isOnboardingCreation() ? this.t("创建失败，请重试。", "Could not create. Please retry.") : this.t("保存失败，请重试。", "Could not save. Please retry."), this.host.settings.settingsLanguage === "en" ? "en" : "zh");
    } finally { if (!this.disposed && generation === this.generation) { this.busy = null; this.refresh(); } }
  }

  private renderDelete(): void {
    const area = this.deleteArea; if (!area) return;
    disposeOriginControls(area); area.replaceChildren();
    if (!this.editingId || isUndeletableAgent(this.editingId)) return;
    if (this.draft && isExpertAgent(this.draft.agent)) {
      const dismiss = this.button(area, this.t("解聘", "Dismiss"), "danger", () => { void this.dismissExpert(); });
      dismiss.dataset.action = "dismiss-expert"; dismiss.disabled = !this.host.dismissExpert || !!this.busy;
      return;
    }
    const trigger = this.button(area, this.deleteLoading ? this.t("正在读取任务数量…", "Loading task counts…") : this.t("删除 Agent", "Delete Agent"), "danger", () => { void this.requestDelete(); });
    applyDeleteButton(trigger);
    trigger.dataset.action = "delete-agent"; trigger.disabled = this.deleteLoading || !!this.busy;
    trigger.setAttribute("aria-expanded", String(!!this.deleteCounts));
    if (this.deleteError) this.el(area, "p", "echoink-agent-editor-error", this.deleteError).setAttribute("role", "alert");
    if (!this.deleteCounts) return;
    const panel = this.el(area, "div", "echoink-agent-editor-confirm"); panel.setAttribute("role", "group"); panel.setAttribute("aria-label", this.t("确认删除 Agent", "Confirm Agent deletion"));
    const { total, running } = this.deleteCounts;
    const message = running === 0
      ? this.t(`它名下有 ${total} 件事会交给通才，负责的模块变为未指定。`, `Its ${total} ${total === 1 ? "task" : "tasks"} will be transferred to the generalist. Its modules will be unassigned.`)
      : this.t(`它名下有 ${total} 件事（${running} 件正在进行）会交给通才，负责的模块变为未指定。正在进行的会先停下，不会自动重新执行。`, `Its ${total} ${total === 1 ? "task" : "tasks"} (${running} running) will be transferred to the generalist. Its modules will be unassigned. Running tasks will be stopped first and will not restart automatically.`);
    this.el(panel, "p", "", message);
    const actions = this.el(panel, "div", "echoink-agent-editor-actions");
    const cancel = this.button(actions, this.t("取消删除", "Cancel deletion"), "secondary", () => { this.deleteCounts = null; this.deleteError = ""; this.renderDelete(); this.refresh(); this.deleteArea?.querySelector<HTMLButtonElement>("button")?.focus(); });
    const confirm = this.button(actions, this.busy === "delete" ? this.t("正在停止任务并交通才…", "Stopping tasks and transferring them to the generalist…") : this.t("删除并交通才", "Delete and transfer to the generalist"), "danger", () => { void this.delete(); });
    applyDeleteButton(confirm);
    confirm.dataset.action = "confirm-delete"; confirm.disabled = cancel.disabled = !!this.busy;
    panel.onkeydown = event => {
      if (event.key !== "Escape" || this.busy) return;
      event.preventDefault(); event.stopPropagation(); cancel.click();
    };
    if (!this.busy) cancel.focus({ preventScroll: true });
  }
  private async requestDelete(): Promise<void> {
    if (!this.editingId || isUndeletableAgent(this.editingId) || this.busy || this.deleteLoading) return;
    const generation = this.generation; this.deleteLoading = true; this.deleteError = ""; this.renderDelete();
    try {
      const counts = await this.host.getDeleteCounts(this.editingId);
      if (this.disposed || generation !== this.generation) return;
      if (!Number.isSafeInteger(counts.total) || counts.total < 0 || !Number.isSafeInteger(counts.running) || counts.running < 0 || counts.running > counts.total) throw new Error(this.t("任务数量读取失败，请重试。", "Could not load task counts. Please retry."));
      this.deleteCounts = counts;
    } catch (error) { if (!this.disposed && generation === this.generation) this.deleteError = userFacingErrorText(error, this.t("任务数量读取失败，请重试。", "Could not load task counts. Please retry."), this.host.settings.settingsLanguage === "en" ? "en" : "zh"); }
    finally { if (!this.disposed && generation === this.generation) { this.deleteLoading = false; this.renderDelete(); this.refresh(); } }
  }
  private async dismissExpert(): Promise<void> {
    if (!this.editingId || !this.draft || !isExpertAgent(this.draft.agent) || !this.host.dismissExpert || this.busy) return;
    const generation = this.generation; this.busy = "delete"; this.error = ""; this.refresh();
    try {
      await this.host.dismissExpert(this.editingId);
      formDrafts.get(this.host.draftCacheKey)?.delete(this.cacheKey);
      if (!this.disposed && generation === this.generation) { this.draft = null; this.dispose(); this.host.onClose(GENERAL_ASSISTANT_ID); }
    } catch (error) {
      if (!this.disposed && generation === this.generation) this.error = userFacingErrorText(error, this.t("解聘失败，请重试。", "Could not dismiss. Please retry."), this.host.settings.settingsLanguage === "en" ? "en" : "zh");
    } finally { if (!this.disposed && generation === this.generation) { this.busy = null; this.refresh(); } }
  }
  private async delete(): Promise<void> {
    if (!this.editingId || isUndeletableAgent(this.editingId) || !this.deleteCounts || this.busy) return;
    const generation = this.generation; this.busy = "delete"; this.deleteError = ""; this.renderDelete(); this.refresh();
    try {
      await this.host.deleteAgent(this.editingId);
      formDrafts.get(this.host.draftCacheKey)?.delete(this.cacheKey);
      if (!this.disposed && generation === this.generation) { this.draft = null; this.dispose(); this.host.onClose(GENERAL_ASSISTANT_ID); }
    } catch (error) {
      if (!this.disposed && generation === this.generation) { this.deleteError = userFacingErrorText(error, this.t("删除失败，请重试。", "Could not delete this Agent. Please retry."), this.host.settings.settingsLanguage === "en" ? "en" : "zh"); this.deleteCounts = null; }
    } finally { if (!this.disposed && generation === this.generation) { this.busy = null; this.renderDelete(); this.refresh(); } }
  }
}
