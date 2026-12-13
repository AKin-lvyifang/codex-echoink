import { usePerfBaseline } from "./perf-baseline.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { desktopNodeTestAliases, desktopNodeTestBanner } from "./desktop-node-test-host.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const baseline = process.argv.find(arg => arg.startsWith("--baseline="))?.slice("--baseline=".length);
if (baseline !== undefined && !/^[a-f\d]{7,40}$/iu.test(baseline)) throw new Error("Use --baseline=<commit-sha>.");
const directory = await mkdtemp(path.join(tmpdir(), "echoink-workbench-wiki-"));
try {
  const output = path.join(directory, "fixtures.mjs");
  const { outputFiles } = await build({
    stdin: { contents: `
      export { TFile } from "obsidian";
      export { emptyKnowledgeFolderBindings } from "./src/knowledge-base/folder-bindings";
      import * as reminders from "./src/knowledge-base/knowledge-system-reminders";
      export const { KnowledgeSystemReminderReader, loadKnowledgeSystemReminders } = reminders;
    `, resolveDir: root },
    alias: desktopNodeTestAliases, banner: desktopNodeTestBanner,
    loader: { ".md": "text", ".svg": "dataurl", ".webp": "dataurl" },
    logOverride: { "import-is-undefined": "silent" },
    plugins: [{ name: "instrument-wiki-reminders", setup(bundle) {
      bundle.onResolve({ filter: /^yaml$/ }, args => args.importer.replaceAll("\\", "/").endsWith("/maintenance-source-frontmatter.ts")
        ? { path: "wiki-yaml", namespace: "wiki-fixture" } : null);
      bundle.onResolve({ filter: /^\.\/maintenance-p2-planning$/ }, args => /\/(?:maintenance-domain-catalog|knowledge-system-reminders)\.ts$/u.test(args.importer.replaceAll("\\", "/"))
        ? { path: "wiki-classification", namespace: "wiki-fixture" } : null);
      bundle.onLoad({ filter: /^wiki-yaml$/, namespace: "wiki-fixture" }, () => ({ resolveDir: root, loader: "js", contents: `
        export * from "yaml";
        import { parseDocument as parse } from "yaml";
        export function parseDocument(...args) { globalThis.syntheticWikiMetrics.yamlReads++; return parse(...args); }
      ` }));
      bundle.onLoad({ filter: /^wiki-classification$/, namespace: "wiki-fixture" }, () => ({ resolveDir: root, loader: "js", contents: `
        import { maintenanceVisibleClassification as original } from "./src/knowledge-base/maintenance-p2-planning";
        export function maintenanceVisibleClassification(...args) { globalThis.syntheticWikiMetrics.classifications++; return original(...args); }
      ` }));
      usePerfBaseline(bundle, baseline, /\/(knowledge-system-reminders|maintenance-domain-catalog|maintenance-domain-map|maintenance-source-frontmatter|maintenance-p2-planning|knowledge-wiki-policy)\.ts$/);
    } }], bundle: true, platform: "node", target: "node22", format: "esm", write: false
  });
  await writeFile(output, outputFiles[0].contents);
  await run(await import(pathToFileURL(output).href));
} finally {
  await rm(directory, { recursive: true, force: true });
}

async function run({ TFile, emptyKnowledgeFolderBindings, KnowledgeSystemReminderReader, loadKnowledgeSystemReminders }) {
  const files = [], bodies = new Map();
  const counts = { enumerations: 0, textReads: 0, classifications: 0, yamlReads: 0 };
  const delay = Number(process.env.ECHOINK_PERF_DELAY_MS ?? 0);
  let inflight = 0, peak = 0;
  globalThis.syntheticWikiMetrics = counts;
  const create = (target, text) => {
    const file = Object.assign(new TFile(target), { extension: "md", stat: { mtime: 1, ctime: 1, size: Buffer.byteLength(text) } });
    files.push(file);
    bodies.set(target, text);
    return file;
  };
  const domain = index => `领域${String(index).padStart(2, "0")}`;
  const note = index => `---\n领域: ${domain(index % 20)}\n类型: 概念\n---\n# 合成知识\n${"正文".repeat(60)}\n`;
  for (let index = 0; index < 1_000; index++) create(`Wiki/${domain(index % 20)}/${index}.md`, note(index));
  const index = create("Wiki/领域00/index.md", "---\n上次体系提醒-领域00-清单: 44\n暂缓体系提醒-领域00-清单: true\n---\n# 旧索引");
  const tree = `<!-- echoink-domain-map:BEGIN ${encodeURIComponent(domain(2))} -->\n<!-- echoink-domain-map:MODE tree -->\n### 待归位\n${Array.from({ length: 10 }, (_, n) => `- [[知识${n}]]`).join("\n")}\n<!-- echoink-domain-map:END ${encodeURIComponent(domain(2))} -->`;
  create("Wiki/显式地图.md", tree);
  for (let n = 0; n < 6_000; n++) create(`Outside/${n}.md`, note(n));
  create("Wiki/excluded/嵌套其他角色.md", note(1));
  const bindings = emptyKnowledgeFolderBindings();
  bindings.roles.wiki = { ...bindings.roles.wiki, enabled: true, readPaths: ["Wiki"], writePath: "Wiki" };
  bindings.roles.raw = { ...bindings.roles.raw, enabled: true, readPaths: ["Wiki/excluded"] };
  const vault = {
    getMarkdownFiles() { counts.enumerations++; return files.slice(); },
    async cachedRead(file) {
      counts.textReads++;
      peak = Math.max(peak, ++inflight);
      try {
        if (delay) await new Promise(resolve => setTimeout(resolve, delay));
        else await Promise.resolve();
        return bodies.get(file.path);
      } finally { inflight--; }
    }
  };
  const reader = KnowledgeSystemReminderReader ? new KnowledgeSystemReminderReader(vault) : null;
  const load = async () => {
    const before = { ...counts }, start = performance.now();
    const reminders = await (reader ? reader.load(bindings) : loadKnowledgeSystemReminders({ vault }, bindings));
    return { reminders, stats: { ...Object.fromEntries(Object.keys(counts).map(key => [key, counts[key] - before[key]])), ms: Math.round(performance.now() - start) } };
  };
  try {
    const cold = await load();
    const warm = await load();
    assert.deepEqual(warm.reminders, cold.reminders);
    assert.equal(cold.reminders.length, 19);
    assert.equal(cold.reminders[0].mode, "tree");
    const outside = files.at(-2);
    reader?.handleVaultChange({ kind: "modify", file: outside, path: outside.path, isFile: true });
    const unrelated = await load();
    assert.deepEqual(unrelated.reminders, cold.reminders);
    bodies.set(index.path, bodies.get(index.path).replace("44", "40"));
    reader?.handleVaultChange({ kind: "modify", file: index, path: index.path, isFile: true });
    const edit = await load();
    assert.equal(edit.reminders.length, 20);
    assert.equal(edit.reminders.find(item => item.domain === domain(0))?.mapPath, index.path);
    if (!baseline) {
      assert.ok(peak > 1 && peak <= 6, "read several small notes while keeping concurrency bounded");
      assert.equal(cold.stats.classifications, 1_002);
      assert.equal(cold.stats.yamlReads, 1_001);
      assert.equal(warm.stats.enumerations, 0);
      assert.equal(warm.stats.textReads, 0);
      assert.equal(warm.stats.classifications, 0);
      assert.equal(unrelated.stats.textReads, 0);
      assert.equal(edit.stats.textReads, 1);
    }
    const semanticDigest = createHash("sha256").update(JSON.stringify([cold.reminders, edit.reminders])).digest("hex");
    console.log(JSON.stringify({ implementation: baseline ?? "working tree", files: files.length, wiki: 1_002,
      domains: 20, delay, peak, semanticDigest, cold: cold.stats, warm: warm.stats, unrelatedEdit: unrelated.stats, sameStampMapEdit: edit.stats }));
  } finally {
    reader?.dispose();
    delete globalThis.syntheticWikiMetrics;
  }
}
