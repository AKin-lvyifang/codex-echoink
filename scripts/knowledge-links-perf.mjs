import { usePerfBaseline } from "./perf-baseline.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const baseline = process.argv[2]?.match(/^--baseline=([a-f0-9]{7,40})$/iu)?.[1];
if (process.argv.length > 3 || (process.argv[2] && !baseline)) throw new Error("Use --baseline=<commit-sha>.");

async function loadImplementation(commit) {
  const { outputFiles } = await build({
    stdin: { resolveDir: root, contents: `
      export { KnowledgeLinkHealthService } from "./src/knowledge-base/link-health";
      export { scanKnowledgeStructure } from "./src/knowledge-base/knowledge-structure-scan";
      export { emptyKnowledgeFolderBindings } from "./src/knowledge-base/folder-bindings";
    ` },
    alias: { obsidian: `${root}src/tests/obsidian-shim.ts` },
    plugins: commit ? [{ name: "comparison-implementation", setup(builder) {
      usePerfBaseline(builder, commit, /\/(?:link-health|knowledge-structure-scan)\.ts$/);
    } }] : [],
    bundle: true, platform: "node", target: "node22", format: "cjs", write: false,
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputFiles[0].text)(require, module, module.exports);
  return module.exports;
}

const wikiCount = 1_000;
const outsideCount = 6_000;
const wikiPath = index => `wiki/${index}.md`;
const emptyCounts = () => ({ markdownLists: 0, metadataReads: 0, nonWikiMetadataReads: 0, resolutions: 0, headingOffsets: 0 });

async function measure({ KnowledgeLinkHealthService, scanKnowledgeStructure, emptyKnowledgeFolderBindings }) {
  let counts = emptyCounts();
  const files = new Map();
  for (let index = 0; index < wikiCount; index++) files.set(wikiPath(index), { path: wikiPath(index) });
  for (let index = 0; index < outsideCount; index++) files.set(`other/${index}.md`, { path: `other/${index}.md` });
  const headings = Array.from({ length: 64 }, (_, index) => ({
    heading: index % 8 === 1 ? "Sources" : index % 8 === 2 ? "Related" : `Section ${index}`,
    level: index % 8 === 0 ? 1 : index % 8 < 3 ? 2 : 3,
    position: { start: { get offset() { counts.headingOffsets++; return index * 10; } } },
  }));
  const metadata = new Map();
  for (let index = 0; index < wikiCount; index++) {
    const group = Math.floor(index / 20) * 20;
    const links = Array.from({ length: 16 }, (_, ref) => {
      const target = index === group ? "match" : wikiPath(group + 1 + ((index - group + ref) % 19));
      return { link: target, original: `[[${target}]]`, position: { start: { offset: 20 + ref * 33 } } };
    });
    metadata.set(wikiPath(index), {
      headings, links,
      embeds: [{ link: "missing.png", original: "![[missing.png]]", position: { start: { offset: 15 } } }],
      frontmatterLinks: [{ link: "other/0.md", original: "[[other/0.md]]", key: "source" }],
    });
  }
  const callbacks = new Map();
  const markdown = [...files.values()];
  let shortNameDest = "other/0.md";
  const app = {
    vault: { getMarkdownFiles() { counts.markdownLists++; return markdown; } },
    metadataCache: {
      resolvedLinks: Object.fromEntries(markdown.map(file => [file.path, {}])),
      getFileCache(file) {
        counts.metadataReads++;
        if (!metadata.has(file.path)) counts.nonWikiMetadataReads++;
        return metadata.get(file.path) ?? {};
      },
      getFirstLinkpathDest(link) {
        counts.resolutions++;
        return files.get(link === "match" ? shortNameDest : link) ?? null;
      },
      on(event, callback) { callbacks.set(event, callback); return event; },
      offref(event) { callbacks.delete(event); },
    },
    workspace: { layoutReady: true },
  };
  const bindings = emptyKnowledgeFolderBindings();
  Object.assign(bindings.roles.wiki, { enabled: true, readPaths: ["wiki"] });
  Object.assign(bindings.roles.raw, { enabled: true, readPaths: ["other"] });
  const service = new KnowledgeLinkHealthService(app);
  const sample = async action => {
    const durations = [];
    let output;
    for (let index = 0; index < 11; index++) {
      counts = emptyCounts();
      const start = performance.now();
      output = await action();
      durations.push(performance.now() - start);
    }
    durations.sort((a, b) => a - b);
    return { output, stats: { ...counts, medianMs: Number(durations[5].toFixed(2)) } };
  };

  try {
    const initial = await service.load(bindings);
    assert.equal(initial.isolatedPaths.length, 50);
    shortNameDest = wikiPath(1);
    callbacks.get("changed")();
    const pending = await sample(() => service.load(bindings));
    callbacks.get("resolved")();
    const ready = await sample(() => service.load(bindings));
    const full = await sample(() => scanKnowledgeStructure(app, bindings));
    assert.equal(pending.output.state, "unknown");
    assert.equal(ready.output.state, "ready");
    assert.deepEqual(ready.output.isolatedPaths, []);
    assert.equal(full.output.files.length, wikiCount);
    assert.equal(full.output.findings.filter(finding => finding.kind === "broken").length, wikiCount);
    return { pending, ready, full };
  } finally { service.dispose(); }
}

const current = await loadImplementation();
const original = baseline && await loadImplementation(baseline);
const before = original && await measure(original);
const after = await measure(current);
const result = { markdownFiles: wikiCount + outsideCount, wikiFiles: wikiCount, comparison: {} };
for (const scenario of ["pending", "ready", "full"]) {
  assert.equal(after[scenario].stats.metadataReads, wikiCount);
  assert.equal(after[scenario].stats.nonWikiMetadataReads, 0);
  if (before) assert.deepEqual(after[scenario].output, before[scenario].output, `${scenario} result and order`);
  result.comparison[scenario] = { ...(before ? { before: before[scenario].stats } : {}), after: after[scenario].stats };
}
assert.equal(after.pending.stats.resolutions, 0);
console.log(JSON.stringify(result));
