import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import ts from "typescript";
import {
  findDynamicScriptCreations,
  patchReactDomScriptResources,
  REACT_DOM_VERSION,
  reactDomScriptResourcesPlugin,
  SCRIPT_RESOURCE_DISABLED
} from "./react-dom-script-resources.mjs";

function findFunction(source, name, development) {
  const file = ts.createSourceFile("react-dom.js", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  let found;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) found = node;
    const property = name === "preinitScript" ? "X" : name === "preinitModuleScript" ? "M" : null;
    if (development && property && ts.isPropertyAssignment(node)
      && node.name.getText(file) === property && ts.isFunctionExpression(node.initializer)) found = node.initializer;
    ts.forEachChild(node, visit);
  }
  visit(file);
  assert.ok(found, name);
  return found.getText(file);
}

const version = JSON.parse(readFileSync("node_modules/react-dom/package.json", "utf8")).version;
assert.equal(version, REACT_DOM_VERSION);
for (const mode of ["production", "development"]) {
  const fileName = `node_modules/react-dom/cjs/react-dom-client.${mode}.js`;
  const source = readFileSync(fileName, "utf8");
  const patched = patchReactDomScriptResources(source, fileName, version);
  assert.equal(findDynamicScriptCreations(source).length, 3);
  assert.equal(findDynamicScriptCreations(patched).length, 0);
  const development = mode === "development";
  for (const name of ["preinitScript", "preinitModuleScript"]) {
    let delegated = 0;
    const fn = vm.runInNewContext(`(${findFunction(patched, name, development)})`, {
      previousDispatcher: { X() { delegated++; }, M() { delegated++; } }
    });
    assert.throws(() => fn("https://example.invalid/unused.js", {}), { message: SCRIPT_RESOURCE_DISABLED });
    assert.equal(delegated, 0, `${mode} ${name} must not delegate execution`);
  }
  const acquire = vm.runInNewContext(`(${findFunction(patched, "acquireResource", development)})`, { Inserted: 4, NotLoaded: 0 });
  for (const instance of [null, { existingScript: true }]) {
    const resource = { type: "script", count: 0, instance };
    assert.throws(() => acquire(null, resource, {}), { message: SCRIPT_RESOURCE_DISABLED });
    assert.equal(resource.count, 0, "refuse before counting or reusing an existing script");
    assert.equal(resource.instance, instance);
  }
  // Existing non-script resources still follow upstream reference counting.
  for (const type of ["style", "stylesheet"]) {
    const instance = { existingStyle: true };
    const resource = { type, count: 2, instance, state: { loading: 4 } };
    assert.equal(acquire({}, resource, {}), instance);
    assert.equal(resource.count, 3);
  }
  assert.equal(acquire({}, { type: "void", count: 0, instance: null }, {}), null);
  // Stylesheet creation and placement helpers are left byte-for-byte intact.
  for (const name of ["insertStylesheet", "preloadStylesheet", "getResource", "adoptPreloadPropsForStylesheet"]) {
    assert.equal(findFunction(patched, name, development), findFunction(source, name, development), `${name} changed`);
  }
  assert.throws(() => patchReactDomScriptResources(source, fileName, "19.2.0"), /Re-audit/);
  assert.throws(() => patchReactDomScriptResources(patched, fileName, version), /Expected 3/);
  console.log(`PASS ${mode}: script loaders refuse execution; cached instances cannot bypass; style handling unchanged`);
}

assert.equal(findDynamicScriptCreations(`doc.createElement('script'); doc['createElementNS']('svg', 'script'); doc.createElement('div');`).length, 2);
assert.equal(findDynamicScriptCreations(`${"x(),".repeat(10000)}doc.createElement('script');`).length, 1);
console.log("PASS bundle scanner catches ordinary and namespaced script creation");

// Exercise two independent renderer copies on the same document. Disposing
// EchoInk must release its own delegates without touching its neighbor's portal.
const require = createRequire(import.meta.url);
for (const mode of ["production", "development"]) {
  const dom = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true });
  const { document } = dom.window;
  const selection = new Set(), clicks = new Set();
  function watch(target, kind, known) {
    const add = target.addEventListener, remove = target.removeEventListener;
    target.addEventListener = function (type, listener, options) {
      if (type === kind) known.add(listener);
      return add.call(this, type, listener, options);
    };
    target.removeEventListener = function (type, listener, options) {
      if (type === kind) known.delete(listener);
      return remove.call(this, type, listener, options);
    };
  }
  watch(document, "selectionchange", selection);
  watch(document.body, "click", clicks);
  let foreignSelections = 0;
  document.addEventListener("selectionchange", () => foreignSelections++);
  const { outputFiles } = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { createElement } from "react";
      import { createRoot } from "react-dom/client";
      import { createPortal, flushSync } from "react-dom";
      export { releaseReactHostEvents } from "./src/ui/react-host-events";
      export function mount(onClick) {
        const root = createRoot(document.createDocumentFragment());
        flushSync(() => root.render(createPortal(createElement("button", { onClick }, "open"), document.body)));
        return { button: document.body.lastChild, unmount() { root.unmount(); } };
      }` },
    write: false, bundle: true, format: "cjs", platform: "node", target: "node22",
    plugins: [reactDomScriptResourcesPlugin], define: { "process.env.NODE_ENV": JSON.stringify(mode) }
  });
  function renderer() {
    const instance = { exports: {} };
    new Function("module", "exports", "require", "window", "document", outputFiles[0].text)(
      instance, instance.exports, require, dom.window, document);
    return instance.exports;
  }
  try {
    const plugin = renderer(), neighbor = renderer();
    let a = 0, b = 0;
    const other = neighbor.mount(() => b++);
    for (let i = 1; i <= 3; i++) {
      const own = plugin.mount(() => a++);
      own.button.click();
      assert.equal(a, i);
      assert.equal(selection.size, 3);
      assert.equal(clicks.size, 4);
      own.unmount();
      plugin.releaseReactHostEvents();
      plugin.releaseReactHostEvents();
      other.button.click();
      assert.equal(b, i);
      document.dispatchEvent(new dom.window.Event("selectionchange"));
      assert.equal(foreignSelections, i);
      assert.equal(selection.size, 2);
      assert.equal(clicks.size, 2);
    }
    other.unmount();
    neighbor.releaseReactHostEvents();
    assert.equal(selection.size, 1);
    assert.equal(clicks.size, 0);
    console.log(`PASS ${mode}: scoped renderer teardown across three portal remounts, neighboring listeners remain active`);
  } finally { dom.window.close(); }
}
