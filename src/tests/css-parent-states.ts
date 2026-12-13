import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { bindCssParentStates, CSS_PARENT_STATES } from "../ui/css-parent-states";

export async function runCssParentStateTests(): Promise<void> {
  const first = new JSDOM('<body><label class="echoink-theme-choice"><input type="checkbox"></label><div class="codex-messages"><div data-message-tail hidden></div></div><div id="rows"><div class="ip-settings-row"></div><div class="ip-settings-row"></div></div><div class="status-bar"></div></body>');
  const second = new JSDOM('<body><label class="echoink-theme-choice"><input type="checkbox" checked></label></body>');
  const a = first.window.document, b = second.window.document;
  const stopA = bindCssParentStates(a), stopB = bindCssParentStates(b);
  const settle = () => new Promise<void>(resolve => first.window.setTimeout(resolve, 20));
  try {
    const foreign = a.createElement("section");
    foreign.innerHTML = '<div class="setting-item"><span class="setting-item-name"><span class="echoink-settings-help-trigger"></span></span><button data-slot="button"><svg></svg></button></div>'.repeat(200);
    const workbench = a.createElement("div");
    workbench.className = "echoink-home-magic-ui";
    workbench.innerHTML = '<button data-slot="button"><svg></svg></button>';
    a.body.append(foreign, workbench);
    await settle();
    assert.equal(foreign.querySelector(".has-echoink-direct-svg,.has-echoink-help-trigger"), null);
    assert.ok(workbench.querySelector(".has-echoink-direct-svg"));
    const editor = a.createElement("div");
    a.body.append(editor);
    const originalMatches = first.window.Element.prototype.matches;
    let matches = 0;
    first.window.Element.prototype.matches = function (selector) { matches++; return originalMatches.call(this, selector); };
    try {
      for (let index = 0; index < 12; index++) {
        editor.classList.toggle("other-plugin-class");
        editor.dispatchEvent(new first.window.MouseEvent("pointerover", { bubbles: true }));
        await settle();
      }
    } finally { first.window.Element.prototype.matches = originalMatches; }
    assert.ok(matches < 24, `unrelated edits/pointers cannot retest all host controls (observed ${matches})`);
    workbench.className = "";
    await settle();
    assert.equal(workbench.querySelector(".has-echoink-direct-svg"), null);
    const batch = a.createElement("section");
    const originalQuery = first.window.Element.prototype.querySelectorAll;
    let subtreeScans = 0;
    first.window.Element.prototype.querySelectorAll = function (selectors) {
      subtreeScans++;
      return originalQuery.call(this, selectors);
    };
    try {
      a.body.append(batch);
      for (let index = 0; index < 2_000; index++) {
        const row = a.createElement("div");
        row.className = "codex-virtual-row";
        batch.append(row);
        const message = a.createElement("div");
        message.className = "codex-message-empty-running";
        row.append(message);
        message.append(a.createTextNode("本轮生成"));
      }
      await settle();
    } finally { first.window.Element.prototype.querySelectorAll = originalQuery; }
    assert.ok(subtreeScans < 5, `a 2,000-row batch only collects its outer new subtree (observed ${subtreeScans})`);
    assert.equal(batch.querySelectorAll(".has-echoink-empty-running-message").length, 2_000);
    batch.remove();

    const label = a.querySelector("label")!, input = a.querySelector("input")!;
    assert.equal(label.classList.contains("has-echoink-checked-input"), false);
    assert.ok(b.querySelector("label")!.classList.contains("has-echoink-checked-input"));
    assert.ok(a.body.classList.contains("has-echoink-host-status-bar"));
    assert.ok(a.querySelector(".ip-settings-row")!.classList.contains("has-echoink-later-iphone-row"));
    input.checked = true; input.dispatchEvent(new first.window.Event("change", { bubbles: true }));
    await settle(); assert.ok(label.classList.contains("has-echoink-checked-input"));
    input.disabled = true;
    a.querySelector<HTMLElement>("[data-message-tail]")!.hidden = false;
    a.querySelector(".status-bar")!.remove();
    const modal = a.createElement("div");
    modal.className = "modal mod-settings";
    a.body.append(modal);
    a.querySelector("#rows")!.lastElementChild!.remove();
    await settle();
    assert.ok(label.classList.contains("has-echoink-disabled-input"));
    assert.equal(label.classList.contains("has-echoink-enabled-input"), false);
    assert.ok(a.querySelector(".codex-messages")!.classList.contains("has-echoink-message-tail"));
    assert.equal(a.body.classList.contains("has-echoink-host-status-bar"), false);
    assert.ok(a.body.classList.contains("has-echoink-settings-modal"));
    modal.classList.remove("mod-settings"); await settle();
    assert.equal(a.body.classList.contains("has-echoink-settings-modal"), false);
    assert.equal(a.querySelector(".ip-settings-row")!.classList.contains("has-echoink-later-iphone-row"), false);
    // Re-renderers can replace className without changing the base classes.
    label.className = "echoink-theme-choice";
    await settle(); assert.ok(label.classList.contains("has-echoink-checked-input"));
    const detached = a.createElement("section"); detached.className = "codex-provider-modal-content";
    const combobox = a.createElement("div"); combobox.className = "codex-provider-combobox is-open";
    detached.append(combobox); a.body.append(detached);
    await settle(); assert.ok(detached.classList.contains("has-echoink-open-combobox"));
    detached.remove(); await settle();
    assert.equal(detached.classList.contains("has-echoink-open-combobox"), false);
    a.body.append(detached); await settle();
    assert.ok(detached.classList.contains("has-echoink-open-combobox"));
    b.body.append(detached);
    await settle();
    assert.ok(detached.classList.contains("has-echoink-open-combobox"), "moving a subtree to an owning window preserves its live state");
    combobox.classList.remove("is-open"); await settle();
    assert.equal(detached.classList.contains("has-echoink-open-combobox"), false, "the destination binding owns subsequent changes");
    stopA(); stopA();
    for (const state of CSS_PARENT_STATES) assert.equal(a.querySelector(`.${state.className}`), null);
    input.checked = false; input.dispatchEvent(new first.window.Event("change", { bubbles: true }));
    await settle(); assert.equal(label.classList.contains("has-echoink-checked-input"), false);
    assert.ok(b.querySelector("label")!.classList.contains("has-echoink-checked-input"), "one document's disposal does not stop another");
  } finally { stopA(); stopB(); first.window.close(); second.window.close(); }
  console.log("CSS parent states: initial/native property/attribute/tree/sibling/rerender/reinsert/two-window/disposal checks passed");
}
