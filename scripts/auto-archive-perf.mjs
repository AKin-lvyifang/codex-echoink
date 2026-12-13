import { usePerfBaseline } from "./perf-baseline.mjs";
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { desktopNodeTestAliases } from "./desktop-node-test-host.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const options = process.argv.slice(2);
const baseline = options.find(option => /^--baseline=[a-f0-9]{40}$/u.test(option))?.slice(11);
const mostlyOld = options.includes("--mostly-old");
const race = options.includes("--race");
if (race && (mostlyOld || baseline) || options.some(option => !["--mostly-old", "--race"].includes(option) && !/^--baseline=[a-f0-9]{40}$/u.test(option))) {
  throw new Error("Use [--mostly-old] [--baseline=<40-character Git commit>] or --race.");
}
const source = file => baseline ? execFileSync("git", ["show", baseline + ":" + file], { cwd: root, encoding: "utf8" }) : readFileSync(path.join(root, file), "utf8");
const main = ts.createSourceFile("src/main.ts", source("src/main.ts"), ts.ScriptTarget.Latest, true);
const method = name => main.statements.filter(ts.isClassDeclaration).flatMap(node => [...node.members])
  .find(node => ts.isMethodDeclaration(node) && node.name?.getText(main) === name);
const initializer = method("initializeAutoArchive");
if (!initializer) throw new Error("Could not locate the production archiver.");

const { outputFiles } = await build({
  stdin: { resolveDir: root, loader: "ts", contents: `
    import assert from "node:assert/strict";
    import { mkdir, mkdtemp, realpath, rename, rm, writeFile } from "node:fs/promises";
    import { tmpdir } from "node:os";
    import path from "node:path";
    import { ConversationAutoArchive } from "./src/plugin/conversation-auto-archive";
    import { FileConversationCatalog } from "./src/harness/pi-native/file-conversation-catalog";
    import { FileProductRunStore } from "./src/harness/pi-native/file-product-run-store";
    import { stablePathToken } from "./src/harness/pi-native/file-store-utils";
    const VIEW_TYPE_CODEX = "fixture";
    class CodexView {}
    class ArchiveFixture {
      constructor(data, catalog) {
        this.piLocalData = data; this.catalog = catalog;
        this.settings = { autoArchiveDays: 0, sessions: [], activeSessionId: "" };
        this.app = { workspace: { getLeavesOfType: () => [] } };
        this.changes = 0;
        this.conversationCatalogListeners = [() => { this.changes++; }];
        this.register = () => {};
        this.archived = []; this.prepared = []; this.refreshes = 0;
        this.piRuntimeBundle = { runtime: { releaseConversationIfIdle: async id => { this.prepared.push(id); return true; } } };
      }
      isAutoArchiveProtected(id) { return id === "task-999"; }
      async setPiConversationStatus(id, status) { this.archived.push(id); await this.catalog.status(id, status); }
      async syncPiConversationTaskMetadata() {}
      getKnowledgeSystemService() { return { ready: Promise.resolve() }; }
      getConversationRunService() { return { detachTask: async id => { this.archived.push(id); } }; }
      async saveSettings() { this.refreshes++; }
      ${initializer.getText(main)}
    }
    module.exports = async function run(metrics, baseline, mostlyOld, race) {
      const storageRootPath = await realpath(await mkdtemp(path.join(tmpdir(), "echoink-auto-archive-")));
      try {
        const count = 1000, now = Date.now(), old = now - 30 * 86_400_000;
        const draftCount = mostlyOld ? 20 : 700, recentEnd = mostlyOld ? 40 : 996;
        const vaultId = "synthetic-archive", catalog = new FileConversationCatalog({ storageRootPath, vaultId });
        const productRuns = new FileProductRunStore({ storageRootPath, vaultId, catalog });
        const entries = Array.from({ length: count }, (_, i) => ({
          conversationId: "task-" + i, piSessionId: "session-" + i, title: "Synthetic", vaultId,
          status: "active", defaultMemoryMode: "normal", createdAt: old, updatedAt: old
        }));
        const draft = entry => ({ draftId: "draft-" + entry.conversationId, conversationId: entry.conversationId, piSessionId: entry.piSessionId, source: "restart", text: "Unsubmitted synthetic text", createdAt: now });
        await catalog.initialize();
        await writeFile(catalog.filePath, JSON.stringify({ schemaVersion: 1, vaultId, entries, diagnostics: [], drafts: entries.slice(0, draftCount).map(draft) }));
        await mkdir(productRuns.rootPath, { recursive: true });
        async function publishRun(i, updatedAt, { suffix = "", inPlace = false } = {}) {
          const entry = entries[i], productRunId = "run-" + i + suffix;
          const target = path.join(productRuns.rootPath, stablePathToken(productRunId) + ".json");
          const run = { productRunId, conversationId: entry.conversationId, piSessionId: entry.piSessionId,
            userEntryId: "entry-" + i, toolCallIds: [], memoryMode: "normal",
            state: "accepted", activeLeafId: null, createdAt: old, updatedAt };
          if (inPlace) await writeFile(target, JSON.stringify({ schemaVersion: 1, vaultId, run }));
          else {
            await writeFile(target + ".new", JSON.stringify({ schemaVersion: 1, vaultId, run }));
            await rename(target + ".new", target);
          }
        }
        for (let from = 0; from < count; from += 16) {
          await Promise.all(entries.slice(from, from + 16).map((_entry, offset) => {
            const i = from + offset;
            return publishRun(i, i >= draftCount && i < recentEnd ? now : old);
          }));
        }
        await productRuns.initialize();
        const concurrentWrites = new Map();
        function beforeFinalCheck(id) {
          if (id !== "task-997" && id !== "task-998" && (id !== "task-995" || !mostlyOld)) return;
          if (!concurrentWrites.has(id)) {
            concurrentWrites.set(id, id === "task-997" ? catalog.drafts(id, [draft(entries[997])])
              : id === "task-998" ? publishRun(998, now, { inPlace: true }) : publishRun(995, now, { suffix: "-new" }));
          }
          return concurrentWrites.get(id);
        }
        const participatingCatalog = {
          get: async id => { await beforeFinalCheck(id); return await catalog.get(id); },
          drafts: async id => { await beforeFinalCheck(id); return await catalog.drafts(id); },
          listAutoArchiveCandidates: (...args) => catalog.listAutoArchiveCandidates(...args),
          archiveInactive: (...args) => catalog.archiveInactive(...args),
          readAutoArchiveActivity: async id => { await beforeFinalCheck(id); return await catalog.readAutoArchiveActivity(id); }
        };
        const runs = { list: async id => { await beforeFinalCheck(id); return await productRuns.list(id); },
          recentlyActiveConversations: (ids, cutoff, live) => productRuns.recentlyActiveConversations(ids, cutoff, live),
          archiveActivityReader: () => {
            const read = productRuns.archiveActivityReader();
            return async (ids, ...args) => {
              if (Array.isArray(ids)) await Promise.all(ids.map(beforeFinalCheck));
              else await beforeFinalCheck(ids);
              return await read(ids, ...args);
            };
          } };
        const host = new ArchiveFixture({ catalog: participatingCatalog, productRuns: runs,
          listConversations: statuses => catalog.list({ statuses }) }, catalog);
        host.settings.sessions = entries.map(entry => ({ id: entry.conversationId }));
        host.settings.activeSessionId = host.piActivatedConversationId = "task-996";
        const disabled = await metrics(() => { host.initializeAutoArchive(); return host.autoArchive.scan(); });
        assert.equal(disabled.catalogReads + disabled.runReads + disabled.runDirectories, 0);
        if (race) race.afterSecondStat(stablePathToken("run-996") + ".json", () => publishRun(996, now));
        const enabled = await metrics(async () => {
          host.settings.autoArchiveDays = 7;
          host.autoArchive.configure();
          await host.autoArchive.scan();
        });
        if (race) {
          assert.ok(race.replaced(), "the external writer must replace an existing run during the final activity read");
          assert.equal((await catalog.get("task-996")).status, "active", "an atomic replacement with the same file name must keep its task active");
          assert.deepEqual(host.archived, []);
          assert.equal(host.settings.activeSessionId, "task-996");
          assert.equal(host.refreshes, 0);
          await catalog.drafts("task-997", []);
          host.saveSettings = async () => { throw Error("synthetic setting save failure"); };
          const warn = console.warn;
          let warnings = 0;
          try {
            console.warn = () => { warnings++; };
            await host.autoArchive.scan();
          } finally { console.warn = warn; }
          assert.equal((await catalog.get("task-997")).status, "archived");
          assert.equal(host.changes, 1, "a committed archive still reaches the view when saving settings fails");
          assert.equal(warnings, 1);
          await host.autoArchive.dispose();
          console.log("Concurrent replacement stayed active. A committed change remained visible after a settings save failure.");
          return;
        }
        const excluded = new Set([995, 997, 998, 999]);
        const expected = entries.slice(recentEnd).flatMap((entry, offset) => excluded.has(recentEnd + offset) ? [] : [entry.conversationId]).sort();
        assert.deepEqual(host.archived.sort(), expected, "real drafts, recent runs and concurrent updates must all stay active");
        assert.equal(host.refreshes, 1, "only one final save and refresh");
        assert.equal(host.changes, 1, "only one catalog notification");
        assert.deepEqual((await catalog.list({ statuses: ["archived"] })).map(row => row.conversationId).sort(), expected);
        assert.deepEqual(host.settings.sessions.map(row => row.id).sort(), (await catalog.list({ statuses: ["active"] })).map(row => row.conversationId).sort());
        assert.equal(host.settings.activeSessionId, "task-0");
        if (!baseline) {
          assert.deepEqual(host.prepared.sort(), expected);
          assert.equal(host.piActivatedConversationId, null);
          assert.equal(enabled.catalogWrites, 1 + Math.ceil(expected.length / 32), "one concurrent draft and one publication per group");
          assert.ok(enabled.catalogReads < 100, "catalog access must scale with groups rather than expired tasks");
        }
        if (mostlyOld && !baseline) {
          assert.equal(enabled.runReads, 2, "stable file stamps allow metadata reuse, including for old tasks");
          assert.equal(enabled.runDirectories, 2, "only initial discovery and adding a new run need enumeration");
        }
        await host.autoArchive.dispose();
        console.log(JSON.stringify({ implementation: baseline ?? "working tree", mostlyOld, entries: count, archived: host.archived.length, disabled, enabled }));
      } finally { await rm(storageRootPath, { recursive: true, force: true }); }
    };
  ` }, bundle: true, write: false, format: "cjs", platform: "node",
  plugins: [{ name: "archive-fixture", setup(context) {
    context.onResolve({ filter: /^obsidian$/ }, () => ({ path: desktopNodeTestAliases.obsidian }));
    usePerfBaseline(context, baseline, /\/(?:conversation-auto-archive|file-conversation-catalog|file-store-utils|file-product-run-store)\.ts$/);
  } }]
});
const require = createRequire(import.meta.url), fs = require("node:fs/promises");
const { readFile, readdir, stat, rename } = fs;
let current;
fs.rename = async (source, dest) => {
  await rename(source, dest);
  if (current && typeof dest === "string" && path.basename(dest) === "conversation-catalog.v1.json") current.catalogWrites++;
};
fs.readFile = async (file, ...args) => {
  if (current && typeof file === "string") {
    if (path.basename(file) === "conversation-catalog.v1.json") current.catalogReads++;
    if (path.basename(path.dirname(file)) === "product-runs") current.runReads++;
  }
  return await readFile(file, ...args);
};
fs.readdir = async (file, ...args) => {
  if (current && typeof file === "string" && path.basename(file) === "product-runs") current.runDirectories++;
  return await readdir(file, ...args);
};
let replacementName, replacement, targetStats = 0;
fs.stat = async (file, ...args) => {
  if (current && typeof file === "string") {
    if (path.basename(file) === "product-runs") current.directoryStats++;
    else if (path.basename(path.dirname(file)) === "product-runs") current.runStats++;
  }
  const observed = await stat(file, ...args);
  if (current && replacementName && typeof file === "string" && path.basename(file) === replacementName && ++targetStats === 2) {
    await replacement();
  }
  return observed;
};
const metrics = async run => {
  current = { catalogReads: 0, catalogWrites: 0, runReads: 0, runDirectories: 0, directoryStats: 0, runStats: 0 };
  const start = performance.now();
  try { await run(); return { ...current, durationMs: Math.round(performance.now() - start) }; }
  finally { current = undefined; }
};
const module = { exports: {} };
new Function("require", "module", "window", outputFiles[0].text)(require, module, { setInterval: () => 1, clearInterval() {} });
await module.exports(metrics, baseline, mostlyOld, race && {
  afterSecondStat(name, publish) { replacementName = name; replacement = publish; },
  replaced() { return targetStats >= 2; }
});
