import { usePerfBaseline } from "./perf-baseline.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { memoryFs } from "../tests/vault-identity/memory-fs.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const baseline = process.argv[2]?.match(/^--baseline=([a-f\d]{7,40})$/iu)?.[1];
if (process.argv.length > 3 || (process.argv[2] && !baseline)) throw new Error("Use --baseline=<commit-sha>.");

async function implementation(fs, commit) {
  const { outputFiles } = await build({
    stdin: { resolveDir: root, contents: `
      export { PiLocalDataService } from "./src/plugin/pi-local-data-service";
      export { piNativeVaultFileLayout } from "./src/harness/pi-native/file-store-utils";
    ` },
    alias: { obsidian: path.join(root, "src/tests/obsidian-shim.ts") },
    loader: { ".md": "text", ".svg": "dataurl", ".webp": "dataurl" },
    plugins: [{ name: "offline-layout-fixture", setup(builder) {
      builder.onResolve({ filter: /^@earendil-works\/pi-coding-agent$/ }, () => ({ path: "session", namespace: "fixture" }));
      builder.onLoad({ filter: /^session$/, namespace: "fixture" }, () => ({ contents: `
        const unavailable = () => { throw new Error("Session APIs are outside this filesystem fixture"); };
        export const CURRENT_SESSION_VERSION = 3, SessionManager = { open: unavailable };
        export const convertToLlm = unavailable, formatSkillsForPrompt = unavailable,
          sessionEntryToContextMessages = unavailable, defineTool = unavailable;
      ` }));
      usePerfBaseline(builder, commit, /\/src\/(?:plugin\/pi-local-data-service|harness\/pi-native\/(?:file-store-utils|file-conversation-catalog|file-product-run-store|tool-authorization|domain-receipt-store)|knowledge-base\/usage)\.ts$/);
    } }],
    bundle: true, write: false, platform: "node", target: "node22", format: "cjs",
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputFiles[0].text)(id => {
    if (id === "node:fs/promises" || id === "fs/promises") return fs;
    if (id === "node:fs" || id === "fs") return { constants: require(id).constants, watch: () => ({ close() {}, on() {}, unref() {} }) };
    return require(id);
  }, module, module.exports);
  return module.exports;
}

async function measure(commit) {
  const fs = memoryFs();
  const cwd = path.resolve("/echoink-layout-fixture");
  const host = { getVaultPath: () => cwd, getPluginDataDirName: () => ".obsidian/plugins/codex-echoink" };
  let operations;
  let blockedDirectory;
  const instrumented = { ...fs,
    async mkdir(directory, options) {
      operations?.mkdirs.push(directory);
      if (directory === blockedDirectory) throw Object.assign(new Error("Synthetic layout mkdir failure"), { code: "EACCES" });
      return await fs.mkdir(directory, options);
    },
    async readFile(...args) { if (operations) operations.readFiles++; return await fs.readFile(...args); },
    async readdir(...args) { if (operations) operations.readDirectories++; return await fs.readdir(...args); },
  };
  const { PiLocalDataService, piNativeVaultFileLayout } = await implementation(instrumented, commit);
  await fs.mkdir(cwd, { recursive: true });

  async function start() {
    const stats = { mkdirs: [], readFiles: 0, readDirectories: 0 };
    operations = stats;
    let service;
    try { service = await PiLocalDataService.create(host); }
    finally { operations = undefined; }
    const layout = piNativeVaultFileLayout(service.piNativeStorageRootPath, service.vaultIdentity.vaultId);
    assert.deepEqual(await service.listConversations(), []);
    const counts = {};
    for (const key of ["vaultRootPath", "sessionRootPath", "productRunsRootPath", "conversationBindingsRootPath", "piSessionBindingsRootPath"]) {
      counts[key] = stats.mkdirs.filter(directory => directory === layout[key]).length;
      assert.ok((await fs.stat(layout[key])).isDirectory());
    }
    for (const directory of [service.approvals.rootPath, service.receipts.operationsRootPath, service.receipts.receiptsRootPath, service.knowledgeUsageStore.rootPath]) {
      assert.ok((await fs.stat(directory)).isDirectory());
    }
    return { service, layout, calls: { layoutMkdirs: counts, mkdirs: stats.mkdirs.length, readFiles: stats.readFiles, readDirectories: stats.readDirectories } };
  }

  const cold = await start();
  await cold.service.dispose();
  const warm = await start();
  await warm.service.dispose();
  await fs.rm(warm.layout.sessionRootPath);
  blockedDirectory = warm.layout.sessionRootPath;
  try { await assert.rejects(PiLocalDataService.create(host), { code: "EACCES" }); }
  finally { blockedDirectory = undefined; }
  const retry = await start();
  try {
    const entry = { vaultId: retry.service.vaultIdentity.vaultId, conversationId: "fixture-conversation",
      piSessionId: "fixture-session", status: "active", defaultMemoryMode: "normal", title: "Fixture", createdAt: 1, updatedAt: 1 };
    await retry.service.catalog.upsert(entry);
    await fs.rm(retry.layout.productRunsRootPath);
    await retry.service.productRuns.create({ productRunId: "fixture-run", conversationId: entry.conversationId,
      piSessionId: entry.piSessionId, userEntryId: "fixture-entry", state: "accepted", toolCallIds: [],
      memoryMode: "normal", activeLeafId: null, createdAt: 1, updatedAt: 1 });
    assert.equal((await retry.service.productRuns.read("fixture-run"))?.productRunId, "fixture-run");
  } finally { await retry.service.dispose(); }
  return { cold: cold.calls, warm: warm.calls, retry: retry.calls };
}

const before = baseline && await measure(baseline);
const after = await measure();
if (before) {
  for (const scenario of ["cold", "warm", "retry"]) {
    assert.ok(before[scenario].layoutMkdirs.sessionRootPath > 1, "reference repeats layout work");
    for (const [directory, count] of Object.entries(after[scenario].layoutMkdirs)) {
      const catalogWrite = scenario === "cold" && directory === "vaultRootPath" ? 1 : 0;
      assert.equal(count, 1 + catalogWrite, `${scenario} creates ${directory} once, plus any independent atomic catalog write`);
    }
    assert.equal(after[scenario].readFiles, before[scenario].readFiles);
    assert.equal(after[scenario].readDirectories, before[scenario].readDirectories);
  }
}
console.log(JSON.stringify({ ...(before ? { before } : {}), after }, null, 2));
