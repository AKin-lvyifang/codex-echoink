import { Notice, type App } from "obsidian";
import type CodexForObsidianPlugin from "../../main";
import type { ProposalDestination } from "./conversation-proposals";
import type { DesktopSettingsRoute } from "../../settings/desktop-settings-route";
import type { StoredSession } from "../../settings/settings";
import { conversationUiText } from "./ui-i18n";

type ObsidianSettingsApi = {
  setting?: {
    open?: () => void;
    openTabById?: (id: string) => void;
  };
};

export interface CodexHeaderHost {
  readonly app: App;
  readonly plugin: CodexForObsidianPlugin;
  running: boolean;
  promptEnhancerRunning: boolean;
  inputEl: HTMLTextAreaElement;
  ensureSession(): StoredSession;
  renderToolbar(): void;
  openPluginSettings(): void;
  applyStatus(): void;
}

export function updateInputPlaceholder(host: CodexHeaderHost): void {
  if (!host.inputEl) return;
  host.inputEl.setAttr("placeholder", "");
}

export function applyStatus(host: CodexHeaderHost): void {
  host.renderToolbar();
}

const settingsDestinations: Record<Exclude<ProposalDestination, "composer" | "obsidianAppearance">, DesktopSettingsRoute> = {
  autoArchive: { tab: "agent", focus: "review:auto-archive" },
  models: { tab: "models", focus: "models:services" },
  proxy: { tab: "models", focus: "models:services" },
  account: { tab: "account" },
  sync: { tab: "account", focus: "account:cloud-sync" },
  employeeApproval: { tab: "agent", focus: "agent:employee-approval" },
  knowledge: { tab: "modules", section: "knowledgeBase", focus: "module:knowledge" },
  journal: { tab: "modules", section: "journal", focus: "module:journal" },
  inlineAgent: { tab: "modules", focus: "inline-agent:trigger" },
  memory: { tab: "memory", focus: "general:memory:enabled" },
  quickChat: { tab: "general", focus: "general:quick-chat" },
  weather: { tab: "general", focus: "general:weather" },
  life: { tab: "general", focus: "general:life" },
  modules: { tab: "modules" },
  appearance: { tab: "general", focus: "general:appearance" },
  todoReminders: { tab: "modules", section: "todos", focus: "todo:reminder" },
  general: { tab: "general" }
};

export function openPluginSettings(host: CodexHeaderHost, destination?: ProposalDestination): void {
  if (destination === "composer") {
    const composer = host.inputEl.closest(".codex-input-wrap");
    const permission = composer?.querySelector<HTMLElement>(".codex-permission-control select");
    (permission ?? host.inputEl).focus();
    return;
  }
  const setting = (host.app as unknown as ObsidianSettingsApi).setting;
  if (!setting?.open || !setting?.openTabById) {
    new Notice(conversationUiText(
      host.plugin.settings.settingsLanguage,
      "无法打开插件设置页",
      "Could not open the plugin settings"
    ));
    return;
  }
  setting.open();
  setting.openTabById(destination === "obsidianAppearance" ? "appearance" : host.plugin.manifest.id);
  if (destination && destination !== "obsidianAppearance") {
    host.plugin.prepareDesktopSettingsRoute(settingsDestinations[destination]);
  }
}
