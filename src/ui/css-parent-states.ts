interface ParentState {
  readonly className: string;
  readonly targets: string;
  readonly relation: string;
  readonly within?: string;
}

const settings = ".echoink-settings-demo,.echoink-settings-page";
// These are the plugin's parent states, rather than a general CSS selector
// polyfill. Owners can add/remove their children and native/Radix controls;
// this document binding keeps the corresponding parent class in sync.
export const CSS_PARENT_STATES: readonly ParentState[] = [
  { className: "has-echoink-checked-control", targets: ".echoink-agent-editor-preset,.echoink-agent-editor-avatar-option,.echoink-agent-editor-style-card,.echoink-generation-output-segment,.echoink-agent-approval-choice,.echoink-module-owner-option", relation: "[data-state=checked]" },
  { className: "has-echoink-visible-focus", targets: ".echoink-agent-editor-preset,.echoink-agent-editor-avatar-option,.echoink-agent-editor-style-card,.echoink-module-drawer-header,.echoink-generation-output-segment,.echoink-agent-approval-choice,.echoink-module-owner-option", relation: ":focus-visible" },
  { className: "has-echoink-host-status-bar", targets: "body", relation: ".status-bar" },
  { className: "has-echoink-dream-action", targets: ".setting-item", relation: '[data-echoink-focus-key="general:memory:dream-now"]', within: settings },
  { className: "has-echoink-message-tail", targets: ".codex-messages", relation: "> [data-message-tail]:not([hidden])" },
  { className: "has-echoink-form", targets: ".echoink-life-setting-row", relation: "form" },
  { className: "has-echoink-selected-radio", targets: ".echoink-generation-template-card", relation: '[role="radio"][data-state="checked"]' },
  { className: "has-echoink-template-edit", targets: ".echoink-generation-template-card", relation: ".echoink-generation-template-edit" },
  { className: "has-echoink-annotation", targets: ".codex-attachments", relation: ".echoink-composer-annotation-slot" },
  { className: "has-echoink-help-trigger", targets: ".setting-item-name", relation: "> .echoink-settings-help-trigger", within: settings },
  { className: "has-echoink-navigation-help", targets: ".echoink-settings-navigation-title", relation: "> .echoink-settings-help" },
  { className: "has-echoink-provider-delete", targets: ".codex-provider-modal-footer", relation: ".codex-provider-detail-delete" },
  { className: "has-echoink-search-results", targets: "[data-resource-group]", relation: ".codex-resource-row:not(.is-search-hidden)", within: settings },
  { className: "has-echoink-active-resource", targets: ".codex-resource-row", relation: ".codex-resource-row-open:is(:hover, :focus-visible)" },
  { className: "has-echoink-active-provider", targets: ".codex-provider-saved-row", relation: ".codex-provider-saved-identity:is(:hover, :focus-visible)" },
  { className: "has-echoink-checked-input", targets: ".echoink-theme-choice", relation: "> input:checked" },
  { className: "has-echoink-enabled-input", targets: ".echoink-theme-choice", relation: "> input:not(:disabled)" },
  { className: "has-echoink-focused-input", targets: ".echoink-theme-choice", relation: "> input:focus-visible" },
  { className: "has-echoink-provider-help", targets: ".codex-provider-modal-label", relation: "> .echoink-provider-form-help" },
  { className: "has-echoink-mcp-help", targets: ".codex-mcp-server-label", relation: "> .echoink-mcp-form-help" },
  { className: "has-echoink-profile-editor", targets: ".echoink-profile-row", relation: "> .echoink-profile-edit" },
  { className: "has-echoink-settings-switch", targets: ".setting-row", relation: "> .setting-controls > .settings-switch", within: settings },
  { className: "has-echoink-inline-confirm", targets: ".echoink-settings-compact-row,.echoink-mcp-binding", relation: "> .echoink-settings-inline-confirm" },
  { className: "has-echoink-textarea", targets: ".codex-mcp-server-field", relation: "textarea" },
  { className: "has-echoink-agent-page", targets: ".echoink-ipad-page", relation: ".pd-agent-page" },
  { className: "has-echoink-hovered-ipad-skill", targets: ".pd-cap-skill-row", relation: ".pd-cap-skill-main:hover" },
  { className: "has-echoink-hidden-ipad-back", targets: ".echoink-ipad-header", relation: "> .echoink-ipad-back[hidden]" },
  { className: "has-echoink-focused-ipad-switch", targets: ".pd-settings-row", relation: "> .pd-settings-switch:focus-visible" },
  { className: "has-echoink-ipad-legacy", targets: ".echoink-ipad-content", relation: "> .pd-settings-legacy" },
  { className: "has-echoink-root-ipad-header", targets: ".echoink-ipad-page", relation: "> .echoink-ipad-header > .echoink-ipad-back[hidden]" },
  { className: "has-echoink-ipad-agent-form", targets: ".echoink-ipad-page", relation: "> .echoink-ipad-content > .pd-agent-form" },
  { className: "has-echoink-later-iphone-skill", targets: ".ip-cap-skill-row", relation: "~ .ip-cap-skill-row" },
  { className: "has-echoink-hovered-iphone-skill", targets: ".ip-cap-skill-row", relation: ".ip-cap-skill-main:hover" },
  { className: "has-echoink-focused-iphone-skill", targets: ".ip-cap-skill-row", relation: ".ip-cap-skill-main:focus-visible" },
  { className: "has-echoink-iphone-legacy-page", targets: ".eis-page", relation: "> .eis-scroll > .eis-content > .ip-legacy" },
  { className: "has-echoink-iphone-legacy", targets: ".eis-content", relation: "> .ip-legacy" },
  { className: "has-echoink-iphone-task", targets: ".eis-page", relation: ".ip-task-detail" },
  { className: "has-echoink-later-iphone-row", targets: ".ip-settings-row", relation: "~ .ip-settings-row" },
  { className: "has-echoink-iphone-setting-name", targets: ".ip-settings-label", relation: ".ip-settings-name" },
  { className: "has-echoink-iphone-agent-form", targets: ".eis-page", relation: "> .eis-scroll > .eis-content > .ip-agent-form" },
  { className: "has-echoink-empty-running-message", targets: ".codex-virtual-row", relation: "> .codex-message-empty-running:not(.has-agent-header)" },
  { className: "has-echoink-open-combobox", targets: ".codex-provider-modal-content,.codex-provider-modal-form", relation: ".codex-provider-combobox.is-open" },
  { className: "has-echoink-direct-svg", targets: '[data-slot="button"]', relation: "> svg", within: ".echoink-home-magic-ui" },
  { className: "has-echoink-delete-button", targets: ".echoink-settings-inline-confirm,.modal.echoink-theme-boundary", relation: ".echoink-delete-button" },
  { className: "has-echoink-turn-navigation", targets: ".codex-messages-shell", relation: "> .codex-turn-nav-mount:not([hidden])" },
  { className: "has-echoink-focused-interaction", targets: ".codex-interaction-option", relation: ".codex-interaction-option-control:focus-visible" },
  { className: "has-echoink-settings-modal", targets: "body", relation: ".modal.mod-settings" },
  { className: "has-echoink-disabled-input", targets: ".echoink-theme-choice", relation: "> input:disabled" },
  { className: "has-echoink-segments", targets: ".section-heading", relation: "> .segments", within: ".echoink-account" },
  { className: "has-echoink-second-segment", targets: ".echoink-finance-segment", relation: "> button:nth-child(2)[aria-pressed=true]" },
];

const All = 15, Tree = 1, Focus = 2, Hover = 4, Input = 8;
interface IndexedState extends ParentState { readonly mask: number }
const classIndex = new Map<string, IndexedState[]>();
const attributeIndex = new Map<string, IndexedState[]>();
const bodyStates: IndexedState[] = [];
const boundaryClasses = new Set<string>();
const siblingClasses = new Set<string>();
const managedClasses = new Set<string>();
const collectSelectors: string[] = [];
const hostSelector = ".status-bar,.modal.mod-settings";
for (const state of CSS_PARENT_STATES) {
  const indexed = { ...state, mask: Tree | (state.relation.includes(":focus-visible") ? Focus : 0)
    | (state.relation.includes(":hover") ? Hover : 0) | (state.relation.includes(":checked") ? Input : 0) };
  managedClasses.add(state.className);
  if (state.targets === "body") { bodyStates.push(indexed); continue; }
  for (const within of state.within?.split(",") ?? []) boundaryClasses.add(within.slice(1));
  for (const target of state.targets.split(",")) {
    collectSelectors.push(state.within ? `:is(${state.within}) ${target}` : target);
    if (target.startsWith("[")) {
      const key = target.slice(1).split(/[=\]]/u)[0];
      attributeIndex.set(key, [...(attributeIndex.get(key) ?? []), indexed]);
    } else {
      const key = target.split(".").at(-1)!;
      classIndex.set(key, [...(classIndex.get(key) ?? []), indexed]);
      if (state.relation.startsWith("~") || state.relation.startsWith("+")) siblingClasses.add(key);
    }
  }
}
const collectSelector = collectSelectors.join(",");
const managedSelector = [...managedClasses].map(name => `.${name}`).join(",");

function asElement(node: EventTarget | null): Element | null {
  return node && "nodeType" in node && node.nodeType === 1 ? node as Element : null;
}

function* outerRoots(roots: ReadonlySet<Element>): Generator<Element> {
  for (const root of roots) {
    let parent = root.parentElement;
    while (parent && !roots.has(parent)) parent = parent.parentElement;
    if (!parent) yield root;
  }
}

function hasRelation(element: Element, relation: string): boolean {
  const selector = relation.trim();
  if (selector.startsWith("~") || selector.startsWith("+")) {
    for (let sibling = element.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
      if (sibling.matches(selector.slice(1).trim())) return true;
      if (selector.startsWith("+")) break;
    }
    return false;
  }
  return element.querySelector(selector.startsWith(">") ? `:scope ${selector}` : selector) !== null;
}

/** One binding per owning document; released with the plugin or its window. */
export function bindCssParentStates(doc: Document): () => void {
  const win = doc.defaultView;
  if (!win) return () => {};
  const applied = new Map<Element, Set<IndexedState>>();
  const pending = new Map<Element, number>();
  let scheduled = false, disposed = false;
  const hasIndexedTarget = (element: Element) => Array.from(element.classList).some(name => classIndex.has(name))
    || [...attributeIndex.keys()].some(name => element.hasAttribute(name));
  const mark = (element: Element, mask: number) => {
    if (element === doc.body || applied.has(element) || hasIndexedTarget(element)) {
      pending.set(element, (pending.get(element) ?? 0) | mask);
    }
  };
  const markHost = () => { if (doc.body) mark(doc.body, Tree); };
  const markAncestors = (element: Element | null, mask: number, visited?: Set<Element>) => {
    for (let node = element; node && node !== doc.body; node = node.parentElement) {
      if (visited?.has(node)) return;
      visited?.add(node);
      mark(node, mask);
    }
  };
  const markSiblings = (element: Element) => {
    for (const child of Array.from(element.children)) {
      if (Array.from(child.classList).some(name => siblingClasses.has(name))) mark(child, Tree);
    }
  };
  const collect = (root: Element) => {
    mark(root, All);
    if (root.childElementCount) root.querySelectorAll(collectSelector).forEach(element => mark(element, All));
  };
  const forget = (element: Element) => {
    if (!element.isConnected || element.ownerDocument === doc) {
      for (const state of applied.get(element) ?? []) element.classList.remove(state.className);
    }
    applied.delete(element);
  };
  const refresh = () => {
    if (disposed) return;
    for (const [element, mask] of pending) {
      if (!element.isConnected || element.ownerDocument !== doc) { forget(element); continue; }
      const owned = applied.get(element) ?? new Set<IndexedState>();
      const rules = new Set(owned);
      if (element === doc.body) for (const state of bodyStates) rules.add(state);
      else {
        element.classList.forEach(name => { for (const state of classIndex.get(name) ?? []) rules.add(state); });
        for (const [attribute, states] of attributeIndex) if (element.hasAttribute(attribute)) for (const state of states) rules.add(state);
      }
      for (const state of rules) {
        if (!(state.mask & mask)) continue;
        const enabled = (!state.within || !!element.closest(state.within))
          && element.matches(state.targets) && hasRelation(element, state.relation);
        if (element.classList.contains(state.className) !== enabled) element.classList.toggle(state.className, enabled);
        if (enabled) owned.add(state);
        else owned.delete(state);
      }
      if (owned.size) applied.set(element, owned);
      else applied.delete(element);
    }
    pending.clear();
  };
  // Microtasks also run for background/popout documents; a pending visual
  // update must not rely on that window receiving an animation frame.
  const schedule = () => {
    if (disposed || scheduled) return;
    scheduled = true;
    win.queueMicrotask(() => { scheduled = false; refresh(); });
  };
  const observer = new win.MutationObserver(records => {
    const visited = new Set<Element>();
    const added = new Set<Element>(), removed = new Set<Element>(), boundaries = new Set<Element>(), siblingParents = new Set<Element>();
    for (const record of records) {
      const target = asElement(record.target);
      if (!target) continue;
      if (record.type === "attributes") {
        if (record.attributeName === "class") {
          const before = new Set((record.oldValue ?? "").split(/\s+/u).filter(name => name && !managedClasses.has(name)));
          const now = Array.from(target.classList).filter(name => !managedClasses.has(name));
          if (now.length === before.size && now.every(name => before.has(name))) {
            if ([...(applied.get(target) ?? [])].some(state => !target.classList.contains(state.className))) mark(target, Tree);
            continue;
          }
          if (now.some(name => boundaryClasses.has(name) && !before.has(name))
            || [...before].some(name => boundaryClasses.has(name) && !target.classList.contains(name))) {
            boundaries.add(target);
          }
          if (target.parentElement && (now.some(name => siblingClasses.has(name)) || [...before].some(name => siblingClasses.has(name)))) {
            siblingParents.add(target.parentElement);
          }
          if (before.has("status-bar") || before.has("mod-settings") || now.includes("status-bar") || now.includes("mod-settings")) markHost();
        }
        markAncestors(target, Tree, visited);
        // Disabled fieldsets and controls whose slot depends on a boundary
        // may affect descendants, but ordinary attribute changes never scan.
        if (record.attributeName === "disabled" && target.tagName === "FIELDSET") {
          target.querySelectorAll(".echoink-theme-choice").forEach(element => mark(element, Tree));
        }
      } else {
        markAncestors(target, Tree, visited);
        const track = (roots: Set<Element>) => (item: Node) => {
          const node = asElement(item);
          if (!node) return;
          roots.add(node);
          if (Array.from(node.classList).some(name => siblingClasses.has(name))) siblingParents.add(target);
        };
        record.addedNodes.forEach(track(added));
        record.removedNodes.forEach(track(removed));
      }
    }
    for (const parent of siblingParents) markSiblings(parent);
    for (const root of outerRoots(new Set([...added, ...boundaries]))) {
      collect(root);
      if (root.matches(hostSelector) || root.childElementCount && root.querySelector(hostSelector)) markHost();
    }
    for (const root of outerRoots(new Set([...removed, ...boundaries]))) {
      if (applied.has(root)) mark(root, Tree);
      if (root.matches(hostSelector) || root.childElementCount && root.querySelector(hostSelector)) markHost();
      if (root.childElementCount) root.querySelectorAll(managedSelector).forEach(element => mark(element, Tree));
    }
    if (pending.size) schedule();
  });
  collect(doc.documentElement);
  markHost();
  refresh();
  observer.observe(doc.documentElement, { subtree: true, childList: true, attributes: true, attributeOldValue: true,
    attributeFilter: ["class", "hidden", "disabled", "checked", "data-state", "aria-pressed", "aria-disabled", "data-echoink-focus-key", "data-resource-group", "data-slot", "data-message-tail", "role"] });
  const focus = (event: FocusEvent) => {
    markAncestors(asElement(event.target), Focus);
    markAncestors(asElement(event.relatedTarget), Focus);
    if (pending.size) schedule();
  };
  const hover = (event: PointerEvent) => {
    markAncestors(asElement(event.target), Hover);
    markAncestors(asElement(event.relatedTarget), Hover);
    if (pending.size) schedule();
  };
  const modality = () => {
    markAncestors(doc.activeElement, Focus);
    if (pending.size) schedule();
  };
  const input = (event: Event) => {
    const target = asElement(event.target);
    if (target?.tagName !== "INPUT") return;
    const element = target as HTMLInputElement;
    markAncestors(element, Input);
    if (element.type === "radio" && element.name) doc.getElementsByName(element.name).forEach(radio => {
      if (radio.tagName !== "INPUT") return;
      const peer = radio as HTMLInputElement;
      if (peer.type === "radio" && peer.form === element.form) markAncestors(peer, Input);
    });
    if (pending.size) schedule();
  };
  const events = { focusin: focus, focusout: focus, pointerover: hover, pointerout: hover, pointerdown: modality, keydown: modality, input, change: input };
  for (const [event, handler] of Object.entries(events)) doc.addEventListener(event, handler, true);
  const dispose = () => {
    if (disposed) return;
    disposed = true; observer.disconnect();
    for (const [event, handler] of Object.entries(events)) doc.removeEventListener(event, handler, true);
    win.removeEventListener("pagehide", dispose);
    for (const element of applied.keys()) forget(element);
    pending.clear();
  };
  win.addEventListener("pagehide", dispose, { once: true });
  return dispose;
}
