import type { CodexForObsidianSettings as Settings } from "../settings/settings";
import { ECHOINK_COLOR_THEMES, readCompanionTheme } from "../ui/appearance-theme";
import { WORKBENCH_NAVIGATION } from "../home/workbench-navigation";
import { hasProPluginAccess, unavailableCapabilityAccess } from "../membership/access";
import type CodexForObsidianPlugin from "../main";
import type { PiAgentApprovalIdentity } from "./pi-agent-approval-broker";
import type { EchoInkSettingsStore } from "./settings-store";

export const SETTINGS_READ = "settings_read";
export const SETTINGS_UPDATE = "settings_update";

type Value = string | number | boolean;
export type SettingsDestination = "models" | "proxy" | "account" | "sync" | "composer" | "employeeApproval" | "knowledge"
  | "journal" | "inlineAgent" | "memory" | "quickChat" | "weather" | "life" | "modules" | "appearance" | "obsidianAppearance"
  | "todoReminders" | "general";
export interface SettingChange { key: string; value: Value }
export interface SettingsRow {
  key: string;
  name: string;
  before: Value;
  after: Value;
  beforeText: string;
  afterText: string;
  issue?: string;
  destination?: SettingsDestination;
}
export interface SettingsCard {
  outcome: "review" | "changed" | "saving" | "cancelled" | "unchanged" | "not_saved" | "saved" | "partial" | "unverified" | "denied";
  state: "pending" | "busy" | "ok" | "no" | "fail";
  rows: SettingsRow[];
  message: string;
  destination?: SettingsDestination;
  retryable?: boolean;
  saved?: boolean;
  effective?: boolean;
}
export class SettingsIssue extends Error {
  constructor(message: string, readonly destination?: SettingsDestination) { super(message); }
  english(): string {
    if (!this.destination) return "Invalid setting or value. Review the available options.";
    const locations: Record<SettingsDestination, string> = { models: "Model services", proxy: "Proxy", account: "Account and membership",
      sync: "Cloud sync", composer: "Conversation permissions and mode", employeeApproval: "Agent → Employee approvals", knowledge: "Knowledge",
      journal: "Journal", inlineAgent: "@Agent in notes", memory: "Memory", quickChat: "Quick AI window", weather: "Weather city",
      life: "Workbench Life mode", modules: "Modules", appearance: "Color theme", obsidianAppearance: "Obsidian appearance",
      todoReminders: "To-do reminders", general: "General" };
    if (this.message.startsWith("该模块")) return "This module has no master switch. Hiding its navigation item does not disable it.";
    return `Cannot apply this change. Check Settings → ${locations[this.destination]}. Do not share credentials in chat.`;
  }
}
const redirects: readonly [RegExp, SettingsDestination, string][] = [
  [/proxy|代理/iu, "proxy", "模型 → 代理"],
  [/companyApproval|approval|审批/iu, "employeeApproval", "Agent → 总助 → 员工审批"],
  [/permission|defaultMode|权限|计划模式/iu, "composer", "当前对话输入栏的权限与模式"],
  [/sync|同步/iu, "sync", "账号与会员 → 云同步"],
  [/account|member|会员|账号/iu, "account", "账号与会员"],
  [/api|provider|^key$|token|model|credential|password|baseurl|密钥|模型|凭据/iu, "models", "模型服务"],
  [/folder|binding|knowledgeBase|知识库目录|初始化/iu, "knowledge", "模块 → 知识库"],
  [/diaryOrganizer|日记整理/iu, "journal", "模块 → 日记"],
  [/inlineAgent|正文管家/iu, "inlineAgent", "模块 → @Agent 正文管家"],
  [/memory|记忆/iu, "memory", "记忆"],
  [/hotkey|快捷键/iu, "quickChat", "通用 → 快捷 AI 小窗"],
  [/weather|天气/iu, "weather", "通用 → 天气城市"],
  [/life|birth|人生/iu, "life", "通用 → 工作台 Life 模式"],
  [/theme|dark|lightMode|明暗|深色|浅色/iu, "obsidianAppearance", "Obsidian 设置 → 外观（明暗跟随 Obsidian）"]
];

function unsupported(key: string): never {
  if (/^(?:journal|todos?|knowledge(?:-base|Base)?|review)(?:\.?enabled)?$/iu.test(key)) {
    throw new SettingsIssue("该模块没有总开关。隐藏工作台入口不会关闭功能。", /knowledge/iu.test(key) ? "knowledge" : "modules");
  }
  const [, destination, path] = redirects.find(([pattern]) => pattern.test(key)) ?? [null, "general", "EchoInk 设置"];
  throw new SettingsIssue(`不能代改或读取此项。请前往设置 → ${path}手动操作，请勿在对话中发送密钥。`, destination);
}

interface Setting {
  key: string;
  zh: string;
  en: string;
  values: readonly Value[];
  pro?: boolean;
  get(s: Settings, pro: boolean): Value;
  set(s: Settings, v: Value): void;
}

function toggle(key: string, zh: string, en: string, get: Setting["get"], set: (s: Settings, v: boolean) => void, pro = false): Setting {
  return { key, zh, en, get, set: (s, v) => set(s, v === true), values: [false, true], pro };
}

// External keys are tokens, never object paths. Each setter owns exactly one allowed preference.
const fields: Setting[] = [
  { key: "colorTheme", zh: "配色", en: "Color theme", values: ECHOINK_COLOR_THEMES.map(t => t.id),
    get: s => s.colorTheme, set: (s, v) => { s.colorTheme = v as Settings["colorTheme"]; } },
  { key: "settingsLanguage", zh: "设置语言", en: "Settings language", values: ["zh-CN", "en"],
    get: s => s.settingsLanguage, set: (s, v) => { s.settingsLanguage = v as Settings["settingsLanguage"]; } },
  toggle("autoOpenHome", "启动时打开工作台", "Open workbench on startup", s => s.autoOpenHome, (s, v) => { s.autoOpenHome = v; }),
  toggle("autoOpen", "启动时打开 Agent 侧栏", "Open Agent sidebar on startup", s => s.autoOpen, (s, v) => { s.autoOpen = v; }),
  { key: "autoArchiveDays", zh: "自动归档", en: "Automatically archive", values: [0, 7, 14, 30, 90],
    get: s => s.autoArchiveDays, set: (s, v) => { s.autoArchiveDays = v as Settings["autoArchiveDays"]; } },
  ...WORKBENCH_NAVIGATION.map(entry => toggle(`show:${entry.id}`, `在导航栏显示「${entry.zh}」`, `Show ${entry.en} in navigation`,
    s => !s.workbenchNavigation.hidden.includes(entry.id), (s, visible) => {
      const hidden = s.workbenchNavigation.hidden.filter(id => id !== entry.id);
      if (!visible) hidden.push(entry.id);
      s.workbenchNavigation = { ...s.workbenchNavigation, hidden };
    })),
  toggle("selectionAsk", "选文提问", "Selection Ask", s => s.selectionAsk.enabled, (s, v) => { s.selectionAsk.enabled = v; }),
  toggle("finance", "财务", "Finance", s => s.lifestyle.finance.enabled, (s, v) => { s.lifestyle.finance.enabled = v; }, true),
  toggle("englishDiary", "英文日记", "English diary", s => s.englishDiary.enabled, (s, v) => { s.englishDiary.enabled = v; }, true),
  toggle("pdfReading", "PDF 精读 · 提取", "PDF reading and extraction", s => s.pdfReading.enabled, (s, v) => { s.pdfReading.enabled = v; }, true),
  toggle("noteComments", "笔记评论", "Note comments", s => s.noteComments.enabled, (s, v) => { s.noteComments.enabled = v; }, true),
  toggle("experts", "专家", "Experts", (s, pro) => s.expertsEnabled ?? pro, (s, v) => { s.expertsEnabled = v; }, true),
  toggle("todoReminders", "待办到期提醒", "Remind me when to-dos are due", s => s.todoReminders.enabled, (s, v) => { s.todoReminders.enabled = v; }),
  toggle("quickChat", "快捷 AI 小窗", "Quick AI window", s => s.quickChat.enabled, (s, v) => { s.quickChat.enabled = v; }),
  toggle("dreamEnabled", "空闲时整理记忆（做梦）", "Consolidate memory while idle (Dream)", s => s.memory.dreamEnabled, (s, v) => { s.memory.dreamEnabled = v; }),
  { key: "dreamRunsPerDay", zh: "每日整理次数", en: "Runs per day", values: [1, 2, 3, 4, 5, 6],
    get: s => s.memory.dreamRunsPerDay, set: (s, v) => { s.memory.dreamRunsPerDay = Number(v); } }
];
export const SETTINGS_TOOL_GUIDE = fields.map(f => {
  const values = f.key === "colorTheme" ? ECHOINK_COLOR_THEMES.map(t => t.id + "=" + t.zh + " (" + t.en + ")") : f.values;
  return f.key + " " + f.zh + (values[0] === false ? "" : " " + values.join("/"));
}).join("，");
function field(key: string): Setting { return fields.find(f => f.key === key) ?? unsupported(key); }
function display(key: string, value: Value, en: boolean): string {
  if (typeof value === "boolean") return value ? (en ? "On" : "开启") : (en ? "Off" : "关闭");
  if (key === "colorTheme") return ECHOINK_COLOR_THEMES.find(t => t.id === value)![en ? "en" : "zh"];
  if (key === "settingsLanguage") return value === "en" ? "English" : "中文";
  if (key === "autoArchiveDays" && value === 0) return en ? "Off" : "关闭";
  return String(value) + (key === "autoArchiveDays" ? en ? " days" : " 天" : en ? "/day" : " 次/天");
}
export function parseChanges(raw: unknown): SettingChange[] {
  if (!Array.isArray(raw) || !raw.length || raw.length > fields.length) throw new SettingsIssue("请提供非空的设置修改清单。");
  const seen = new Set<string>();
  return raw.map((item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new SettingsIssue("设置项格式有误。");
    const pair = item as Record<string, unknown>;
    if (typeof pair.key !== "string" || Object.keys(pair).some(k => k !== "key" && k !== "value")) throw new SettingsIssue("设置项格式有误。");
    const entry = field(pair.key);
    if (seen.has(entry.key)) throw new SettingsIssue("同一设置只能提交一次。");
    seen.add(entry.key);
    if (!entry.values.includes(pair.value as Value)) {
      if (entry.key === "colorTheme" && /^(?:dark|light|深色|浅色)$/iu.test(String(pair.value))) unsupported("dark");
      throw new SettingsIssue(`${entry.zh}的可选值为 ${entry.values.join("、")}。`);
    }
    return { key: entry.key, value: pair.value as Value };
  });
}

export class AgentSettingsService {
  constructor(private readonly plugin: CodexForObsidianPlugin, private readonly store: EchoInkSettingsStore) {}
  get english(): boolean { return this.plugin.settings.settingsLanguage === "en"; }
  card(outcome: SettingsCard["outcome"], rows: SettingsRow[], error?: unknown): SettingsCard {
    const n = rows.length, m = rows.filter(row => row.issue).length;
    const text = (zh: string, en: string) => this.english ? en : zh;
    const copy: Record<SettingsCard["outcome"], [SettingsCard["state"], string]> = {
      review: ["pending", text(`确认后将修改以下 ${n} 项设置。`, `Confirm to change the following ${n} settings.`)],
      changed: ["pending", text("设置已有变动，请核对后再确认。", "Settings changed. Review the latest values and confirm again.")],
      saving: ["busy", text("保存中", "Saving")],
      cancelled: ["no", text("已取消，原设置保持不变。", "Cancelled. Your settings are unchanged.")],
      unchanged: ["ok", text("当前已是所需设置，无需修改。", "The requested settings are already in place. No changes needed.")],
      not_saved: ["fail", text("设置未能保存，原设置保持不变。请重试。", "Settings could not be saved. The original values are unchanged. Please retry.")],
      saved: ["ok", text(`${n} 项设置已修改`, `${n} setting${n === 1 ? "" : "s"} changed`)],
      partial: ["ok", text(`设置已保存，${m} 项尚未生效`, `Settings saved, ${m} not yet in effect`)],
      unverified: ["fail", text("保存结果未能核实，请打开设置核对。", "Could not verify the saved values. Open Settings to check.")],
      denied: ["fail", error instanceof SettingsIssue ? text(error.message, error.english()) : text("本次设置操作无法执行，请检查当前设置。", "This action is unavailable. Check Settings.")]
    };
    const [state, message] = copy[outcome];
    const destination = error instanceof SettingsIssue ? error.destination : rows.find(row => row.destination)?.destination;
    return { outcome, state, rows, message, ...(destination ? { destination } : {}),
      ...(outcome === "not_saved" ? { retryable: true } : {}),
      ...(outcome === "saved" || outcome === "partial" ? { saved: true, effective: outcome === "saved" } : {}) };
  }
  private readonly listeners = new Set<(id: PiAgentApprovalIdentity, card: SettingsCard) => void>();
  subscribe(listener: (id: PiAgentApprovalIdentity, card: SettingsCard) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  publish(id: PiAgentApprovalIdentity, card: SettingsCard): void {
    for (const listener of this.listeners) {
      try { listener({ ...id }, structuredClone(card)); } catch { /* The view never owns a write. */ }
    }
  }
  assertWritable(id: string): void {
    const current = this.plugin.getCodexView()?.companyCardAccess(id);
    const draft = this.plugin.settings.taskWorkspace?.replyDrafts[id];
    if ((current?.permission ?? draft?.selectedPermission) === "read-only" || (current?.mode ?? draft?.selectedMode) === "plan") {
      throw new SettingsIssue("当前权限只允许查看设置。", "composer");
    }
  }
  async requestNotificationPermission(rows: SettingsRow[]): Promise<void> {
    if (rows.some(row => row.key === "todoReminders" && row.after === true && !row.before)) {
      await this.plugin.getTodoReminderService().requestPermissionFromApproval();
    }
  }
  private pro(): boolean { return hasProPluginAccess(this.plugin.accountService ?? unavailableCapabilityAccess); }
  private themeActive(): boolean { return readCompanionTheme(this.plugin.app.workspace.containerEl.ownerDocument).active; }
  read(keys?: unknown) {
    if (keys !== undefined && (!Array.isArray(keys) || keys.some(k => typeof k !== "string"))) throw new SettingsIssue("请提供设置名称。");
    const s = this.plugin.settings, pro = this.pro(), en = s.settingsLanguage === "en";
    return (keys?.length ? keys.map((key: string) => field(key)) : fields).map((f: Setting) => {
      const value = f.get(s, pro);
      const effective = f.key === "colorTheme" && (!this.themeActive() || !pro && value !== "minimal") ? "minimal"
        : f.key === "todoReminders" ? value && this.plugin.getTodoReminderService().status().permission === "granted"
          : f.key === "quickChat" ? value && this.plugin.getQuickChatWindowController()?.registration.ok === true
            : f.key === "dreamEnabled" ? value && s.memory.useLongTermMemory : value;
      return { key: f.key, name: en ? f.en : f.zh, value, effective, options: f.values, ...(f.pro ? { requiresPro: true } : {}) };
    });
  }
  plan(changes: SettingChange[], s = this.plugin.settings): SettingsRow[] {
    const pro = this.pro(), en = s.settingsLanguage === "en";
    const next = (key: string) => changes.find(c => c.key === key)?.value ?? field(key).get(s, pro);
    return changes.map(({ key, value }) => {
      const f = field(key);
      if (!f.values.includes(value)) throw new SettingsIssue("设置值无效。");
      if ((f.pro || key === "colorTheme" && value !== "minimal") && !pro) throw new SettingsIssue("此项需要 PRO，未修改。", "account");
      if (key === "colorTheme" && !this.themeActive()) throw new SettingsIssue("请先启用 EchoInk 配套主题。", "appearance");
      if (key === "show:experts" && !next("experts")) throw new SettingsIssue("请先开启专家模块。", "modules");
      if (key.startsWith("dream") && (!s.memory.useLongTermMemory || key === "dreamRunsPerDay" && !next("dreamEnabled"))) throw new SettingsIssue("请先开启长期记忆和空闲时整理记忆。", "memory");
      if (key === "todoReminders" && this.plugin.getTodoReminderService().status().busy) throw new SettingsIssue("待办提醒正在切换，请稍后重试。", "todoReminders");
      const before = f.get(s, pro);
      return { key, name: en ? f.en : f.zh, before, after: value, beforeText: display(key, before, en), afterText: display(key, value, en) };
    });
  }
  async verifyStored(version: unknown): Promise<boolean> {
    return this.verify(parseChanges((version as { changes?: unknown })?.changes));
  }
  async verify(changes: SettingChange[]): Promise<boolean> {
    const saved = await this.store.readAgentSettingsSnapshot(), pro = this.pro();
    return changes.every(({ key, value }) => field(key).get(saved, pro) === value && field(key).get(this.plugin.settings, pro) === value);
  }
  async save(rows: SettingsRow[], check: () => void): Promise<SettingsCard> {
    const changes = rows.map(row => ({ key: row.key, value: row.after }));
    const validate = (s: Settings) => {
      check();
      const latest = this.plan(changes, s);
      if (latest.some((row, i) => row.before !== rows[i].before)) throw new SettingsIssue("设置已经变化，请重新确认。");
    };
    const changed = rows.filter(row => row.before !== row.after);
    const apply = (s: Settings) => {
      for (const row of changed) {
        const entry = field(row.key);
        if (entry.get(s, this.pro()) === row.before) entry.set(s, row.after);
      }
    };
    await this.store.commitAgentSettings(validate, apply);
    const results = rows.map(row => ({ ...row }));
    const en = this.english;
    const p = this.plugin;
    for (const row of results) {
      try {
        if (row.before === row.after) continue;
        switch (row.key) {
          case "colorTheme": p.applyAppearanceTheme(); break;
          case "settingsLanguage": await p.refreshLanguageSurfaces(); break;
          case "finance": await p.lifestyle.applyFinanceEnabled(); break;
          case "englishDiary": p.englishDiary?.applyEnabled(); break;
          case "pdfReading": if (!row.after) p.pdfReading?.api.cancel(); break;
          case "quickChat": {
            const registration = p.applyQuickChatSettings();
            if (row.after && !registration.ok) {
              row.issue = registration.reason === "occupied" ? en ? "The hotkey is already in use. Choose a different one." : "快捷键已被占用。请更换快捷键。"
                : en ? "Hotkey registration failed. Check the shortcut." : "快捷键未能注册。请检查快捷键。";
              row.destination = "quickChat";
            }
            break;
          }
          case "todoReminders": p.getTodoReminderService().applySavedSettings(); break;
        }
      } catch {
        row.issue = row.key === "finance" ? en ? "The ledger could not be initialized. Please retry." : "账本未能初始化。请重试。"
          : en ? "Refresh failed. Reopen the page." : "刷新未完成。请重新打开页面。";
        row.destination = row.key === "finance" ? "modules" : "general";
      }
    }
    try { await p.refreshAgentSettingsSurfaces(changed.map(row => row.key)); }
    catch { for (const row of results) row.issue ??= en ? "Refresh failed. Reopen the page." : "刷新未完成。请重新打开页面。"; }
    const saved = await this.verify(changes);
    for (const row of results) {
      const effective = this.read([row.key])[0].effective;
      if (row.after !== effective && !row.issue) {
        row.issue = row.key === "todoReminders" ? en ? "Notifications are not authorized. Allow Obsidian to send notifications in System Settings." : "系统通知尚未授权。请在系统设置中允许 Obsidian 发送通知。"
          : en ? "Not in effect. Check Settings." : "当前未生效。请前往设置核对。";
        row.destination = row.key === "todoReminders" ? "todoReminders" : "general";
      }
    }
    return this.card(!saved ? "unverified" : results.some(row => row.issue) ? "partial" : "saved", results);
  }
}
