import { bindPressFeedback } from "../ui/press-feedback";
import { watchImeComposition } from "../ui/ime-composition";
import { ownedEl } from "../ui/owned-dom";
import { createPortal, flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { CSSProperties, ReactNode } from "react";
import { Scope, type App } from "obsidian";
import { buttonVariants } from "../ui/components/origin/button";
import { cn } from "../ui/components/origin/utils";
import { inputClassName } from "../ui/components/origin/input";
import { Switch } from "../ui/components/origin/switch";
import { Checkbox } from "../ui/components/origin/checkbox";
import { Slider } from "../ui/components/origin/slider";
import { RadioGroup, RadioGroupItem } from "../ui/components/origin/radio-group";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem, SelectGroup, SelectLabel } from "../ui/components/origin/select";
import { OriginPagination } from "../ui/components/origin/pagination";

type ElementOptions = { cls?: string; text?: string; attr?: Record<string, string | number | boolean>; type?: string; value?: string };
type MountedControl = { element: HTMLElement | null; document: Document; dispose(): void };
const mountedControls = new Set<MountedControl>();
const windowCleanup = new Map<Document, () => void>();

function registerControl(control: MountedControl): void {
  const { document } = control;
  mountedControls.add(control);
  if (windowCleanup.has(document)) return;
  const cleanup = () => disposeOriginControls(document.documentElement);
  document.defaultView?.addEventListener("pagehide", cleanup);
  document.defaultView?.addEventListener("beforeunload", cleanup);
  windowCleanup.set(document, cleanup);
}

/** Portals keep the existing DOM hierarchy, labels and direct-child layout. */
function createIsland(parent: HTMLElement) {
  const document = parent.ownerDocument;
  const root = createRoot(new document.defaultView!.DocumentFragment());
  const stopIme = watchImeComposition(parent);
  let disposed = false;
  let cleanup: (() => void) | undefined;
  const control: MountedControl = { element: null, document, dispose() {
    disposed = true;
    stopIme();
    const element = control.element;
    cleanup?.();
    root.unmount();
    // Obsidian may keep a focus target in a closed settings window. Detach
    // our value adapters and React's click delegate from that retired node.
    if (element) {
      element.onclick = null;
      element.onchange = null;
      for (const key of ["value", "disabled", "checked", "indeterminate"]) Reflect.deleteProperty(element, key);
    }
  } };
  registerControl(control);
  return {
    ref: (element: HTMLElement | null) => { control.element = element; },
    render: (node: ReactNode) => { if (!disposed) flushSync(() => root.render(createPortal(node, parent))); },
    onDispose: (onCleanup: () => void) => { cleanup = onCleanup; },
    element: () => control.element!
  };
}

function registerNativeControl(parent: HTMLElement, element: HTMLElement, onDispose?: () => void): void {
  const stopIme = watchImeComposition(parent);
  registerControl({ element, document: parent.ownerDocument, dispose() {
    stopIme();
    try { onDispose?.(); } finally { element.remove(); }
  } });
}

/** Call before empty/remove and on the owning view's close/unload. */
export function disposeOriginControls(container: HTMLElement): void {
  const document = container.ownerDocument;
  for (const control of [...mountedControls].reverse()) {
    if (control.document !== document || !control.element || !container.contains(control.element)) continue;
    mountedControls.delete(control);
    control.dispose();
  }
  if (![...mountedControls].some(control => control.document === document)) {
    const cleanup = windowCleanup.get(document);
    if (cleanup) {
      document.defaultView?.removeEventListener("pagehide", cleanup);
      document.defaultView?.removeEventListener("beforeunload", cleanup);
      windowCleanup.delete(document);
    }
  }
}

function decorate(element: HTMLElement, options: ElementOptions): void {
  if (options.cls) element.classList.add(...options.cls.split(/\s+/u).filter(Boolean));
  for (const [name, value] of Object.entries(options.attr ?? {})) element.setAttribute(name, String(value));
  if (options.text) element.textContent = options.text;
}

/** Uncontrolled native fields preserve the existing input/IME/selection handlers. */
export function createOriginInput(parent: HTMLElement, options: ElementOptions = {}): HTMLInputElement {
  const element = ownedEl(parent.ownerDocument, "input");
  const type = String(options.attr?.type ?? options.type ?? "text");
  element.className = inputClassName(type, "echoink-origin-control");
  element.dataset.slot = "input";
  element.setAttribute("type", type);
  decorate(element, options);
  if (options.value !== undefined) element.value = options.value;
  parent.appendChild(element);
  registerNativeControl(parent, element);
  return element;
}

export function createOriginButton(parent: HTMLElement, options: ElementOptions = {}, onDispose?: () => void): HTMLButtonElement {
  const element = createStaticOriginButton(parent, options);
  registerNativeControl(parent, element, onDispose);
  return element;
}

/** The caller owns the lifetime of buttons in recycled task rows. */
export function createStaticOriginButton(parent: HTMLElement, options: ElementOptions = {}): HTMLButtonElement {
  const button = ownedEl(parent.ownerDocument, "button");
  button.className = cn(buttonVariants({ variant: "outline", className: `echoink-origin-control${options.cls ? "" : " echoink-origin-button"}` }));
  button.type = "button";
  button.dataset.slot = "button";
  decorate(button, options);
  parent.appendChild(button);
  return button;
}

export function createOriginPagination(parent: HTMLElement, page: number, pages: number, onChange: (page: number) => void): HTMLElement {
  const island = createIsland(parent);
  island.render(<OriginPagination page={page} pages={pages} onChange={onChange} navRef={island.ref} />);
  return island.element();
}

export type OriginCheckElement = HTMLButtonElement & { checked: boolean; indeterminate: boolean };

export function createOriginSwitch(parent: HTMLElement, options: ElementOptions = {}) {
  return createOriginCheck(parent, options, "switch");
}

/** The real Radix button owns state; programmatic rollback updates that same control. */
export function createOriginCheck(parent: HTMLElement, options: ElementOptions = {}, kind: "switch" | "checkbox" = "checkbox"): OriginCheckElement {
  const island = createIsland(parent);
  let checked = false;
  let indeterminate = false;
  let disabled = false;
  const onCheckedChange = (value: boolean | "indeterminate") => {
    checked = value === true;
    indeterminate = value === "indeterminate";
    render();
    const element = island.element();
    element.dispatchEvent(new (element.ownerDocument.defaultView!.Event)("change", { bubbles: true }));
  };
  const render = () => island.render(kind === "switch"
    ? <Switch ref={island.ref} className="echoink-origin-control" checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
    : <Checkbox ref={island.ref} className="echoink-origin-control" checked={indeterminate ? "indeterminate" : checked} disabled={disabled} onCheckedChange={onCheckedChange} />);
  render();
  const element = island.element() as OriginCheckElement;
  const row = parent.closest<HTMLElement>(".setting-item, .echoink-life-setting-row");
  if (row) {
    const state = kind === "checkbox" ? "has-origin-checkbox" : "has-origin-switch";
    row.classList.add(state);
    if (kind === "checkbox" && element.parentElement === row) row.classList.add("has-origin-direct-checkbox");
    if (kind === "switch" && element.parentElement?.classList.contains("setting-item-control") && element.parentElement.parentElement === row) row.classList.add("has-origin-direct-switch");
    let disposed = false;
    const syncFocus = () => {
      if (!disposed) row.classList.toggle(`has-origin-${kind}-focus`, Array.from(row.querySelectorAll(`[data-slot="${kind}"]`)).some(control => control.matches(":focus-visible")));
    };
    const feedback = () => queueMicrotask(syncFocus);
    const events = ["focusin", "focusout", "keydown", "pointerdown", "pointerup"];
    for (const event of events) row.addEventListener(event, feedback, true);
    syncFocus();
    island.onDispose(() => {
      disposed = true;
      for (const event of events) row.removeEventListener(event, feedback, true);
      const others = Array.from(row.querySelectorAll(`[data-slot="${kind}"]`)).filter(control => control !== element);
      if (!others.length) row.classList.remove(state);
      if (kind === "checkbox" && !others.some(control => control.parentElement === row)) row.classList.remove("has-origin-direct-checkbox");
      if (kind === "switch" && !others.some(control => control.parentElement?.classList.contains("setting-item-control") && control.parentElement.parentElement === row)) row.classList.remove("has-origin-direct-switch");
      row.classList.toggle(`has-origin-${kind}-focus`, others.some(control => control.matches(":focus-visible")));
    });
  }
  Object.defineProperty(element, "checked", { configurable: true, get: () => checked, set: (value: boolean) => { checked = Boolean(value); render(); } });
  Object.defineProperty(element, "indeterminate", { configurable: true, get: () => indeterminate, set: (value: boolean) => { indeterminate = kind === "checkbox" && Boolean(value); render(); } });
  Object.defineProperty(element, "disabled", { configurable: true, get: () => disabled, set: (value: boolean) => { disabled = Boolean(value); render(); } });
  decorate(element, { ...options, attr: Object.fromEntries(Object.entries(options.attr ?? {}).filter(([key]) => key !== "type" && key !== "role")) });
  return element;
}

export type OriginSelectElement = HTMLButtonElement & { value: string };
export type OriginSelectPresentation = { detail?: string; wrapLabel?: boolean };
type OriginSelectOption = OriginSelectPresentation & { value: string; label: string; disabled?: boolean; renderIcon?: (container: HTMLElement) => void; group?: string };
export function createOriginSelect(parent: HTMLElement, options: ElementOptions,
  choices: readonly OriginSelectOption[], initialValue = "", app?: Pick<App, "keymap" | "scope">) {
  const island = createIsland(parent);
  let value = initialValue || choices[0]?.value || "";
  let disabled = false;
  const items = [...choices];
  let open = false;
  let popupElement: HTMLDivElement | null = null;
  const ownerDocument = parent.ownerDocument;
  let popupPressDispose: (() => void) | undefined;
  const setPopupElement = (element: HTMLDivElement | null) => {
    if (popupElement === element) return;
    popupPressDispose?.(); popupPressDispose = undefined; popupElement = element;
    if (element && parent.closest("[data-echoink-press-scope]")) popupPressDispose = bindPressFeedback(element);
  };
  const onOutsidePointerDown = (event: PointerEvent) => {
    // Radix's outside handler uses the main realm's Node constructor. A node
    // from an independent settings window fails that check. Capture in the
    // owning document also survives a host handler stopping the bubble phase.
    const path = event.composedPath();
    if (path.includes(island.element()) || (popupElement && path.includes(popupElement))) return;
    setOpen(false);
  };
  // Restore Origin/Radix's body portal, explicitly bound to the owning window.
  // Settings' size containment and native scrollport must not clip fixed content.
  const portalHost = parent.ownerDocument.body;
  let popupTheme: CSSProperties = {};
  const capturePopupTheme = () => {
    const computed = parent.ownerDocument.defaultView!.getComputedStyle(island.element());
    const properties = ["--accent", "--accent-bg", "--line", "--bg", "--text", "--soft", "--secondary", "--font-text-size", "--font-interface",
      "--input-shadow", "--input-shadow-hover", "--input-border-width-focus"];
    popupTheme = { ...Object.fromEntries(properties.map((name) => [name, computed.getPropertyValue(name)]).filter(([, value]) => value.trim())),
      fontFamily: computed.fontFamily, colorScheme: computed.colorScheme } as CSSProperties;
  };
  const escapeScope = app ? new Scope(app.scope) : null;
  let scopeActive = false;
  const clearEscapeScope = () => {
    if (!scopeActive || !app || !escapeScope) return;
    app.keymap.popScope(escapeScope);
    scopeActive = false;
  };
  const closePopup = () => {
    setOpen(false);
    const trigger = island.element();
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  };
  escapeScope?.register(null, "Escape", () => {
    closePopup();
    return false;
  });
  const setOpen = (next: boolean) => {
    if (open === next) return;
    clearEscapeScope();
    ownerDocument.removeEventListener("pointerdown", onOutsidePointerDown, true);
    open = next;
    if (next) {
      ownerDocument.addEventListener("pointerdown", onOutsidePointerDown, true);
      capturePopupTheme();
      // Obsidian dispatches its window capture listener through the active
      // Scope first. Match native popovers instead of racing that listener.
      if (app && escapeScope) {
        app.keymap.pushScope(escapeScope);
        scopeActive = true;
      }
    }
    render();
  };
  island.onDispose(() => {
    clearEscapeScope();
    ownerDocument.removeEventListener("pointerdown", onOutsidePointerDown, true);
    popupPressDispose?.(); popupPressDispose = undefined; popupElement = null;
  });
  const emptyValue = "__echoink_empty_selection__";
  const renderLabel = (item: OriginSelectOption, expanded = false) => item.renderIcon || (expanded && item.wrapLabel) ? <span className={`echoink-origin-select-label${expanded && item.wrapLabel ? " is-xiaoecho-model" : ""}`}>
          {item.renderIcon && <span className="echoink-origin-select-icon" aria-hidden="true" ref={(container) => { if (container) { container.replaceChildren(); item.renderIcon!(container); } }} />}
          <span className="echoink-origin-select-text">{item.label}</span>
          {expanded && item.detail && <span className="echoink-origin-select-detail">{item.detail}</span>}
        </span> : item.label;
  const renderItem = (item: OriginSelectOption) => <SelectItem className={`echoink-origin-control${item.wrapLabel ? " is-xiaoecho-model" : ""}`} key={item.value} value={item.value || emptyValue} disabled={item.disabled} textValue={item.label}>{renderLabel(item, true)}</SelectItem>;
  const renderValue = () => { const selected = items.find(item => item.value === value); return selected ? renderLabel(selected) : undefined; };
  const render = () => island.render(<Select value={value || emptyValue} disabled={disabled} open={open} onOpenChange={setOpen} onValueChange={(next) => {
    value = next === emptyValue ? "" : next; render();
    const element = island.element();
    element.dispatchEvent(new (element.ownerDocument.defaultView!.Event)("change", { bubbles: true }));
  }}>
    <SelectTrigger ref={island.ref} className="echoink-origin-control"><SelectValue>{renderValue()}</SelectValue></SelectTrigger>
    <SelectContent ref={setPopupElement} container={portalHost} className={`echoink-origin-control echoink-theme-overlay${parent.closest(".echoink-paper-guide-modal") ? " echoink-paper-guide-select-overlay" : ""}${parent.closest(".echoink-settings-demo,.echoink-settings-modal") && !parent.closest(".echoink-mobile,.echoink-mobile-modal") && !ownerDocument.body.classList.contains("is-mobile") ? " echoink-settings-overlay" : ""}`} position="popper" style={popupTheme}
      onFocusCapture={(event) => {
        const content = event.currentTarget;
        // Radix's fallback focus loop reads the main document. In a detached
        // Obsidian window that loop falls through from the selected item to the
        // listbox; keep its real selected item focused in the owning document.
        if (content.ownerDocument !== document && event.target === content) {
          (content.querySelector<HTMLElement>('[role=option][data-state=checked]:not([data-disabled])')
            ?? content.querySelector<HTMLElement>('[role=option]:not([data-disabled])'))?.focus();
        }
      }}
      onKeyDown={(event) => {
        const content = event.currentTarget;
        if (content.ownerDocument === document || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        const options = Array.from(content.querySelectorAll<HTMLElement>('[role=option]:not([data-disabled])'));
        const current = options.indexOf(content.ownerDocument.activeElement as HTMLElement);
        const index = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1
          : Math.max(0, Math.min(options.length - 1, current + (event.key === "ArrowDown" ? 1 : -1)));
        event.preventDefault();
        options[index]?.focus();
        options[index]?.scrollIntoView({ block: "nearest" });
      }}
      onEscapeKeyDown={(event) => { event.preventDefault(); event.stopPropagation(); closePopup(); }}>
      {Array.from(new Set(items.map(item => item.group ?? ""))).map(group => group
        ? <SelectGroup key={group}><SelectLabel className="echoink-origin-select-group-label">{group}</SelectLabel>{items.filter(item => item.group === group).map(renderItem)}</SelectGroup>
        : items.filter(item => !item.group).map(renderItem))}
    </SelectContent>
  </Select>);
  render();
  const element = island.element() as OriginSelectElement;
  Object.defineProperty(element, "value", { configurable: true, get: () => value, set: (next: string) => { value = next; render(); } });
  Object.defineProperty(element, "disabled", { configurable: true, get: () => disabled, set: (next: boolean) => { disabled = Boolean(next); render(); } });
  decorate(element, options);
  return { element,
    addOption(next: string, label: string, renderIcon?: OriginSelectOption["renderIcon"], group?: string, presentation?: OriginSelectPresentation) { items.push({ value: next, label, renderIcon, group, ...presentation }); if (!value) value = next; render(); },
    setOptionDisabled(next: string, disabled: boolean) { const item = items.find((item) => item.value === next); if (item) { item.disabled = disabled; render(); } }
  };
}

export function createOriginSlider(parent: HTMLElement, options: {
  value: number; min: number; max: number; step: number; label: string;
  onValueChange(value: number): void; onValueCommit(value: number): void;
}) {
  const island = createIsland(parent);
  let value = options.value;
  island.render(<Slider ref={island.ref} className="echoink-origin-control" defaultValue={[value]}
    min={options.min} max={options.max} step={options.step} aria-label={options.label}
    onValueChange={(values) => { value = values[0]; options.onValueChange(value); }}
    onValueCommit={(values) => options.onValueCommit(values[0])} />);
  const element = island.element();
  element.querySelector("[role=slider]")?.setAttribute("aria-label", options.label);
  return element;
}

/** One Root for the whole list; portals keep every item inside its DOM collection. */
export function createOriginRadioGroup(parent: HTMLElement, value: string, label: string, onChange: (value: string) => void) {
  const island = createIsland(parent);
  const items: { parent: HTMLElement; value: string; disabled: boolean; ref: (element: HTMLButtonElement | null) => void }[] = [];
  const render = () => island.render(<RadioGroup ref={island.ref} className="echoink-origin-radio-group" value={value} aria-label={label}
    onKeyDownCapture={(event) => {
      const group = event.currentTarget;
      if (group.ownerDocument === document || !["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const items = Array.from(group.querySelectorAll<HTMLButtonElement>('[data-slot=radio-group-item]:not(:disabled)'));
      const current = items.indexOf(event.target as HTMLButtonElement);
      if (current < 0 || group.ownerDocument.activeElement !== items[current]) return;
      const forward = event.key === "ArrowDown" || event.key === "ArrowRight";
      const index = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
        : (current + (forward ? 1 : -1) + items.length) % items.length;
      event.preventDefault(); event.stopPropagation();
      // Radix's roving-focus and arrow-key ref read the main document. Keep its
      // real radio activation while resolving keyboard focus in this window.
      items[index].focus();
      items[index].click();
    }}
    onValueChange={(next) => { value = next; render(); onChange(next); }}>
    {items.map((item) => createPortal(<RadioGroupItem ref={item.ref} className="echoink-origin-control" value={item.value} disabled={item.disabled} />, item.parent, item.value))}
  </RadioGroup>);
  render();
  return { element: island.element(), addItem(parent: HTMLElement, itemValue: string, disabled: boolean): HTMLButtonElement {
    let element: HTMLButtonElement | null = null;
    items.push({ parent, value: itemValue, disabled, ref: (node) => { element = node; } });
    render();
    return element!;
  } };
}
