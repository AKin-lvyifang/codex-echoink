import { Notice, TFile, setIcon } from "obsidian";
import type CodexForObsidianPlugin from "../../main";
import { createOriginSwitch } from "../../settings/origin-controls";
import { localTodoDate } from "../todo-completions";
import { shiftDay } from "./day";
import { lifeAction, lifeButton, resetLifeContent, type DesktopLifePort, type DesktopSnapshot, type LifeCopy } from "./controls";
import type { LifePort } from "./contracts";

const promptKey = "echoink-life-auto-diary-prompt-v1";

function pointNotice(snapshot: DesktopSnapshot, t: LifeCopy) {
  return snapshot.isXiaoecho ? t("小 echo 会消耗点数。", "Using Little Echo costs points.") : "";
}

export class LifeDiaryView {
  private readonly status: HTMLElement;
  private readonly jot?: HTMLButtonElement;
  private key = "";
  private promptShown = false;

  constructor(root: HTMLElement, private readonly plugin: CodexForObsidianPlugin, private readonly port: LifePort | undefined,
    private readonly t: LifeCopy) {
    const page = root.closest(".wb-page") ?? root;
    this.status = (page.querySelector<HTMLElement>(".wb-heading") ?? root).createSpan({ cls: "echoink-life-auto", attr: { role: "status" } });
    if (!port?.saveJot) return;
    const actions = page.querySelector<HTMLElement>(".wb-header-actions") ?? root;
    const form = root.createDiv({ cls: "echoink-life-jot" });
    form.hidden = true;
    const field = form.createEl("textarea", { attr: { rows: 3, "aria-label": t("随记内容", "Quick note"), placeholder: t("随便写点什么", "Write a quick note") } });
    const jot = this.jot = lifeButton(actions, t("随记", "Quick note"), () => {
      form.hidden = !form.hidden;
      jot.setAttribute("aria-expanded", String(!form.hidden));
      if (!form.hidden) field.focus();
    }, "secondary", "pen-line");
    jot.setAttribute("aria-label", t("随记", "Quick note"));
    jot.classList.add("echoink-life-jot-button");
    jot.classList.remove("is-small");
    jot.setAttribute("aria-expanded", "false");
    actions.querySelector('[data-wb-focus="new-task"]')?.before(jot);
    const buttons = form.createDiv({ cls: "echoink-life-actions" });
    const close = () => { form.hidden = true; jot.setAttribute("aria-expanded", "false"); jot.focus({ preventScroll: true }); };
    const cancel = lifeButton(buttons, t("取消", "Cancel"), close);
    const save = lifeButton(buttons, t("保存", "Save"), () => lifeAction(save, t, async () => {
      if (!field.value.trim()) { field.focus(); return; }
      field.disabled = cancel.disabled = jot.disabled = true;
      try {
        await port.saveJot!(field.value);
        field.value = "";
        close();
        new Notice(t("随记已保存。", "Quick note saved."));
      } finally { field.disabled = cancel.disabled = jot.disabled = false; }
    }, t("随记未能保存，已保留原文。请重试。", "Could not save your note. Your draft is still here. Try again.")), "primary");
  }

  show(visible: boolean) {
    if (this.jot) this.jot.hidden = !visible;
    this.status.hidden = !visible;
    if (!visible && this.promptShown) {
      this.promptShown = false;
      resetLifeContent(this.status);
    }
  }

  render(snapshot: DesktopSnapshot) {
    const { t, status, plugin, port } = this;
    const state = snapshot.autoDiary;
    const key = JSON.stringify([state, snapshot.autoDiaryEnabled, snapshot.isXiaoecho, snapshot.modelAvailable]);
    if (!port || key === this.key) return;
    this.key = key;
    const visiblePrompt = this.promptShown;
    resetLifeContent(status);
    this.promptShown = false;
    if (state.state === "off" && port.setAutoDiary && !snapshot.autoDiaryEnabled) {
      try {
        if (!visiblePrompt && plugin.app.loadLocalStorage(promptKey)) return;
        plugin.app.saveLocalStorage(promptKey, true);
      } catch { /* Still allow the prompt if local UI preferences are unavailable. */ }
      this.promptShown = true;
      const missing = snapshot.modelAvailable === false;
      status.createSpan({ cls: "echoink-life-prompt", text: t("每天自动写日记", "Daily auto-journal") });
      const enable = lifeButton(status, missing ? t("配置模型", "Set up model") : t("开启", "Enable"), () =>
        lifeAction(enable, t, () => missing ? plugin.openWorkbenchSetup("models") : port.setAutoDiary!(true)));
      if (!missing && snapshot.isXiaoecho) status.createSpan({ text: t("小 echo 会消耗点数", "Using Little Echo costs points") });
      return;
    }
    if (!("day" in state)) return;
    const yesterday = state.day === shiftDay(localTodoDate(new Date()), -1);
    const date = yesterday ? t("昨天", "Yesterday") : state.day;
    if (state.state === "running") {
      setIcon(status.createSpan({ cls: "echoink-life-spinner" }), "loader-circle");
      status.createSpan({ text: t(`正在补写${date}的日记…`, `Completing journal · ${date}…`) });
    } else if (state.state === "failed") {
      status.createSpan({ text: t(`${date}的日记未能生成`, `Could not generate journal · ${date}`) });
      if (snapshot.modelAvailable === false) {
        lifeButton(status, t("配置模型", "Set up model"), () => plugin.openWorkbenchSetup("models").catch(() => new Notice(t("无法打开模型设置。", "Could not open model settings."))));
      } else if (port.retryAutoDiary) {
        const retry = lifeButton(status, t("重试", "Retry"), () => lifeAction(retry, t, () => port.retryAutoDiary!(state.day)));
      }
    } else {
      status.createSpan({ text: t(`${date}的日记已补写`, `Journal completed · ${date}`) });
      const view = lifeButton(status, t("查看", "View"), () => lifeAction(view, t, async () => {
        const file = plugin.app.vault.getAbstractFileByPath(state.path);
        if (!(file instanceof TFile)) throw new Error("missing");
        await plugin.app.workspace.getLeaf("tab").openFile(file);
        await port.dismissAutoDiaryStatus?.();
        if (this.key === key) resetLifeContent(status);
      }, t("无法打开日记。", "Could not open the journal.")), "tertiary", "chevron-right");
    }
  }
}

export function renderDiarySettings(group: HTMLElement, plugin: CodexForObsidianPlugin, port: DesktopLifePort, t: LifeCopy,
  row: (group: HTMLElement, name: string) => HTMLElement) {
  const title = t("每天自动写日记", "Daily auto-journal");
  const control = row(group, title);
  const status = control.createSpan({ cls: "setting-item-description", text: t("正在读取…", "Loading…") });
  const toggle = createOriginSwitch(control, { attr: { "aria-label": title } });
  toggle.disabled = true;
  const configure = lifeButton(control, t("配置模型", "Set up model"), () => plugin.openWorkbenchSetup("models").catch(() => new Notice(t("无法打开模型设置。", "Could not open model settings."))), "secondary");
  const device = row(group, t("写入设备", "Writing device"));
  const local = device.createSpan({ text: t("由本机整理", "This device") });
  const claim = lifeButton(device, t("由本机整理", "Use this device"), () => update(true), "secondary");
  configure.hidden = true;
  device.parentElement!.hidden = true;
  let enabled = false;
  const read = async () => {
    const snapshot: DesktopSnapshot = await port.read();
    enabled = !!snapshot.autoDiaryEnabled;
    toggle.checked = enabled;
    const missing = snapshot.modelAvailable === false;
    status.setText(missing ? t("没有可用模型。", "No model available.") : pointNotice(snapshot, t));
    configure.hidden = !missing;
    toggle.disabled = !enabled && missing;
    device.parentElement!.hidden = !enabled || snapshot.isAutoDiaryWriter === undefined || !port.useThisDeviceForAutoDiary;
    local.setText(snapshot.isAutoDiaryWriter ? t("由本机整理", "This device") : t("由其他设备整理", "Another device"));
    local.hidden = !snapshot.isAutoDiaryWriter && !missing;
    claim.hidden = !!snapshot.isAutoDiaryWriter || missing;
  };
  const update = async (next: boolean) => {
    toggle.disabled = claim.disabled = true;
    try {
      if (enabled && next && port.useThisDeviceForAutoDiary) await port.useThisDeviceForAutoDiary();
      else await port.setAutoDiary!(next);
      await read();
    } catch {
      toggle.checked = enabled;
      toggle.disabled = false;
      new Notice(t("自动日记设置未能保存。请重试。", "Could not save auto-journal settings. Try again."));
    } finally { claim.disabled = false; }
  };
  toggle.onchange = () => { void update(toggle.checked); };
  void read().catch(() => status.setText(t("自动日记设置暂时无法读取。", "Auto-journal settings are unavailable.")));
}
