import { Notice } from "obsidian";
import { MOBILE_MAINTENANCE_LIMIT, type MobileMaintenancePort, type MobileMaintenanceProgress } from "../../mobile/knowledge-maintenance-contracts";
import { shellElement as el } from "./shell-controls";

interface ViewOptions {
  port: MobileMaintenancePort;
  english: boolean;
  prefix: "ip" | "pd";
  button(parent: HTMLElement, title: string, action: () => unknown, primary?: boolean): HTMLButtonElement;
  choiceRow(parent: HTMLElement, title: string, folder: string, toggle: () => void): HTMLButtonElement;
  checkmark(): HTMLElement;
  openNote(path: string): unknown;
}

export function mountKnowledgeMaintenance(parent: HTMLElement, options: ViewOptions): () => void {
  const { port, prefix } = options, doc = parent.ownerDocument;
  const t = (zh: string, en: string) => options.english ? en : zh;
  const search = el(doc, "input", `${prefix}-knowledge-search`);
  search.type = "search"; search.placeholder = t("搜索资料", "Search sources");
  search.setAttribute("aria-label", search.placeholder);
  const rows = el(doc, "div", "echoink-maintenance-choices");
  const pagination = el(doc, "div", `${prefix}-knowledge-pagination echoink-maintenance-pagination`);
  const message = el(doc, "p", `${prefix}-knowledge-sub echoink-maintenance-status`);
  message.setAttribute("role", "status");
  const footer = el(doc, "div", "echoink-maintenance-actions");
  const actions = el(doc, "div", "echoink-maintenance-controls");
  actions.append(message, footer);
  parent.append(search, rows, pagination, actions);

  let alive = true, page = 0, queryTimer: number | undefined;
  let reader: AbortController | undefined, run: AbortController | undefined;
  let hasBatch = false;
  const selected = new Set<string>();
  const pause = () => run?.abort();
  const visibility = () => { if (doc.hidden) pause(); };
  doc.addEventListener("visibilitychange", visibility);
  doc.defaultView?.addEventListener("pagehide", pause);

  const showProgress = ({ stage, completed, total }: MobileMaintenanceProgress) => {
    if (!alive) return;
    const stageText = {
      reading: t("正在分析资料…", "Analyzing sources…"), planning: t("正在编排知识页…", "Planning knowledge notes…"),
      writing: t("正在写入知识页…", "Writing knowledge notes…"), finalizing: t("正在更新资料属性…", "Updating source properties…")
    }[stage];
    message.textContent = total > 0 ? `${stageText} ${completed} / ${total}` : stageText;
  };

  const submit = async () => {
    if (!alive || run || doc.hidden || !hasBatch && !selected.size) return;
    reader?.abort();
    const controller = new AbortController();
    run = controller;
    search.hidden = true; rows.replaceChildren(); pagination.replaceChildren(); footer.replaceChildren();
    parent.setAttribute("aria-busy", "true");
    message.textContent = t("正在准备整理…", "Preparing organization…");
    options.button(footer, t("暂停", "Pause"), pause);
    try {
      const result = await port.run(hasBatch ? [] : [...selected], showProgress, controller.signal);
      if (!alive) return;
      selected.clear(); page = 0; search.value = "";
      if (result.status === "completed") {
        const summary = t(`已整理 ${result.sources} 篇资料，写入 ${result.pages} 页。`, `Organized ${result.sources} sources and wrote ${result.pages} notes.`);
        new Notice(summary);
        await load();
      } else if (result.status === "noop") {
        await load(t("暂无待整理资料", "No sources to organize"));
      } else if (result.status === "paused") {
        await load(t("整理已暂停。", "Organization paused."));
      } else if (result.status === "review") {
        await load(t("整理已停止。请核对资料或知识页。", "Organization stopped. Review the source or knowledge note."));
        const path = result.path;
        if (path && alive) options.button(footer, t("打开笔记", "Open note"), () => options.openNote(path));
      } else {
        await load(t("整理未完成。请重试。", "Organization could not finish. Try again."));
      }
    } finally {
      run = undefined;
      parent.removeAttribute("aria-busy");
    }
  };

  const load = async (feedback = "") => {
    reader?.abort();
    const controller = new AbortController();
    reader = controller;
    rows.replaceChildren(); pagination.replaceChildren(); footer.replaceChildren();
    message.textContent = feedback || t("正在读取资料…", "Loading sources…");
    try {
      const data = await port.select(search.value, page, controller.signal);
      if (!alive || controller.signal.aborted) return;
      hasBatch = data.hasBatch;
      search.hidden = !data.initialized || data.hasBatch;
      if (!data.initialized) {
        message.textContent = t("请先在电脑上初始化知识库。", "Initialize the knowledge base on your computer first.");
        return;
      }
      if (hasBatch) {
        message.textContent = feedback || t("有一批资料待继续整理。", "A batch is ready to resume.");
        options.button(footer, t("继续整理", "Resume"), submit, true);
        return;
      }
      if (!data.files.length && page === 0 && !search.value.trim()) search.hidden = true;
      const submitButton = options.button(footer, t("开始整理", "Organize"), submit, true);
      const limitText = () => t(`已选 ${selected.size} / ${MOBILE_MAINTENANCE_LIMIT} 篇`, `${selected.size} / ${MOBILE_MAINTENANCE_LIMIT} selected`);
      const choices: { path: string; row: HTMLButtonElement; mark: HTMLElement }[] = [];
      const refreshChoices = () => {
        message.textContent = feedback || (data.files.length || selected.size ? limitText() : search.value.trim()
          ? t("未找到匹配的资料", "No matching sources") : t("暂无待整理资料", "No sources to organize"));
        submitButton.disabled = !selected.size; submitButton.hidden = !data.files.length && !selected.size;
        for (const { path, row, mark } of choices) {
          const checked = selected.has(path);
          row.setAttribute("aria-checked", String(checked));
          row.disabled = !checked && selected.size >= MOBILE_MAINTENANCE_LIMIT;
          mark.hidden = !checked;
        }
      };
      for (const file of data.files) {
        const folder = file.path.slice(0, file.path.lastIndexOf("/"));
        const row = options.choiceRow(rows, file.title, folder, () => {
          if (row.disabled) return;
          if (selected.has(file.path)) selected.delete(file.path);
          else selected.add(file.path);
          feedback = "";
          refreshChoices();
        });
        row.classList.add("echoink-maintenance-choice");
        row.setAttribute("role", "checkbox");
        row.setAttribute("aria-label", file.path);
        const mark = options.checkmark();
        row.append(mark);
        choices.push({ path: file.path, row, mark });
      }
      if (page > 0) options.button(pagination, t("上一页", "Previous"), () => { page--; return load(); });
      if (data.hasMore) options.button(pagination, t("下一页", "Next"), () => { page++; return load(); });
      refreshChoices();
    } catch {
      if (!alive || controller.signal.aborted) return;
      message.textContent = t("资料暂时无法读取。", "Sources could not be loaded.");
      options.button(footer, t("重新读取", "Reload"), () => load());
    }
  };
  search.addEventListener("input", () => {
    page = 0;
    if (queryTimer !== undefined) doc.defaultView?.clearTimeout(queryTimer);
    queryTimer = doc.defaultView?.setTimeout(() => { if (alive && !run) void load(); }, 160);
  });
  void load();
  return () => {
    alive = false; reader?.abort(); pause();
    if (queryTimer !== undefined) doc.defaultView?.clearTimeout(queryTimer);
    doc.removeEventListener("visibilitychange", visibility);
    doc.defaultView?.removeEventListener("pagehide", pause);
  };
}
