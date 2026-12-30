import assert from "node:assert/strict";
import { MarkdownView, View } from "obsidian";
import { mkdir, readFile, rename, rm, symlink } from "node:fs/promises";
import * as path from "node:path";
import { nativeJournalFixture } from "./native-journal-fixture";
import { nativeJournalPathForDate, readNativeJournalContext } from "../home/native-journal";
import { normalizeObsidianCliRequest, obsidianCliEffect, obsidianCliArgv } from "../harness/pi-native/obsidian-cli-policy";
import { createObsidianNativePort } from "../plugin/obsidian-native-tools";
import { ObsidianPluginDirectory } from "../plugin/obsidian-plugin-directory";
import { OBSIDIAN_CLI_RAW_CONTENT_COMMANDS, obsidianCliOutputIsError, obsidianCliOutputIsNotEnabled, type ObsidianCliProcessResult, type ObsidianCliTransport } from "../plugin/obsidian-official-cli";
import { ObsidianVaultDomainAdapter } from "../plugin/obsidian-vault-domain-adapter";
import { PiObsidianToolSecurity, createPiObsidianToolDefinitions } from "../harness/pi-native/pi-obsidian-tools";
import { FileApprovalTicketStore, normalizeJsonValue, type ApprovalOperationContract } from "../harness/pi-native/tool-authorization";
import { FileDomainReceiptStore } from "../harness/pi-native/domain-receipt-store";
import { recoverPiVaultDomainReceipts } from "../plugin/pi-vault-tool-production";
import { VaultDomainService } from "../harness/pi-native/vault-domain-service";
import type { PiWorkspaceAccess } from "../harness/pi-native/pi-workspace-access";
import { piWorkspaceAllowsTool } from "../harness/pi-native/pi-workspace-access";
import { LifestyleFinanceService } from "../lifestyle/finance-service";
import { LifestyleStore } from "../lifestyle/store";
import type { LifestyleService } from "../lifestyle/service";
import { parseFinanceNote } from "../lifestyle/finance-ledger";
import type { CapabilityAccess } from "../membership/types";
import { emptyKnowledgeFolderBindings } from "../knowledge-base/folder-bindings";

export async function runObsidianCliPrivateBoundaryTests(root: string): Promise<void> {
  const fixture = await nativeJournalFixture(root), fake = officialCliFixture(fixture, root);
  const adapter = new ObsidianVaultDomainAdapter(fixture.app, "private-cli-vault", root);
  const bindings = emptyKnowledgeFolderBindings();
  bindings.roles.templates.enabled = true; bindings.roles.templates.readPaths = ["私有记忆"]; bindings.roles.templates.writePath = "私有记忆";
  const port = createObsidianNativePort(fixture.app, adapter, () => "journal", { transport: fake.transport, knowledgeBindings: () => bindings });
  for (const name of ["私有记忆/偏好.md", ".obsidian/plugins/echoink/cache.md", "私有记忆/view.base", "私有记忆备份/公开.md", "公开/view.base", "公开/board.canvas", "公开/race.md"]) await fixture.write(name, `CLI_BOUNDARY_BODY ${name}`);
  await symlink(path.join(root, "私有记忆/偏好.md"), path.join(root, "linked-private.md"));
  fake.state.activeFile = "私有记忆/偏好.md";
  fake.state.dailyPath = "私有记忆/偏好.md";
  const observations = [];
  const contextObservations = [];
  await readNativeJournalContext(fixture.app, { legacyDirectory: "journal", readTemplate: async () => { throw new Error("No selected template must not read a path"); } });

  const originalRead = adapter.readFile.bind(adapter), contextReads: string[] = [];
  adapter.readFile = async (target, options) => { contextReads.push(target.relativePath); return await originalRead(target, options); };
  const records = fixture.records as Record<string, { instance: { options: Record<string, string> } }>;
  records["daily-notes"].enabled = true;
  for (const template of ["私有记忆/偏好.md", ".obsidian/plugins/echoink/cache.md", "linked-private.md", "私有记忆备份/公开.md"]) {
    records["daily-notes"].instance.options = { folder: "公开", format: "YYYY-MM-DD", template };
    contextReads.length = 0;
    try { contextObservations.push({ template, value: await port.context(), reads: [...contextReads] }); }
    catch (error) { contextObservations.push({ template, error: error instanceof Error ? error.stack : String(error), reads: [...contextReads] }); }
  }
  console.log(JSON.stringify({ kind: "private-boundary-obsidian-context", contextObservations }));
  for (const row of contextObservations) {
    if (row.template.startsWith("私有记忆备份/")) assert.match(row.value?.templateContent ?? "", /CLI_BOUNDARY_BODY/u);
    else { assert.match(row.error ?? "", /private_note_source/u); assert.deepEqual(row.reads, []); }
  }
  records["daily-notes"].instance.options = {};
  adapter.readFile = originalRead;
  for (const request of [{ command: "read", path: "私有记忆/偏好.md" }, { command: "read", file: "偏好" }, { command: "read", path: "linked-private.md" }, { command: "read", path: ".obsidian/plugins/echoink/cache.md" }, { command: "history:read", path: "私有记忆/偏好.md" }, { command: "property:read", path: "私有记忆/偏好.md", name: "preference" }, { command: "base:query", path: "私有记忆/view.base" }, { command: "task", ref: "私有记忆/偏好.md:1" }, { command: "tasks", active: true }, { command: "daily:read" }, { command: "template:read", name: "偏好" }, { command: "search:context", path: "私有记忆", query: "CLI_BOUNDARY_BODY" }]) {
    const before = fake.calls.length;
    try { const result = await port.cli(request as never); observations.push({ request, blocked: false, output: result.output }); }
    catch (error) { observations.push({ request, blocked: /private_note_source/u.test(String(error)), contentCommands: fake.calls.slice(before).filter(call => !["vault", "help", "daily:path"].includes(call[0])) }); }
  }
  const pending = await port.prepare({ command: "read", path: "公开/race.md" });
  await rename(path.join(root, "公开/race.md"), path.join(root, "公开/race-original.md"));
  await symlink(path.join(root, "私有记忆/偏好.md"), path.join(root, "公开/race.md"));
  const beforeRace = fake.calls.length;
  try { await pending.execute(); observations.push({ request: { command: "read-race" }, blocked: false }); }
  catch (error) { observations.push({ request: { command: "read-race" }, blocked: /private_note_source/u.test(String(error)), contentCommands: fake.calls.slice(beforeRace).filter(call => !["vault", "help"].includes(call[0])) }); }
  await rm(path.join(root, "公开/race.md"));
  console.log(JSON.stringify({ kind: "private-boundary-cli", observations }));
  assert.ok(observations.every(value => value.blocked && value.contentCommands?.length === 0), "resolved CLI targets must reject before content command execution");
  assert.match((await port.cli({ command: "read", path: "私有记忆备份/公开.md" })).output!, /CLI_BOUNDARY_BODY/u);
  for (const request of [{ command: "base:query", path: "公开/view.base" }, { command: "read", path: "公开/board.canvas" }, { command: "search", query: "ordinary" }]) assert.ok(["completed", "empty"].includes((await port.cli(request as never)).status));
  console.log("Private CLI explicit targets: path/file/ref/active/daily/template/canonical and execute-time symlink protection; public Base/Canvas and global search retained PASS");
}

type Fixture = Awaited<ReturnType<typeof nativeJournalFixture>>;
export function officialCliFixture(fixture: Fixture, root: string) {
  const calls: string[][] = [];
  const usage: Record<string, string> = {
    version: "", properties: "", help: "<command>", files: "folder=<path> ext=<extension> total", folders: "folder=<path> total", file: "path=<path> file=<name>", folder: "path=<path> info=files|folders|size",
    read: "path=<path> file=<name>", backlinks: "path=<path> file=<name>", outline: "path=<path>", wordcount: "path=<path>", search: "query=<text> path=<folder> limit=<n> format=text|json", "search:context": "query=<text> path=<folder> format=text|json",
    "base:views": "", "base:query": "path=<path> file=<name>", "base:create": "path=<path> name=<name> content=<text>",
    "daily:path": "", daily: "", "daily:read": "", "daily:append": "content=<text> open inline raw heading=<name>", "daily:prepend": "content=<text> open",
    "template:read": "name=<template>", "template:insert": "name=<template>", tasks: "daily active path=<path> verbose", task: "ref=<path:line> path=<path> line=<n> done todo toggle status=<char>",
    "sync:read": "path=<path> version=<n>", "sync:restore": "path=<path> version=<n>",
    diff: "path=<path> filter=local|sync to=<n>", history: "path=<path>", "history:read": "path=<path> version=<n>", "history:restore": "path=<path> version=<n>",
    tabs: "ids", workspace: "ids", "tab:open": "file=<path> view=<type>", open: "path=<path>", "property:read": "path=<path> name=<name>",
    "plugin:disable": "id=<id>", "plugin:enable": "id=<id>", "plugin:reload": "id=<id>", "plugin:uninstall": "id=<id>", "plugin:install": "id=<id> enable", plugins: "", "plugins:enabled": "",
    "future:run": "choice=<value>", "obsidian-excalidraw-plugin:list": "folder=<folder> offset=<offset>", "obsidian-excalidraw-plugin:export": "path=<path> out=<out>",
    bookmarks: "format=json|tsv|csv total", command: "id=<command-id>", create: "path=<path> content=<text> template=<name> overwrite", rename: "path=<path> name=<name>",
    move: "path=<path> to=<path>", delete: "path=<path> permanent", vaults: "total verbose", vault: "info=name|path|files|folders|size", web: "url=<url>"
  };
  const state = { available: true, responses: new Map<string, ObsidianCliProcessResult>(), failAfterDailyWrite: false, truncate: false, mismatch: false, dailyPath: undefined as string | undefined, advertised: Object.keys(usage), historyContent: "Restored snapshot\n", enabled: new Set<string>(), installed: new Set(["sample-plugin"]), activeFile: "", activeView: "markdown" };
  const dailyPath = () => state.dailyPath ?? nativeJournalPathForDate(fixture.app, new Date(), "old-directory");
  const app = fixture.app as any;
  app.workspace.getActiveFile = () => app.vault.getFileByPath(state.activeFile);
  const activeView = Object.assign(new View({} as never), { getViewType: () => state.activeView });
  app.workspace.activeLeaf = { view: activeView };
  app.workspace.getActiveViewOfType = (type: typeof View) => activeView instanceof type ? activeView : null;
  app.plugins = { plugins: { "sample-plugin": {} } };
  const transport: ObsidianCliTransport = { async run(argv, signal) {
    calls.push([...argv]);
    const values = Object.fromEntries(argv.slice(1).filter(value => value.includes("=")).map(value => [value.slice(0, value.indexOf("=")), value.slice(value.indexOf("=") + 1).replaceAll("\\n", "\n").replaceAll("\\t", "\t").replaceAll("\\\\", "\\")]));
    const command = argv[0];
    const done = (output = "") => ({ status: "completed" as const, started: true, output });
    if (signal?.aborted) return { status: "cancelled", started: false, output: "" };
    if (!state.available) return { status: "unavailable", started: false, output: "", reason: "fixture_binary_missing" };
    const response = state.responses.get(command);
    if (response) return response;
    if (command === "vault") return done(state.mismatch ? path.join(root, "other") : root);
    if (command === "help") return done(state.advertised.map(name => "  " + name + (name.startsWith("obsidian-excalidraw-plugin") ? "[Excalidraw]:" : "") + "  Fixture\n" + usage[name].split(" ").filter(Boolean).map(arg => "    " + arg + "  - option").join("\n")).join("\n"));
    if (command === "version") return done("1.13.7 (installer 1.12.7)");
    if (command === "read") return done(await readFile(path.join(root, values.path!), "utf8"));
    if (command === "search" || command === "search:context") {
      const hits: string[] = [];
      for (const file of fixture.app.vault.getMarkdownFiles()) {
        if (values.path && file.path !== values.path && !file.path.startsWith(`${values.path}/`)) continue;
        if ((await fixture.app.vault.read(file)).includes(values.query!)) hits.push(file.path);
      }
      return done(hits.join("\n"));
    }
    if (command === "diff") return done("local versions");
    if (command === "daily:path") return done(dailyPath());
    if (command === "daily:read") return done(await readFile(path.join(root, dailyPath()), "utf8"));
    if (command === "history") return done("1\t2026-10-09\n");
    if (command === "history:read") return done(state.historyContent);
    if (command === "history:restore" || command === "sync:restore") { await fixture.write(values.path!, state.historyContent); return done("Restored"); }
    if (command === "plugins" || command === "plugins:enabled") return done(JSON.stringify([...(command === "plugins" ? state.installed : state.enabled)].map(id => ({ id }))));
    if (command?.startsWith("plugin:")) {
      if (command === "plugin:install") { state.installed.add(values.id!); if (argv.includes("enable")) state.enabled.add(values.id!); }
      if (command === "plugin:enable") state.enabled.add(values.id!);
      if (command === "plugin:disable") state.enabled.delete(values.id!);
      if (command === "plugin:uninstall") { state.installed.delete(values.id!); state.enabled.delete(values.id!); }
      if (command === "plugin:reload") app.plugins.plugins[values.id!] = {};
      return done("Done");
    }
    if (command === "open" || command === "tab:open") { state.activeFile = values.path ?? values.file!; state.activeView = state.activeFile.endsWith(".base") ? "bases" : "markdown"; return done("Opened"); }
    if (command === "daily" || command === "daily:append" || command === "daily:prepend") {
      const relativePath = dailyPath();
      let old = ""; try { old = await readFile(path.join(root, relativePath), "utf8"); } catch {}
      const next = command === "daily" ? old || "# Daily\n" : command === "daily:append" ? old + (argv.includes("inline") ? "" : "\n") + values.content! : values.content! + "\n" + old;
      await fixture.write(relativePath, next);
      if (command === "daily" || argv.includes("open")) state.activeFile = relativePath;
      if (state.failAfterDailyWrite) return { status: "failed", started: true, output: "", reason: "fixture_connection_lost" };
      return done("Updated");
    }
    if (command === "base:create") { await fixture.write(`Records/${values.name}.md`, values.content ?? ""); return done("Created"); }
    if (state.truncate) return { status: "truncated", started: true, output: "partial" };
    return done(command === "search" ? "" : "result");
  } };
  return { transport, calls, state };
}
export async function runOfficialDailyTargetTests(root: string): Promise<void> {
  const fixture = await nativeJournalFixture(root);
  const fake = officialCliFixture(fixture, root);
  const adapter = new ObsidianVaultDomainAdapter(fixture.app, "daily-target-vault", root);
  const port = createObsidianNativePort(fixture.app, adapter, () => "old-directory", { transport: fake.transport });
  fake.state.dailyPath = "2026-10-09.md";
  assert.notEqual(fake.state.dailyPath, nativeJournalPathForDate(fixture.app, new Date(), "old-directory"));
  const located = await port.cli({ command: "daily:path" });
  assert.equal(located.status, "completed");
  assert.equal(located.output, fake.state.dailyPath, "official CLI owns its daily target even without local daily-note settings");
  assert.deepEqual(fake.calls.slice(0, 2), [["vault", "info=path"], ["daily:path"]], "verify current Vault before resolving the official target");
  const approvedPath = fake.state.dailyPath;
  const prepared = await port.prepare({ command: "daily:append", content: "Official daily target" });
  assert.deepEqual(prepared.target, { command: "daily:append", dailyPath: approvedPath });
  let effectsStarted = 0;
  const saved = await prepared.execute(undefined, async () => { effectsStarted++; });
  assert.equal(saved.status, "completed");
  assert.equal(saved.readbackVerified, true);
  assert.equal(effectsStarted, 1);
  const read = await port.cli({ command: "daily:read" });
  assert.match(read.output!, /Official daily target/);
  await assert.rejects(readFile(path.join(root, nativeJournalPathForDate(fixture.app, new Date(), "old-directory")), "utf8"), { code: "ENOENT" });
  await port.cli({ command: "tasks", daily: true });
  assert.deepEqual(fake.calls.at(-1), ["tasks", `path=${approvedPath}`], "daily task queries bind the same official target");
  for (const changedPath of ["Changed settings/2026-10-09.md", "2026-10-10.md"]) {
    const pending = await port.prepare({ command: "daily:append", content: "Must not follow changed target" });
    fake.state.dailyPath = changedPath;
    const writesBefore = fake.calls.filter(argv => argv[0] === "daily:append").length;
    await assert.rejects(pending.execute(undefined, async () => { effectsStarted++; }), /obsidian_cli_daily_target_changed/);
    assert.equal(fake.calls.filter(argv => argv[0] === "daily:append").length, writesBefore, "setting changes and midnight rollover must stop before writing");
    assert.equal(effectsStarted, 1);
    fake.state.dailyPath = approvedPath;
  }
  fake.state.dailyPath = "../outside.md";
  await assert.rejects(port.prepare({ command: "daily:append", content: "Unsafe target" }), /path|traversal/iu);
  fake.state.dailyPath = approvedPath;
  fake.state.mismatch = true;
  const pathsBefore = fake.calls.filter(argv => argv[0] === "daily:path").length;
  await assert.rejects(port.cli({ command: "daily:path" }), /obsidian_cli_vault_mismatch/);
  assert.equal(fake.calls.filter(argv => argv[0] === "daily:path").length, pathsBefore);
  console.log("PASS official daily target defaults, write/readback, frozen target changes and current Vault boundaries");
}
export async function runOfficialCliTests(root: string): Promise<void> {
  const fixture = await nativeJournalFixture(root);
  const fake = officialCliFixture(fixture, root);
  const adapter = new ObsidianVaultDomainAdapter(fixture.app, "cli-vault", root);
  const catalog = new ObsidianPluginDirectory(async () => [{ id: "sample-plugin", name: "Sample Plugin", author: "Official Sample", description: "Synthetic test plugin", repo: "obsidianmd/sample-plugin" }]);
  const port = createObsidianNativePort(fixture.app, adapter, () => "old-directory", { transport: fake.transport, directory: catalog });
  const approvals = new FileApprovalTicketStore({ storageRootPath: path.join(root, ".approvals"), vaultId: adapter.vaultId });
  const receipts = new FileDomainReceiptStore({ storageRootPath: path.join(root, ".receipts"), vaultId: adapter.vaultId });
  await approvals.initialize(); await receipts.initialize();
  let access: PiWorkspaceAccess = { permission: "read-only", mode: "agent", memoryMode: "normal" };
  const identity = { vaultId: adapter.vaultId, conversationId: "cli-conversation", piSessionId: "cli-session", productRunId: "cli-run" };
  let confirmations = 0;
  let lastApproval: any;
  let confirmResult = true;
  let abortConfirmation = false;
  const security = new PiObsidianToolSecurity({ currentAccess: () => access, currentRunIdentity: () => ({ ...identity }), approvals, receipts, userId: "fixture-user", deviceId: "fixture-device", confirmation: { async confirm(input) { lastApproval = input; confirmations++; if (abortConfirmation) throw new Error("cancelled"); assert.equal(input.toolId, "obsidian_cli"); return confirmResult; } } });
  const tools = createPiObsidianToolDefinitions(port, security);
  let sequence = 0;
  const call = async (input: any, toolName = "obsidian_cli", signal?: AbortSignal) => {
    const toolCallId = `official-cli-${++sequence}`;
    const event = { toolName, toolCallId, input } as any;
    const block = await security.handleToolCall(event, signal);
    if (block) return block as any;
    const raw = await tools.find(tool => tool.name === toolName)!.execute(toolCallId, input, signal, undefined);
    const result = await security.handleToolResult({ ...event, ...raw, isError: false } as any);
    return { ...result, value: JSON.parse(result.content[0]!.text), toolCallId };
  };
  assert.equal(obsidianCliEffect({ command: "future:run" }), "other_write");
  assert.equal(obsidianCliEffect({ command: "plugins:restrict" }), "read");
  assert.equal(obsidianCliEffect({ command: "plugins:restrict", off: true }), "other_write");
  assert.deepEqual(obsidianCliArgv(normalizeObsidianCliRequest({ command: "vaults", verbose: true })), ["vaults", "total"]);
  assert.deepEqual(obsidianCliArgv(normalizeObsidianCliRequest({ command: "vault", info: "path" })), ["vault", "info=name"]);
  assert.equal(obsidianCliEffect({ command: "task", ref: "a.md:1" }), "read");
  for (const args of [{ toggle: true }, { done: true }, { todo: true }, { status: "x" }]) {
    assert.equal(obsidianCliEffect({ command: "task", ref: "a.md:1", ...args }), "note_write");
    assert.equal(obsidianCliEffect({ command: "tasks", ...args }), "read");
  }
  for (const input of [{ command: "eval" }, { command: "dev:console" }, { command: "devtools" }, { command: "version", vault: "other" },
    { command: "delete", path: "a.md", permanent: true }, { command: "restart" }, { command: "plugins:restrict", on: true },
    { command: "obsidian-excalidraw-plugin" }, { command: "obsidian-excalidraw-plugin:script" }, { command: "future:run", input: "a.md" },
    { command: "future:run", json: "{}" }, { command: "web", url: "file:///outside" }]) assert.throws(() => normalizeObsidianCliRequest(input));
  assert.deepEqual(obsidianCliArgv({ command: "append", content: String.raw`a\nb`, raw: true }), ["append", String.raw`content=a\nb`, "raw"]);
  assert.equal(obsidianCliEffect({ command: "daily" }), "note_write");
  assert.equal(obsidianCliEffect({ command: "plugin:install", id: "sample-plugin" }), "plugin_write");
  assert.deepEqual(obsidianCliArgv({ command: "daily:append", content: "line 1\n$(evil) `literal`", inline: true }), ["daily:append", "content=line 1\\n$(evil) `literal`", "inline"]);
  for (const command of ["read", "template:read", "history:read", "search:context", "diff", "property:read", "properties", "outline", "base:query", "aliases"]) assert.equal(obsidianCliOutputIsError(command, "Error: valid note text\nUnknown command is also text", ""), false);
  assert.equal(obsidianCliOutputIsError("plugins", "Error: actual CLI failure", ""), true);
  await fixture.write("Read.md", "Error: user text\nUnknown command is note text\n");
  await fixture.write("Views/test.base", "views:\n  - type: table\n    name: All\n");
  await mkdir(path.join(root, "Records"), { recursive: true });
  await fixture.write("EchoInk/工作区/知识库骨架预览.html", "<p>fixture</p>");
  await assert.rejects(port.prepare({ command: "files", folder: "工作区" }),
    { name: "VaultTargetResolutionError", code: "target_not_found" });
  console.log("PASS files folder=工作区: prepare threw VaultTargetResolutionError (target_not_found)");
  for (const ext of [".html", "a/b", "a\\b", "../html", "html total", "tar.gz"]) {
    assert.equal((await call({ command: "files", ext })).value.errorCode, "obsidian_invalid_request");
  }
  fake.state.responses.set("files", { status: "completed", started: true, output: "公开.html\n私有记忆/隐藏.html\n.obsidian/plugins/secret.html\n私有记忆备份/可以.html" });
  const listing = await call({ command: "files", ext: "html" });
  assert.equal(listing.value.output, "公开.html\n私有记忆备份/可以.html");
  fake.state.responses.delete("files");
  const guide = "# 安装说明\n.obsidian/plugins/x\n  插件目录示例\n私有记忆/x\n  目录名称示例\n结束\n";
  await fixture.write("Guide.md", guide);
  const response = (command: string, output: string) => fake.state.responses.set(command, { status: "completed", started: true, output });
  response("history:read", guide);
  response("backlinks", "Guide.md\n私有记忆/hidden.md\n.obsidian/plugins/x.md");
  response("tasks", "私有记忆/hidden.md\n1\t- [ ] PRIVATE_TASK\n\nGuide.md\n2\t- [ ] public");
  const publicHit = { file: "Guide.md", matches: [{ line: 2, text: ".obsidian/plugins/x" }, { line: 4, text: "私有记忆/x" }] };
  response("search:context", JSON.stringify([publicHit, { file: "私有记忆/hidden.md", matches: [{ line: 1, text: "PRIVATE_BODY" }] }]));
  const results = {
    read: (await call({ command: "read", path: "Guide.md" })).value.output,
    history: (await call({ command: "history:read", path: "Guide.md", version: 1 })).value.output,
    backlinks: (await call({ command: "backlinks", path: "Guide.md" })).value.output,
    tasks: (await call({ command: "tasks", verbose: true })).value.output,
    search: JSON.parse((await call({ command: "search:context", query: "x", format: "json" })).value.output)
  };
  assert.deepEqual(results, { read: guide, history: guide, backlinks: "Guide.md", tasks: "Guide.md\n2\t- [ ] public", search: [publicHit] });
  response("search:context", "Guide.md:2: .obsidian/plugins/x\n私有记忆/hidden.md:1: PRIVATE_BODY\nGuide.md:4: 私有记忆/x");
  assert.equal((await call({ command: "search:context", query: "x" })).value.output, "Guide.md:2: .obsidian/plugins/x\nGuide.md:4: 私有记忆/x");
  const leaves = new Map([
    ["a1", { type: "markdown", state: { file: "公开/同名.md" } }],
    ["a2", { type: "markdown", state: { file: "私有记忆/同名.md" } }],
    ["b1", { type: "search", state: {} }]
  ]);
  Object.assign(fixture.app.workspace, { getLeafById(id: string) { return leaves.has(id) ? { getViewState: () => leaves.get(id) } : null; } });
  response("tabs", "[markdown] 同名\ta1\n[markdown] 同名\ta2\n[search] 搜索\tb1\n");
  response("workspace", "main (f1)\n└── tabs (f2)\n    ├── [markdown] 同名 (a1)\n    └── [markdown] 同名 (a2)\nleft (f3)\n└── tabs (f4)\n    └── [search] 搜索 (b1)\n");
  assert.deepEqual([
    (await call({ command: "tabs" })).value.output,
    (await call({ command: "tabs", ids: true })).value.output,
    (await call({ command: "workspace" })).value.output,
    (await call({ command: "workspace", ids: true })).value.output
  ], [
    "[markdown] 同名\n[search] 搜索\n",
    "[markdown] 同名\ta1\n[search] 搜索\tb1\n",
    "main\n└── tabs\n    └── [markdown] 同名\nleft\n└── tabs\n    └── [search] 搜索\n",
    "main (f1)\n└── tabs (f2)\n    └── [markdown] 同名 (a1)\nleft (f3)\n└── tabs (f4)\n    └── [search] 搜索 (b1)\n"
  ]);
  assert.ok(fake.calls.filter(argv => ["tabs", "workspace"].includes(argv[0])).every(argv => argv.includes("ids")));
  console.log("PASS tabs/workspace with and without IDs: kept same-title public note, other views and pane structure");
  fake.state.responses.clear();
  console.log("PASS read and history:read verbatim, public search:context matches intact, private files/backlinks/tasks verbose/search:context rows removed");
  const incorrect = await call({ command: "folders", ext: "html" });
  assert.equal(incorrect.value.errorCode, "obsidian_cli_parameter_not_allowed");
  assert.match(incorrect.value.usage, /folder=<path>/);
  assert.equal((await call({command:"missing:command"})).block, true, "unknown effects require write access");
  assert.match((await call({ command: "help", topic: "obsidian-excalidraw-plugin:list" })).value.output, /offset=<offset>/);
  await call({ command: "obsidian-excalidraw-plugin:list", offset: 0 });
  assert.deepEqual(fake.calls.at(-1), ["obsidian-excalidraw-plugin:list", "offset=0"]);
  await call({ command: "search", query: "many", limit: 50 });
  assert.ok(fake.calls.at(-1)!.includes("limit=50"));
  await call({ command: "diff", path: "Read.md", filter: "sync", to: 2 });
  assert.ok(fake.calls.at(-1)!.includes("filter=sync"));
  for (const ext of ["html", "MP4", "md", "base", "canvas"]) {
    const result = await call({ command: "files", ext });
    assert.equal(result.reason, undefined, `files ext=${ext} should run`);
    assert.equal(result.isError, false);
    assert.deepEqual(fake.calls.at(-1), ["files", `ext=${ext}`]);
  }
  console.log("PASS files ext=html argv, alphanumeric extensions and rejected path characters");
  assert.equal((await call({ command: "read", file: "absent" })).reason, "target_not_found");
  const race = { toolName: "obsidian_cli", toolCallId: "removed-folder", input: { command: "files", folder: "EchoInk/工作区" } };
  assert.equal(await security.handleToolCall({ ...race, type: "tool_call" }), undefined);
  await rename(path.join(root, "EchoInk/工作区"), path.join(root, "EchoInk/归档"));
  await security.execute(race.toolCallId, "obsidian_cli", race.input);
  const removed = await security.handleToolResult({ ...race, type: "tool_result", content: [], details: {}, isError: false });
  assert.deepEqual(JSON.parse(removed.content[0]!.text), { status: "failed", reason: "target_not_found" });
  fake.state.responses.set("files", { status: "failed", started: true, output: "Error: /outside/PRIVATE_FAILURE_CANARY", reason: "obsidian_cli_reported_error" });
  const failed = await call({ command: "files" });
  assert.equal(failed.value.reason, "obsidian_cli_reported_error");
  assert.match(failed.value.usage, /files.*\n.*ext=<extension>/su);
  console.log("PASS public listing retained, private paths/search bodies hidden, official usage without raw errors");
  assert.doesNotMatch(failed.content[0].text, /PRIVATE_FAILURE_CANARY/u);
  fake.state.responses.delete("files");
  assert.equal((await call({ command: "read", path: "Read.md" })).value.status, "completed");
  const disabledOutput = "Command line interface is not enabled. Please turn it on in Settings > General > Advanced.\n";
  const disabledReason = "Obsidian CLI is not enabled. Turn it on in Obsidian Settings > General > Advanced > Command line interface.";
  const disabledOutputs = [disabledOutput, disabledOutput.toUpperCase(), "CLI is not enabled.\n", "cli IS NOT ENABLED.\n"];
  const assertUnavailable = (value: any) => {
    assert.equal(value.available, false);
    assert.equal(value.status, "unavailable");
    assert.equal(value.reason, disabledReason);
    assert.equal(value.errorCode, "obsidian_cli_not_enabled");
  };
  const readContent = await readFile(path.join(root, "Read.md"), "utf8");
  for (const output of disabledOutputs) {
    assert.equal(obsidianCliOutputIsNotEnabled("vault", output), true);
    assert.equal(obsidianCliOutputIsError("vault", output, ""), true, "transport must report disabled CLI output as an error");
    for (const command of OBSIDIAN_CLI_RAW_CONTENT_COMMANDS) {
      assert.equal(obsidianCliOutputIsNotEnabled(command, output), false);
      assert.equal(obsidianCliOutputIsError(command, output, ""), false);
    }
    for (const status of ["completed", "failed"] as const) {
      const response = { status, started: true, output, reason: "obsidian_cli_reported_error" };
      fake.state.responses.set("vault", response);
      const callsBefore = fake.calls.length;
      assertUnavailable(await port.cli({ command: "version" }));
      const modelRead = await call({ command: "version" });
      assertUnavailable(modelRead.value);
      assert.equal(modelRead.isError, true);
      const prepared = await port.prepare({ command: "daily:append", content: "Must not be written" });
      assertUnavailable(prepared.unavailable);
      assertUnavailable(await prepared.execute(undefined, async () => { assert.fail("Unavailable CLI must not start a write"); }));
      access = { ...access, permission: "workspace-write" };
      const confirmationsBefore = confirmations;
      const modelWrite = await call({ command: "daily:append", content: "Must not be written" });
      assertUnavailable(modelWrite.value);
      assert.equal(modelWrite.isError, true);
      assert.equal(confirmations, confirmationsBefore);
      access = { ...access, permission: "read-only" };
      assert.deepEqual(fake.calls.slice(callsBefore), Array.from({ length: 4 }, () => ["vault", "info=path"]), "Disabled CLI must stop before help, daily target resolution or content commands");
      fake.state.responses.delete("vault");
      fake.state.responses.set("help", response);
      const helpCallsBefore = fake.calls.length;
      const modelHelp = await call({ command: "version" });
      assertUnavailable(modelHelp.value);
      assert.equal(modelHelp.value.command, "help", "Unavailable help result must pass through unchanged");
      assert.equal(modelHelp.value.output, undefined);
      assert.equal(modelHelp.isError, true);
      assert.deepEqual(fake.calls.slice(helpCallsBefore), [["vault", "info=path"], ["help"]]);
      fake.state.responses.delete("help");
    }
    await fixture.write("Read.md", `${output}This is note content.\n`);
    const modelContent = await call({ command: "read", path: "Read.md" });
    assert.equal(modelContent.value.status, "completed");
    assert.equal(modelContent.isError, false);
    assert.equal(modelContent.value.output, `${output}This is note content.\n`);
  }
  await fixture.write("Read.md", readContent);
  await assert.rejects(readFile(path.join(root, nativeJournalPathForDate(fixture.app, new Date(), "old-directory")), "utf8"), { code: "ENOENT" });
  for (const output of ["Something is not enabled", "arbitrary text", `First line\n${disabledOutput}`, `\n${disabledOutput}`, ` ${disabledOutput}`]) {
    assert.equal(obsidianCliOutputIsNotEnabled("vault", output), false);
    fake.state.responses.set("vault", { status: "completed", started: true, output });
    await assert.rejects(port.cli({ command: "version" }), /obsidian_cli_vault_mismatch/);
    assert.equal((await call({ command: "version" })).reason, "obsidian_cli_vault_mismatch");
  }
  fake.state.responses.clear();
  assert.equal((await call({ command: "search", query: "missing", path: "Records" })).value.status, "empty");
  assert.equal((await call({ command: "folder", path: "Read.md" })).block, true);
  assert.equal((await call({ command: "read", path: "../escape.md" })).block, true);
  await call({ command: "diff", path: "Read.md" });
  assert.ok(fake.calls.some(argv => argv[0] === "diff" && argv.includes("filter=local")));
  const pluginSearch = await call({ query: "sample" }, "obsidian_plugin_search");
  assert.equal(pluginSearch.value.plugins[0].id, "sample-plugin"); assert.equal(pluginSearch.value.installedList, false);
  assert.equal((await call({ query: "no match" }, "obsidian_plugin_search")).value.status, "empty");
  assert.equal(confirmations, 0);
  for (const mode of ["agent", "plan"] as const) {
    access = { ...access, mode };
    for (const input of [{command:"future:run"},{command:"command",id:"test"},{command:"task",ref:"Read.md:1",done:true},{command:"daily"}, { command: "daily:append", content: "no" }, { command: "history:restore", path: "Read.md", version: 1 }, { command: "plugin:install", id: "sample-plugin" }, { command: "open", path: "Read.md" }, { command: "base:create", path: "Views/test.base", name: "No" }]) {
      assert.equal(piWorkspaceAllowsTool({ ...access, toolName: "obsidian_cli", toolArguments: input, planToolNames: ["obsidian_cli"], memoryToolNames: [], externalReadToolNames: [] }), false);
      assert.equal((await call(input)).block, true);
    }
  }
  access = { ...access, permission: "workspace-write", mode: "plan" };
  assert.equal((await call({ command: "daily:append", content: "no" })).block, true);
  assert.equal((await call({ command: "future:run", choice: "one" })).block, true);
  access = { ...access, mode: "agent" };
  for (const command of ["plugin:disable", "plugin:uninstall", "plugin:reload"]) assert.match((await call({ command, id: "codex-echoink" })).reason, /cannot_interrupt/);
  confirmResult = false;
  assert.equal((await call({ command: "daily:append", content: "denied" })).reason, "approval_denied");
  assert.ok(!(await approvals.listViews({ conversationId: identity.conversationId })).some(view => view.status === "pending"));
  confirmResult = true; abortConfirmation = true;
  assert.equal((await call({ command: "daily:append", content: "cancelled" })).reason, "approval_cancelled");
  abortConfirmation = false;
  for (const value of ["../outside", "/outside", ".obsidian/plugins/cache", "私有记忆/cache"]) {
    for (const input of [{command:"move", path:"Read.md", to:value}, {command:"create", path:"copy.md", template:value},
      {command:"obsidian-excalidraw-plugin:export", path:"Read.md", out:value}, {command:"create", path:value}]) {
      const count = confirmations;
      assert.equal((await call(input)).block, true, JSON.stringify(input));
      assert.equal(confirmations, count);
    }
  }
  await fixture.write("private-check/target.md", "public");
  const bound = await port.prepare({command: "move", path: "Read.md", to: "private-check/new.md"});
  await rename(path.join(root,"private-check"), path.join(root,"private-old"));
  await mkdir(path.join(root,"私有记忆"));
  await symlink(path.join(root,"私有记忆"), path.join(root,"private-check"));
  await assert.rejects(bound.execute(undefined, async () => assert.fail("private write after approval")), /private_note_source/u);
  await rm(path.join(root, "private-check"));
  assert.equal(await readFile(path.join(root,"Read.md"), "utf8"), readContent);
  const unknown = await call({command:"future:run", choice:"one"});
  assert.equal(lastApproval.humanOnly,true);
  assert.equal(unknown.isError,false);
  assert.equal(unknown.value.readbackVerified,false);
  assert.match(unknown.value.output, /已执行，结果未核对/u);
  assert.match((await call({command:"future:run", choice:"one"})).reason, /do_not_retry/u);
  (fixture.app as any).commands = { listCommands: () => [{ id: "test", name: "测试命令" }] };
  const panel = await call({command:"command", id:"test"});
  assert.equal(panel.isError,false);
  assert.equal(lastApproval.humanOnly,true);
  assert.match(JSON.stringify(lastApproval.preview), /测试命令/u);
  assert.equal((await call({command:"missing:command"})).value.status,"unsupported");
  await call({command:"create",path:"test.md",content:"initial"});
  assert.equal(await readFile(path.join(root,"test.md"),"utf8"),"initial");
  assert.equal((await call({command:"create",path:"test.md",content:"replace",overwrite:true})).value.readbackVerified,true);
  assert.equal(lastApproval.humanOnly,true);
  assert.equal((await call({command:"rename",path:"test.md",name:"renamed"})).value.readbackVerified,true);
  assert.equal(await readFile(path.join(root,"renamed.md"),"utf8"),"replace");
  assert.equal((await call({command:"delete",path:"renamed.md"})).value.readbackVerified,true);
  assert.equal(lastApproval.humanOnly,true);
  assert.equal(lastApproval.deleteAction,true);
  console.log("PASS dynamic help, preflight usage, protected paths, human-only approvals, file effects and no replay");
  const dailyTarget = nativeJournalPathForDate(fixture.app, new Date(), "old-directory");
  await fixture.write(dailyTarget, "x".repeat(40_000));
  assert.equal((await call({ command: "daily:path" })).value.status, "completed", "path lookup must not read oversized note content");
  await fixture.write(dailyTarget, "# Daily\n");
  const saved = await call({ command: "daily:append", content: "Saved once" });
  assert.equal(saved.value.status, "completed"); assert.equal(saved.details.readbackVerified, true);
  assert.ok((await receipts.listUiViews()).some(row => row.toolCallId === saved.toolCallId && row.receipt?.status === "completed"));
  assert.equal((await call({ command: "daily:append", content: "line one\r\nline two" })).value.status, "completed", "argv and readback use the same normalized content");
  const restored = await call({ command: "history:restore", path: "Read.md", version: 1 });
  assert.equal(restored.value.status, "completed"); assert.equal(await readFile(path.join(root, "Read.md"), "utf8"), fake.state.historyContent);
  assert.match((await call({ command: "history:restore", path: "Read.md", version: 2 })).reason, /history_version_missing/);
  const checks: Record<string, boolean> = {};
  for (const [source, name, body, stored] of [
    ["history", "header", "---\ntitle: A\n---\n正文  \n\n", "---\ntitle: A\n---\n正文  \n\n"],
    ["history", "no-eol", "末行无换行\n", "末行无换行"],
    ["sync", "seconds", "同步正文\n", "同步正文\n"],
    ["history", "lost-blank", "正文\n\n", "正文\n"],
    ["sync", "wrong-content", "原文\n", "其他内容\n"]
  ]) {
    const file = name + ".md";
    await fixture.write(file, "Current");
    const stamp = source === "sync" ? "2026-12-29 10:47:52" : "2026-12-29 10:47";
    response(source + ":read", file + " (version 1, " + stamp + ")\n---\n" + body);
    fake.state.historyContent = stored;
    const result = await call({ command: source + ":restore", path: file, version: 1 });
    checks[name] = result.value.readbackVerified;
    assert.equal(result.value.status, checks[name] ? "completed" : "uncertain");
    fake.state.responses.delete(source + ":read");
  }
  fixture.records.templates.enabled = true;
  fixture.records.templates.instance.options = { folder: "Templates" };
  await fixture.write("Templates/example.md", "模板\n");
  const runCli = fake.transport.run.bind(fake.transport);
  const inserts = [];
  for (const scenario of ["autosave", "external", "timeout"]) {
    const file = scenario + ".md";
    let editorText = "原正文", commands = 0, saves = 0;
    let autosave: Promise<unknown> | undefined;
    fake.transport.run = async (argv, signal) => {
      if (argv[0] !== "template:insert") return runCli(argv, signal);
      commands++;
      editorText = "模板\n" + editorText;
      if (scenario === "autosave") {
        autosave = new Promise<void>(resolve => window.setTimeout(resolve, 150)).then(() => fixture.write(file, editorText));
      } else if (scenario === "external") {
        await fixture.write(file, "外部修改");
      }
      return { status: "completed", started: true, output: "Inserted template: example" };
    };
    fake.state.activeFile = file;
    const active = Object.assign(new MarkdownView({} as never), {
      file: await fixture.write(file, editorText),
      getViewData: () => editorText,
      async save() { saves++; await fixture.write(file, editorText); }
    });
    Object.assign(fixture.app.workspace, { activeEditor: active });
    const result = await call({ command: "template:insert", name: "example" });
    await autosave;
    inserts.push({ scenario, commands, saves, status: result.value.status, verified: result.value.readbackVerified, disk: await readFile(path.join(root, file), "utf8") });
  }
  fake.transport.run = runCli;
  Object.assign(fixture.app.workspace, { activeEditor: null });
  assert.deepEqual(checks, { header: true, "no-eol": true, seconds: true, "lost-blank": false, "wrong-content": false });
  console.log("PASS local/sync history headers and exact body, negative readback cases", checks);
  console.log("Template insert readback", inserts);
  assert.deepEqual(inserts, [
    { scenario: "autosave", commands: 1, saves: 0, status: "completed", verified: true, disk: "模板\n原正文" },
    { scenario: "external", commands: 1, saves: 0, status: "uncertain", verified: false, disk: "外部修改" },
    { scenario: "timeout", commands: 1, saves: 0, status: "uncertain", verified: false, disk: "原正文" }
  ]);
  console.log("PASS template insert waits for autosave without writing or retrying on external changes or timeout");
  assert.equal((await call({ command: "base:views", path: "Views/test.base" })).block, true);
  assert.equal((await call({ command: "tab:open", file: "Views/test.base", view: "bases" })).value.status, "completed");
  assert.equal((await call({ command: "base:views", path: "Views/test.base" })).value.status, "completed");
  assert.equal((await call({ command: "base:create", path: "Views/test.base", name: "New", content: "record" })).value.readbackVerified, true);
  assert.equal(await readFile(path.join(root, "Records/New.md"), "utf8"), "record");
  for (const input of [{ command: "plugin:install", id: "sample-plugin", enable: true }, { command: "plugin:disable", id: "sample-plugin" }, { command: "plugin:enable", id: "sample-plugin" }, { command: "plugin:reload", id: "sample-plugin" }, { command: "plugin:uninstall", id: "sample-plugin" }]) assert.equal((await call(input)).value.status, "completed", JSON.stringify(input));
  assert.equal(lastApproval.humanOnly, true);
  assert.equal((await call({ command: "plugin:install", id: "unverified-plugin" })).block, true);
  const changed = { command: "daily:append", content: "Must not overwrite newer text" };
  const id = `official-cli-${++sequence}`;
  assert.equal(await security.handleToolCall({ toolName: "obsidian_cli", toolCallId: id, input: changed } as any), undefined);
  const dailyPath = nativeJournalPathForDate(fixture.app, new Date(), "old-directory");
  await fixture.write(dailyPath, "user changed meanwhile");
  const raw = await tools.find(tool => tool.name === "obsidian_cli")!.execute(id, changed as any, undefined, undefined);
  const stale = await security.handleToolResult({ toolName: "obsidian_cli", toolCallId: id, input: changed, ...raw, isError: false } as any);
  assert.equal(stale.isError, true); assert.equal(await readFile(path.join(root, dailyPath), "utf8"), "user changed meanwhile");
  const controller = new AbortController(); controller.abort();
  assert.equal((await call({ command: "daily:append", content: "cancelled before execution" }, "obsidian_cli", controller.signal)).reason, "approval_cancelled");
  fake.state.failAfterDailyWrite = true;
  assert.equal((await call({ command: "daily:append", content: "Uncertain saved once" })).value.status, "uncertain");
  const writeCount = fake.calls.filter(argv => argv[0] === "daily:append").length;
  assert.match((await call({ content: "Uncertain saved once", command: "daily:append" })).reason, /do_not_retry/);
  assert.equal(fake.calls.filter(argv => argv[0] === "daily:append").length, writeCount);
  assert.match((await call({ command: "daily:append", content: "Uncertain saved once", open: true })).reason, /do_not_retry/, "adding a UI flag must not bypass duplicate suppression");
  fake.state.failAfterDailyWrite = false;
  assert.equal((await call({ command: "daily:append", content: "A separate new note" })).value.status, "completed", "uncertainty must not block different approved content forever");
  assert.equal((await call({ command: "daily:read" })).value.status, "completed", "queries remain usable after uncertainty");
  fake.state.available = false;
  assert.equal((await call({ command: "version" })).value.status, "unavailable");
  fake.state.available = true; fake.state.advertised = fake.state.advertised.filter(command => command !== "outline");
  assert.equal((await call({ command: "outline", path: "Read.md" })).value.status, "unsupported");
  fake.state.mismatch = true;
  assert.equal((await call({ command: "files" })).block, true);
  assert.equal((await call({ command: "files" })).reason, "obsidian_cli_vault_mismatch");
  await assert.rejects(port.cli({ command: "files" }), /obsidian_cli_vault_mismatch/);
  fake.state.mismatch = false;
  fake.state.truncate = true;
  assert.equal((await call({ command: "files" })).value.status, "truncated");
  await assertInterruptedReceiptRecovery(approvals, receipts, identity, adapter);
  await assertFinanceAdapter(fixture, root, adapter, approvals, receipts, identity);
  await runOfficialDailyTargetTests(path.join(root, "official-daily-target"));
  console.log("PASS official CLI command parameters, raw Error text, current Vault, Plan/read-only, exact approvals/Receipts, daily/history/Base/plugin readback, cancellation and no uncertain retry");
}
async function assertFinanceAdapter(fixture: Fixture, root: string, adapter: ObsidianVaultDomainAdapter, approvals: FileApprovalTicketStore, receipts: FileDomainReceiptStore, identity: any) {
  let paid = true;
  const access: CapabilityAccess = { checkCapability: () => paid, requireCapability: () => { if (!paid) throw new Error("PRO_REQUIRED"); }, subscribe: () => () => {} };
  const store = new LifestyleStore(path.join(root, ".finance-store.json")); await store.initialize();
  const plugin = fixture.plugin as any;
  plugin.settings.lifestyle.finance.enabled = true;
  plugin.registerEvent = () => {};
  (fixture.app.vault as any).on = () => ({});
  const finance = new LifestyleFinanceService({ plugin, store, refresh() {} } as unknown as LifestyleService, access);
  await finance.initialize();
  const fake = officialCliFixture(fixture, root);
  fake.state.available = false; // The business adapter remains usable without a public CLI installation.
  const port = createObsidianNativePort(fixture.app, adapter, () => "old-directory", { transport: fake.transport, finance });
  let confirms = 0;
  const security = new PiObsidianToolSecurity({ currentAccess: () => ({ permission: "workspace-write", mode: "agent", memoryMode: "normal" }), currentRunIdentity: () => ({ ...identity }), approvals, receipts, userId: "fixture-user", deviceId: "fixture-device", confirmation: { async confirm(input) { confirms++; assert.match(JSON.stringify(input.preview), /echoink-finance-service/); return true; } } });
  const tools = createPiObsidianToolDefinitions(port, security);
  const input = { command: "base:create", path: finance.ledger.paths().base, finance: { date: "2026-10-09", merchant: " 早餐店 ", kind: "expense", amountCents: 1200, category: "餐饮" } };
  const event = { toolName: "obsidian_cli", toolCallId: "finance-adapter-create", input } as any;
  assert.equal(await security.handleToolCall(event), undefined);
  const raw = await tools.find(tool => tool.name === "obsidian_cli")!.execute(event.toolCallId, input as any, undefined, undefined);
  const result = await security.handleToolResult({ ...event, ...raw, isError: false });
  const value = JSON.parse(result.content[0]!.text);
  assert.equal(value.engine, "echoink-finance-service"); assert.equal(value.status, "completed"); assert.equal(result.details.readbackVerified, true);
  assert.equal(confirms, 1); assert.equal(fake.calls.length, 0, "financial entry was produced by the real existing service, not simulated CLI execution");
  const entry = finance.entries().at(-1)!;
  const note = parseFinanceNote(await readFile(path.join(root, finance.ledger.pathForNewEntry(entry.id)), "utf8"))!;
  assert.equal(note.amountCents, 1200); assert.equal(note.merchant, "早餐店"); assert.equal(note.source, "manual"); assert.equal(note.sourceId, entry.sourceId);
  paid = false;
  assert.equal((await security.handleToolCall({ ...event, toolCallId: "finance-no-membership" }))?.block, true);
  assert.equal(confirms, 1, "existing membership check runs before approval or creation");
}
async function assertInterruptedReceiptRecovery(approvals: FileApprovalTicketStore, receipts: FileDomainReceiptStore, identity: any, adapter: ObsidianVaultDomainAdapter) {
  const contract: ApprovalOperationContract = { ...identity, userId: "fixture-user", deviceId: "fixture-device", toolId: "obsidian_cli", toolVersion: "obsidian-public-cli-v1", policyVersion: "obsidian-cli-policy-v1", toolCallId: "interrupted-native", normalizedArguments: normalizeJsonValue({ command: "daily:prepend", content: "never replay" }), resolvedTarget: normalizeJsonValue({ command: "daily:prepend", dailyPath: "Daily.md" }), targetVersion: null, preview: null };
  const issuedAt = Date.now();
  const ticket = await approvals.issue({ ...contract, issuedAt, expiresAt: issuedAt + 300_000 });
  const authorization = await approvals.consume({ ticketId: ticket.ticketId, operationIdentity: ticket.operationIdentity, contract });
  await receipts.beginAuthorizedOperation(authorization); await receipts.markEffectStarted(authorization.operationIdentity);
  await recoverPiVaultDomainReceipts({ receipts, domainService: new VaultDomainService(adapter) });
  assert.equal((await receipts.listUiViews()).find(row => row.toolCallId === "interrupted-native")?.receipt?.status, "uncertain");
}
