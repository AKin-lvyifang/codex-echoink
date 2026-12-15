import type { KnowledgeSystemTask } from "./knowledge-system-task";

export interface KnowledgeSystemBlocker {
  recordId: string;
  conversationId?: string;
  title?: string;
  phase?: string;
  archived?: boolean;
}

export type KnowledgeSystemIssue =
  | "entries_changed"
  | "map_changed"
  | "binding_changed"
  | "invalid_confirmation"
  | "write_unverified"
  | "permission"
  | "start_failed"
  | "write_failed";

export class KnowledgeMapHeld extends Error {}

export class KnowledgeSystemFailure extends Error {
  constructor(
    readonly reason: KnowledgeSystemIssue,
    message: string,
  ) {
    super(message);
  }
}

/** Older checkpoints only have a message. Never forward that free text into a report. */
export function legacySystemIssue(message?: string): KnowledgeSystemIssue | undefined {
  if (!message) return;
  if (/条目已修改|引用笔记已变化/u.test(message)) return "entries_changed";
  if (/领域区块|地图有了新修改/u.test(message)) return "map_changed";
  if (/目录已变化|会话或负责人已变化|搬家范围或权限已变化/u.test(message)) return "binding_changed";
  if (/提案已失效|确认绑定暂不可用|请先选择当前方案/u.test(message)) return "invalid_confirmation";
  if (/写入尚未核对|地图未完成写入/u.test(message)) return "write_unverified";
  if (/只读|agent_capability_/u.test(message)) return "permission";
}

export function knowledgeSystemRecovery(task: KnowledgeSystemTask, en = false) {
  const text = (zh: string, english: string) => (en ? english : zh);
  if (task.phase === "waiting-maintain") {
    const targets = task.blockers ?? [];
    const names = targets
      .map((b) => b.title && `「${b.title}」`)
      .filter(Boolean)
      .join("、");
    const available = targets.some((b) => b.conversationId);
    if (available && targets.every((b) => !b.conversationId || b.archived)) {
      return {
        kind: "maintenance" as const,
        label: text("查看归档会话", "View archives"),
        message: text(
          `知识维护${names}尚未完成。请先恢复归档会话。`,
          `Maintenance ${names} is unfinished. Restore its conversation first.`,
        ),
      };
    }
    return {
      kind: available ? ("maintenance" as const) : ("report" as const),
      label: available
        ? text("查看维护任务", "View maintenance")
        : text("上报问题", "Report a problem"),
      message:
        available && targets.length > 1
          ? text(
              `知识维护${names}尚未完成。请先完成这些任务。`,
              `Knowledge maintenance ${names} is unfinished. Complete these tasks first.`,
            )
          : available
            ? text(
                `知识维护${names}尚未完成。请先完成该任务。`,
                `Knowledge maintenance ${names} is unfinished. Complete it first.`,
              )
            : text(
                `知识维护${names}尚未完成。原任务无法打开，请上报问题。`,
                "Maintenance is unfinished. Report the unavailable task.",
              ),
    };
  }
  if (task.phase !== "interrupted") return;
  const issue = task.issue ?? legacySystemIssue(task.error);
  if (issue && issue !== "permission" && issue !== "write_failed" && issue !== "start_failed") {
    // Do not abandon an in-flight rename or its outstanding link repairs.
    if (
      task.moveProgress &&
      !task.moveProgress.rescanned &&
      (task.moveProgress.currentMove || task.moveProgress.moved.length)
    )
      return {
        kind: "report" as const,
        label: text("上报问题", "Report a problem"),
        message: text("梳理已暂停，已保留当前进度。", "Organization paused. Progress saved."),
      };
    return {
      kind: "restart" as const,
      label: text("重新梳理", "Reorganize"),
      message: text(
        "原方案已失效。请重新梳理并确认方案。",
        "The proposal is out of date. Reorganize and confirm a new proposal.",
      ),
    };
  }
  return {
    kind: "resume" as const,
    label: text("继续", "Continue"),
    message:
      issue === "permission"
        ? text(
            "当前无写入权限。请允许写入并切换到 Agent 模式。",
            "Allow writing and switch to Agent mode.",
          )
        : text("梳理已暂停，已保留当前进度。", "Organization paused. Progress saved."),
  };
}
