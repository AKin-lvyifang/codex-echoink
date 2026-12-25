import { setIcon } from "obsidian";
import type CodexForObsidianPlugin from "../../main";
import type { StaffResource } from "../../company/staff-proposals";
import type { StoredSession } from "../../settings/settings";
import { applyAmicroButton, setAmicroButtonPending } from "../../settings/amicro-buttons";
import { createOriginButton, createOriginCheck, disposeOriginControls } from "../../settings/origin-controls";
import { resolveAgentAvatarPresetAsset, resolveAgentAvatarUrl } from "../agent-avatar-presets";
import type { MessageListRenderedRow } from "./message-list";
import type { ConversationProposals, ProposalAction, SettingsProposalView, StaffProposalView } from "./conversation-proposals";

type View = StaffProposalView | SettingsProposalView;
type Copy = (zh: string, en: string) => string;

function button(parent: HTMLElement, label: string, primary: boolean, action?: ProposalAction, pending = false) {
  const el = createOriginButton(parent, { cls: "echoink-company-button", attr: { type: "button" } });
  applyAmicroButton(el, { variant: primary ? "primary" : "secondary" });
  if (pending || action?.destination) setIcon(el.createSpan({ attr: { "aria-hidden": "true" } }), pending ? "loader-circle" : "settings");
  el.createSpan({ text: label });
  if (pending) setAmicroButtonPending(el, true);
  el.disabled = !action;
  if (action) el.onclick = () => {
    if (el.disabled || !el.isConnected) return;
    if (!action.destination) {
      for (const other of Array.from(parent.querySelectorAll("button"))) other.disabled = true;
      setAmicroButtonPending(el, true);
    }
    void action.run();
  };
}

function outcome(parent: HTMLElement, view: View, t: Copy) {
  const isSettings = view.kind === "settings";
  const intro = isSettings && ["review", "changed"].includes(view.card.outcome);
  const failed = view.card.state === "fail" || !isSettings && view.card.state === "pending" && !!view.body;
  const partial = isSettings && view.card.outcome === "partial";
  const declined = view.card.state === "no" || (isSettings ? view.card.outcome === "unchanged" : view.card.stage === "deferred");
  if (!intro && (view.body || view.heading)) {
    const status = parent.createDiv({ cls: "echoink-proposal-result " + (failed ? "is-error" : partial ? "is-warning" : declined ? "is-declined" : "is-success"),
      attr: { role: failed ? "alert" : "status" } });
    setIcon(status.createSpan({ attr: { "aria-hidden": "true" } }), failed || partial ? "circle-alert" : declined ? "circle-minus" : "circle-check");
    const text = status.createDiv();
    if (view.heading) text.createEl("strong", { text: view.heading });
    if (view.body) text.createDiv({ text: view.body });
  }
  if (isSettings) {
    const shown = new Set<string>();
    for (const row of view.card.rows) {
      if (!row.issue) continue;
      const issue = parent.createDiv({ cls: "echoink-proposal-issue" });
      issue.createDiv({ text: row.name + t("　", " · ") + row.issue });
      if (view.card.outcome === "unverified") continue;
      const go = view.actions.find(a => a.destination && a.destination === row.destination);
      if (go?.destination && !shown.has(go.destination)) {
        shown.add(go.destination);
        button(issue, go.label, false, go);
      }
    }
    if (view.card.outcome === "unverified") for (const go of view.actions) {
      const group = parent.createDiv({ cls: "echoink-proposal-issue" });
      if (go.settingNames) group.createDiv({ text: go.settingNames.join(t("、", ", ")) });
      button(group, go.label, false, go);
    }
  }
  if (view.progress) {
    const actions = parent.createDiv({ cls: "echoink-company-actions" });
    button(actions, isSettings ? t("取消", "Cancel") : view.card.saved ? t("暂不派发", "Skip assignment") : t("不同意", "Decline"), false);
    button(actions, view.progress, true, undefined, true);
  } else if (view.actions.length && !view.actions[0].destination) {
    const actions = parent.createDiv({ cls: "echoink-company-actions" });
    for (const action of view.actions) button(actions, action.label, action === view.actions.at(-1), action);
  }
}

function settingsCard(root: HTMLElement, view: SettingsProposalView, t: Copy, hasReply: boolean) {
  const { card } = view;
  const manual = !card.rows.length;
  if (manual || card.outcome === "review" || card.outcome === "changed") {
    if (!manual || !hasReply || !view.actions.length) root.createDiv({ cls: "echoink-proposal-intro", text: view.body });
  }
  if (manual) {
    for (const go of view.actions) button(root, go.label, false, go);
    return;
  }
  const panel = root.createEl("section", { cls: "echoink-company-proposal is-settings", attr: { "aria-label": view.title } });
  panel.createEl("h2", { text: view.title });
  const table = panel.createEl("table", { cls: "echoink-proposal-diff" });
  const header = table.createEl("thead").createEl("tr");
  for (const title of [t("设置项", "Setting"), t("改前", "Before"), "", card.outcome === "cancelled" ? t("原提议", "Proposed") : t("改后", "After")]) {
    header.createEl("th", { text: title, attr: { scope: "col" } });
  }
  const body = table.createEl("tbody");
  for (const row of card.rows) {
    const tr = body.createEl("tr");
    tr.createEl("th", { text: row.name, attr: { scope: "row" } });
    tr.createEl("td", { text: row.beforeText });
    setIcon(tr.createEl("td", { attr: { "aria-hidden": "true" } }), "arrow-right");
    const value = tr.createEl("td").createSpan({ text: row.afterText });
    if (card.saved && !row.issue && row.key === "colorTheme") value.addClass("is-applied");
  }
  outcome(panel, view, t);
}

let disclosureSequence = 0;
function disclosure(parent: HTMLElement, content: HTMLElement, label: string, open: Set<string>, key: string) {
  const details = parent.createEl("details", { cls: "echoink-proposal-disclosure" });
  content.id = "echoink-proposal-details-" + ++disclosureSequence;
  const summary = details.createEl("summary", { text: label, attr: { "aria-controls": content.id } });
  setIcon(summary.createSpan(), "chevron-right");
  details.open = open.has(key);
  content.hidden = !details.open;
  details.ontoggle = () => {
    if (!details.isConnected) return;
    content.hidden = !details.open;
    if (details.open) open.add(key);
    else open.delete(key);
  };
}

function choice(parent: HTMLElement, name: string, resources: StaffResource[], view: StaffProposalView) {
  const label = parent.createEl("label", { cls: "echoink-proposal-choice" });
  const check = createOriginCheck(label, { attr: { "aria-label": name } });
  const count = resources.filter(r => view.selectedIds.includes(r.id)).length;
  check.checked = count > 0;
  check.indeterminate = count > 0 && count < resources.length;
  check.disabled = !view.select;
  check.onchange = () => {
    const checked = check.checked;
    for (const item of resources) view.select?.(item.id, checked);
  };
  label.createSpan({ text: name });
}

function staffCard(root: HTMLElement, view: StaffProposalView, plugin: CodexForObsidianPlugin, open: Set<string>, t: Copy, hasReply: boolean) {
  const { card } = view;
  const hire = card.kind === "hire";
  const agents = plugin.settings.agentRegistry.agents;
  if (!hasReply && card.reason) {
    const closest = agents.find(a => a.id === card.closestAgentId)?.name;
    root.createDiv({ cls: "echoink-proposal-intro", text: closest && !card.reason.includes(closest) ? closest + " · " + card.reason : card.reason });
  }
  const panel = root.createEl("section", { cls: "echoink-company-proposal", attr: { "aria-label": hire ? t("招聘", "Hire") : t("补充能力", "Update capabilities") } });
  const head = panel.createDiv({ cls: "echoink-proposal-name" });
  const employee = agents.find(a => a.id === card.agentId);
  const face = (employee && resolveAgentAvatarUrl(employee.avatar)) ?? resolveAgentAvatarPresetAsset(card.after.presetId ?? "finn");
  if (face) head.createEl("img", { attr: { src: face, alt: "", draggable: "false" } });
  const title = head.createDiv();
  title.createEl("h2", { text: view.title });
  if (hire) title.createSpan({ cls: "echoink-company-caption", text: card.after.position });
  const skills = card.resources.filter(r => r.kind === "skill");
  const description = hire ? card.after.persona : skills.map(s => s.description || s.name).join("\n");
  if (description) {
    const info = panel.createDiv({ cls: "echoink-proposal-detail", text: description });
    disclosure(head, info, hire ? t("人格说明", "Persona") : t("技能说明", "Skill details"), open, "description");
  }
  const facts = panel.createEl("dl", { cls: "echoink-company-facts" });
  const fact = (label: string, text = "") => {
    facts.createEl("dt", { text: label });
    return facts.createEl("dd", { text });
  };
  if (hire) fact(t("职责", "Duties"), card.after.positionDescription);
  if (skills.length) {
    if (hire) {
      const options = fact(t("技能", "Skills"));
      options.addClass("echoink-proposal-options");
      for (const skill of skills) choice(options, skill.name, [skill], view);
    } else fact(t("新增技能", "New skills"), skills.map(s => s.name).join(t("、", ", "))).addClass("is-added");
  }
  const servers = new Map<string, StaffResource[]>();
  for (const resource of card.resources) if (resource.kind === "mcp") {
    const name = resource.server ?? resource.name;
    const items = servers.get(name) ?? [];
    items.push(resource);
    servers.set(name, items);
  }
  if (servers.size) {
    const field = fact("MCP");
    for (const [server, tools] of servers) {
      const group = field.createDiv({ cls: "echoink-proposal-options is-tools" });
      if (hire) choice(group, server, tools, view);
      else group.createSpan({ text: server });
      const list = field.createDiv({ cls: "echoink-proposal-tools" });
      disclosure(group, list, t(tools.length + " 个工具", tools.length + (tools.length === 1 ? " tool" : " tools")), open, "mcp:" + server);
      for (const tool of tools) {
        if (hire) choice(list, tool.name, [tool], view);
        else list.createDiv({ text: tool.name });
      }
    }
  }
  if (card.after.knowledgeInstructions && card.after.knowledgeInstructions !== card.before?.knowledgeInstructions) {
    fact(t("岗位知识", "Role knowledge"), card.after.knowledgeInstructions);
  }
  if (!hire && card.after.positionDescription !== card.before?.positionDescription) {
    fact(t("目前", "Current"), card.before?.positionDescription || "—");
    fact(t("补充后", "Updated"), card.after.positionDescription);
  }
  if (!["sent", "rejected", "deferred"].includes(card.stage)) {
    const task = panel.createDiv({ cls: "echoink-proposal-task" });
    task.createSpan({ cls: "echoink-company-caption", text: hire ? t("首项任务", "First task") : t("接手任务", "Next task") });
    task.createSpan({ text: card.task.title });
  }
  outcome(panel, view, t);
}

/** A proposal is part of its measured turn, outside the collapsible work record. */
export class ProposalCards {
  private readonly expanded = new Map<string, Set<string>>();
  private readonly signatures = new WeakMap<HTMLElement, string>();
  private rows: readonly MessageListRenderedRow[] = [];
  private frame?: number;
  constructor(readonly session: StoredSession, private readonly plugin: CodexForObsidianPlugin,
    private readonly source: ConversationProposals, private readonly owner: Window) {}

  dispose(): void {
    this.source.dispose();
    if (this.frame !== undefined) this.owner.cancelAnimationFrame(this.frame);
    this.rows = [];
  }

  refresh(): void {
    if (this.frame !== undefined) return;
    this.frame = this.owner.requestAnimationFrame(() => {
      this.frame = undefined;
      this.render(this.rows);
    });
  }

  render(rows: readonly MessageListRenderedRow[]): void {
    this.rows = rows.filter(row => row.hasProposals);
    if (!this.rows.length) return;
    const views = this.source.snapshot();
    const en = this.plugin.settings.settingsLanguage === "en";
    const t: Copy = (zh, english) => en ? english : zh;
    for (const { element, messageIds } of this.rows) {
      if (!element.isConnected) continue;
      const matches = views.filter(v => messageIds.includes(v.messageId));
      const existing = Array.from(element.querySelectorAll<HTMLElement>(".echoink-proposal-host"));
      for (const node of Array.from(element.querySelectorAll<HTMLElement>(".codex-action-item[data-message-id]"))) {
        node.toggleClass("echoink-proposal-source", matches.some(v => v.messageId === node.dataset.messageId));
      }
      const answer = element.querySelector<HTMLElement>(".codex-assistant-turn-final");
      const hasReply = !!answer?.querySelector(".codex-assistant-turn-answer")?.textContent?.trim();
      const footer = answer?.querySelector<HTMLElement>(":scope > .codex-agent-footer");
      for (const view of matches) {
        const old = existing.find(n => n.dataset.proposalKey === view.key);
        const sig = JSON.stringify([en, hasReply, view, view.kind === "settings" ? 0 : !!view.select]);
        if (old && this.signatures.get(old) === sig) continue;
        const host = (answer ?? element).createDiv({ cls: "echoink-company-message echoink-proposal-host" });
        host.lang = en ? "en" : "zh-CN";
        host.dataset.proposalKey = view.key;
        host.dataset.stage = view.kind === "settings" ? view.card.outcome : view.card.stage;
        if (old) { disposeOriginControls(old); old.replaceWith(host); }
        else if (footer) footer.before(host);
        this.signatures.set(host, sig);
        if (view.kind === "settings") settingsCard(host, view, t, hasReply);
        else {
          const open = this.expanded.get(view.key) ?? new Set<string>();
          this.expanded.set(view.key, open);
          staffCard(host, view, this.plugin, open, t, hasReply);
        }
      }
      for (const stale of existing) if (!matches.some(v => v.key === stale.dataset.proposalKey)) {
        disposeOriginControls(stale);
        stale.remove();
      }
    }
  }
}
