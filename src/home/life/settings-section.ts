import { Notice } from "obsidian";
import type CodexForObsidianPlugin from "../../main";
import { createOriginCheck, createOriginInput } from "../../settings/origin-controls";
import { OriginSetting } from "../../settings/origin-setting";
import { applySettingsRow, createSettingsGroup, createSettingsSection } from "../../settings/settings-v2";
import { localTodoDate, validTodoDate } from "../todo-completions";
import { LIFE_PROFILE_KEYS, normalizeLifeSettings, validExpectedAge, validRetirementAge, type LifeSection, type LifeSettings } from "./settings";
import { lifeModeChoices, lifeSegments } from "./segments";

const saving = new WeakMap<CodexForObsidianPlugin, Promise<void>>();

export function saveLifeSettings(plugin: CodexForObsidianPlugin, change: (current: LifeSettings) => LifeSettings, origin: "local" | "mirror" = "local"): Promise<void> {
  const next = (saving.get(plugin) ?? Promise.resolve()).then(async () => {
    const previous = plugin.settings.workbenchLife;
    const current = previous ?? normalizeLifeSettings();
    const candidate = change(current);
    if (candidate === current) return;
    const updated = { ...candidate, profileUpdatedAt: { ...candidate.profileUpdatedAt } };
    if (origin === "local") for (const key of LIFE_PROFILE_KEYS) {
      if (current[key] !== candidate[key]) updated.profileUpdatedAt[key] = Math.max(Date.now(), current.profileUpdatedAt[key] + 1);
    }
    plugin.settings.workbenchLife = updated;
    try { await plugin.persistPiNativeSettings(); }
    catch (error) {
      if (plugin.settings.workbenchLife === updated) plugin.settings.workbenchLife = previous;
      throw error;
    }
    plugin.notifyHomeSurfacesChanged();
    if (origin === "local") plugin.lifeDeviceMirror?.schedule();
  });
  saving.set(plugin, next.catch(() => {}));
  return next;
}

export function renderLifeSettings(page: HTMLElement, plugin: CodexForObsidianPlugin, zh: boolean): void {
  const section = createSettingsSection(page, { title: zh ? "工作台 Life 模式" : "Workbench Life mode", surface: "group" });
  section.addClass("echoink-life-settings");
  const subgroup = (title: string) => createSettingsGroup(createSettingsSection(section, { title, surface: "group" }));
  const startup = subgroup(zh ? "启动首页" : "Startup");
  const lifespan = subgroup(zh ? "人生刻度" : "Lifespan");
  const row = (group: HTMLElement, name: string) => {
    const setting = new OriginSetting(group).setName(name);
    applySettingsRow(setting);
    return setting.controlEl;
  };
  const current = () => plugin.settings.workbenchLife ?? normalizeLifeSettings();
  const save = (change: (state: LifeSettings) => LifeSettings, redraw: () => void) => {
    void saveLifeSettings(plugin, change).catch(() => {
      redraw();
      new Notice(zh ? "Life 设置未能保存。请重试。" : "Life settings could not be saved. Try again.");
    });
  };
  const defaultLabel = zh ? "打开时显示" : "Open in";
  const segment = lifeSegments(row(startup, defaultLabel), defaultLabel, lifeModeChoices(zh), current().defaultMode, defaultMode => {
    segment.update(defaultMode);
    save(state => ({ ...state, defaultMode }), () => segment.update(current().defaultMode));
  });
  const birthLabel = zh ? "出生日期" : "Birth date";
  const birth = createOriginInput(row(lifespan, birthLabel), { type: "date", value: current().birthDate, attr: { "aria-label": birthLabel, max: localTodoDate(new Date()) } });
  birth.onchange = () => {
    const birthDate = birth.value;
    if (birthDate && (!validTodoDate(birthDate) || birthDate > localTodoDate(new Date()))) {
      birth.value = current().birthDate;
      new Notice(zh ? "出生日期无效。请选择今天或更早的日期。" : "Choose a birth date on or before today.");
      return;
    }
    save(state => ({ ...state, birthDate }), () => { birth.value = current().birthDate; });
  };
  const ageLabel = zh ? "预计年龄" : "Expected lifespan";
  const age = createOriginInput(row(lifespan, ageLabel), { cls: "echoink-life-age-field", type: "number", value: String(current().expectedAge), attr: { "aria-label": ageLabel, min: 2, max: 150, step: 1 } });
  age.onchange = () => {
    const expectedAge = age.valueAsNumber;
    if (!validExpectedAge(expectedAge)) {
      age.value = String(current().expectedAge);
      new Notice(zh ? "预计年龄请输入 2 到 150 岁。" : "Enter an expected lifespan from 2 to 150 years.");
      return;
    }
    save(state => ({ ...state, expectedAge }), () => { age.value = String(current().expectedAge); });
  };
  const retirementLabel = zh ? "退休年龄" : "Retirement age";
  const retirement = createOriginInput(row(lifespan, retirementLabel), { cls: "echoink-life-age-field", type: "number", value: String(current().retirementAge ?? ""),
    attr: { "aria-label": retirementLabel, min: 1, max: 150, step: 1 } });
  retirement.onchange = () => {
    const retirementAge = retirement.value === "" ? null : retirement.valueAsNumber;
    if (retirementAge !== null && !validRetirementAge(retirementAge)) {
      retirement.value = String(current().retirementAge ?? "");
      new Notice(zh ? "请输入 1 到 150 岁，或留空。" : "Enter an age from 1 to 150, or leave it blank.");
      return;
    }
    save(state => ({ ...state, retirementAge }), () => { retirement.value = String(current().retirementAge ?? ""); });
  };
  const choices = subgroup(zh ? "Life 模式展示板块" : "Life sections");
  choices.addClass("echoink-life-section-checks");
  const sections: ReadonlyArray<readonly [readonly LifeSection[], string, string]> = [
    [["followups"], "待跟进", "Follow-ups"], [["persona"], "情绪与日记画像", "Mood and journal persona"],
    [["writing"], "作息与身体", "Writing and health"], [["footprint", "slices"], "年度足迹与生活切面", "Yearly activity and Life at a glance"]
  ];
  for (const [keys, cn, en] of sections) {
    const name = zh ? cn : en;
    const label = choices.createEl("label");
    const check = createOriginCheck(label, { attr: { "aria-label": name } });
    label.createSpan({ text: name });
    check.checked = keys.some(key => current().sections[key]);
    check.onchange = () => {
      const visible = check.checked;
      save(state => ({ ...state, sections: { ...state.sections, ...Object.fromEntries(keys.map(key => [key, visible])) } }), () => { check.checked = keys.some(key => current().sections[key]); });
    };
  }
}
