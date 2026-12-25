import { Notice } from "obsidian";
import { createOriginCheck, createOriginInput, disposeOriginControls } from "../../settings/origin-controls";
import { localTodoDate } from "../todo-completions";
import { calendarOrdinal } from "./calendar";
import type { LifePort, LifeSnapshot, LifeTodo } from "./contracts";
import { lifeAction, lifeButton, lifeHeading, type LifeCopy } from "./controls";

export class LifeFollowups {
  private readonly list: HTMLElement;
  private readonly status: HTMLElement;
  private readonly rows = new Map<string, { element: HTMLElement; todo: LifeTodo; date: HTMLElement }>();

  constructor(root: HTMLElement, private readonly t: LifeCopy, private readonly port: LifePort | undefined, open: () => void) {
    const head = lifeHeading(root, t("接下来", "Up next"), "calendar-clock");
    lifeButton(head, t("全部待办", "All to-dos"), open, "tertiary", "chevron-right");
    this.status = root.createDiv({ cls: "wb-secondary", attr: { role: "status" } });
    this.list = root.createDiv({ cls: "echoink-life-items" });
  }

  render(state: LifeSnapshot["state"], todos: LifeTodo[]) {
    const t = this.t;
    if (state === "loading" && this.rows.size) return;
    this.status.hidden = state === "ready" && todos.length > 0;
    this.list.hidden = !this.status.hidden;
    if (!this.status.hidden) this.status.setText(state === "error" ? t("待办暂时无法读取。", "To-dos are unavailable.")
      : state === "loading" ? t("正在读取待办…", "Loading to-dos…") : t("近期没有到期的待办", "No to-dos due soon"));
    if (state !== "ready") return;
    const today = localTodoDate(new Date());
    const keep = new Set<string>();
    for (const [index, todo] of todos.entries()) {
      const key = JSON.stringify([todo.id || todo.lineStart, todo.title, todo.dueDate, todo.overdue]);
      keep.add(key);
      const row = this.rows.get(key) ?? this.createRow(todo, key);
      row.todo = todo;
      const days = calendarOrdinal(todo.dueDate) - calendarOrdinal(today);
      row.date.classList.toggle("is-overdue", todo.overdue);
      const label = days < 0 ? t(`逾期 ${-days} 天`, `${-days} d overdue`) : days === 0 ? t("今天", "Today")
        : days === 1 ? t("明天", "Tomorrow") : t(`${days} 天后`, `In ${days} days`);
      if (label !== row.date.textContent) row.date.setText(label);
      const at = this.list.children.item(index);
      if (at !== row.element) this.list.insertBefore(row.element, at);
    }
    for (const [key, row] of this.rows) if (!keep.has(key)) {
      disposeOriginControls(row.element); row.element.remove(); this.rows.delete(key);
    }
  }

  private createRow(todo: LifeTodo, key: string) {
    const t = this.t;
    const element = this.list.createDiv({ cls: "echoink-life-item", attr: { "data-life-todo": todo.id || String(todo.lineStart) } });
    const line = element.createDiv({ cls: "echoink-life-followup-todo" });
    const label = line.createEl("label");
    const check = createOriginCheck(label, { cls: "echoink-life-todo-check", attr: { "aria-label": t(`完成 ${todo.title}`, `Complete ${todo.title}`) } });
    label.createSpan({ text: todo.title });
    const date = line.createSpan({ cls: "echoink-life-todo-time" });
    const row = { element, todo, date };
    this.rows.set(key, row);
    const move = todo.overdue ? lifeButton(line, t("改期", "Reschedule"), () => {
      move!.hidden = check.disabled = true;
      const form = element.createDiv({ cls: "echoink-life-inline echoink-life-reschedule" });
      const today = localTodoDate(new Date());
      const field = createOriginInput(form, { type: "date", value: today, attr: { "aria-label": t("新日期", "New date"), min: today, required: true } });
      const close = () => {
        disposeOriginControls(form); form.remove();
        move!.hidden = check.disabled = false;
      };
      const cancel = lifeButton(form, t("取消", "Cancel"), close);
      const save = lifeButton(form, t("保存", "Save"), () => lifeAction(save, t, async () => {
        if (!field.reportValidity()) return;
        cancel.disabled = field.disabled = true;
        try { await this.port!.rescheduleTodo(row.todo, field.value); close(); }
        finally { cancel.disabled = field.disabled = false; }
      }, t("待办改期失败。请重试。", "Could not reschedule. Try again.")), "primary");
      field.focus();
    }) : null;
    if (move) date.before(move);
    check.onchange = () => {
      check.checked = false;
      check.disabled = true;
      if (move) move.disabled = true;
      void this.port!.completeTodo(row.todo).catch(() => new Notice(t("待办未能完成。请重试。", "Could not complete the to-do. Try again.")))
        .finally(() => { check.disabled = false; if (move) move.disabled = false; });
    };
    return row;
  }
}
