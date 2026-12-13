import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import ts from "typescript";

const sourceUrl = new URL("../src/main.ts", import.meta.url);
const source = ts.createSourceFile("main.ts", await readFile(sourceUrl, "utf8"), ts.ScriptTarget.Latest, true);
const plugin = source.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === "CodexForObsidianPlugin");
const productionMembers = [
  "echoInkMcpController", "echoInkMcpDisposed", "echoInkMcp", "syncEchoInkMcp", "disposeEchoInkMcp",
  "piTaskMetadataSyncTail", "piTaskMetadataWriteTails", "syncPiConversationTaskMetadata", "readAndSyncPiConversationTaskMetadata", "setPiConversationTaskMetadata"
].map(name => {
  const member = plugin?.members.find(candidate => candidate.name?.getText(source) === name);
  assert.ok(member, `Missing production member ${name}`);
  return member.getText(source);
});

// Bundle just these production methods and a local stand-in for the MCP server.
// No Obsidian, filesystem-backed catalog, account, or listener is needed.
const result = await build({
  stdin: {
    contents: `
      import { applyConversationTaskMetadata, normalizeConversationTaskMetadata, patchConversationTaskMetadata } from "./agents/task-metadata";
      export const Platform = { isDesktopApp: true };
      export class StartupHost {
        constructor(catalog, sessions = []) {
          this.piLocalData = catalog ? { catalog } : null;
          this.settings = { sessions, mcpServer: { enabled: false } };
          this.accountService = {};
        }
        async ensurePiLocalData() { return this.piLocalData; }
        ${productionMembers.join("\n")}
      }
    `,
    resolveDir: fileURLToPath(new URL(".", sourceUrl)),
    loader: "ts"
  },
  bundle: true,
  format: "cjs",
  platform: "node",
  write: false,
  plugins: [{
    name: "mcp-startup-test-controller",
    setup(builder) {
      builder.onResolve({ filter: /^\.\/mcp-server\/plugin-service$/ }, () => ({ path: "controller", namespace: "test-mcp" }));
      builder.onLoad({ filter: /.*/, namespace: "test-mcp" }, () => ({
        contents: `
          reports.moduleLoads++;
          export class EchoInkMcpController {
            constructor(host) { this.host = host; reports.creations++; }
            async sync() { reports.enabledDuringSync.push(this.host.settings.mcpServer.enabled); }
            dispose() { reports.disposals++; }
          }
        `
      }));
    }
  }]
});
const reports = { moduleLoads: 0, creations: 0, enabledDuringSync: [], disposals: 0 };
const fixtureModule = { exports: {} };
new Function("require", "module", "exports", "reports", result.outputFiles[0].text)(
  createRequire(import.meta.url), fixtureModule, fixtureModule.exports, reports
);
const { StartupHost, Platform } = fixtureModule.exports;

const disabled = new StartupHost();
await disabled.syncEchoInkMcp();
assert.equal(reports.moduleLoads, 0);
assert.equal(reports.creations, 0);
disabled.disposeEchoInkMcp();
assert.equal(disabled.echoInkMcp, null);
assert.equal(reports.moduleLoads, 0);

const enabled = new StartupHost();
enabled.settings.mcpServer.enabled = true;
Platform.isDesktopApp = false;
await enabled.syncEchoInkMcp();
assert.equal(enabled.echoInkMcp, null);
assert.equal(reports.moduleLoads, 0);

Platform.isDesktopApp = true;
await enabled.syncEchoInkMcp();
assert.equal(reports.moduleLoads, 1);
assert.equal(reports.creations, 1);
assert.ok(enabled.echoInkMcp);
enabled.settings.mcpServer.enabled = false;
await enabled.syncEchoInkMcp();
assert.deepEqual(reports.enabledDuringSync, [true, false], "An already-created controller must stop when disabled");
enabled.disposeEchoInkMcp();
enabled.disposeEchoInkMcp();
assert.equal(reports.disposals, 1);
assert.equal(enabled.echoInkMcp, null);

const settingsPage = new StartupHost();
const controller = settingsPage.echoInkMcp;
assert.ok(controller, "Opening MCP settings must still expose its controls even with the server disabled");
assert.equal(settingsPage.echoInkMcp, controller);
assert.equal(reports.creations, 2);
settingsPage.settings.mcpServer.enabled = true;
await settingsPage.syncEchoInkMcp();
assert.deepEqual(reports.enabledDuringSync, [true, false, true]);
settingsPage.disposeEchoInkMcp();

function row(id, extra) {
  return { conversationId: id, piSessionId: `pi-${id}`, status: "active", taskMetadataUpdatedAt: 10, taskStage: "saved", ...extra };
}

function shell(id, extra) {
  return { id, piSessionId: `pi-${id}`, taskMetadataUpdatedAt: 3, taskStage: "old", ...extra };
}

function memoryCatalog(entries) {
  const rows = new Map(entries.map(entry => [entry.conversationId, entry]));
  const counts = { list: 0, get: 0, update: 0 };
  const catalog = {
    async list() { counts.list++; return structuredClone([...rows.values()]); },
    async get(id) { counts.get++; return structuredClone(rows.get(id) ?? null); },
    async updateTaskMetadata(id, metadata, expected, revision) {
      counts.update++;
      assert.equal(rows.get(id).taskMetadataUpdatedAt, expected);
      const updated = row(id, { ...metadata, taskMetadataUpdatedAt: revision });
      rows.set(id, updated);
      return updated;
    }
  };
  return { catalog, counts, rows };
}

const entries = Array.from({ length: 1000 }, (_unused, index) => row(String(index)));
const standard = memoryCatalog(entries);
const sessions = entries.map(entry => shell(entry.conversationId));
const standardHost = new StartupHost(standard.catalog, sessions);
await standardHost.syncPiConversationTaskMetadata();
assert.deepEqual(standard.counts, { list: 1, get: 0, update: 0 });
assert.ok(sessions.every(session => session.taskStage === "saved" && session.taskMetadataUpdatedAt === 10));
standard.rows.set("0", row("0", { taskMetadataUpdatedAt: 11, taskStage: "next" }));
await standardHost.syncPiConversationTaskMetadata();
assert.equal(sessions[0].taskStage, "next", "A later sync must refresh the snapshot");

const edge = memoryCatalog([
  row("deleted", { status: "deleted" }),
  row("moved", { piSessionId: "new-session-id" }),
  row("newer"),
  row("legacy", { taskMetadataUpdatedAt: undefined })
]);
const edgeSessions = [shell("deleted"), shell("moved"), shell("newer", { taskMetadataUpdatedAt: 20 }), shell("missing"), shell("legacy")];
await new StartupHost(edge.catalog, edgeSessions).syncPiConversationTaskMetadata();
assert.deepEqual(edgeSessions.map(item => item.taskStage), ["old", "old", "old", "old", "old"]);
assert.equal(edge.counts.update, 1);
assert.equal(edge.rows.get("legacy").taskStage, "old");
assert.equal(edge.rows.get("legacy").taskMetadataUpdatedAt, edgeSessions[4].taskMetadataUpdatedAt);

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

for (const startsBeforeSnapshot of [true, false]) {
  const { catalog, counts, rows } = memoryCatalog([row("pending"), row("legacy", { taskMetadataUpdatedAt: undefined })]);
  const pendingShell = shell("pending");
  const legacyShell = shell("legacy");
  const host = new StartupHost(catalog, [pendingShell, legacyShell]);
  const reading = deferred();
  const releaseRead = deferred();
  const writing = deferred();
  const list = catalog.list;
  catalog.list = async () => {
    const stale = await list();
    reading.resolve();
    await releaseRead.promise;
    return stale;
  };
  const commit = () => {
    rows.set("pending", row("pending", { taskStage: "concurrent write", taskMetadataUpdatedAt: 12 }));
    rows.set("legacy", row("legacy", { status: "deleted", taskMetadataUpdatedAt: undefined }));
    host.piTaskMetadataWriteTails.delete("pending");
    writing.resolve();
  };
  if (startsBeforeSnapshot) host.piTaskMetadataWriteTails.set("pending", writing.promise);
  const sync = host.syncPiConversationTaskMetadata();
  await reading.promise;
  if (startsBeforeSnapshot) commit();
  else host.piTaskMetadataWriteTails.set("pending", writing.promise);
  releaseRead.resolve();
  if (!startsBeforeSnapshot) {
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(pendingShell.taskStage, "old");
    assert.equal(counts.get, 0, "The fresh read must wait for the concurrent write");
    commit();
  }
  await sync;
  assert.equal(pendingShell.taskStage, "concurrent write");
  assert.deepEqual(counts, { list: 1, get: 2, update: 0 }, "A deleted legacy row must never be re-imported");
}

console.log("Startup regression checks passed. Syncing 1,000 stamped conversation shells used 1 catalog read and 0 per-conversation reads.");
