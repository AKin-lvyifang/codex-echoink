import type { AgentDefinition } from "../../agents/types";
import type { TaskEntry } from "../../agents/task-presentation";
import { createOriginCheck, disposeOriginControls } from "../../settings/origin-controls";
import { setAmicroButtonPending } from "../../settings/amicro-buttons";
import type { EchoInkQuestionOption, EchoInkQuestionPrompt } from "../../types/conversation-turn";
import { renderTaskAvatar } from "../../ui/codex-view/agent-roster";
import type { ParsedTodoRecord } from "../todo-markdown";
import { lifeButton, lifeHeading, type LifeCopy } from "./controls";

export interface FollowupTask {
  entry: TaskEntry;
  agent: AgentDefinition;
  status: "waiting" | "running" | "interrupted";
  question?: Readonly<EchoInkQuestionPrompt>;
  answering: boolean;
}
export interface FollowupData {
  tasks: readonly FollowupTask[] | null;
  todos: readonly ParsedTodoRecord[] | null;
  taskError: boolean;
  todoError: boolean;
  completing: ReadonlySet<string>;
}
export interface FollowupActions {
  work: () => void;
  open: (id: string) => void;
  answer: (entry: TaskEntry, questionId: string, optionId: string) => void;
  complete: (todo: ParsedTodoRecord) => void;
}

export function followupTodoKey(todo: ParsedTodoRecord): string { return todo.id || `${todo.lineStart}-${todo.title}`; }

/** Put an explicit affirmative last; independent alternatives keep the question's order. */
const affirmative = (option: Readonly<EchoInkQuestionOption>) => /^(?:yes|approve|accept|confirm|continue)$/iu.test(option.optionId)
    || /^(?:是|确认|同意|批准|继续|全部写入|写入)(?:$|[，、。\s])/u.test(option.label.trim());
export function followupOptions(options: readonly Readonly<EchoInkQuestionOption>[]) {
  return [...options].sort((a, b) => Number(affirmative(a)) - Number(affirmative(b)));
}

export class LifeFollowups {
  private readonly counts: HTMLElement;
  private readonly list: HTMLElement;
  private expanded = false;
  private signature = "";

  constructor(private readonly root: HTMLElement, private readonly t: LifeCopy, private readonly actions: FollowupActions) {
    const heading = lifeHeading(root, t("待跟进", "Follow-ups"));
    const title = heading.querySelector("h2")!;
    title.tabIndex = -1;
    const left = heading.createDiv({ cls: "echoink-life-followup-heading" });
    left.append(title);
    this.counts = left.createSpan({ cls: "wb-secondary", attr: { "aria-live": "polite" } });
    lifeButton(heading, t("工作模式", "Work mode"), actions.work, "tertiary", "arrow-right");
    this.list = root.createDiv({ cls: "echoink-life-followup-list" });
  }

  render(data: FollowupData): void {
    const signature = JSON.stringify([data.tasks, data.todos, data.taskError, data.todoError, [...data.completing], this.expanded]);
    if (signature === this.signature) return;
    this.signature = signature;
    const focus = this.root.ownerDocument.activeElement as HTMLElement | null;
    const focusKey = focus && this.list.contains(focus) ? focus.dataset.lifeFocus : undefined;
    disposeOriginControls(this.list); this.list.empty();
    const waiting = data.tasks?.filter(task => task.status === "waiting") ?? [];
    const running = data.tasks?.filter(task => task.status === "running") ?? [];
    const interrupted = data.tasks?.filter(task => task.status === "interrupted") ?? [];
    const todos = data.todos ?? [];
    const counts = (today: number) => [waiting.length && this.t(`待确认 ${waiting.length}`, `${waiting.length} to confirm`),
      running.length && this.t(`进行中 ${running.length}`, `${running.length} in progress`),
      interrupted.length && this.t(`已中断 ${interrupted.length}`, `${interrupted.length} interrupted`),
      today && this.t(`今日待办 ${today}`, `${today} to-dos today`)].filter(Boolean).join(" · ");
    this.counts.setText(counts(todos.length));
    for (const task of waiting) this.task(task, data.taskError);
    for (const todo of todos.slice(0, 2)) this.todo(todo, data);
    const extraTodos = todos.slice(2);
    const extra = running.length + interrupted.length + extraTodos.length;
    if (extra) {
      const detail = [running.length && this.t(`进行中 ${running.length}`, `${running.length} in progress`),
        interrupted.length && this.t(`已中断 ${interrupted.length}`, `${interrupted.length} interrupted`),
        extraTodos.length && this.t(`今日待办 ${extraTodos.length}`, `${extraTodos.length} to-dos today`)].filter(Boolean).join(" · ");
      const row = this.list.createDiv({ cls: "echoink-life-followup-row" });
      const toggle = lifeButton(row, this.expanded ? this.t(`收起其余 ${extra} 项（${detail}）`, `Hide ${extra} items (${detail})`) : this.t(`展开其余 ${extra} 项（${detail}）`, `Show ${extra} more (${detail})`), () => {
        this.expanded = !this.expanded;
        this.render(data);
      }, "tertiary", this.expanded ? "chevron-down" : "chevron-right");
      row.addClass("echoink-life-followup-toggle");
      toggle.dataset.lifeFocus = "expand";
      toggle.setAttribute("aria-expanded", String(this.expanded));
      if (this.expanded) {
        for (const task of [...running, ...interrupted]) this.task(task, data.taskError);
        for (const todo of extraTodos) this.todo(todo, data);
      }
    } else this.expanded = false;
    if (data.taskError) this.message(this.t("会话暂时无法读取。", "Conversations are unavailable."));
    else if (!data.tasks) this.message(this.t("正在读取会话…", "Reading conversations…"));
    if (data.todoError) this.message(this.t("今日待办暂时无法读取。", "Today's to-dos are unavailable."));
    else if (!data.todos) this.message(this.t("正在读取今日待办…", "Reading today's to-dos…"));
    if (!waiting.length && !todos.length && !extra && data.tasks && data.todos && !data.taskError && !data.todoError)
      this.message(this.t("暂无待跟进事项", "No follow-ups"));
    if (focusKey) {
      const target = Array.from(this.list.querySelectorAll<HTMLElement>("[data-life-focus]")).find(node => node.dataset.lifeFocus === focusKey);
      (target?.matches(":disabled") ? null : target ?? this.root.querySelector("h2"))?.focus({ preventScroll: true });
    }
  }

  private message(text: string): void { this.list.createDiv({ cls: "echoink-life-followup-row wb-secondary", text }); }

  private task(task: FollowupTask, failed: boolean): void {
    const row = this.list.createDiv({ cls: "echoink-life-followup-row", attr: { "data-life-task": task.entry.conversationId } });
    const copy = row.createDiv({ cls: "echoink-life-task-copy" });
    renderTaskAvatar(copy, task.agent);
    const text = copy.createDiv();
    const title = task.entry.title || this.t("未命名会话", "Untitled conversation");
    text.createEl("strong", { text: task.question?.prompt ?? title });
    const status = task.status === "waiting" ? this.t("待确认", "To confirm") : task.status === "running" ? this.t("进行中", "In progress") : this.t("已中断", "Interrupted");
    text.createDiv({ cls: "wb-secondary", text: [task.agent.name, task.question ? title : status].filter(Boolean).join(" · ") });
    const actions = row.createDiv({ cls: "echoink-life-followup-actions" });
    if (!task.question) {
      const button = lifeButton(actions, this.t("查看详情", "View details"), () => this.actions.open(task.entry.conversationId), "tertiary", "chevron-right");
      button.dataset.lifeFocus = task.entry.conversationId;
      return;
    }
    const options = followupOptions(task.question.options);
    for (const option of options) {
      const button = lifeButton(actions, option.label, () => this.actions.answer(task.entry, task.question!.questionId, option.optionId), "secondary");
      button.dataset.lifeFocus = `${task.entry.conversationId}:${option.optionId}`;
      button.disabled = failed || task.answering;
      setAmicroButtonPending(button, task.answering);
    }
  }

  private todo(todo: ParsedTodoRecord, data: FollowupData): void {
    const key = followupTodoKey(todo);
    const row = this.list.createDiv({ cls: "echoink-life-followup-row echoink-life-followup-todo", attr: { "data-life-todo": key } });
    const label = row.createEl("label");
    const check = createOriginCheck(label, { cls: "echoink-life-todo-check", attr: { "aria-label": this.t(`完成 ${todo.title}`, `Complete ${todo.title}`) } });
    label.createSpan({ text: todo.title });
    check.dataset.lifeFocus = key;
    check.disabled = data.todoError || data.completing.has(key);
    check.setAttribute("aria-busy", String(data.completing.has(key)));
    check.onchange = () => { check.checked = false; this.actions.complete(todo); };
    row.createSpan({ cls: "echoink-life-todo-project", text: todo.project ?? "", attr: todo.project ? { title: todo.project } : undefined });
    row.createSpan({ cls: "echoink-life-todo-time", text: [this.t("今天", "Today"), todo.dueTime].filter(Boolean).join(" ") });
  }
}
