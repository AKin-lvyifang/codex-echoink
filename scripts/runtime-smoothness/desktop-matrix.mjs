// Native desktop comparison. Run only on the dedicated copy created by prepare.mjs.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { connect, delay, vault } from "./cdp.mjs";

const echo = "codex-echoink", navigator = "notebook-navigator";
const rounds = Number(process.env.ECHOINK_PERF_ROUNDS ?? 3);
const cpuRate = Number(process.env.ECHOINK_PERF_CPU ?? 1);
const label = process.env.ECHOINK_PERF_NAME ?? "desktop-matrix";
const targetSize = Number(process.env.ECHOINK_PERF_NOTES ?? 7000);
const note = "EchoInk-performance-fixture/editor.md";
const line = "固定编辑验证段落。".repeat(9).slice(0, 72) + "\n";
const content = line.repeat(3000);
const fileName = path.join(vault, ".obsidian", "plugins", echo, "data.json");
assert.ok(Number.isSafeInteger(rounds) && rounds > 0);
assert.ok(Number.isFinite(cpuRate) && cpuRate >= 1);
assert.ok(Number.isSafeInteger(targetSize) && targetSize >= 0);
assert.equal(path.basename(label), label);
const c = await connect();
const ev = c.evaluate;
const invoke = (fn, ...args) => ev("(" + fn.toString() + ")(" + args.map(v => JSON.stringify(v)).join(",") + ")");
const report = { platform: process.platform, arch: process.arch, cpuRate, noteChars: content.length, samples: [] };

async function reset() {
  await c.send("Page.enable");
  const loaded = new Promise(resolve => c.on("Page.loadEventFired", resolve));
  await c.send("Page.reload", { ignoreCache: true });
  await loaded;
  for (let i = 0; i < 600; i++) {
    const ready = await ev("!!window.app?.workspace?.layoutReady && !!app.plugins?.manifests?.['codex-echoink']").catch(() => false);
    if (ready && await ev("app.vault.adapter.getBasePath()") === vault) {
      const plugins = await ev("Object.keys(app.plugins.plugins)");
      if (plugins.length) throw Error("Use prepare.mjs with community plugins disabled at launch.");
      if (await ev("!!document.querySelector('.modal-container')")) throw Error("Complete setup of this test copy first.");
      return;
    }
    await delay(100);
  }
  throw Error("The test window did not finish loading.");
}

async function collect() {
  await c.send("HeapProfiler.collectGarbage");
  return (await c.send("Runtime.getHeapUsage")).usedSize;
}

async function prepareNote(note, content, targetSize) {
  const { vault, workspace } = app;
  const folder = note.split("/")[0];
  if (!vault.getAbstractFileByPath(folder)) await vault.createFolder(folder);
  const file = vault.getAbstractFileByPath(note) ?? await vault.create(note, content);
  if (await vault.read(file) !== content) throw Error("The benchmark note is occupied. Use a new test copy.");
  // Newly generated fixture files live with the disposable copy until it is retired.
  const existing = vault.getMarkdownFiles().length;
  const missing = targetSize - existing;
  for (let i = 0; i < missing; i += 8) {
    await Promise.all(Array.from({ length: Math.min(8, missing - i) }, (_, j) =>
      vault.create(folder + "/长文测试-" + (existing + i + j) + ".md", "# 资料 " + (i + j) + "\n\n性能对照\n")));
  }
  const leaf = workspace.getLeavesOfType("markdown")[0] ?? workspace.getLeaf(false);
  await leaf.openFile(file, { state: { mode: "source", source: false } });
  workspace.setActiveLeaf(leaf, { focus: true });
  if (!leaf.view.editor || leaf.view.editor.cm.state.doc.length !== content.length) throw Error("The test note must be editable.");
  return vault.getMarkdownFiles().length;
}

async function editSample(note, content) {
  const editor = app.workspace.activeLeaf?.view?.editor;
  if (!editor || app.workspace.getActiveFile()?.path !== note || editor.getValue() !== content) throw Error("Unexpected editor state");
  const initial = editor.getCursor();
  const start = performance.now();
  for (let i = 0; i < 120; i++) editor.setCursor({ line: 1, ch: i % 50 });
  const cursor = performance.now() - start;
  const t = performance.now();
  for (let i = 0; i < 100; i++) editor.replaceRange("测", { line: 0, ch: i });
  const typing = performance.now() - t;
  if (editor.getValue() !== "测".repeat(100) + content) throw Error("Editor changed unexpected text");
  editor.replaceRange("", { line: 0, ch: 0 }, { line: 0, ch: 100 });
  editor.setCursor(initial);
  if (editor.getValue() !== content) throw Error("Fixture text differs");
  return { cursorMs: cursor, typingMs: typing };
}

// Measure host-dispatched key and text events separately from the synchronous
// editor API loop. Two animation frames are an upper bound, not screen latency.
async function dispatchedEdits() {
  const count = 24;
  await invoke(async note => {
    const editor = app.workspace.activeLeaf.view.editor;
    if (app.workspace.getActiveFile()?.path !== note) throw Error("Wrong editor");
    editor.focus();
    editor.setCursor({ line: 2, ch: 0 });
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (!editor.cm.hasFocus) throw Error("Editor focus required");
    const rows = [];
    const record = e => {
      if (!e.isTrusted || !editor.cm.contentDOM.contains(e.target)) return;
      const t = performance.now();
      const row = { type: e.type };
      rows.push(row);
      requestAnimationFrame(() => requestAnimationFrame(() => { row.ms = performance.now() - t; }));
    };
    document.addEventListener("keydown", record, true);
    document.addEventListener("beforeinput", record, true);
    window.__echoinkEditorSample = () => {
      delete window.__echoinkEditorSample;
      document.removeEventListener("keydown", record, true);
      document.removeEventListener("beforeinput", record, true);
      return rows;
    };
  }, note);
  let rows;
  try {
    for (let i = 0; i < count; i++) {
      const key = { key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 };
      await c.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...key });
      await c.send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
      await delay(39);
    }
    for (let i = 0; i < count; i++) {
      await c.send("Input.insertText", { text: "测" });
      await delay(39);
    }
    await delay(220);
  } finally {
    rows = await ev("window.__echoinkEditorSample()");
  }
  await invoke((note, count, content) => {
    const editor = app.workspace.activeLeaf.view.editor;
    const offset = editor.posToOffset({ line: 2, ch: count });
    const expected = content.slice(0, offset) + "测".repeat(count) + content.slice(offset);
    if (app.workspace.getActiveFile()?.path !== note || editor.getValue() !== expected) throw Error("Dispatched edits did not take effect");
    editor.replaceRange("", { line: 2, ch: count }, { line: 2, ch: 2 * count });
    if (editor.getValue() !== content) throw Error("Dispatched edits did not restore");
  }, note, count, content);
  const elapsed = type => {
    const times = rows.filter(row => row.type === type).map(row => row.ms);
    assert.equal(times.length, count);
    assert.ok(times.every(Number.isFinite));
    return times;
  };
  return { arrowFramesMs: elapsed("keydown"), inputFramesMs: elapsed("beforeinput") };
}

async function sample(ids) {
  console.log("Reloading for", ids.join("+") || "core");
  await reset();
  const count = await invoke(prepareNote, note, content, 0);
  if (ids.includes(navigator)) await ev("app.plugins.enablePlugin('notebook-navigator')");
  await delay(1200);
  const before = await collect();
  const start = await invoke(async echoEnabled => {
    const tasks = [];
    const observer = new PerformanceObserver(list => {
      for (const e of list.getEntries()) tasks.push(e.duration);
    });
    observer.observe({ type: "longtask" });
    const t = performance.now();
    if (echoEnabled) await app.plugins.enablePlugin("codex-echoink");
    const enableMs = performance.now() - t;
    await new Promise(resolve => window.setTimeout(resolve, 1500));
    observer.disconnect();
    return { enableMs: echoEnabled ? enableMs : null, longestTaskMs: Math.max(0, ...tasks),
      enabled: Object.keys(app.plugins.plugins).sort(), focused: document.hasFocus() && document.visibilityState === "visible" };
  }, ids.includes(echo));
  assert.deepEqual(start.enabled, [...ids].sort());
  assert.ok(start.focused);
  const heapDeltaMiB = ((await collect()) - before) / 1048576;
  const edit = await invoke(editSample, note, content);
  await delay(600);
  assert.equal(count, report.notes);
  const keys = process.argv.includes("--keys") ? await dispatchedEdits() : undefined;
  // A reload while the editor's debounced save is pending can restore an
  // intermediate version from disk, especially after the key event replay.
  await invoke(async (note, content) => {
    const view = app.workspace.activeLeaf.view;
    if (view.file?.path !== note || view.editor.getValue() !== content) throw Error("Editor state changed");
    await view.save();
    if (await app.vault.read(view.file) !== content) throw Error("Editor save did not settle");
  }, note, content);
  const data = { count, ...start, heapDeltaMiB, ...edit, keys };
  report.samples.push(data);
  await c.write(label + ".json", report);
  console.log(JSON.stringify({ ...data, keys: keys?.arrowFramesMs.length }));
  for (const id of [...ids].reverse()) await invoke(id => app.plugins.disablePlugin(id), id);
  await delay(1000);
}

try {
  const lostRenderer = ({ reason } = {}) => {
    console.error("Test renderer exited before completing the current sample.", reason ?? "");
    process.exitCode = 1;
    c.close();
  };
  c.on("Inspector.targetCrashed", lostRenderer);
  c.on("Inspector.detached", lostRenderer);
  await c.send("Inspector.enable");
  const settings = JSON.parse(await fs.readFile(fileName, "utf8"));
  assert.ok(settings.apiProviders?.length === 1 && /^http:\/\/127\.0\.0\.1:\d+\/v1\/?$/u.test(settings.apiProviders[0].baseUrl)
    && !settings.cloudSync?.enabled, "Use the loopback test configuration in the disposable copy.");
  await reset();
  report.notes = await invoke(prepareNote, note, content, targetSize);
  await delay(1500);
  if (cpuRate !== 1) await c.send("Emulation.setCPUThrottlingRate", { rate: cpuRate });
  report.versions = await ev("({installer:window.electron.remote.app.getVersion(), electron:process.versions.electron, chrome:process.versions.chrome, echo:app.plugins.manifests['codex-echoink'].version, navigator:app.plugins.manifests['notebook-navigator']?.version})");
  const groups = [[], [echo]];
  if (report.versions.navigator) groups.push([navigator], [navigator, echo]);
  for (let i = 0; i < rounds; i++) {
    for (const ids of i % 2 ? [...groups].reverse() : groups) await sample(ids);
  }
} finally {
  if (cpuRate !== 1) await c.send("Emulation.setCPUThrottlingRate", { rate: 1 }).catch(() => {});
  c.close();
}
