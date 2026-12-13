import { usePerfBaseline } from "./perf-baseline.mjs";
import { build } from "esbuild";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const baseline = process.argv[2]?.match(/^--baseline=([a-f0-9]{40})$/u)?.[1];
if (process.argv.length > 3 || (process.argv[2] && !baseline)) throw new Error("Use --baseline=<40-character Git commit> to measure the original code.");
const editorFiles = new Set([
  "src/selection-ask/controller.ts", "src/note-comments/controller.ts", "src/inline-agent/controller.ts",
  "src/inline-agent/mention.ts", "src/inline-agent/service.ts", "src/gallery/controller.ts"
]);
const fixture = String.raw`
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { EditorState, Text } from "@codemirror/state";
import { EditorView, showTooltip } from "@codemirror/view";
import { history, undo, redo } from "@codemirror/commands";
import { editorInfoField, editorLivePreviewField, Platform } from "obsidian";
import { installObsidianDom } from "./src/tests/obsidian-dom";
import { SelectionAskController } from "./src/selection-ask/controller";
import { NoteCommentController } from "./src/note-comments/controller";
import { NoteCommentService } from "./src/note-comments/store";
import { InlineAgentController } from "./src/inline-agent/controller";
import { GalleryController } from "./src/gallery/controller";

module.exports = async function run(baseline) {
  const browser = new JSDOM('<!doctype html><body><div class="markdown-source-view"></div>', { pretendToBeVisual: true });
  const win = browser.window;
  installObsidianDom(win);
  for (const key of ["window", "document", "HTMLElement", "Element", "Node", "MutationObserver", "navigator", "getComputedStyle"]) {
    Object.defineProperty(globalThis, key, { configurable: true, value: win[key] });
  }
  const doc = win.document;
  doc.documentElement.style.setProperty("--echoink-gallery", "1");
  win.Range.prototype.getClientRects = () => [];
  win.Range.prototype.getBoundingClientRect = () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 });
  Platform.isDesktopApp = true;
  const extensions = [], cleanups = [], annotations = [], errors = [];
  const events = { on() {}, iterateAllLeaves() {}, getLeavesOfType() { return []; }, onLayoutReady() {} };
  const plugin = {
    app: { workspace: { ...events, containerEl: doc.body }, vault: events },
    settings: {
      settingsLanguage: "en", noteComments: { enabled: true }, inlineAgent: { trigger: "@", nldConflictNoticeShown: true },
      agentRegistry: { agents: [{ id: "alice", name: "Alice", avatar: { kind: "default" } }] }
    },
    getCodexView: () => ({ selectionAnnotationRecords: () => annotations, refreshSelectionAnnotationSummary() {} }),
    registerEditorExtension(extension) { extensions.push(extension); },
    register(callback) { cleanups.push(callback); },
    addCommand() {}, registerMarkdownPostProcessor() {}, registerEvent() {}
  };
  const repository = { async load() { return []; }, async save() {} };
  const noteComments = new NoteCommentService(repository, () => 1, () => "comment");
  await noteComments.initialize();
  const comments = new NoteCommentController(plugin, noteComments, {});
  const selectionAsk = new SelectionAskController(plugin);
  plugin.selectionAskController = selectionAsk;
  const inline = new InlineAgentController(plugin, "test", "unused");
  inline.service.repository = repository;
  inline.generationAccess = () => ({ allowed: true });
  inline.report = error => errors.push(error);
  selectionAsk.register();
  comments.register();
  inline.register();
  new GalleryController(plugin).register();

  // A document-level selection notification also fires for ordinary caret
  // movement in other plugins. Only an actual range should arm the popup.
  const sample = doc.createElement("div"); sample.textContent = "foreign widget"; doc.body.append(sample);
  const selection = doc.getSelection();
  selection.collapse(sample.firstChild, 1);
  const previousTimer = win.setTimeout;
  const originalInspect = selectionAsk.inspectSelection.bind(selectionAsk);
  const originalView = plugin.getCodexView;
  let armed = 0, inspected = 0, lookups = 0;
  try {
    win.setTimeout = function (fn, ms, ...args) {
      if (ms === 80) armed++;
      return previousTimer.call(this, fn, ms, ...args);
    };
    selectionAsk.inspectSelection = () => { inspected++; };
    plugin.getCodexView = () => { lookups++; return originalView(); };
    for (let index = 0; index < 300; index++) {
      doc.dispatchEvent(new win.Event("selectionchange"));
      sample.dispatchEvent(new win.MouseEvent("mouseup", { bubbles: true }));
      sample.dispatchEvent(new win.Event("scroll"));
    }
    console.log(JSON.stringify({ collapsedSelections: 300, inspectionTimers: armed, idleScrollLookups: lookups }));
    if (!baseline) {
      assert.equal(armed, 0); assert.equal(lookups, 0);
      selection.extend(sample.firstChild, 6);
      doc.dispatchEvent(new win.Event("selectionchange"));
      await new Promise(resolve => previousTimer.call(win, resolve, 120));
      assert.equal(inspected, 1, "a genuine selection is still checked once");
      doc.dispatchEvent(new win.Event("selectionchange"));
      doc.dispatchEvent(new win.KeyboardEvent("keyup", { key: "Escape" }));
      await new Promise(resolve => previousTimer.call(win, resolve, 110));
      assert.equal(inspected, 1, "Escape cancels a scheduled inspection");
    }
  } finally {
    win.setTimeout = previousTimer;
    plugin.getCodexView = originalView;
    selectionAsk.inspectSelection = originalInspect;
    selection.removeAllRanges(); sample.remove();
  }

  const documentText = "ordinary paragraph with enough content to model a large note\n".repeat(8000);
  const large = documentText.length / 2;
  const measurements = () => ({ wholeNoteReads: 0, wholeNoteMarkerScans: 0, galleryRequests: 0 });
  let counts = measurements();
  const readText = Text.prototype.toString;
  Text.prototype.toString = function () {
    if (this.length > large) counts.wholeNoteReads++;
    return readText.call(this);
  };
  const matchAll = String.prototype.matchAll;
  String.prototype.matchAll = function (pattern) {
    if (this.length > large && pattern instanceof RegExp && pattern.source.startsWith("%%echoink:")) counts.wholeNoteMarkerScans++;
    return matchAll.call(this, pattern);
  };
  const requestMeasure = EditorView.prototype.requestMeasure;
  EditorView.prototype.requestMeasure = function (request) {
    if (request?.key?.controller instanceof GalleryController) counts.galleryRequests++;
    return requestMeasure.call(this, request);
  };
  const info = { file: { path: "main.md", extension: "md" } };
  const create = text => EditorState.create({
    doc: text,
    extensions: [
      editorInfoField.init(() => info), editorLivePreviewField.init(() => true), history(),
      EditorView.exceptionSink.of(error => errors.push(error)), extensions
    ]
  });
  let view;
  try {
    view = new EditorView({ state: create(documentText), parent: doc.querySelector(".markdown-source-view") });
    const mount = counts;
    counts = measurements();
    for (let i = 0; i < 40; i++) {
      view.dispatch({ changes: { from: i, insert: "x" }, selection: { anchor: i + 1 }, userEvent: "input.type" });
    }
    const typing = { ...counts, commentFrameQueued: !!comments.positionFrame };
    counts = measurements();
    for (let i = 0; i < 40; i++) view.dispatch({ selection: { anchor: i } });
    const cursor = counts;
    console.log(JSON.stringify({ implementation: baseline ?? "working tree", characters: documentText.length, transactionsPerRun: 40, mount, typing, cursor }));
    assert.deepEqual(errors, []);
    if (baseline) return;
    assert.deepEqual(mount, measurements());
    assert.deepEqual(typing, { ...measurements(), commentFrameQueued: false });
    assert.deepEqual(cursor, measurements());
    doc.dispatchEvent(new win.Event("scroll"));
    assert.equal(selectionAsk.paintTimer, 0, "scrolling without annotations does not schedule a reading overlay paint");

    const replace = (from, to, insert) => view.dispatch({ changes: { from, to, insert } });
    const missing = () => view.contentDOM.querySelectorAll(".echoink-inline-missing").length;
    view.setState(create("%%echoink:imported%%"));
    assert.equal(missing(), 1, "unknown marker appears on opening");
    view.setState(create("%%echoink:or\nphan%%"));
    assert.equal(missing(), 0);
    const split = view.state.doc.line(1).to;
    replace(split, split + 1, "");
    assert.equal(missing(), 1, "deleting a newline can join the first unknown marker");
    assert.ok(undo(view)); assert.equal(missing(), 0);
    assert.ok(redo(view)); assert.equal(missing(), 1);
    replace(0, view.state.doc.length, "no markers");
    assert.equal(missing(), 0);
    replace(0, view.state.doc.length, "%%echoink:added%%");
    assert.equal(missing(), 1, "ordinary edits can add a first unknown marker");

    const anchor = { mode: "editor", from: 0, to: 5, before: "", after: " words", source: { from: 0, to: 5, text: "quote", before: "", after: " words" } };
    annotations.push({ id: "ask", number: 1, selectedText: "quote", vaultRelativePath: "main.md", anchor: structuredClone(anchor) });
    const thread = await noteComments.create({ path: "main.md", anchor, quote: "quote" });
    view.setState(create("quote words"));
    const marks = () => view.contentDOM.querySelectorAll(".echoink-selection-mark,.echoink-comment-mark").length;
    assert.equal(marks(), 2);
    plugin.settings.selectionAsk = { enabled: false };
    view.dispatch({ selection: { anchor: 1 } });
    assert.equal(marks(), 1, "an external settings change takes effect on the next editor update");
    plugin.settings.selectionAsk.enabled = true;
    view.dispatch({ selection: { anchor: 0 } });
    assert.equal(marks(), 2);
    replace(0, 0, "new ");
    assert.equal(marks(), 2);
    assert.equal(thread.anchor.source.from, 4);
    assert.equal(annotations[0].anchor.source.from, 4);
    info.file.path = "another.md";
    replace(0, view.state.doc.length, "separate note");
    assert.equal(marks(), 0, "a reused editor clears marks from the previous file");
    assert.equal(thread.anchor.invalid, undefined);
    assert.equal(annotations[0].anchor.invalid, undefined);

    view.setState(create("## Heading\n\n"));
    let at = view.state.doc.length;
    view.dispatch({ changes: { from: at, insert: "@Al" }, selection: { anchor: at + 3 }, userEvent: "input.type" });
    assert.equal(view.state.facet(showTooltip).filter(Boolean).length, 1);
    view.contentDOM.dispatchEvent(new win.CompositionEvent("compositionstart", { bubbles: true }));
    assert.equal(view.state.facet(showTooltip).filter(Boolean).length, 0);
    view.contentDOM.dispatchEvent(new win.CompositionEvent("compositionend", { bubbles: true }));
    view.setState(create(String.fromCharCode(96).repeat(3) + "\n"));
    at = view.state.doc.length;
    view.dispatch({ changes: { from: at, insert: "@Al" }, selection: { anchor: at + 3 }, userEvent: "input.type" });
    assert.equal(view.state.facet(showTooltip).filter(Boolean).length, 0, "an unfinished fence still blocks the picker");
    assert.deepEqual(errors, []);
    console.log("PASS orphan marker opening, joining, undo/redo and re-adding; annotation and comment mapping and file switch; mention and IME");
  } finally {
    Text.prototype.toString = readText;
    String.prototype.matchAll = matchAll;
    EditorView.prototype.requestMeasure = requestMeasure;
    view?.destroy();
    for (const cleanup of cleanups.reverse()) cleanup();
    await noteComments.flush();
    win.close();
  }
};
`;

const { outputFiles } = await build({
  stdin: { contents: fixture, resolveDir: root, loader: "ts" }, bundle: true, platform: "node", format: "cjs", write: false,
  external: ["jsdom", "electron"], loader: { ".svg": "dataurl", ".webp": "dataurl", ".md": "text", ".txt": "text" },
  plugins: [{ name: "editor-idle-host", setup(context) {
    context.onResolve({ filter: /^obsidian$/ }, () => ({ path: path.join(root, "src/tests/obsidian-shim.ts") }));
    context.onResolve({ filter: /^\.\/orchestrator$/ }, args => args.importer.replaceAll("\\", "/").endsWith("/inline-agent/controller.ts")
      ? { namespace: "editor-idle-runtime", path: "runtime" } : undefined);
    context.onLoad({ filter: /.*/, namespace: "editor-idle-runtime" }, () => ({
      contents: "export class InlineAgentRuntimeController { dispose() {} }"
    }));
    usePerfBaseline(context, baseline, editorFiles);
  } }]
});
const module = { exports: {} };
new Function("require", "module", outputFiles[0].text)(createRequire(import.meta.url), module);
await module.exports(baseline);
