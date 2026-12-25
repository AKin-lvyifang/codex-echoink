import type { DesktopLifePort } from "../../home/life/controls";
import { actionFailureText } from "../../core/error-copy";
import { Menu, Notice } from "obsidian";
import type { SettingsLanguage } from "../../settings/settings";
import type { AgentDefinition } from "../../agents/types";
import { localDateLabel, localTaskTime, maintenanceActivityForTask, taskEntryWithMaintenance, taskState, taskStateLabel, type TaskEntry } from "../../agents/task-presentation";
import { maintenanceTaskTitle, type MaintenanceActivity } from "../../knowledge-base/maintenance-activity";
import { disposeOriginControls } from "../../settings/origin-controls";
import { applyAmicroButton, setAmicroButtonPending } from "../../settings/amicro-buttons";
import { renderTaskAvatar, taskIconButton } from "./agent-roster";

export function renderTaskDetailHeader(root: HTMLElement, agent: AgentDefinition, original: TaskEntry, onBack: () => void, language: SettingsLanguage = "zh-CN", maintenance: readonly Readonly<MaintenanceActivity>[] = [], onStopUpgrade?: () => Promise<void> | void,
  display?: { subtitle: string; status: string; state: ReturnType<typeof taskState> },
  reports?: { export: () => Promise<void>; report: () => Promise<void>; life?: DesktopLifePort }): void {
  const entry = taskEntryWithMaintenance(original, maintenance);
  const activity = maintenanceActivityForTask(original, maintenance), title = activity ? maintenanceTaskTitle(activity, language === "en") : entry.title;
  disposeOriginControls(root); root.empty();
  const header = root.createDiv({ cls: "echoink-task-detail-header" });
  taskIconButton(header, language === "en" ? "Back to tasks" : "返回任务列表", "arrow-left", onBack);
  renderTaskAvatar(header, agent);
  const titles = header.createDiv({ cls: "echoink-task-detail-titles" });
  titles.createDiv({ cls: "echoink-task-detail-title", text: title, attr: { title } });
  const completed = taskState(entry) === "completed";
  const at = completed ? entry.taskCompletedAt ?? entry.updatedAt : entry.taskInterruptedAt;
  titles.createDiv({ cls: "echoink-task-detail-subtitle", text: display?.subtitle ?? `${agent.name}${at !== undefined ? ` · ${localDateLabel(at, Date.now(), language)} ${localTaskTime(at)}` : ""}` });
  if (activity?.taskKind === "upgrade" && taskState(entry) === "running" && onStopUpgrade) {
    const stop = taskIconButton(header, language === "en" ? "Stop upgrade" : "停止升级", "square", () => {});
    applyAmicroButton(stop, { variant: "secondary" });
    stop.onclick = async () => {
      if (stop.disabled) return;
      stop.disabled = true; setAmicroButtonPending(stop, true);
      try { await onStopUpgrade(); } finally { stop.disabled = false; setAmicroButtonPending(stop, false); }
    };
  }
  header.createSpan({ cls: `echoink-task-card-status is-${display?.state ?? taskState(entry)}`, text: display?.status ?? taskStateLabel(entry, language) });
  if (reports) {
    const life = reports.life;
    const label = life?.setConversationExcluded && life.isConversationExcluded ? (language === "en" ? "More" : "更多") : (language === "en" ? "Session run records" : "会话运行记录");
    const more = taskIconButton(header, label, "ellipsis", () => {
      const menu = new Menu().setUseNativeMenu(false);
      const perform = (action: () => Promise<void>) => { if (more.disabled) return; more.disabled = true; void action().catch(error => new Notice(actionFailureText(error, language))).finally(() => { more.disabled = false; }); };
      menu.addItem(item => item.setTitle(language === "en" ? "Export run records" : "导出运行记录").setIcon("download").onClick(() => perform(reports.export)));
      menu.addItem(item => item.setTitle(language === "en" ? "Report a problem" : "上报问题").setIcon("send").onClick(() => perform(reports.report)));
      if (life?.setConversationExcluded && life.isConversationExcluded) {
        const excluded = life.isConversationExcluded(entry.conversationId);
        menu.addItem(item => item.setTitle(language === "en" ? "Exclude from auto-journal" : "不写入自动日记")
          .setIcon("book-x").setChecked(excluded).onClick(() => perform(() => life.setConversationExcluded!(entry.conversationId, !excluded))));
      }
      const bounds = more.getBoundingClientRect(); menu.showAtPosition({ x: bounds.right, y: bounds.bottom }, root.ownerDocument);
    });
  }

}
const entered = new WeakMap<HTMLElement, number>();
const entering = new WeakMap<HTMLElement, Animation>();
export function animateTaskDetailEntry(root: HTMLElement, navigationToken: number): void {
  if (entered.get(root) === navigationToken) return;
  entered.set(root, navigationToken);
  const previous = entering.get(root);
  const continuing = previous?.playState === "running";
  const style = continuing ? root.ownerDocument.defaultView?.getComputedStyle(root) : null;
  const from = style ? { transform: style.transform, opacity: style.opacity } : { transform: "translateX(16px)", opacity: "0" };
  previous?.cancel(); entering.delete(root);
  if (root.ownerDocument.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const animation = root.animate?.([from, { transform: "translateX(0)", opacity: "1" }], { duration: 160, easing: "ease-out" });
  if (animation) { entering.set(root, animation); animation.onfinish = () => { if (entering.get(root) === animation) entering.delete(root); }; }
}
