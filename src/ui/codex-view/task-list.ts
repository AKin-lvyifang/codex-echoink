import { setIcon, setTooltip } from "obsidian";
import type { AgentDefinition } from "../../agents/types";
import { agentDisplayTitle, agentPositionDescription } from "../../agents/identity";
import { agentTaskCounts, groupAgentTasks, localTaskTime, taskCardHintSummary, taskState, taskStateLabel, taskSummary, type TaskEntry } from "../../agents/task-presentation";
import type { SettingsLanguage, StoredSession } from "../../settings/settings";
import { createOriginButton, createStaticOriginButton, disposeOriginControls } from "../../settings/origin-controls";
import { renderTaskAvatar, taskIconButton } from "./agent-roster";
import { TaskListWindow } from "./task-list-window";

type TaskSection = "project" | "chat";
type TaskListRow = { kind: "task"; id: string; entry: TaskEntry; section?: TaskSection; position: number }
  | { kind: "group"; label: string }
  | { kind: "section"; section: TaskSection; count: number };
const WINDOW_THRESHOLD = 60;
const taskListWindows = new WeakMap<HTMLElement, TaskListWindow<TaskListRow>>();

export function disposeAgentTaskListWindow(root: HTMLElement): void {
  taskListWindows.get(root)?.dispose();
  taskListWindows.delete(root);
}

export function restoreAgentTaskListPosition(root: HTMLElement, scrollTop: number, focused?: string): void {
  const window = taskListWindows.get(root);
  if (window) { window.restore(scrollTop, focused); return; }
  const list = root.querySelector<HTMLElement>(".echoink-task-list-items");
  if (!list) return;
  list.scrollTop = scrollTop;
  if (focused) Array.from(list.querySelectorAll<HTMLButtonElement>("[data-task-id]"))
    .find(button => button.dataset.taskId === focused)?.focus({ preventScroll: true });
}

/** Obsidian's delegated tooltip reads aria-label. Update it without another binding. */
export function updateTaskCardSummary(button: HTMLElement, summary: string): void {
  const title = button.querySelector(".echoink-task-card-title")?.textContent;
  const body = button.querySelector(".echoink-task-card-summary");
  if (title === null || title === undefined || !body || body.textContent === summary) return;
  body.textContent = summary;
  button.setAttribute("aria-label", `${title}\n${taskCardHintSummary(summary)}`);
}

export function renderAgentTaskList(root: HTMLElement, agent: AgentDefinition, entries: readonly TaskEntry[], sessions: readonly StoredSession[],
  actions: { onTask(id: string): void; onEdit(): void; onTaskMenu?(event: MouseEvent, taskId: string): void; onSessionMenu?(event: MouseEvent, session: StoredSession): void; summary?(entry: TaskEntry): string | undefined; status?(entry: TaskEntry): string | undefined;
    /** General assistant only: split cards into 项目 (bound to a project) and 日常. */
    section?: (entry: TaskEntry) => TaskSection; onRowsChanged?(list: HTMLElement): void }, now = Date.now(), language: SettingsLanguage = "zh-CN"): void {
  const prior = root.querySelector<HTMLElement>(".echoink-task-list-items");
  const scrollTop = prior?.scrollTop ?? 0;
  const focused = root.contains(root.ownerDocument.activeElement) ? (root.ownerDocument.activeElement as HTMLElement)?.dataset.taskId : undefined;
  disposeAgentTaskListWindow(root); disposeOriginControls(root); root.empty();
  const header = root.createDiv({ cls: "echoink-agent-list-header" });
  renderTaskAvatar(header, agent);
  const copy = header.createDiv({ cls: "echoink-agent-list-identity" });
  copy.createDiv({ cls: "echoink-agent-name", text: agentDisplayTitle(agent, language) });
  const description = agentPositionDescription(agent);
  if (description) copy.createDiv({ cls: "echoink-agent-position", text: description });
  header.createSpan({ cls: "echoink-agent-task-count", text: language === "en" ? `${agentTaskCounts(entries, agent.id).total} tasks` : `${agentTaskCounts(entries, agent.id).total} 件事` });
  taskIconButton(header, language === "en" ? "Edit Agent" : "编辑 Agent", "ellipsis", () => actions.onEdit());
  const list = root.createDiv({ cls: "echoink-task-list-items" });
  const groups = groupAgentTasks(entries, agent.id, now, language);
  if (!groups.length) list.createDiv({ cls: "echoink-task-empty", text: language === "en" ? `No tasks assigned to ${agent.name} yet.` : `还没有交给 ${agent.name} 的事。` });
  const rows: TaskListRow[] = [];
  let total = 0;
  const addCard = (entry: TaskEntry, section?: TaskSection) => {
    rows.push({ kind: "task", id: entry.conversationId, entry, section, position: ++total });
  };
  const addGroup = (label: string, tasks: readonly TaskEntry[], section?: TaskSection) => {
    rows.push({ kind: "group", label });
    for (const task of tasks) addCard(task, section);
  };
  const sectionOf = actions.section;
  if (!sectionOf) {
    for (const group of groups) addGroup(group.label, group.tasks);
  } else {
    // Projects first; daily tasks retain the original date groups.
    const projects: TaskEntry[] = [];
    const daily = groups.map(group => ({ label: group.label, tasks: group.tasks.filter(entry => {
      const section = sectionOf(entry);
      if (section === "project") projects.push(entry);
      return section === "chat";
    }) })).filter(group => group.tasks.length);
    if (projects.length) {
      rows.push({ kind: "section", section: "project", count: projects.length });
      for (const project of projects) addCard(project, "project");
    }
    if (daily.length) {
      rows.push({ kind: "section", section: "chat", count: daily.reduce((n, group) => n + group.tasks.length, 0) });
      for (const group of daily) addGroup(group.label, group.tasks, "chat");
    }
  }

  const windowed = total >= WINDOW_THRESHOLD;
  const sessionsById = new Map(sessions.map(session => [session.id, session]));
  const renderRow = (parent: HTMLElement, row: TaskListRow, sample: boolean): HTMLElement => {
    if (row.kind === "group") return parent.createEl("h3", { cls: "echoink-task-group-label", text: row.label });
    if (row.kind === "section") {
      const head = parent.createEl("h3", { cls: "echoink-task-section-label" });
      setIcon(head.createSpan({ attr: { "aria-hidden": "true" } }), row.section === "project" ? "briefcase" : "message-circle");
      head.createSpan({ text: row.section === "project" ? (language === "en" ? "Projects" : "项目") : (language === "en" ? "Daily" : "日常") });
      head.createSpan({ cls: "echoink-task-section-count", text: String(row.count) });
      return head;
    }
    const { entry, section, position } = row;
    const session = sessionsById.get(entry.conversationId);
    const summary = sample ? taskStateLabel(entry, language) : actions.summary?.(entry) ?? taskSummary(entry, session, language);
    const status = (sample ? undefined : actions.status?.(entry)) ?? (taskState(entry) === "completed" ? localTaskTime(entry.taskCompletedAt ?? entry.updatedAt) : taskStateLabel(entry, language));
    const createButton = windowed ? createStaticOriginButton : createOriginButton;
    const button = createButton(parent, { cls: "echoink-task-card", attr: sample ? { type: "button", tabindex: -1 } : {
        type: "button", "data-task-id": entry.conversationId,
        "aria-description": `${status}${entry.unreadAnswerAt !== undefined ? language === "en" ? ", new result" : "，有新结果" : ""}${windowed ? `${language === "en" ? ", " : "，"}${position} / ${total}` : ""}`,
        ...(windowed ? { "aria-posinset": position, "aria-setsize": total } : {})
    } });
    const line = button.createSpan({ cls: "echoink-task-card-line" });
    if (section) setIcon(line.createSpan({ cls: "echoink-task-card-kind", attr: { "aria-hidden": "true" } }), section === "project" ? "briefcase" : "message-circle");
    line.createSpan({ cls: "echoink-task-card-title", text: entry.title });
    if (entry.unreadAnswerAt !== undefined) line.createSpan({ cls: "echoink-task-unread", attr: { "aria-hidden": "true" } });
    line.createSpan({ cls: `echoink-task-card-status is-${taskState(entry)}`, text: status });
    button.createSpan({ cls: "echoink-task-card-summary", text: summary });
    if (!sample) {
      setTooltip(button, `${entry.title}\n${taskCardHintSummary(summary)}`, { classes: ["echoink-task-card-tooltip"] });
      button.onclick = () => actions.onTask(entry.conversationId);
      if (actions.onTaskMenu) button.oncontextmenu = event => actions.onTaskMenu?.(event, entry.conversationId);
      else if (session && actions.onSessionMenu) button.oncontextmenu = event => actions.onSessionMenu?.(event, session);
    }
    return button;
  };
  if (windowed) {
    taskListWindows.set(root, new TaskListWindow(list, rows, renderRow, () => actions.onRowsChanged?.(list), scrollTop, focused));
    return;
  }
  for (const row of rows) renderRow(list, row, false);
  restoreAgentTaskListPosition(root, scrollTop, focused);
  actions.onRowsChanged?.(list);
}
