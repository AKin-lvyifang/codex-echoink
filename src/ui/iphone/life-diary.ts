import { Notice } from "obsidian";
import type { DesktopSnapshot, LifeCopy } from "../../home/life/controls";
import type { LifePort } from "../../home/life/contracts";
import { shiftDay } from "../../home/life/day";
import { localTodoDate } from "../../home/todo-completions";
import type { IPhonePageContext } from "./workbench-contract";
import { iphoneButton, iphoneElement as el, iphoneIcon } from "./workbench-elements";

export function createLifeDiary(ctx: IPhonePageContext, port: LifePort, t: LifeCopy) {
  const { document, shell, host } = ctx;
  const footer = el(document, "div", "ip-life-bar");
  const status = el(document, "div", "ip-life-diary");
  status.setAttribute("role", "status");
  let last = "", draft = "", saving = false, disposed = false;
  const promptKey = "echoink-life-auto-diary-prompt-v1";

  function askDiscard() {
    let decided = false;
    const content = el(document, "div", "ip-life-preview", draft);
    const actions = el(document, "div", "ip-life-actions");
    actions.append(iphoneButton(document, t("放弃", "Discard"), () => {
      decided = true; draft = ""; shell.closeSheet();
    }, "is-danger"), iphoneButton(document, t("继续编辑", "Keep editing"), () => shell.closeSheet(), "is-primary"));
    shell.openSheet({ title: t("放弃这条随记？", "Discard this note?"), content, footer: actions,
      onClose: () => { if (!decided && !disposed) jot(); } });
  }

  function jot() {
    const content = el(document, "div", "ip-life-editor");
    const field = el(document, "textarea", "ip-life-input");
    field.placeholder = t("点键盘上的麦克风说话，或直接输入", "Use keyboard dictation or type a note");
    field.setAttribute("aria-label", t("随记内容", "Quick note"));
    field.value = draft;
    const error = el(document, "div", "ip-error"); error.setAttribute("role", "alert");
    content.append(field, error);
    const actions = el(document, "div", "ip-life-actions");
    const cancel = iphoneButton(document, t("取消", "Cancel"), () => shell.closeSheet());
    const save = iphoneButton(document, t("保存", "Save"), () => {
      if (saving || !field.value.trim()) return;
      saving = field.disabled = cancel.disabled = save.disabled = true;
      error.textContent = "";
      void port.saveJot!(field.value).then(() => {
        draft = "";
        if (content.isConnected) shell.closeSheet();
        new Notice(t("随记已保存。", "Quick note saved."));
      }, () => {
        error.textContent = t("随记未能保存，已保留原文。请重试。", "Could not save. Your draft is still here. Try again.");
        if (!content.isConnected && !disposed) new Notice(error.textContent);
      }).finally(() => { saving = field.disabled = cancel.disabled = save.disabled = false; });
    }, "is-primary");
    const sync = () => { draft = field.value; save.disabled = !draft.trim(); };
    field.addEventListener("input", sync); sync();
    actions.append(cancel, save);
    shell.openSheet({ title: t("随记", "Quick note"), content, footer: actions, onClose: () => {
      if (draft.trim() && !saving && !disposed) askDiscard();
    } });
    // Stay inside the user's tap so WebKit can bring up the system keyboard.
    field.focus({ preventScroll: true });
  }

  if (port.saveJot) {
    const talk = iphoneButton(document, t("说点什么", "Say something"), () => { if (!saving) jot(); }, "is-primary ip-life-talk", "mic");
    footer.append(talk);
  }
  function render(snapshot: DesktopSnapshot) {
    const state = snapshot.autoDiary;
    const key = JSON.stringify([state, snapshot.autoDiaryEnabled, snapshot.isXiaoecho, snapshot.modelAvailable]);
    if (last === key) return;
    last = key;
    status.replaceChildren();
    const action = (label: string, perform: () => Promise<unknown>) => {
      const button = iphoneButton(document, label, () => {
        button.disabled = true;
        void perform().catch(ctx.error).finally(() => { button.disabled = false; });
      }, "is-text");
      status.append(button);
    };
    const models = () => action(t("配置模型", "Set up model"), () => host.openLegacy("providers"));
    if (state.state === "off" && !snapshot.autoDiaryEnabled && port.setAutoDiary) {
      if (host.app.loadLocalStorage(promptKey)) return;
      host.app.saveLocalStorage(promptKey, true);
      status.append(el(document, "span", "ip-life-prompt", t("每天自动写日记", "Daily auto-journal")));
      if (snapshot.modelAvailable === false) models();
      else {
        action(t("开启", "Enable"), () => port.setAutoDiary!(true));
        if (snapshot.isXiaoecho) status.append(el(document, "span", "", t("小 echo 会消耗点数", "Using Little Echo costs points")));
      }
      return;
    }
    if (!("day" in state)) return;
    const day = state.day === shiftDay(localTodoDate(new Date()), -1) ? t("昨天", "Yesterday") : state.day;
    if (state.state === "running") {
      status.append(iphoneIcon(document, "loader-circle"), t(`正在补写${day}的日记…`, `Completing journal · ${day}…`));
    } else if (state.state === "failed") {
      status.append(t(`${day}的日记未能生成`, `Could not generate journal · ${day}`));
      if (snapshot.modelAvailable === false) models();
      else if (port.retryAutoDiary) action(t("重试", "Retry"), () => port.retryAutoDiary!(state.day));
    } else {
      status.append(t(`${day}的日记已补写`, `Journal completed · ${day}`));
      action(t("查看", "View"), async () => {
        await host.openNote(state.path);
        await port.dismissAutoDiaryStatus?.();
        if (key === last) status.replaceChildren();
      });
      status.lastElementChild?.firstElementChild?.append(iphoneIcon(document, "chevron-right"));
    }
  }
  return { status, footer, render,
    show(active: boolean) {
      footer.hidden = !active || !port.saveJot;
      if (!active && status.querySelector(".ip-life-prompt")) status.replaceChildren();
    },
    dispose() { disposed = true; }
  };
}
