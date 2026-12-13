import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { desktopNodeTestAliases } from "./desktop-node-test-host.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const { outputFiles } = await build({
  stdin: { contents: `
    export { runGenerationCanvasTests } from "./src/tests/generation-canvas";
    export { createGenerationRequest } from "./src/generation/request";
    export { prepareGenerationOutput } from "./src/generation/output";
    export { validateGenerationCanvas } from "./src/generation/canvas";
  `, resolveDir: root },
  write: false, bundle: true, platform: "node", format: "cjs", target: "node22",
  loader: { ".md": "text", ".svg": "dataurl" }, alias: desktopNodeTestAliases
});
const module = { exports: {} };
new Function("require", "module", "exports", outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
const api = module.exports;
api.runGenerationCanvasTests();

const source = { path: "资料/施工 100%.md", content: "保留真实引用。", bytes: 24 };
const template = { id: "draft", name: "规划", description: "", instructions: "保留真实引用。" };
const request = kind => api.createGenerationRequest({ ...template, outputKind: kind }, [source.path], "生成结果");
const markdown = "# 施工纪要 ###\n\n正文与引用保留。\n\n```text\n# 这里是例子\n```";
const firstReportReply = JSON.stringify({ markdown });
const report = api.prepareGenerationOutput(request("markdown"), [source], firstReportReply);
assert.equal(report.title, "施工纪要");
assert.ok(report.content.endsWith(markdown + "\n"));
assert.ok(report.content.includes("[[资料/施工 100%|施工 100%]]"));
assert.equal(report.characterCount, Array.from(markdown).length);
for (const body of [
  "标题在后面\n# 这是候选", "# 一份\n\n# 另一份", "# 一份\n\n第二份\n===", "    # 代码", "# 截断\n\n```text"
]) assert.throws(() => api.prepareGenerationOutput(request("markdown"), [source], JSON.stringify({ markdown: body })), /报告格式无效/u);
assert.equal(api.prepareGenerationOutput(request("markdown"), [source], JSON.stringify({ title: "已有标题", markdown })).title, "已有标题");

const firstCanvasReply = JSON.stringify({ title: "施工图", canvas: {
  nodes: [
    { id: "source", type: "file", file: source.path, subpath: null, x: "-10.5", y: "0", width: "240", height: "100", color: null },
    { id: "note", type: "text", text: "保留引用", x: "300", y: 0, width: "240", height: "100", sourcePaths: [source.path] }
  ]
} });
const output = api.prepareGenerationOutput(request("canvas"), [source], firstCanvasReply);
const canvas = JSON.parse(output.content);
api.validateGenerationCanvas(canvas);
assert.deepEqual(canvas.edges, []);
assert.equal(canvas.nodes[0].file, source.path);
assert.equal(canvas.nodes[0].x, -10.5);
assert.equal(canvas.nodes[1].text, "保留引用\n\n[[资料/施工 100%.md|施工 100%]]");
assert.throws(() => api.prepareGenerationOutput(request("canvas"), [], firstCanvasReply), /不在所选资料/u);
console.log("Model generation: PASS (one fixture reply per valid artifact, exact Markdown/Canvas references, no guessed titles or layout)");
