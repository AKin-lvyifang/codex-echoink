import { lifeCopy, type DesktopLifePort, type DesktopSnapshot } from "../../home/life/controls";
import { watchDescription } from "../../home/life/summary-view";
import { validExpectedAge, validRetirementAge, type LifeProfileKey, type LifeSettings } from "../../home/life/settings";
import { localTodoDate, validTodoDate } from "../../home/todo-completions";
import { settingsButton, settingsError, settingsField, settingsGroup, settingsRow, settingsSwitch } from "./settings-elements";
import type { IPhonePageContext } from "./workbench-contract";
import { iphoneElement } from "./workbench-elements";

type SettingsPort = Required<Pick<DesktopLifePort, "setAutoDiary" | "useThisDeviceForAutoDiary" | "setWatch">> & {
  read(): Promise<DesktopSnapshot>;
  saveLifeSettings(settings: LifeSettings): Promise<void>;
};

function supportsSettings(service: unknown): service is SettingsPort {
  return !!service && typeof service === "object" && "saveLifeSettings" in service
    && "setAutoDiary" in service && "useThisDeviceForAutoDiary" in service && "setWatch" in service;
}

export async function renderLifeSettings(ctx: IPhonePageContext, body: HTMLElement) {
  const service = ctx.host.runtime.life;
  const port = supportsSettings(service) ? service : undefined;
  const snapshot = await port?.read().catch(() => null);
  if (!port || !snapshot) {
    settingsError(ctx, body).show("Life 设置暂时无法读取。");
    return;
  }
  const profile = settingsGroup(ctx, body, "人生刻度");
  let current = snapshot.settings;
  const field = (key: LifeProfileKey, name: string, min?: number) => {
    const savedValue = () => String(current[key] ?? "");
    const input = settingsField(ctx, profile, name, savedValue(), () => error.show(), min ? "number" : "date");
    const error = settingsError(ctx, profile);
    if (min) { input.min = String(min); input.max = "150"; input.step = "1"; }
    else input.max = localTodoDate(new Date());
    input.onchange = async () => {
      const next = { ...current };
      let invalid = "";
      if (key === "birthDate") {
        next.birthDate = input.value;
        if (input.validity.badInput || input.value && (!validTodoDate(input.value) || input.value > localTodoDate(new Date()))) {
          invalid = "出生日期无效。请选择今天或更早的日期。";
        }
      } else if (key === "expectedAge") {
        next.expectedAge = input.valueAsNumber;
        if (!validExpectedAge(next.expectedAge)) invalid = "预计年龄请输入 2 到 150 岁。";
      } else {
        next.retirementAge = input.value === "" ? null : input.valueAsNumber;
        if (input.validity.badInput || next.retirementAge !== null && !validRetirementAge(next.retirementAge)) invalid = "请输入 1 到 150 岁，或留空。";
      }
      if (invalid) { input.value = savedValue(); error.show(invalid); return; }
      input.disabled = true;
      input.setAttribute("aria-busy", "true");
      try {
        await port.saveLifeSettings(next);
        // The service assigns fresh timestamps to the fields it saved.
        current = (await port.read()).settings;
        error.show();
      } catch {
        input.value = savedValue();
        error.show("Life 设置未能保存。请重试。");
      } finally { input.disabled = false; input.removeAttribute("aria-busy"); }
    };
  };
  field("birthDate", "出生日期");
  field("expectedAge", "预计年龄", 2);
  field("retirementAge", "退休年龄", 1);

  const diary = settingsGroup(ctx, body, "自动日记");
  const renderDiary = (state: DesktopSnapshot) => {
    diary.replaceChildren();
    const enabled = !!state.autoDiaryEnabled, missing = state.modelAvailable === false;
    const row = settingsRow(ctx, diary, "每天自动写日记", {
      detail: missing ? "没有可用模型。" : state.isXiaoecho ? "小 echo 会消耗点数。" : undefined
    });
    const update = async (action: () => Promise<void>) => {
      toggle.disabled = true;
      if (claim) claim.disabled = true;
      diary.setAttribute("aria-busy", "true");
      try { await action(); renderDiary(await port.read()); }
      catch {
        toggle.disabled = false;
        if (claim) claim.disabled = false;
        error.show("自动日记设置未能保存。请重试。");
      } finally { diary.removeAttribute("aria-busy"); }
    };
    const toggle = settingsSwitch(ctx, diary, "每天自动写日记", () => enabled, next => update(() => port.setAutoDiary(next)), undefined, row);
    toggle.disabled = missing && !enabled;
    if (missing) settingsRow(ctx, diary, "配置模型", { action: () => ctx.host.openLegacy("providers") });
    let claim: HTMLButtonElement | undefined;
    if (enabled && !state.isAutoDiaryWriter && !missing) {
      const device = settingsRow(ctx, diary, "写入设备", { detail: "由其他设备整理" });
      claim = settingsButton(ctx, "改由本机补写", () => { void update(() => port.useThisDeviceForAutoDiary()); });
      device.append(claim);
    } else if (enabled) {
      settingsRow(ctx, diary, "写入设备", { value: state.isAutoDiaryWriter ? "由本机整理" : "由其他设备整理" });
    }
    const error = settingsError(ctx, diary);
  };
  renderDiary(snapshot);

  if (snapshot.watch.state === "locked") return;
  const watch = settingsGroup(ctx, body, "今日关注");
  const renderWatch = (state: DesktopSnapshot) => {
    watch.replaceChildren();
    const enabled = state.settings.watchEnabled, missing = !state.modelAvailable;
    const row = settingsRow(ctx, watch, "每天挑选新闻", { detail: missing ? "没有可用模型。" : undefined });
    const toggle = settingsSwitch(ctx, watch, "每天挑选新闻", () => enabled, async on => {
      watch.setAttribute("aria-busy", "true");
      try {
        await port.setWatch(on);
        const saved = await port.read();
        current = saved.settings;
        renderWatch(saved);
      } catch { error.show("今日关注设置未能保存。请重试。"); }
      finally { watch.removeAttribute("aria-busy"); }
    }, undefined, row);
    toggle.disabled = missing && !enabled;
    watch.append(iphoneElement(ctx.document, "div", "ip-settings-field ip-settings-detail",
      watchDescription(lifeCopy(ctx.host.settings().settingsLanguage), state.isXiaoecho)));
    if (missing) settingsRow(ctx, watch, "配置模型", { action: () => ctx.host.openLegacy("providers") });
    const error = settingsError(ctx, watch);
  };
  renderWatch(snapshot);
}
