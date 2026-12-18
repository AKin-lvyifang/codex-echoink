import { setIcon } from "obsidian";
import type { EchoInkMcpController } from "../mcp-server/plugin-service";
import { errors } from "../mcp-server/dashboard-errors";
import { isPersonaFileName } from "../mcp-server/persona";
import { getElectronDialog } from "../core/electron";
import { createOriginButton, createOriginInput, disposeOriginControls } from "./origin-controls";
import { showSettingsInlineConfirmation } from "./settings-v2";
import { applyAmicroButton, applyDeleteButton } from "./amicro-buttons";

type Controller = Pick<EchoInkMcpController, "openDashboard" | "displayAgentTarget" | "listAgentBindings" | "addAgentBinding" | "updateAgentBinding" | "removeAgentBinding">;
export type PickFile = () => Promise<string | null | undefined>;

const message = (failure: unknown, fallback: string) => {
  const value = failure as { code?: unknown; message?: unknown } | null;
  return value && typeof value === "object" && typeof value.code === "string" && typeof value.message === "string" ? value.message : fallback;
};
const baseName = (file: string) => file.split(/[\\/]/u).pop() ?? file;
const clock = (ms: number) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

/** System file chooser. Global instruction files usually live in hidden folders. */
export const pickInstructionFile: PickFile = async () => {
  const dialog = getElectronDialog();
  if (!dialog?.showOpenDialog) return undefined;
  const result = await dialog.showOpenDialog({ title: "选择全局说明文件", properties: ["openFile", "showHiddenFiles"],
    filters: [{ name: "Markdown / Text", extensions: ["md", "markdown", "mdc", "txt"] }] });
  return result?.canceled ? null : result?.filePaths?.[0] ?? null;
};

/** Status-page entry and Agent bindings inside the MCP drawer (desktop only; the controller is null on mobile). */
export function renderMcpAgentBindings(content: HTMLElement, controller: Controller, english: boolean, pickFile: PickFile = pickInstructionFile): () => void {
  const t = (zh: string, en: string) => english ? en : zh;
  const root = content.createDiv({ cls: "echoink-mcp-agents" });

  // ---- 状态页 ----
  const pageGroup = root.createDiv({ cls: "echoink-mcp-group" });
  pageGroup.createDiv({ cls: "echoink-mcp-group-title", text: t("状态页", "Status page") });
  const pageRow = pageGroup.createDiv({ cls: "echoink-mcp-row" });
  const pageCopy = pageRow.createDiv({ cls: "echoink-mcp-row-copy" });
  pageCopy.createDiv({ cls: "echoink-mcp-row-name", text: t("外挂记忆状态页", "External memory status") });
  const pairing = pageCopy.createDiv({ cls: "echoink-mcp-row-sub", attr: { role: "status" } });
  pairing.hidden = true;
  const pageError = pageCopy.createDiv({ cls: "echoink-mcp-row-error", attr: { role: "alert" } });
  pageError.hidden = true;
  const open = createOriginButton(pageRow, { text: t("打开状态页", "Open status page"), cls: "button", attr: { type: "button" } });
  applyAmicroButton(open, { variant: "secondary", motion: "slide" });
  let expiry = 0;
  const expireTimer = content.ownerDocument.defaultView!.setInterval(() => { if (expiry && Date.now() >= expiry) { expiry = 0; pairing.setText(t("配对码已过期，请重新打开状态页。", "The pairing code has expired. Open the status page again.")); } }, 1000);
  open.onclick = () => {
    if (open.disabled) return;
    open.disabled = true; pageError.hidden = true;
    void controller.openDashboard().then(result => {
      expiry = result.expiresAt;
      pairing.empty();
      pairing.append(t("配对码 ", "Pairing code "));
      pairing.createSpan({ cls: "echoink-mcp-code", text: result.code });
      pairing.append(t(` · ${clock(result.expiresAt)} 前有效，仅可使用一次`, ` · valid until ${clock(result.expiresAt)}, single use`));
      if (!result.opened) {
        pairing.createEl("br");
        pairing.append(t("浏览器未自动打开，请手动访问 ", "The browser did not open. Visit "));
        pairing.createSpan({ cls: "echoink-mcp-url", text: result.url });
      }
      pairing.hidden = false;
    }, failure => {
      pairing.hidden = true;
      pageError.setText(message(failure, t("状态页未能打开，请确认本机 MCP 服务正在运行。", "Could not open the status page. Make sure the local MCP server is running.")));
      pageError.hidden = false;
    }).finally(() => { open.disabled = false; });
  };

  // ---- 已接入的 Agent ----
  const group = root.createDiv({ cls: "echoink-mcp-group" });
  const heading = group.createDiv({ cls: "echoink-mcp-group-title" });
  heading.createSpan({ text: t("已接入的 Agent", "Connected Agents") });
  const add = createOriginButton(heading, { cls: "is-icon", attr: { type: "button", "aria-label": t("添加 Agent", "Add Agent") } });
  setIcon(add, "plus");
  const list = group.createDiv({ cls: "echoink-mcp-bindings" });
  let editing: string | null = null, draft = { name: "", path: "" }, formError = "", saving = false;

  const render = () => {
    disposeOriginControls(list); list.empty();
    add.disabled = editing !== null;
    const rows = controller.listAgentBindings();
    if (editing === "new") form(null);
    if (!rows.length && editing !== "new") list.createDiv({ cls: "echoink-mcp-row echoink-mcp-row-sub echoink-mcp-empty", text: t("尚未添加 Agent。添加后可在状态页导入常驻内容。", "No Agents yet. After adding one, import the standing block from the status page.") });
    for (const row of rows) {
      if (editing === row.id) { form(row); continue; }
      const item = list.createDiv({ cls: "echoink-mcp-row echoink-mcp-binding", attr: { "data-binding": row.id } });
      const copy = item.createDiv({ cls: "echoink-mcp-row-copy" });
      copy.createDiv({ cls: "echoink-mcp-row-name", text: row.name });
      const target = controller.displayAgentTarget(row.path);
      copy.createDiv({ cls: "echoink-mcp-row-sub echoink-mcp-path", text: target, attr: { title: target } });
      const actions = item.createDiv({ cls: "echoink-mcp-row-actions" });
      const edit = createOriginButton(actions, { cls: "is-icon", attr: { type: "button", "aria-label": t(`修改 ${row.name}`, `Edit ${row.name}`) } });
      setIcon(edit, "pencil");
      edit.disabled = editing !== null;
      edit.onclick = () => { editing = row.id; draft = { name: row.name, path: row.path }; formError = ""; render(); };
      const remove = createOriginButton(actions, { cls: "is-icon", attr: { type: "button", "aria-label": t(`删除 ${row.name}`, `Delete ${row.name}`) } });
      applyDeleteButton(remove, { iconOnly: true });
      remove.disabled = editing !== null;
      remove.onclick = () => showSettingsInlineConfirmation(item, remove, {
        deleteAction: true, confirmLabel: t("删除", "Delete"), cancelLabel: t("取消", "Cancel"),
        message: t("删除后不再管理这个文件。已写入的内容不会删除，如需移除，请先在状态页操作。", "EchoInk will stop managing this file. Content already written stays; remove it from the status page first if needed."),
        onConfirm: async () => {
          try { await controller.removeAgentBinding(row.id); }
          catch (failure) { formError = message(failure, t("未能删除，请重试。", "Could not delete. Try again.")); editing = null; }
          render();
        }
      });
    }
    if (formError && editing === null) list.createDiv({ cls: "echoink-mcp-row echoink-mcp-row-error", text: formError, attr: { role: "alert" } });
  };

  function form(row: { id: string } | null) {
    const box = list.createDiv({ cls: "echoink-mcp-row echoink-mcp-form" });
    const name = createOriginInput(box, { attr: { "aria-label": t("Agent 名称", "Agent name"), placeholder: t("名称，如 Claude Code", "Name, e.g. Claude Code"), maxlength: "64" } });
    name.value = draft.name;
    name.oninput = () => { draft.name = name.value; };
    const file = box.createDiv({ cls: "echoink-mcp-form-file" });
    const target = draft.path ? controller.displayAgentTarget(draft.path) : "";
    file.createSpan({ cls: "echoink-mcp-row-sub echoink-mcp-path" + (draft.path ? "" : " is-empty"), text: target || t("未选择全局说明文件", "No global instruction file"), attr: { title: target } });
    const choose = createOriginButton(file, { text: draft.path ? t("重新选择", "Choose again") : t("选择文件", "Choose file"), cls: "button", attr: { type: "button" } });
    choose.onclick = () => {
      if (saving) return;
      draft.name = name.value;
      void pickFile().then(selected => {
        if (selected === undefined) { formError = t("无法打开系统文件选择器。", "The system file chooser is unavailable."); render(); return; }
        if (!selected) return;
        if (isPersonaFileName(baseName(selected))) { formError = english ? "Persona files cannot be written automatically. Choose a global instruction file." : errors.persona; render(); return; }
        draft.path = selected; formError = ""; render();
      });
    };
    if (formError) box.createDiv({ cls: "echoink-mcp-row-error", text: formError, attr: { role: "alert" } });
    const actions = box.createDiv({ cls: "echoink-mcp-form-actions" });
    const cancel = createOriginButton(actions, { text: t("取消", "Cancel"), cls: "button", attr: { type: "button" } });
    const save = createOriginButton(actions, { text: row ? t("保存", "Save") : t("添加", "Add"), cls: "button mod-cta", attr: { type: "button" } });
    cancel.disabled = save.disabled = choose.disabled = saving;
    cancel.onclick = () => { editing = null; formError = ""; render(); };
    save.onclick = () => {
      if (saving) return;
      draft.name = name.value.trim();
      if (!draft.name) { formError = t("请填写 Agent 名称。", "Enter an Agent name."); render(); return; }
      if (!draft.path) { formError = t("请选择全局说明文件。", "Choose a global instruction file."); render(); return; }
      saving = true; formError = ""; render();
      const input = { name: draft.name, path: draft.path };
      void (row ? controller.updateAgentBinding(row.id, input) : controller.addAgentBinding(input)).then(() => { editing = null; }, failure => {
        formError = message(failure, t("未能保存，请重试。", "Could not save. Try again."));
      }).finally(() => { saving = false; render(); });
    };
    if (!saving) content.ownerDocument.defaultView!.setTimeout(() => { if (name.isConnected && !draft.name) name.focus({ preventScroll: true }); }, 0);
  }

  add.onclick = () => { if (editing !== null) return; editing = "new"; draft = { name: "", path: "" }; formError = ""; render(); };
  render();
  return () => { content.ownerDocument.defaultView!.clearInterval(expireTimer); disposeOriginControls(root); };
}
