import type { App } from "obsidian";
import { installObsidianDom } from "./obsidian-dom";

export const Platform = { isDesktopApp: true, isMobile: false };
export class Notice { constructor(_message: string) {} }
export function setIcon(_element: HTMLElement, _icon: string): void {}
export function displayTooltip(_element: HTMLElement, _message: string): void {}

type ElementOptions = { cls?: string; text?: string; attr?: Record<string, string | number | boolean> };

/** Only provide the Obsidian convenience methods used by the browser fixtures. */
export function installOriginHostDom(owner: Document): void {
  const create = function (this: HTMLElement, tag: string, options: ElementOptions = {}) {
    const element = this.ownerDocument.createElement(tag);
    if (options.cls) element.className = options.cls;
    if (options.text) element.textContent = options.text;
    for (const [name, value] of Object.entries(options.attr ?? {})) element.setAttribute(name, String(value));
    this.appendChild(element);
    return element;
  };
  const window = owner.defaultView!;
  installObsidianDom(window);
  Object.assign(window.HTMLElement.prototype, {
    empty(this: HTMLElement) { this.replaceChildren(); },
    setCssProps(this: HTMLElement, props: Record<string, string>) {
      for (const [name, value] of Object.entries(props)) this.style.setProperty(name, value);
    },
    addClass(this: HTMLElement, ...tokens: string[]) { this.classList.add(...tokens); },
    setAttr(this: HTMLElement, name: string, value: string | number | boolean) { this.setAttribute(name, String(value)); },
    createEl: create,
    createDiv(this: HTMLElement, options?: ElementOptions) { return create.call(this, "div", options); },
    createSpan(this: HTMLElement, options?: ElementOptions) { return create.call(this, "span", options); }
  });
}

/** Obsidian row shell only; Origin controls and browser DOM stay real. */
export class Setting {
  readonly settingEl: HTMLElement;
  readonly controlEl: HTMLElement;
  readonly infoEl: HTMLElement;
  readonly nameEl: HTMLElement;
  readonly descEl: HTMLElement;
  constructor(parent: HTMLElement) {
    const owner = parent.ownerDocument;
    this.settingEl = owner.createElement("div"); this.settingEl.className = "setting-item";
    this.infoEl = owner.createElement("div"); this.infoEl.className = "setting-item-info";
    this.nameEl = owner.createElement("div"); this.nameEl.className = "setting-item-name";
    this.descEl = owner.createElement("div"); this.descEl.className = "setting-item-description";
    this.controlEl = owner.createElement("div"); this.controlEl.className = "setting-item-control";
    this.infoEl.append(this.nameEl, this.descEl);
    this.settingEl.append(this.infoEl, this.controlEl); parent.append(this.settingEl);
  }
  setName(name: string): this { this.nameEl.textContent = name; return this; }
  setDesc(description: string): this { this.descEl.textContent = description; return this; }
}

/** Browser-only host fixture. Native Obsidian acceptance remains separate. */
export class Scope {
  private readonly handlers = new Map<string, (event: KeyboardEvent) => unknown>();
  constructor(private readonly parent?: Scope) {}
  register(_modifiers: unknown, key: string, callback: (event: KeyboardEvent) => unknown) {
    this.handlers.set(key, callback);
  }
  dispatch(event: KeyboardEvent): unknown {
    const handler = this.handlers.get(event.key);
    return handler ? handler(event) : this.parent?.dispatch(event);
  }
}

/** Model the verified host order: early window capture dispatches active Scope. */
export function createOriginSelectHostFixture(ownerWindow: Window) {
  const base = new Scope();
  let current = base;
  const stack: Scope[] = [];
  let escapes = 0;
  base.register(null, "Escape", () => { escapes++; return false; });
  const keymap = {
    pushScope(scope: Scope) { stack.push(current); current = scope; },
    popScope(scope: Scope) {
      if (current === scope) current = stack.pop() ?? base;
      else { const index = stack.indexOf(scope); if (index >= 0) stack.splice(index, 1); }
    }
  };
  const onKey = (event: KeyboardEvent) => {
    if (current.dispatch(event) === false) { event.preventDefault(); event.stopPropagation(); }
  };
  ownerWindow.addEventListener("keydown", onKey, true);
  return {
    app: { keymap, scope: base } as unknown as Pick<App, "keymap" | "scope">,
    dispatch(event: KeyboardEvent) { onKey(event); },
    get depth() { return stack.length; },
    get escapes() { return escapes; },
    dispose() { ownerWindow.removeEventListener("keydown", onKey, true); }
  };
}
