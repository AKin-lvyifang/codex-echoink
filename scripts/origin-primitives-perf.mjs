import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const bundle = await build({
  stdin: { contents: 'export { createOriginButton, createOriginInput, disposeOriginControls } from "./src/settings/origin-controls"; export { installObsidianDom } from "./src/tests/obsidian-dom";', resolveDir: root },
  bundle: true, write: false, platform: "node", format: "cjs", target: "node22",
  define: { "process.env.NODE_ENV": '"production"' },
  alias: { obsidian: fileURLToPath(new URL("../src/tests/origin-obsidian-dom-shim.ts", import.meta.url)) }
});
const dom = new JSDOM("<!doctype html><body><main></main></body>", { pretendToBeVisual: true });
const win = dom.window;
const doc = win.document;
const report = {};
try {
  const fixture = { exports: {} };
  new Function("require", "module", "exports", "window", "document", bundle.outputFiles[0].text)(
    require, fixture, fixture.exports, win, doc);
  fixture.exports.installObsidianDom(win);
  const { createOriginButton, createOriginInput, disposeOriginControls } = fixture.exports;
  for (const [name, create] of [["buttons", createOriginButton], ["inputs", createOriginInput]]) {
    const host = doc.querySelector("main");
    const parents = Array.from({ length: 100 }, () => host.appendChild(doc.createElement("div")));
    const byTarget = new Map();
    const targetPrototype = win.EventTarget.prototype;
    const addEventListener = targetPrototype.addEventListener;
    const before = performance.now();
    targetPrototype.addEventListener = function (type, ...args) {
      const target = this.nodeName ?? "Window";
      byTarget.set(target, (byTarget.get(target) ?? 0) + 1);
      return addEventListener.call(this, type, ...args);
    };
    try {
      for (const parent of parents) create(parent, { attr: { "aria-label": "Fixture" } });
    } finally { targetPrototype.addEventListener = addEventListener; }
    const mountMs = performance.now() - before;
    const mounted = host.querySelectorAll("button,input").length;
    disposeOriginControls(host);
    report[name] = { mounted, remainingAfterDisposal: host.querySelectorAll("button,input").length,
      registrations: [...byTarget.values()].reduce((sum, count) => sum + count, 0), byTarget: Object.fromEntries(byTarget),
      mountMs: Number(mountMs.toFixed(2)) };
    host.replaceChildren();
  }
  console.log(JSON.stringify(report, null, 2));
} finally { win.close(); }
