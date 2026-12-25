import type { AgentSettingsService, SettingsCard, SettingsDestination, SettingsRow } from "../../plugin/agent-settings";
import { WORKBENCH_NAVIGATION_IDS } from "../../settings/workbench-navigation-settings";

const states = { denied: "fail", cancelled: "no", unchanged: "ok", not_saved: "fail", saved: "ok", partial: "ok", unverified: "fail" } as const;
type Outcome = keyof typeof states;

/** A tool result is display evidence only. The live broker owns all actions, including retry. */
export type SettingsReceipt = Readonly<Omit<SettingsCard, "outcome" | "state" | "retryable" | "rows"> & {
  outcome: Outcome;
  state: typeof states[Outcome];
  rows: readonly Readonly<SettingsRow>[];
}>;

export function isSettingsTool(name: string): boolean {
  return name === "settings_read" || name === "settings_update";
}

// Keep the history boundary independent of the active plugin, UI assets and current PRO access.
// Broadening the write registry must not implicitly expose a new setting in historical messages.
const toggles = new Set(["autoOpenHome", "autoOpen", "selectionAsk", "finance", "englishDiary", "pdfReading", "noteComments",
  "experts", "todoReminders", "quickChat", "dreamEnabled", ...WORKBENCH_NAVIGATION_IDS.map(id => "show:" + id)]);
const destinations = new Set<SettingsDestination>(["models", "proxy", "account", "sync", "composer", "employeeApproval", "knowledge",
  "journal", "inlineAgent", "memory", "quickChat", "weather", "life", "modules", "appearance", "obsidianAppearance", "todoReminders", "general"]);
const cardKeys = new Set(["source", "state", "outcome", "rows", "message", "destination", "saved", "effective", "retryable"]);
const rowKeys = new Set(["key", "name", "before", "after", "beforeText", "afterText", "issue", "destination"]);
const readKeys = new Set(["key", "name", "value", "effective", "options", "requiresPro"]);
function valueFor(key: string, value: unknown): value is SettingsRow["before"] {
  if (key === "autoArchiveDays") return typeof value === "number" && [0, 7, 14, 30, 90].includes(value);
  if (key === "dreamRunsPerDay") return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 6;
  if (key === "colorTheme") return value === "minimal" || value === "highlighter" || value === "manifesto";
  if (key === "settingsLanguage") return value === "zh-CN" || value === "en";
  return toggles.has(key) && typeof value === "boolean";
}
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function label(value: unknown): value is string {
  return typeof value === "string" && value.length <= 512 && !!value.trim() && !/\p{Cc}/u.test(value);
}
function destination(value: unknown): value is SettingsDestination | undefined {
  return value === undefined || typeof value === "string" && destinations.has(value as SettingsDestination);
}

/** A successful query has no SettingsCard. Keep its public values, never its untrusted content text. */
export function settingsReadOutput(details: unknown): string | undefined {
  if (!object(details) || details.source !== "echoink-settings" || Object.keys(details).length !== 2
    || !Array.isArray(details.settings) || details.settings.length > 32) return;
  const settings: ReturnType<AgentSettingsService["read"]> = [];
  for (const item of details.settings) {
    if (!object(item) || Object.keys(item).some(k => !readKeys.has(k))) return;
    const { key, name, value, effective, options, requiresPro } = item;
    if (typeof key !== "string" || !label(name) || !valueFor(key, value) || !valueFor(key, effective)
      || !Array.isArray(options) || options.length > 6 || !options.every(option => valueFor(key, option))
      || requiresPro !== undefined && requiresPro !== true) return;
    settings.push({ key, name, value, effective, options, ...(requiresPro ? { requiresPro } : {}) });
  }
  return JSON.stringify({ settings });
}

function receiptRow(value: unknown): Readonly<SettingsRow> | undefined {
  if (!object(value) || Object.keys(value).some(k => !rowKeys.has(k))) return;
  const { key, name, before, after, beforeText, afterText, issue, destination: target } = value;
  if (typeof key !== "string" || !valueFor(key, before) || !valueFor(key, after) || !label(name) || !label(beforeText) || !label(afterText)
    || issue !== undefined && !label(issue) || !destination(target) || target && !issue) return;
  return Object.freeze({ key, name, before, after, beforeText, afterText, ...(issue ? { issue } : {}), ...(target ? { destination: target } : {}) });
}

/** Read structured tool details only. Never parse assistant arguments, content text or approval previews as a receipt. */
export function settingsReceipt(toolName: string, details: unknown): SettingsReceipt | undefined {
  if (!isSettingsTool(toolName) || !object(details) || details.source !== "echoink-settings" || Object.keys(details).some(k => !cardKeys.has(k))) return;
  const { outcome, message, rows, destination: target, saved, effective, retryable } = details;
  if (typeof outcome !== "string" || !Object.hasOwn(states, outcome) || !label(message) || !destination(target)
    || !Array.isArray(rows) || rows.length > toggles.size + 4 || (outcome === "denied") !== (rows.length === 0)
    || toolName === "settings_read" && outcome !== "denied") return;
  const final = outcome as Outcome, state = states[final];
  if (details.state !== state || retryable !== undefined && (final !== "not_saved" || retryable !== true)) return;
  const committed = final === "saved" || final === "partial";
  if ((saved !== undefined || effective !== undefined) && (!committed || saved !== true || effective !== (final === "saved"))) return;
  const projected: Readonly<SettingsRow>[] = [];
  const seen = new Set<string>();
  for (const item of rows) {
    const row = receiptRow(item);
    if (!row || seen.has(row.key) || final === "unchanged" && row.before !== row.after) return;
    seen.add(row.key);
    projected.push(row);
  }
  if (final !== "unverified" && (final === "partial") !== projected.some(row => row.issue)) return;
  if (target && final !== "denied" && target !== projected.find(row => row.destination)?.destination) return;
  return Object.freeze({ state, outcome: final, message, rows: Object.freeze(projected),
    ...(target ? { destination: target } : {}), ...(saved ? { saved: true, effective: final === "saved" } : {}) });
}
