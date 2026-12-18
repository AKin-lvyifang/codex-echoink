import { Notice, requestUrl, type App, type Plugin } from "obsidian";
import { ownedEl, ownedFragment } from "./owned-dom";

const marker = "--echoink-styles-loaded";

// Obsidian exposes these at runtime. Unlike the *AndSave variants, they leave
// the user's list of enabled plugins intact.
interface PluginManager {
  disablePlugin(id: string): Promise<void>;
  enablePlugin(id: string): Promise<boolean>;
}

export function registerStylesheetCheck(plugin: Plugin, language: string): void {
  const { app } = plugin;
  const document = app.workspace.containerEl.ownerDocument;
  const win = document.defaultView;
  if (!win) return;
  let disposed = false;
  let timer: number | undefined;
  let notice: Notice | undefined;
  plugin.register(() => {
    disposed = true;
    win.clearTimeout(timer);
    notice?.hide();
  });

  app.workspace.onLayoutReady(() => {
    if (disposed) return;
    // On first enable the host can still be reading styles.css after onload.
    timer = win.setTimeout(() => {
      if (win.getComputedStyle(document.body).getPropertyValue(marker).trim() === "1") return;
      notice = showRepairNotice(plugin, document, language === "en", () => disposed);
    }, 1000);
  });
}

function showRepairNotice(plugin: Plugin, document: Document, english: boolean, disposed: () => boolean): Notice {
  const { app, manifest } = plugin;
  const fragment = ownedFragment(document);
  const message = ownedEl(document, "span");
  message.textContent = english ? "EchoInk styles are incomplete." : "EchoInk 样式文件下载不完整";
  const button = ownedEl(document, "button");
  button.textContent = english ? "Repair" : "修复";
  fragment.append(message, " ", button);
  const notice = new Notice(fragment, 0);

  const repair = async () => {
    button.disabled = true;
    button.textContent = english ? "Repairing…" : "修复中…";
    const failure = english
      ? "Check your connection and try again later, or reinstall EchoInk in Community plugins."
      : "网络不稳，稍后再试，或在第三方插件里卸载重装";
    const { version, dir, id } = manifest;
    const manager = (app as App & { plugins?: PluginManager }).plugins;
    try {
      if (!dir || !manager?.disablePlugin || !manager.enablePlugin) throw new Error("Plugin unavailable");
      const url = `https://github.com/AKin-lvyifang/codex-echoink/releases/download/${encodeURIComponent(version)}/styles.css`;
      const response = await requestUrl({ url });
      if (disposed()) return;
      const css = response.text;
      if (response.status !== 200 || !css.trimEnd().endsWith(`body { ${marker}: 1; }`)) {
        throw new Error("Incomplete stylesheet");
      }
      await app.vault.adapter.write(`${dir}/styles.css`, css);
    } catch {
      if (disposed()) return;
      message.textContent = failure;
      button.disabled = false;
      button.textContent = english ? "Repair" : "修复";
      return;
    }

    if (disposed()) return;
    // Disabling disposes this notice and plugin instance, even if enabling fails.
    try {
      await manager.disablePlugin(id);
      if (!await manager.enablePlugin(id)) throw new Error("Plugin reload failed");
      new Notice(english ? "EchoInk styles repaired. Plugin reloaded." : "已修复，重新加载插件");
    } catch {
      notice.hide();
      new Notice(failure);
    }
  };
  button.onclick = event => {
    event.stopPropagation();
    if (!disposed() && !button.disabled) void repair();
  };
  return notice;
}
