// Measure one catalog under the same linked drafts and diagnostics. Do not
// serve stale cached data after replacements (even of the same byte length).
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { desktopNodeTestAliases } from "./desktop-node-test-host.mjs";
import { disposableTestRoot } from "./disposable-test-root.mjs";
import { usePerfBaseline } from "./perf-baseline.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const rev = process.argv[2]?.match(/^--baseline=([a-f0-9]{7,40})$/u)?.[1];
if (process.argv[2] && !rev) throw Error("Use --baseline=<commit>.");
const { outputFiles } = await build({
  stdin: { contents: 'export { FileConversationCatalog } from "./src/harness/pi-native/file-conversation-catalog"', resolveDir: root },
  bundle: true, format: "cjs", platform: "node", target: "node22", write: false, alias: desktopNodeTestAliases,
  plugins: [{ name: "catalog-comparison", setup(build) { usePerfBaseline(build, rev, /\/(?:file-conversation-catalog|file-store-utils)\.ts$/); } }]
});
const module = { exports: {} };
let parses = 0;
const json = Object.create(JSON);
json.parse = text => { parses++; return JSON.parse(text); };
new Function("require", "module", "JSON", outputFiles[0].text)(createRequire(import.meta.url), module, json);
const { FileConversationCatalog } = module.exports;
const parent = disposableTestRoot(process.env.ECHOINK_TEST_ROOT ?? process.cwd());
const dir = await mkdtemp(path.join(parent, "catalog-comparison-"));
try {
  // Set a single size to include first-use module/JIT cost for that population.
  const size = Number(process.env.ECHOINK_CATALOG_SIZE);
  for (const count of size ? [size] : [1000, 5000]) {
    const vaultId = "fixture";
    const catalog = new FileConversationCatalog({ storageRootPath: path.join(dir, String(count)), vaultId });
    await catalog.initialize();
    const entries = Array.from({ length: count }, (_, i) => ({
      conversationId: "task-" + i, piSessionId: "session-" + i, title: "Task " + i, vaultId,
      sessionFile: "session-" + i + ".jsonl", status: "active", defaultMemoryMode: "normal",
      createdAt: i + 1, updatedAt: i + 1
    }));
    const drafts = entries.filter((_, i) => i % 5 === 0).map(({ conversationId, piSessionId }) => ({
      draftId: "draft-" + conversationId, conversationId, piSessionId, source: "restart", text: "unsent draft", createdAt: 10
    }));
    const diagnostics = entries.filter((_, i) => i % 20 === 0).map(({ conversationId, piSessionId }) => ({
      diagnosticId: "note-" + conversationId, conversationId, piSessionId, code: "runtime_interrupted", message: "test", createdAt: 10
    }));
    const bytes = JSON.stringify({ schemaVersion: 1, vaultId, entries, drafts, diagnostics });
    await writeFile(catalog.filePath, bytes);
    const measure = async fn => {
      parses = 0;
      const start = performance.now();
      await fn();
      return { ms: Math.round((performance.now() - start) * 10) / 10, parses };
    };
    const cold = await measure(async () => { assert.equal((await catalog.get("task-0")).title, "Task 0"); });
    const warm = await measure(async () => {
      for (let i = 0; i < 24; i++) {
        const id = "task-" + (count - 20 * (1 + i));
        const row = await catalog.get(id);
        assert.equal(row.conversationId, id);
        row.title = "client-only edit";
        if (i % 4 === 0) {
          const support = await catalog.readSupportState(id);
          assert.notEqual(support.catalog.title, row.title);
          assert.equal(support.drafts[0].text, "unsent draft");
          assert.equal(support.diagnostics[0].message, "test");
          support.drafts[0].text = "client-only edit";
        }
      }
    });
    assert.equal((await catalog.drafts("task-" + (count - 20)))[0].text, "unsent draft");
    const changed = bytes.replace('"title":"Task 0"', '"title":"Edit 0"');
    assert.equal(changed.length, bytes.length);
    await writeFile(catalog.filePath, changed);
    assert.equal((await catalog.get("task-0")).title, "Edit 0");
    const write = await measure(async () => {
      await catalog.rename("task-1", "new", count + 100);
      await catalog.status("task-1", "archived", count + 200);
    });
    const disk = JSON.parse(await readFile(catalog.filePath, "utf8"));
    assert.equal(disk.entries[0].title, "Edit 0");
    assert.equal(disk.entries[1].status, "archived");
    assert.equal(disk.entries[1].title, "new");
    assert.equal(disk.entries[1].sessionFile, "session-1.jsonl");
    assert.deepEqual(disk.drafts, drafts);
    await writeFile(catalog.filePath, "{truncated");
    await assert.rejects(catalog.get("task-0"), { code: "store-corrupt" });
    await writeFile(catalog.filePath, bytes);
    assert.equal((await catalog.get("task-0")).title, "Task 0");
    console.log(JSON.stringify({ revision: rev ?? "current", count, drafts: drafts.length, diagnostics: diagnostics.length,
      bytes: Buffer.byteLength(bytes), cold, warm, write }));
  }
} finally { await rm(dir, { recursive: true, force: true }); }
