import { usePerfBaseline } from "./perf-baseline.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { builtinModules, createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { memoryFs } from "../tests/vault-identity/memory-fs.mjs";
import { desktopNodeTestAliases } from "./desktop-node-test-host.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const baseline = process.argv.find(arg => arg.startsWith("--baseline="))?.slice("--baseline=".length);
if (baseline !== undefined && !/^[a-f\d]{7,40}$/iu.test(baseline)) throw new Error("Use --baseline=<commit-sha>.");
const fs = memoryFs(), require = createRequire(import.meta.url);
let counts;
for (const op of ["lstat", "realpath", "readdir", "readFile", "writeFile", "rename", "unlink"]) {
  const action = fs[op];
  fs[op] = async (target, ...args) => {
    if (counts) {
      counts[op] = (counts[op] ?? 0) + 1;
      if (op === "readFile" && target.includes("/bindings/")) counts.bindingReads++;
      if (op === "readdir" && /^\/fixture-\d+\/\.echoink(?:\/|$)/u.test(target)) counts.legacyLists++;
      if (op === "readdir" && target.includes("/memory/")) counts.memoryLists++;
    }
    return action(target, ...args);
  };
}
const { outputFiles } = await build({
  stdin: { contents: 'export { prepareVaultIdentity } from "./src/plugin/vault-identity";', resolveDir: root },
  bundle: true, write: false, platform: "node", format: "cjs", target: "node22", alias: desktopNodeTestAliases,
  loader: { ".md": "text", ".svg": "dataurl", ".webp": "dataurl" },
  plugins: baseline ? [{ name: "startup-migration-baseline", setup(plugin) {
    usePerfBaseline(plugin, baseline, /\/(vault-data-migration|plugin\/vault-identity|personal-memory-repository)\.ts$/);
  } }] : []
});
const module = { exports: {} };
new Function("module", "exports", "require", outputFiles[0].text)(module, module.exports, name => {
  if (name === "node:fs/promises" || name === "fs/promises") return fs;
  if (name === "node:fs" || name === "fs") return { constants: require(name).constants, watch: () => ({ close() {}, on() {}, unref() {} }) };
  if (name.startsWith("node:") || builtinModules.includes(name)) return require(name);
  throw new Error(`Unexpected fixture dependency: ${name}`);
});
const { prepareVaultIdentity } = module.exports;
const json = async (target, value) => { await fs.mkdir(path.dirname(target), { recursive: true }); await fs.writeFile(target, JSON.stringify(value)); };

for (const sessions of [100, 2000]) {
  const vaultRoot = `/fixture-${sessions}`;
  const pluginDataRoot = `${vaultRoot}/.obsidian/plugins/codex-echoink`, product = `${pluginDataRoot}/pi-agent-product-v1`;
  const vaultId = `sha256:${"a".repeat(64)}`;
  const store = `${product}/vaults/${createHash("sha256").update(vaultId).digest("hex")}`;
  await json(`${product}/vault-identity.json`, { schemaVersion: 1, vaultId });
  await json(`${product}/mobile-memory-migration.json`, { schemaVersion: 1 });
  await json(`${product}/identity-migration-report.json`, { schemaVersion: 1, vaultId, retainedHistoricalIds: [] });
  await json(`${vaultRoot}/.echoink/shared-user/.runtime/manifest.json`, { schemaVersion: 1, vaultId });
  await json(`${store}/conversation-catalog.v1.json`, { schemaVersion: 1, vaultId,
    entries: Array.from({ length: sessions }, (_, i) => ({ conversationId: `conversation-${i}`, piSessionId: `session-${i}`, sessionFile: `session-${i}.jsonl` })) });
  await fs.mkdir(`${product}/.echoink/shared-user/.runtime/transactions`, { recursive: true });
  for (let i = 0; i < sessions; i++) {
    await json(`${product}/bindings/conversations/${i}.json`, { vaultId });
    await json(`${product}/bindings/sessions/${i}.json`, { vaultId });
  }
  for (let i = 0; i < 32; i++) await json(`${product}/.echoink/shared-user/memory/facts/${i}.md`, { id: i });

  for (let launch = 1; launch <= 2; launch++) {
    counts = { bindingReads: 0, legacyLists: 0, memoryLists: 0 };
    const identity = await prepareVaultIdentity({ vaultRoot, pluginDataRoot });
    assert.equal(identity.vaultId, vaultId);
    assert.equal(counts.writeFile ?? 0, 0);
    console.log(JSON.stringify({ implementation: baseline ?? "working tree", sessions, launch, ...counts }));
    if (baseline) {
      assert.equal(counts.bindingReads, sessions * 2);
      assert(counts.legacyLists > 0 && counts.memoryLists > 0);
    } else assert.deepEqual([counts.bindingReads, counts.legacyLists, counts.memoryLists], [0, 0, 0]);
    counts = undefined;
  }
}
