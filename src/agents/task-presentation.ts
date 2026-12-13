import type { PiConversationCatalogEntry } from "../harness/pi-native/contracts";
import type { EchoInkTurnInteraction } from "../types/conversation-turn";
import type { SettingsLanguage } from "../settings/settings";
import type { StoredSession } from "../settings/settings";
import { GENERAL_ASSISTANT_ID } from "./types";
import type { ConversationTaskStatus } from "./task-metadata";
import { maintenanceTaskStatus, type MaintenanceActivity } from "../knowledge-base/maintenance-activity";

export type TaskEntry = Readonly<PiConversationCatalogEntry>;
export function isUserTask(entry: TaskEntry): boolean {
  return entry.status !== "deleted" && !entry.conversationId.startsWith("knowledge-linking-");
}
export function taskState(entry: TaskEntry): ConversationTaskStatus {
  return entry.pendingResponse ? "waiting" : entry.taskStatus ?? "interrupted";
}
export function taskStateLabel(entry: TaskEntry, language: SettingsLanguage = "zh-CN"): string {
  return (language === "en" ? { waiting: "Waiting for you", running: "In progress", interrupted: "Not finished", completed: "Completed" }
    : { waiting: "等你回应", running: "进行中", interrupted: "没做完", completed: "已完成" })[taskState(entry)];
}
/** Same-task business facts override catalog display without creating another state store. */
export function maintenanceActivityForTask(entry: TaskEntry, activities: readonly Readonly<MaintenanceActivity>[]): Readonly<MaintenanceActivity> | undefined {
  const ordered = activities.filter(activity => activity.originConversationId === entry.conversationId)
    .sort((a, b) => b.updatedAt - a.updatedAt || b.batch.index - a.batch.index);
  const latest = ordered[0];
  if (latest && latest.batch.total > 1) {
    const batches = new Map<number, Readonly<MaintenanceActivity>>();
    for (const item of ordered) {
      if (item.batch.total !== latest.batch.total) break;
      if (!batches.has(item.batch.index)) batches.set(item.batch.index, item);
    }
    const current = [...batches.values()].reduce((a, b) => a.batch.index > b.batch.index ? a : b);
    const allCompleted = batches.size === current.batch.total && [...batches.values()].every(batch => batch.status === "completed");
    if (allCompleted && (current.completedAt === undefined || (entry.taskStartedAt ?? 0) > current.completedAt)) return undefined;
    const sourcePaths = [...new Set([...batches.values()].flatMap(batch => batch.sourcePaths))];
    const status = current.status === "completed" && !allCompleted
      ? taskState(entry) === "running" ? "running" : "interrupted"
      : current.status;
    return { ...current, status, sourcePaths, sourceCount: sourcePaths.length || null,
      completedAt: allCompleted ? current.completedAt : undefined,
      ...(allCompleted ? {
        skippedSourceCount: [...batches.values()].reduce((total, batch) => total + (batch.skippedSourceCount ?? 0), 0),
        pageCounts: [...batches.values()].reduce((counts, batch) => ({
          written: counts.written + (batch.pageCounts?.written ?? 0),
          created: counts.created + (batch.pageCounts?.created ?? 0),
          updated: counts.updated + (batch.pageCounts?.updated ?? 0)
        }), { written: 0, created: 0, updated: 0 })
      } : {}) };
  }
  return latest?.status === "completed" && (latest.completedAt === undefined || (entry.taskStartedAt ?? 0) > latest.completedAt) ? undefined : latest;
}
export function taskEntryWithMaintenance(entry: TaskEntry, activities: readonly Readonly<MaintenanceActivity>[]): TaskEntry {
  const activity = maintenanceActivityForTask(entry, activities);
  if (!activity) return entry;
  const taskStatus = maintenanceTaskStatus(activity);
  return { ...entry, taskStatus, ...(taskStatus !== "waiting" ? { pendingResponse: undefined } : {}),
    ...(taskStatus === "completed" ? { taskCompletedAt: activity.completedAt } : { taskCompletedAt: undefined }) };
}
export function taskActivityAt(entry: TaskEntry): number {
  return Math.max(entry.updatedAt, entry.taskStartedAt ?? 0, entry.taskCompletedAt ?? 0, entry.taskInterruptedAt ?? 0);
}
export function localDateLabel(at: number, now = Date.now(), language: SettingsLanguage = "zh-CN"): string {
  const date = new Date(at), current = new Date(now);
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  if (key(date) === key(current)) return language === "en" ? "Today" : "今天";
  current.setDate(current.getDate() - 1);
  if (key(date) === key(current)) return language === "en" ? "Yesterday" : "昨天";
  if (language === "en") return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", ...(date.getFullYear() !== new Date(now).getFullYear() ? { year: "numeric" as const } : {}) }).format(date);
  return `${date.getFullYear() === new Date(now).getFullYear() ? "" : `${date.getFullYear()}年`}${date.getMonth() + 1}月${date.getDate()}日`;
}
export function localTaskTime(at: number): string {
  return new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });
}
/** Text-only projection for one-line list cards; the full message remains untouched. */
export function plainTaskSummary(text: string): string {
  return text.replace(/^\s*(`{3,}|~{3,})[^\n]*$/gmu, "")
    .replace(/!?\[([^\]]*)\]\([^\n)]*\)/gu, "$1")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/gu, "$2").replace(/\[\[([^\]]+)\]\]/gu, "$1")
    .replace(/^\s{0,3}(?:#{1,6}\s+|>\s*|[-+*]\s+(?:\[[ xX]\]\s*)?|\d+[.)]\s+)/gmu, "")
    .replace(/<\/?[a-zA-Z][^>]*>/gu, "")
    .replace(/(\*\*|__|~~)(.+?)\1/gu, "$2").replace(/\*([^*\n]+)\*/gu, "$1")
    .replace(/(^|[^\w])_([^_\n]+)_(?!\w)/gu, "$1$2")
    .replace(/`/gu, "").replace(/\s+/gu, " ").trim();
}
/** Compact text for card hints only; visible summaries and stored answers stay intact. */
export function taskCardHintSummary(text: string): string {
  const characters: string[] = [];
  for (const character of plainTaskSummary(text)) {
    if (characters.length === 100) return `${characters.slice(0, 99).join("")}…`;
    characters.push(character);
  }
  return characters.join("");
}
export function taskSummary(entry: TaskEntry, session?: Pick<StoredSession, "messages">, language: SettingsLanguage = "zh-CN", pending?: Readonly<EchoInkTurnInteraction>): string {
  return plainTaskSummary(taskSummaryContent(entry, session, language, pending));
}
/** Only states with a missing durable summary can benefit from reading history. */
export function taskSummaryNeedsProjection(entry: TaskEntry): boolean {
  switch (taskState(entry)) {
    case "waiting": return true;
    case "interrupted": return !entry.taskStage;
    case "completed": return !entry.resultSummary;
    case "running": return false;
  }
}
function taskSummaryContent(entry: TaskEntry, session?: Pick<StoredSession, "messages">, language: SettingsLanguage = "zh-CN", pending?: Readonly<EchoInkTurnInteraction>): string {
  const state = taskState(entry), messages = session?.messages ?? [];
  if (state === "waiting") {
    if (pending?.conversationId === entry.conversationId && pending.turnId === entry.pendingResponse?.runId) {
      if (pending.kind === "question") return pending.questions[pending.activeQuestionIndex ?? 0]?.prompt ?? taskStateLabel(entry, language);
      return pending.preview ?? pending.target ?? taskStateLabel(entry, language);
    }
    const waiting = [...messages].reverse().find(message => message.runId === entry.pendingResponse?.runId && message.approval?.status === "pending");
    return waiting?.approval?.preview ?? waiting?.approval?.target ?? taskStateLabel(entry, language);
  }
  if (state === "running") {
    const nodes = [...messages].reverse().flatMap(message => [...(message.assistantTurn?.processNodes ?? [])].reverse());
    const node = nodes.find(node => node.status === "running");
    return node?.summary ?? node?.title ?? entry.taskStage ?? taskStateLabel(entry, language);
  }
  if (state === "interrupted") {
    const latest = [...messages].reverse().find(message => message.assistantTurn?.processNodes?.length)?.assistantTurn?.processNodes?.at(-1);
    return (entry.taskStage || latest?.title)?.replace(/\s+/gu, " ").trim() || taskStateLabel(entry, language);
  }
  if (entry.resultSummary) return entry.resultSummary;
  const answer = [...messages].reverse().find(message => message.text.trim() && message.role === "assistant");
  return answer?.text || taskStateLabel(entry, language);
}

export function groupAgentTasks(entries: readonly TaskEntry[], agentId: string, now = Date.now(), language: SettingsLanguage = "zh-CN"): { label: string; tasks: TaskEntry[] }[] {
  const tasks = entries.filter(entry => isUserTask(entry) && (entry.agentId ?? GENERAL_ASSISTANT_ID) === agentId);
  const groups: { label: string; tasks: TaskEntry[] }[] = [];
  const active = tasks.filter(entry => taskState(entry) !== "completed").sort((a, b) => taskActivityAt(b) - taskActivityAt(a));
  if (active.length) groups.push({ label: language === "en" ? "In progress" : "进行中", tasks: active });
  const days = new Map<number, { label: string; tasks: TaskEntry[] }>();
  for (const entry of tasks.filter(entry => taskState(entry) === "completed").sort((a, b) => (b.taskCompletedAt ?? b.updatedAt) - (a.taskCompletedAt ?? a.updatedAt))) {
    const at = entry.taskCompletedAt ?? entry.updatedAt, date = new Date(at);
    const day = date.setHours(0, 0, 0, 0);
    let group = days.get(day);
    if (!group) {
      group = { label: localDateLabel(at, now, language), tasks: [] };
      days.set(day, group); groups.push(group);
    }
    group.tasks.push(entry);
  }
  return groups;
}
export function agentTaskCounts(entries: readonly TaskEntry[], agentId: string) {
  const tasks = entries.filter(entry => isUserTask(entry) && (entry.agentId ?? GENERAL_ASSISTANT_ID) === agentId);
  return { total: tasks.length, waiting: tasks.filter(e => taskState(e) === "waiting").length,
    interrupted: tasks.filter(e => taskState(e) === "interrupted").length, running: tasks.filter(e => taskState(e) === "running").length,
    unread: tasks.filter(e => e.unreadAnswerAt !== undefined).length };
}
