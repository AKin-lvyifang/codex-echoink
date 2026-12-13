import { ownedDiv, workspaceDocuments } from "./owned-dom";
import { bindCssParentStates } from "./css-parent-states";
import { galleryComparison } from "../gallery/comparison";
import type { App } from "obsidian";
import { hasProPluginAccess, unavailableCapabilityAccess } from "../membership/access";
import type { CapabilityAccess } from "../membership/types";
import { membershipWebsiteLink } from "../membership/website-links";

export const ECHOINK_COLOR_THEMES = [
  { id: "minimal", zh: "极简黑白", en: "Minimal" },
  { id: "highlighter", zh: "荧光笔记", en: "Highlighter" },
  { id: "manifesto", zh: "黄白宣言", en: "Manifesto" }
] as const;
export type EchoInkColorTheme = typeof ECHOINK_COLOR_THEMES[number]["id"];
export const ECHOINK_THEME_ATTRIBUTE = "data-echoink-theme";
export const ECHOINK_COMPANION_THEME_URL = membershipWebsiteLink("plugin.theme");
export const ECHOINK_APPEARANCE_REFRESH = "echoink-appearance-refresh";

export function effectiveEchoInkColorTheme(value: unknown, access: CapabilityAccess | null | undefined): EchoInkColorTheme {
  const theme = normalizeEchoInkColorTheme(value);
  return theme === "minimal" || hasProPluginAccess(access ?? unavailableCapabilityAccess) ? theme : "minimal";
}

export function normalizeEchoInkColorTheme(value: unknown): EchoInkColorTheme {
  return value === "highlighter" || value === "manifesto" ? value : "minimal";
}

interface CompanionThemeState { readonly active: boolean; readonly gallery: boolean }
interface CompanionThemeObserver {
  state: CompanionThemeState;
  readonly listeners: Set<(state: CompanionThemeState) => void>;
  readonly read: () => CompanionThemeState;
  readonly schedule: () => void;
  dispose(): void;
}
const companionThemeObservers = new WeakMap<Document, CompanionThemeObserver>();

export function readCompanionTheme(doc: Document): CompanionThemeState {
  const style = doc.defaultView?.getComputedStyle(doc.documentElement);
  return { active: style?.getPropertyValue("--echoink-companion-theme").trim() === "1", gallery: style?.getPropertyValue("--echoink-gallery").trim() === "1" };
}

function styleElement(node: EventTarget | null): Element | null {
  return node && "nodeType" in node && node.nodeType === 1 ? node as Element : null;
}

/** Appearance and gallery share one theme observer per owning document. */
export function observeCompanionTheme(doc: Document, listener: (state: CompanionThemeState) => void): {
  current(): CompanionThemeState; read(): CompanionThemeState; schedule(): void; release(): void;
} {
  let existing = companionThemeObservers.get(doc);
  if (!existing) {
    const win = doc.defaultView;
    const listeners = new Set<(state: CompanionThemeState) => void>();
    let timer: number | undefined;
    const read = () => {
      const next = readCompanionTheme(doc);
      if (next.active !== observer.state.active || next.gallery !== observer.state.gallery) {
        observer.state = next;
        for (const notify of listeners) notify(next);
      }
      return observer.state;
    };
    const schedule = () => {
      if (!win || timer !== undefined) return;
      timer = win.setTimeout(() => { timer = undefined; read(); }, 0);
    };
    const observer: CompanionThemeObserver = { state: readCompanionTheme(doc), listeners, read, schedule, dispose: () => {
      styles?.disconnect();
      if (timer !== undefined) win?.clearTimeout(timer);
      doc.removeEventListener("load", loaded, true);
      doc.removeEventListener("visibilitychange", visible);
      win?.removeEventListener("pageshow", visible);
    } };
    const visible = () => { if (doc.visibilityState !== "hidden") schedule(); };
    const loaded = (event: Event) => {
      if (styleElement(event.target)?.matches('link[rel~="stylesheet"]')) schedule();
    };
    const styles = win ? new win.MutationObserver(records => {
      if (records.some(record => record.target === doc.documentElement
        || (styleElement(record.target) ?? record.target.parentElement)?.matches("style,link")
        || Array.from(record.addedNodes).concat(Array.from(record.removedNodes)).some(node => styleElement(node)?.matches("style,link")))) schedule();
    }) : null;
    if (doc.head) styles?.observe(doc.head, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["href", "rel", "media", "disabled"] });
    styles?.observe(doc.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
    doc.addEventListener("load", loaded, true);
    doc.addEventListener("visibilitychange", visible);
    win?.addEventListener("pageshow", visible);
    companionThemeObservers.set(doc, observer);
    observer.schedule();
    existing = observer;
  }
  const observer = existing;
  observer.listeners.add(listener);
  return {
    current: () => observer.state,
    read: observer.read,
    schedule: observer.schedule,
    release() {
      observer.listeners.delete(listener);
      if (!observer.listeners.size && companionThemeObservers.get(doc) === observer) {
        observer.dispose();
        companionThemeObservers.delete(doc);
      }
    }
  };
}

export function documentEchoInkColorTheme(doc: Document, value: unknown, access: CapabilityAccess | null | undefined): EchoInkColorTheme | "host" {
  return readCompanionTheme(doc).active ? effectiveEchoInkColorTheme(value, access) : "host";
}

/** Read the companion stylesheet actually loaded in this document, without private APIs. */
export function refreshCompanionThemeRecommendations(doc: Document, active = readCompanionTheme(doc).active): void {
  doc.querySelectorAll<HTMLElement>("[data-echoink-theme-recommendation]").forEach(node => { if (node.hidden !== active) node.hidden = active; });
}

export function renderCompanionThemeRecommendation(container: HTMLElement, zh: boolean, configDir: string): void {
  const doc = container.ownerDocument;
  const note = ownedDiv(doc);
  note.className = "echoink-theme-recommendation";
  note.dataset.echoinkThemeRecommendation = "";
  // Settings pages can be built before their container is mounted.
  note.hidden = readCompanionTheme(doc).active;
  note.createSpan({ cls: "echoink-theme-required", text: zh ? "安装配套主题后生效 · " : "Install the companion theme to enable appearance choices · " });
  const title = note.createEl("a");
  title.href = ECHOINK_COMPANION_THEME_URL; title.target = "_blank"; title.rel = "noopener noreferrer";
  title.textContent = zh ? "下载 echoink-theme" : "Download echoink-theme";
  const details = note.createEl("details");
  const summary = details.createEl("summary");
  summary.textContent = zh ? "安装说明" : "Installation";
  const text = details.createEl("p");
  text.textContent = zh
    ? `将 echoink-theme 文件夹放入当前库的 ${configDir}/themes/，再到 Obsidian 设置 → 外观 → 主题中选择 echoink-theme。主题尚未上架。`
    : `Place the echoink-theme folder in this vault’s ${configDir}/themes/, then select echoink-theme in Obsidian Settings → Appearance → Themes. It is not listed in the theme directory yet.`;
  const comparison = details.createEl("img"); comparison.src = galleryComparison;
  comparison.alt = zh ? "前后对比：普通插图逐张显示，三张图片组排成一大两小" : "Before and after: separate images versus a three-image gallery";
  comparison.className = "echoink-gallery-comparison";
  const usage = details.createEl("p"); usage.textContent = zh ? "启用新版配套主题后，在笔记编辑器的命令面板中选择“插入图片组”，或选中连续的 2–3 张图片后选择“把选中的图片排成图片组”。手写时以 > [!gallery] 开头，推荐每行一张 > ![[图片.png]]；高度写在开头，如 [!gallery|row|300]。" : "With the current companion theme active, use Insert image gallery in the editor, or select 2–3 consecutive image embeds and run Group selected images. For handwriting, start with > [!gallery] and put each > ![[image.png]] on its own line. Set height in the header, e.g. [!gallery|row|300].";
  container.append(note);
}

/** Theme metadata is window-wide; the companion theme also consumes this attribute. */
export class EchoInkAppearance {
  private readonly bindings = new Map<Document, { release(): void; theme: ReturnType<typeof observeCompanionTheme> }>();
  private readonly presentation = new WeakMap<Document, string>();
  private disposed = false;

  constructor(private readonly app: App, private readonly theme: () => EchoInkColorTheme,
    private readonly access: () => CapabilityAccess | null | undefined = () => undefined) {}

  applyToDocument(doc: Document): void {
    if (this.disposed || doc.defaultView?.closed || !doc.body) return;
    const existing = this.bindings.get(doc);
    const theme = existing?.theme.read() ?? this.bindDocument(doc).current();
    this.applyTheme(doc, theme);
  }

  private applyTheme(doc: Document, theme: CompanionThemeState): void {
    if (this.disposed || !doc.body) return;
    const access = this.access();
    const effective = theme.active ? effectiveEchoInkColorTheme(this.theme(), access) : "host";
    const presentation = `${effective}:${hasProPluginAccess(access ?? unavailableCapabilityAccess)}`;
    if (this.presentation.get(doc) === presentation && doc.body.getAttribute(ECHOINK_THEME_ATTRIBUTE) === effective) return;
    this.presentation.set(doc, presentation);
    refreshCompanionThemeRecommendations(doc, theme.active);
    if (doc.body.getAttribute(ECHOINK_THEME_ATTRIBUTE) !== effective) doc.body.setAttribute(ECHOINK_THEME_ATTRIBUTE, effective);
    doc.querySelectorAll("[data-echoink-appearance-picker]").forEach(picker => {
      const EventConstructor = doc.defaultView?.Event ?? window.Event;
      picker.dispatchEvent(new EventConstructor(ECHOINK_APPEARANCE_REFRESH));
    });
  }

  private bindDocument(doc: Document): ReturnType<typeof observeCompanionTheme> {
    const win = doc.defaultView, stopStates = bindCssParentStates(doc);
    const theme = observeCompanionTheme(doc, state => this.applyTheme(doc, state));
    const release = () => {
      theme.release(); stopStates();
      win?.removeEventListener("pagehide", release);
      doc.body?.removeAttribute(ECHOINK_THEME_ATTRIBUTE);
      this.bindings.delete(doc); this.presentation.delete(doc);
    };
    this.bindings.set(doc, { release, theme });
    win?.addEventListener("pagehide", release, { once: true });
    return theme;
  }

  refresh(): void {
    if (this.disposed) return;
    const documents = workspaceDocuments(this.app.workspace);
    for (const doc of this.bindings.keys()) documents.add(doc);
    for (const doc of documents) this.applyToDocument(doc);
  }

  dispose(): void {
    this.disposed = true;
    this.bindings.forEach(binding => binding.release());
    this.bindings.clear();
  }
}
