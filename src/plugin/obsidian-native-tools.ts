import { parse as parseYaml } from "yaml";
import { MarkdownView, View, type App } from "obsidian";
import { getDesktopPath } from "../platform/desktop-paths";
import { getDesktopCrypto } from "../platform/desktop-crypto";
import { getDesktopUtil } from "../platform/desktop-runtime";

import { readNativeJournalContext, nativeJournalPathForDate, readNativeJournalSettings } from "../home/native-journal";
import { normalizeObsidianCliRequest, type ObsidianNativePort, type PreparedObsidianOperation, type ObsidianCliResult } from "../harness/pi-native/pi-obsidian-tools";
import { cliParameterError, obsidianCliHelp, obsidianCliArgv, obsidianCliEffect, obsidianCliWrites } from "../harness/pi-native/obsidian-cli-policy";
import { VaultDomainService, type VaultDomainAdapter } from "../harness/pi-native/vault-domain-service";
import { VaultTargetResolutionError, VaultTargetResolver } from "../harness/pi-native/vault-target-resolver";
import { normalizeJsonValue, canonicalJsonStringify, type JsonValue } from "../harness/pi-native/tool-authorization";
import { createOfficialObsidianCliTransport, OBSIDIAN_CLI_RAW_CONTENT_COMMANDS, obsidianCliOutputIsNotEnabled, type ObsidianCliTransport } from "./obsidian-official-cli";
import { ObsidianPluginDirectory } from "./obsidian-plugin-directory";
import type { LifestyleFinanceService } from "../lifestyle/finance-service";
import { isEchoInkFinanceBase } from "../lifestyle/finance-paths";
import { parseFinanceNote } from "../lifestyle/finance-ledger";
import { financeConversationPort } from "../lifestyle/finance-conversation-port";
import { isPrivateNoteSourcePath } from "../knowledge-base/note-source-policy";
import { getKnowledgeFolderBindings } from "../knowledge-base/root-paths";
import { knowledgeRecallCandidateAllowed } from "../knowledge-base/folder-organization";

const { createHash } = getDesktopCrypto();
const { isDeepStrictEqual } = getDesktopUtil();

const path = getDesktopPath();

function searchSourcePath(row: unknown): string {
  const record = row as { file?: unknown; path?: unknown } | null;
  const file = typeof row === "string" ? row : record?.file ?? record?.path;
  if (typeof file !== "string") throw new Error("obsidian_cli_search_scope_unverified");
  return file;
}

function publicCliOutput(output: string, configDir: string, search: boolean): string {
  const isPrivate = (file: string) => isPrivateNoteSourcePath(file, [configDir], configDir);
  // A search hit belongs to its source file. Its text can mention any path.
  if (search) {
    if (/^\s*\[\s*[{"\]]/u.test(output)) {
      const rows: unknown = JSON.parse(output);
      if (!Array.isArray(rows)) throw new Error("obsidian_cli_search_scope_unverified");
      return JSON.stringify(rows.filter(row => !isPrivate(searchSourcePath(row))));
    }
    return output.split("\n").filter(line => !isPrivate(line.split(/:\d+: /u, 1)[0])).join("\n");
  }
  const privatePath = (text: string) => text.replaceAll("\\", "/").split(/[\s"'\x60|,()<>[\]]+/u)
    .some(isPrivate);
  if (!privatePath(output)) return output;
  if (/^\s*[[{]/u.test(output)) {
    try {
      const clean = (value: unknown): unknown => {
        if (typeof value === "string") return privatePath(value) ? undefined : value;
        if (Array.isArray(value)) return value.map(clean).filter(item => item !== undefined);
        if (!value || typeof value !== "object") return value;
        const fields = Object.entries(value);
        if (fields.some(([, v]) => typeof v === "string" && privatePath(v))) return undefined;
        return Object.fromEntries(fields.filter(([key]) => !privatePath(key)).map(([key, v]) => [key, clean(v)]));
      };
      return JSON.stringify(clean(JSON.parse(output))) ?? "";
    } catch { /* Plain text beginning with a bracket. */ }
  }
  let skip = false;
  return output.split("\n").filter(line => {
    // Verbose tasks use a file header followed by numbered rows and a blank line.
    if (skip && (!line || /^\d+\t/u.test(line))) return false;
    if (!/^\s/u.test(line)) skip = privatePath(line);
    return !skip && !privatePath(line);
  }).join("\n");
}

function publicWorkspaceOutput(app: App, output: string, tree: boolean, showIds: boolean): string {
  const kept: string[] = [];
  for (const line of output.split(/\r?\n/u)) {
    const suffix = tree ? / \(([^()\s]+)\)$/u.exec(line) : /\t([^\t]+)$/u.exec(line);
    const branch = tree && /^([ │]*)([├└])── \[/u.exec(line);
    if (branch || (!tree && line)) {
      // View state includes deferred tabs. Linked sidebars track a file without opening it.
      const view = suffix && app.workspace.getLeafById(suffix[1])?.getViewState();
      const file = view?.state?.file;
      if (!view || (typeof file === "string" && !["backlink", "outgoing-link", "outline"].includes(view.type)
        && isPrivateNoteSourcePath(file, [app.vault.configDir], app.vault.configDir))) {
        if (branch && branch[2] === "└" && kept.at(-1)?.startsWith(branch[1] + "├── [")) {
          kept[kept.length - 1] = kept[kept.length - 1].replace("├── [", "└── [");
        }
        continue;
      }
    }
    kept.push(showIds || !suffix ? line : line.slice(0, suffix.index));
  }
  return kept.join("\n");
}

function restoredVersionMatches(output: string, file: string, version: number, actual: string): boolean {
  // history:read uses minutes, sync:read includes seconds. Keep the body verbatim.
  const header = /^(.+) \(version (\d+), \d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})?\)\r?\n---\r?\n/u.exec(output);
  if (!header) return output === actual;
  if (header[1] !== file || Number(header[2]) !== version) return false;
  const body = output.slice(header[0].length);
  // The CLI terminates its output with a newline if the note lacks one.
  return body === actual || (!actual.endsWith("\n") && body === actual + "\n");
}

function insertedText(before: string, after: string, content: string): boolean {
  let start = 0;
  while (start < before.length && before[start] === after[start]) start++;
  const added = after.length - before.length;
  return added > 0 && after.slice(start + added) === before.slice(start)
    && after.includes(content) && after.split(content).length > before.split(content).length;
}

export interface ObsidianNativeOptions {
  knowledgeBindings?: () => import("../knowledge-base/folder-bindings").KnowledgeFolderBindings | null | undefined;
  transport?: ObsidianCliTransport;
  directory?: ObsidianPluginDirectory;
  finance?: LifestyleFinanceService;
  ownPluginId?: string;
}
export function createObsidianNativePort(app: App, adapter: VaultDomainAdapter, legacyDirectory: () => string, options: ObsidianNativeOptions = {}): ObsidianNativePort {
  const resolver = new VaultTargetResolver(adapter);
  const transport = options.transport ?? createOfficialObsidianCliTransport(adapter.vaultRootPath);
  const directory = options.directory ?? new ObsidianPluginDirectory();
  const effectEngine = "obsidian-official-cli" as const;
  const checkVault = () => {
    const appAdapter = app.vault.adapter as unknown as { getBasePath?(): string };
    if (!appAdapter?.getBasePath || path.resolve(appAdapter.getBasePath()) !== path.resolve(adapter.vaultRootPath)) throw new Error("obsidian_cli_vault_mismatch");
  };
  const targetFor = async (relativePath: string, mustExist = true, expectedKind: "file" | "directory" = "file") => await resolver.resolve({ vaultId: adapter.vaultId, relativePath, mustExist, expectedKind, allowRoot: expectedKind === "directory", allowMissingParentDirectories: !mustExist });
  const recallCandidateAllowed = (relativePath: string) => !isPrivateNoteSourcePath(relativePath, [], app.vault.configDir) && knowledgeRecallCandidateAllowed(options.knowledgeBindings?.() ?? getKnowledgeFolderBindings(adapter.vaultRootPath), relativePath);
  const assertNoteSource = (relativePath: string) => {
    if (isPrivateNoteSourcePath(relativePath, [app.vault.configDir], app.vault.configDir)) throw new Error("obsidian_cli_private_note_source");
  };
  const ordinaryTargetFor: typeof targetFor = async (relativePath, mustExist = true, expectedKind = "file") => {
    assertNoteSource(relativePath);
    const target = await targetFor(relativePath, mustExist, expectedKind);
    assertNoteSource(target.relativePath);
    return target;
  };
  const snapshot = async (relativePath: string, maxBytes = 32_000, resolve = ordinaryTargetFor) => {
    const target = await resolve(relativePath, false);
    const value = target.exists ? await adapter.readFile(target, { maxBytes }) : null;
    if (maxBytes && value?.truncated) throw new Error("obsidian_cli_target_truncated");
    return value;
  };
  const version = async (relativePath: string) => (await snapshot(relativePath, 0))?.version ?? null;
  const run = async (argv: string[], signal?: AbortSignal): Promise<ObsidianCliResult> => {
    signal?.throwIfAborted();
    const result = await transport.run(argv, signal);
    if (obsidianCliOutputIsNotEnabled(argv[0], result.output)) return { available: false, engine: effectEngine, command: argv[0], status: "unavailable", errorCode: "obsidian_cli_not_enabled", reason: "Obsidian CLI is not enabled. Turn it on in Obsidian Settings > General > Advanced > Command line interface." };
    const rawContent = OBSIDIAN_CLI_RAW_CONTENT_COMMANDS.includes(argv[0]);
    const unsupported = !rawContent && /^(?:unknown command|command not found|not supported)/iu.test(result.output);
    return { available: result.status !== "unavailable", engine: effectEngine, command: argv[0], status: unsupported ? "unsupported" : result.status === "completed" && !result.output.trim() ? "empty" : result.status,
      ...(!unsupported && result.status === "completed" ? { output: result.output } : {}), ...(result.reason ? { reason: result.reason } : {}) };
  };
  const requireOutput = (result: ObsidianCliResult) => {
    if (!["completed", "empty"].includes(result.status)) throw new Error(result.reason ?? `obsidian_cli_${result.status}`);
    return result.output ?? "";
  };
  const preflight = async (signal?: AbortSignal): Promise<ObsidianCliResult | undefined> => {
    checkVault();
    const located = await run(["vault", "info=path"], signal);
    if (!["completed", "empty"].includes(located.status)) return located;
    if (path.resolve((located.output ?? "").trim()) !== path.resolve(adapter.vaultRootPath)) throw new Error("obsidian_cli_vault_mismatch");
  };
  const officialDailyTarget = async (signal?: AbortSignal): Promise<string> => {
    const relativePath = requireOutput(await run(["daily:path"], signal)).trim();
    return (await ordinaryTargetFor(relativePath, false)).relativePath;
  };
  const fileNameTarget = (name: string) => {
    const matches = app.vault.getFiles().filter(file => file.path === name || file.path.replace(/\.[^./]+$/u, "") === name || file.path.split("/").at(-1) === name || file.path.split("/").at(-1)?.replace(/\.[^.]+$/u, "") === name);
    if (!matches.length) throw new VaultTargetResolutionError("target_not_found", "Vault file not found");
    if (matches.length > 1) throw new Error("obsidian_cli_file_name_not_unique_use_path");
    return matches[0].path;
  };
  const pluginState = async (id: string, signal?: AbortSignal) => {
    const parseIds = (text: string): Set<string> => {
      const value: unknown = JSON.parse(text);
      if (Array.isArray(value)) return new Set(value.map((entry: unknown) => typeof entry === "string" ? entry : entry && typeof entry === "object" && "id" in entry ? entry.id : undefined).filter((value): value is string => typeof value === "string"));
      if (value && typeof value === "object") return new Set(Object.keys(value));
      throw new Error("obsidian_cli_plugin_list_invalid");
    };
    const installed = parseIds(requireOutput(await run(["plugins", "format=json"], signal))).has(id);
    const enabled = parseIds(requireOutput(await run(["plugins:enabled", "format=json"], signal))).has(id);
    return { installed, enabled };
  };
  const activeBase = (relativePath: string): boolean => {
    const active = app.workspace.getActiveFile?.();
    return active?.path === relativePath && app.workspace.getActiveViewOfType(View)?.getViewType() === "bases";
  };
  const pluginInstance = (id: string) => (app as unknown as { plugins?: { plugins?: Record<string, unknown> } }).plugins?.plugins?.[id];
  const port: ObsidianNativePort = {
    prepareFinance: async (tool, args, seed, signal) => { checkVault(); return financeConversationPort(options.finance)(tool, args, seed, signal); },
    async context() {
      checkVault();
      await targetFor(nativeJournalPathForDate(app, new Date(), legacyDirectory(), options.knowledgeBindings?.()), false);
      return await readNativeJournalContext(app, { now: new Date(), legacyDirectory: legacyDirectory(), bindings: options.knowledgeBindings?.(), readTemplate: async relativePath => (await snapshot(relativePath, 24_000, ordinaryTargetFor))?.content ?? null });
    },
    async pluginSearch(query, limit, signal) { return await directory.search(query, limit, signal); },
    async cli(request, signal) {
      const prepared = await port.prepare(request, signal);
      if (prepared.effect !== "read") throw new Error("obsidian_cli_requires_authorized_tool");
      return await prepared.execute(signal);
    },
    async prepare(input, signal): Promise<PreparedObsidianOperation> {
      checkVault();
      const request = { ...normalizeObsidianCliRequest({ ...input }) };
      const effect = obsidianCliEffect(request);
      const writing = obsidianCliWrites(effect);
      const { command } = request;
      const original = { ...request };
      const creating = command === "create" || command === "obsidian-excalidraw-plugin:create";
      const moving = command === "move" || command === "rename";
      const fileOperation = moving || command === "delete" || command === "create" && !request.template;
      const checks: Array<() => Promise<void>> = [];
      const selectedTargetFor: typeof targetFor = async (raw, required = true, kind = "file") => {
        const resolved = await ordinaryTargetFor(raw, required, kind);
        checks.push(async () => {
          const current = await ordinaryTargetFor(raw, required, kind);
          if (current.relativePath !== resolved.relativePath || current.exists !== resolved.exists) throw new Error("obsidian_cli_target_changed_since_approval");
        });
        return resolved;
      };
      if (["plugin:disable", "plugin:uninstall", "plugin:reload"].includes(request.command) && request.id === (options.ownPluginId ?? "codex-echoink")) throw new Error("obsidian_cli_cannot_interrupt_echoink_itself");
      if (command === "create") {
        const name = request.path ?? request.name;
        if (!name || request.path && request.name) throw new Error("obsidian_cli_exact_target_required");
        request.path = path.posix.extname(name) ? name : name + ".md";
        delete request.name;
      }
      const activeInsert = command === "template:insert" ? app.workspace.getActiveFile?.()?.path : undefined;
      if (command === "template:insert") {
        if (!activeInsert) throw new Error("obsidian_cli_active_file_missing");
        await selectedTargetFor(activeInsert);
      }
      // Bind every file selector before help, confirmation or execution. No active-file fallback.
      if (request.file) {
        const file = ["tab:open", "bookmark"].includes(command) ? request.file : fileNameTarget(request.file);
        request.path = (await selectedTargetFor(file)).relativePath;
        if (effect === "other_write" || ["tab:open", "bookmark"].includes(command)) { request.file = request.path; delete request.path; }
        else delete request.file;
      }
      if (command === "task" && request.ref) {
        const match = /^(.*):(\d+)$/u.exec(request.ref);
        if (!match) throw new Error("obsidian_invalid_task_reference");
        request.path = (await selectedTargetFor(match[1])).relativePath;
        request.line = Number(match[2]); delete request.ref;
        if (!Number.isSafeInteger(request.line) || request.line < 1) throw new Error("obsidian_invalid_task_reference");
      }
      if (request.path) request.path = (await selectedTargetFor(request.path, !creating && effect !== "other_write", ["folder", "search", "search:context"].includes(request.command) ? "directory" : "file")).relativePath;
      if (request.folder) request.folder = (await selectedTargetFor(request.folder, true, "directory")).relativePath;
      if (request.active) {
        const active = app.workspace.getActiveFile?.();
        if (!active) throw new Error("obsidian_cli_active_file_missing");
        request.path = (await selectedTargetFor(active.path)).relativePath; delete request.active;
      }
      if (command === "diff") request.filter ??= "local";
      let destination: string | undefined;
      if (moving) {
        const from = request.path!;
        if (command === "rename" && request.name) {
          if (/[/\\]/u.test(request.name) || [".", ".."].includes(request.name)) throw new Error("obsidian_invalid_request");
          const suffix = path.posix.extname(from);
          destination = path.posix.join(path.posix.dirname(from), request.name.endsWith(suffix) ? request.name : request.name + suffix);
        } else if (typeof request.to === "string") {
          const to = request.to.replace(/\/$/u, "");
          const node = await resolver.resolve({ vaultId: adapter.vaultId, relativePath: to, expectedKind: "any", mustExist: false, allowMissingParentDirectories: true });
          destination = node.kind === "directory" || request.to.endsWith("/") ? to + "/" + path.posix.basename(from) : to;
        }
        if (destination) {
          const next = await selectedTargetFor(destination, false);
          if (next.exists) throw new Error("obsidian_cli_record_name_already_exists");
          destination = next.relativePath;
        }
      } else if (command !== "diff" && typeof request.to === "string") destination = (await selectedTargetFor(request.to, false)).relativePath;
      if (request.out) {
        const output = await selectedTargetFor(request.out, false);
        if (output.exists && !request.overwrite) throw new Error("obsidian_cli_record_name_already_exists");
        destination = request.out = output.relativePath;
      }
      let dailyPath: string | undefined;
      if (["daily", "daily:read", "daily:path", "daily:append", "daily:prepend"].includes(command) || request.daily) {
        const unavailable = await preflight(signal);
        if (unavailable) {
          const target = normalizeJsonValue({ command: request.command });
          const failure = { ...unavailable, command: request.command };
          return { effect, target, targetVersion: null, preview: target, unavailable: failure, execute: async () => failure };
        }
        // The public CLI owns its defaults; EchoInk's journal fallback may differ.
        dailyPath = await officialDailyTarget(signal);
        if (effect === "read") assertNoteSource(dailyPath);
      }
      if (request.daily && ["tasks", "task"].includes(request.command)) { request.path = dailyPath; delete request.daily; await selectedTargetFor(request.path!); }
      let templatePath: string | undefined;
      if (request.template && command !== "create") templatePath = request.template = (await selectedTargetFor(request.template)).relativePath;
      if (["template:read", "template:insert"].includes(command) || command === "create" && request.template) {
        const name = request.template ?? request.name;
        if (!name) throw new Error("obsidian_invalid_request");
        assertNoteSource(name);
        if (path.isAbsolute(name) || name.split("/").includes("..")) throw new Error("obsidian_invalid_request");
        const settings = readNativeJournalSettings(app, legacyDirectory(), options.knowledgeBindings?.());
        const template = name.endsWith(".md") ? name : name + ".md";
        const prefix = settings.templatesFolder ? settings.templatesFolder + "/" : "";
        const scoped = (await selectedTargetFor(prefix + template)).relativePath;
        checks.push(async () => {
          if (readNativeJournalSettings(app, legacyDirectory(), options.knowledgeBindings?.()).templatesFolder !== settings.templatesFolder) throw new Error("obsidian_cli_template_target_changed");
        });
        if (!scoped.startsWith(prefix)) throw new Error("obsidian_cli_template_outside_folder");
        templatePath = scoped;
      }
      if (["base:views", "base:query", "base:create"].includes(command) && !request.path?.endsWith(".base")) throw new Error("obsidian_cli_base_file_required");
      const writePath = dailyPath ?? request.path ?? request.file ?? activeInsert;
      const before = writing && writePath ? await snapshot(writePath, fileOperation || effect === "other_write" ? 0 : undefined) : null;
      if (creating && before && !request.overwrite) throw new Error("obsidian_cli_record_name_already_exists");
      const outputBefore = request.out ? await version(request.out) : null;
      const commandName = command === "command" ? (app as unknown as { commands?: { listCommands(): { id: string; name: string }[] } })
        .commands?.listCommands().find(item => item.id === request.id)?.name : undefined;
      const target = normalizeJsonValue({ command, ...(destination ? { destinationPath: destination } : {}), ...(activeInsert ? { path: activeInsert } : {}),
        ...(commandName ? { commandName } : {}), ...(templatePath ? { sourcePath: templatePath } : {}), ...(request.path ? { path: request.path } : {}), ...(request.file ? { path: request.file } : {}), ...(dailyPath ? { dailyPath } : {}), ...(request.id ? command === "command" ? { id: request.id } : { pluginId: request.id } : {}), ...(request.name ? { name: request.name } : {}), ...(request.view ? { view: request.view } : {}) });
      let targetVersion: JsonValue = before ? { beforeVersion: before.version } : null;
      let historyContent: string | undefined;
      let pluginBefore: { installed: boolean; enabled: boolean } | undefined;
      let reloadInstance: unknown;
      let financePrepared: ReturnType<LifestyleFinanceService["prepareManual"]> | undefined;
      let recordPaths: Set<string> | undefined;
      let pluginSource: JsonValue | undefined;
      let backend: string = fileOperation ? "obsidian-vault" : effectEngine;
      if (request.command === "base:create") {
        const base = await snapshot(request.path!);
        if (base && isEchoInkFinanceBase(base.content)) {
          if (!options.finance || !request.finance || options.finance.ledger.paths().base !== request.path) throw new Error("obsidian_cli_finance_service_and_fields_required");
          const entry = request.finance;
          financePrepared = options.finance.prepareManual({ ...entry, category: entry.category ?? "", account: entry.account ?? "", description: entry.description ?? "", currency: entry.currency ?? "CNY", note: entry.note ?? "", status: "completed" });
          await targetFor(financePrepared.relativePath, false);
          backend = "echoink-finance-service";
          targetVersion = normalizeJsonValue({ baseVersion: base.version, recordPath: financePrepared.relativePath, expectedEntrySha256: createHash("sha256").update(JSON.stringify(financePrepared.entry)).digest("hex") });
        } else if (request.finance) throw new Error("obsidian_cli_finance_base_required");
        else {
          recordPaths = new Set(app.vault.getFiles().map(file => file.path));
          const name = request.name!.replace(/\.md$/iu, "");
          if (app.vault.getFiles().some(file => file.path.split("/").at(-1)?.replace(/\.md$/iu, "") === name)) throw new Error("obsidian_cli_record_name_already_exists");
        }
      }
      const unavailable = financePrepared || dailyPath ? undefined : await preflight(signal);
      if (unavailable) return { effect, target, targetVersion, preview: target, unavailable: { ...unavailable, command: request.command }, execute: async () => ({ ...unavailable, command: request.command }) };
      let usage: string | undefined;
      let activeBaseOnly = false;
      if (!financePrepared) {
        const help = await run(["help"], signal);
        const early = (value: ObsidianCliResult): PreparedObsidianOperation => ({
          effect, target, targetVersion, preview: target, unavailable: value, execute: async () => value
        });
        if (!["completed", "empty"].includes(help.status)) return early(help);
        const entries = obsidianCliHelp(help.output ?? "");
        usage = entries.get(command);
        const unavailableCommand: ObsidianCliResult = { available: true, engine: effectEngine, command, status: "unsupported", errorCode: "obsidian_cli_unsupported" };
        if (!usage) return early(unavailableCommand);
        activeBaseOnly = command === "base:views" && !usage.includes("path=");
        if (activeBaseOnly && !activeBase(request.path!)) throw new Error("obsidian_cli_active_base_mismatch_open_target_first");
        const errorCode = cliParameterError(original, usage);
        if (errorCode || moving && !destination || command === "command" && !commandName) return early({ available: true, engine: effectEngine, command, status: "failed", usage, errorCode: errorCode ?? "obsidian_invalid_request" });
        if (command === "help") {
          const output = request.topic ? entries.get(request.topic) : [...entries.keys()].join("\n");
          return early(output ? { available: true, engine: effectEngine, command, status: "completed", output } : unavailableCommand);
        }
      }
      if (command === "sync:restore") {
        historyContent = requireOutput(await run(["sync:read", "path=" + request.path, "version=" + request.version], signal));
      }
      if (request.command === "history:restore") {
        const versions = requireOutput(await run(["history", `path=${request.path}`], signal));
        if (!new RegExp(`(?:^|\\n)\\s*${request.version}(?:[\\s.:|])`, "u").test(versions)) throw new Error("obsidian_cli_history_version_missing");
        historyContent = requireOutput(await run(["history:read", `path=${request.path}`, `version=${request.version}`], signal));
        targetVersion = normalizeJsonValue({ beforeVersion: before?.version ?? null, historyVersion: request.version, historyContentSha256: createHash("sha256").update(historyContent).digest("hex") });
      }
      if (effect === "plugin_write") {
        if (request.command === "plugin:install") pluginSource = normalizeJsonValue(await directory.find(request.id!, signal));
        pluginBefore = await pluginState(request.id!, signal);
        if (request.command !== "plugin:install" && !pluginBefore.installed) throw new Error("obsidian_cli_plugin_not_installed");
        reloadInstance = pluginInstance(request.id!);
        targetVersion = normalizeJsonValue(pluginBefore);
      }
      if (writing) {
        // Bind duplicate suppression to the effect's payload. UI flags do not turn a
        // repeated uncertain append/create into a new action; different content can proceed.
        const effectArguments = Object.fromEntries(Object.entries(request).filter(([key, value]) => !["open", "newtab", "paneType"].includes(key) && value !== false));
        const previous = targetVersion && typeof targetVersion === "object" && !Array.isArray(targetVersion) ? targetVersion : {};
        targetVersion = normalizeJsonValue({ ...previous, effectArgumentsSha256: createHash("sha256").update(canonicalJsonStringify(effectArguments)).digest("hex") });
      }
      return {
        effect, target, targetVersion, preview: normalizeJsonValue({ ...request, target, backend, ...(commandName ? { commandName } : {}), ...(pluginSource ? { officialDirectoryEntry: pluginSource } : {}), ...(financePrepared ? { recordPath: financePrepared.relativePath, entry: financePrepared.entry } : {}), atomicVersionCheck: false }),
        async execute(executionSignal, onEffectStarted) {
          checkVault();
          if (executionSignal?.aborted) return { available: true, engine: financePrepared ? "echoink-finance-service" : effectEngine, command: request.command, status: "cancelled", reason: "obsidian_cli_cancelled" };
          if (!financePrepared) {
            const failure = await preflight(executionSignal);
            if (failure) return { ...failure, command: request.command };
          }
          for (const check of checks) await check();
          if (activeInsert && app.workspace.getActiveFile?.()?.path !== activeInsert) throw new Error("obsidian_cli_target_changed_since_approval");
          if (request.out && await version(request.out) !== outputBefore) throw new Error("obsidian_cli_target_changed_since_approval");
          if (activeBaseOnly && !activeBase(request.path!)) throw new Error("obsidian_cli_active_base_mismatch_open_target_first");
          if (dailyPath && await officialDailyTarget(executionSignal) !== dailyPath) throw new Error("obsidian_cli_daily_target_changed");
          if (writing && before && await version(writePath!) !== before.version) throw new Error("obsidian_cli_target_changed_since_approval");
          if (writing && dailyPath && !before && await version(dailyPath) !== null) throw new Error("obsidian_cli_target_changed_since_approval");
          if (pluginBefore && !isDeepStrictEqual(pluginBefore, await pluginState(request.id!, executionSignal))) throw new Error("obsidian_cli_plugin_changed_since_approval");
          if (historyContent !== undefined && requireOutput(await run([command === "sync:restore" ? "sync:read" : "history:read", `path=${request.path}`, `version=${request.version}`], executionSignal)) !== historyContent) throw new Error("obsidian_cli_history_changed_since_approval");
          if (recordPaths && app.vault.getFiles().some(file => file.path.split("/").at(-1)?.replace(/\.md$/iu, "") === request.name!.replace(/\.md$/iu, ""))) throw new Error("obsidian_cli_record_target_changed_since_approval");
          if (financePrepared) {
            if (options.finance!.ledger.paths().base !== request.path || options.finance!.ledger.pathForNewEntry(financePrepared.entry.id) !== financePrepared.relativePath || (await targetFor(financePrepared.relativePath, false)).exists) throw new Error("obsidian_cli_finance_target_changed");
            await onEffectStarted?.();
            const entry = await financePrepared.create();
            const observed = await snapshot(financePrepared.relativePath);
            const same = !!observed && Object.entries(entry).every(([key, value]) => isDeepStrictEqual(parseFinanceNote(observed.content)?.[key as keyof typeof entry], value));
            return { available: true, engine: "echoink-finance-service", backend, command: request.command, target, status: observed && same ? "completed" : "uncertain", readbackVerified: !!observed && same, observedTargetVersion: normalizeJsonValue({ recordPath: financePrepared.relativePath, version: observed?.version ?? null }) };
          }
          if (writing && !onEffectStarted) throw new Error("obsidian_cli_authorization_required");
          if (fileOperation) {
            const files = new VaultDomainService(adapter, { allowMissingParentDirectories: true });
            const base = { operationIdentity: crypto.randomUUID(), vaultId: adapter.vaultId, signal: executionSignal, beforeSideEffect: onEffectStarted };
            const relativePath = request.path!, expectedVersion = before?.version ?? "";
            const content = request.content ?? "";
            const change = moving ? await files.noteMove({ ...base, sourcePath: relativePath, targetPath: destination!, expectedVersion })
              : command === "delete" ? await files.noteDelete({ ...base, relativePath, expectedVersion })
              : before ? await files.noteUpdate({ ...base, relativePath, expectedVersion, content }) : await files.noteCreate({ ...base, relativePath, content });
            const verified = change.status === "completed" && change.readbackVerified;
            if (verified && request.open) await run(["open", "path=" + relativePath, ...(request.newtab ? ["newtab"] : [])], executionSignal);
            return { available: true, engine: effectEngine, backend: "obsidian-vault", command, target, status: change.status,
              readbackVerified: verified, observedTargetVersion: (change.readback.target ?? change.readback.source).snapshot?.version ?? null,
              ...(!verified ? { reason: "obsidian_cli_readback_unverified_do_not_retry" } : {}) };
          }
          if (writing) await onEffectStarted!();
          const search = command === "search" || command === "search:context";
          // Only a bound content source can bypass list filtering. Backlinks also take a path.
          const singleSource = !search && OBSIDIAN_CLI_RAW_CONTENT_COMMANDS.includes(command) && !!(request.path || dailyPath || templatePath);
          const queryResult = (result: ObsidianCliResult): ObsidianCliResult => ({
            ...result, target, ...(result.output && !singleSource ? { output: publicCliOutput(result.output, app.vault.configDir, search) } : {}),
            ...(effect === "read" && result.reason === "obsidian_cli_reported_error" ? { usage } : {})
          });
          if (search) {
            const withdrawn = app.vault.getFiles().filter(file => !recallCandidateAllowed(file.path)).map(file => file.path);
            if (withdrawn.length) {
              // Apply before CLI's result limit, then verify structured paths again before egress.
              const escaped = withdrawn.map(relative => relative.replace(/[\\^$.*+?()[\]{}|/]/gu, "\\$&"));
              const query = `(${request.query}) -path:/^(?:${escaped.join("|")})$/`;
              const filteredRequest = { ...request, query, format: "json" };
              delete filteredRequest.total;
              const result = await run(obsidianCliArgv(filteredRequest), executionSignal);
              if (result.status === "empty") return { ...result, target };
              if (result.status !== "completed") return queryResult({ ...result, output: "" });
              let rows: unknown;
              try { rows = JSON.parse(result.output ?? ""); } catch { throw new Error("obsidian_cli_search_scope_unverified"); }
              if (!Array.isArray(rows)) throw new Error("obsidian_cli_search_scope_unverified");
              const kept: unknown[] = [];
              for (const row of rows) {
                const relative = searchSourcePath(row);
                if (isPrivateNoteSourcePath(relative, [app.vault.configDir], app.vault.configDir)) continue;
                const canonical = (await targetFor(relative)).relativePath;
                if (recallCandidateAllowed(canonical)) kept.push(row);
              }
              const output = request.total ? String(kept.length) : request.command === "search" && request.format !== "json"
                ? kept.map(searchSourcePath).join("\n")
                : JSON.stringify(kept);
              return { ...result, target, output, status: kept.length ? "completed" : "empty" };
            }
          }
          if (command === "tabs" || command === "workspace") {
            const result = await run(obsidianCliArgv({ ...request, ids: true }), executionSignal);
            if (!result.output) return queryResult(result);
            const output = publicWorkspaceOutput(app, result.output, command === "workspace", request.ids === true);
            return { ...result, target, output, status: output ? "completed" : "empty" };
          }
          const view = activeInsert ? app.workspace.activeEditor : null;
          const editorBefore = view instanceof MarkdownView ? view.getViewData() : undefined;
          const result = await run(activeBaseOnly ? [command] : obsidianCliArgv(request), executionSignal);
          if (search && app.vault.getFiles().some(file => !recallCandidateAllowed(file.path))) throw new Error("obsidian_cli_search_scope_changed");
          if (!writing) {
            if (activeBaseOnly && !activeBase(request.path!)) return { ...result, status: "uncertain", reason: "obsidian_cli_active_base_changed", target };
            if (effect === "ui" && (request.path || request.file) && ["open", "tab:open"].includes(request.command) && ["completed", "empty"].includes(result.status) && app.workspace.getActiveFile?.()?.path !== (request.path ?? request.file)) return { ...result, status: "uncertain", reason: "obsidian_cli_open_target_not_observed", target };
            return queryResult({ ...result, status: effect === "ui" && result.status === "empty" ? "completed" : result.status });
          }
          if (!["completed", "empty"].includes(result.status)) return { ...result, status: "uncertain", reason: "obsidian_cli_result_uncertain_do_not_retry", target };
          let verified = false;
          let observed: JsonValue = null;
          if (command === "task" && before) {
            const after = await snapshot(request.path!);
            const status = (text: string) => text.split("\n")[request.line! - 1]?.match(/\[(.)\]/u)?.[1];
            const old = status(before.content);
            const desired = request.status ?? (request.done || request.toggle && old === " " ? "x" : " ");
            verified = old !== undefined && !!after && status(after.content) === desired;
            observed = after?.version ?? null;
          } else if (command === "property:set" || command === "property:remove") {
            const after = await snapshot(request.path!);
            const yaml = after?.content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u)?.[1];
            const props: unknown = yaml ? parseYaml(yaml) : {};
            const key = request.name!;
            verified = !!after && !!props && typeof props === "object" && (command === "property:remove" ? !Object.hasOwn(props, key)
              : Object.hasOwn(props, key) && String((props as Record<string, unknown>)[key]) === String(request.value));
            observed = after?.version ?? null;
          } else if (activeInsert) {
            // Let Obsidian autosave. Forcing a save here could overwrite an external edit.
            if (before && view instanceof MarkdownView && view === app.workspace.activeEditor && view.file?.path === activeInsert) {
              const edited = view.getViewData();
              if (edited !== editorBefore && edited !== before.content) {
                const deadline = performance.now() + 4_000;
                while (!executionSignal?.aborted && performance.now() < deadline) {
                  const after = await snapshot(activeInsert);
                  observed = after?.version ?? null;
                  if (after?.content !== before.content) {
                    verified = after?.content === edited;
                    break;
                  }
                  await new Promise<void>(resolve => window.setTimeout(resolve, 100));
                }
              }
            }
          } else if (["append", "prepend", "create"].includes(command)) {
            const after = await snapshot(writePath!);
            verified = !!after && (command === "create" ? !request.content || after.content.includes(request.content)
              : insertedText(before!.content, after.content, request.content!));
            observed = after?.version ?? null;
          } else if (dailyPath) {
            const after = await snapshot(dailyPath);
            if (request.command === "daily") verified = !!after && app.workspace.getActiveFile?.()?.path === dailyPath;
            else if (after && request.content && request.heading) verified = insertedText(before?.content ?? "", after.content, request.content);
            else if (after && request.content) {
              const old = before?.content ?? "";
              if (request.command === "daily:append") verified = after.content.startsWith(old) && after.content.length >= old.length + request.content.length && after.content.trimEnd().endsWith(request.content.trimEnd());
              else {
                const frontmatter = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n)?/u.exec(old)?.[0] ?? "";
                verified = after.content.startsWith(frontmatter) && after.content.length >= old.length + request.content.length && after.content.slice(frontmatter.length).trimStart().startsWith(request.content.trimStart()) && after.content.endsWith(old.slice(frontmatter.length));
              }
            }
            observed = after?.version ?? null;
          } else if (historyContent !== undefined) {
            const after = await snapshot(request.path!);
            verified = !!after && restoredVersionMatches(historyContent, request.path!, request.version!, after.content);
            observed = after?.version ?? null;
          } else if (pluginBefore) {
            const after = await pluginState(request.id!, executionSignal);
            verified = request.command === "plugin:uninstall" ? !after.installed : request.command === "plugin:disable" ? after.installed && !after.enabled : request.command === "plugin:enable" ? after.installed && after.enabled : request.command === "plugin:reload" ? after.installed && (!!reloadInstance && pluginInstance(request.id!) !== reloadInstance) : after.installed && (!request.enable || after.enabled);
            observed = normalizeJsonValue(after);
          } else if (recordPaths) {
            const added = app.vault.getFiles().filter(file => !recordPaths.has(file.path) && file.path.split("/").at(-1)?.replace(/\.md$/iu, "") === request.name!.replace(/\.md$/iu, ""));
            if (added.length === 1) { const after = await snapshot(added[0].path); verified = !!after && (!request.content || after.content.includes(request.content)); observed = normalizeJsonValue({ path: added[0].path, version: after?.version ?? null }); }
          }
          if (effect === "other_write") return { ...result, status: "executed", output: "已执行，结果未核对。请勿自动重试。", readbackVerified: false, target };
          return { ...result, status: verified ? "completed" : "uncertain", readbackVerified: verified, target, observedTargetVersion: observed, ...(verified ? {} : { reason: "obsidian_cli_readback_unverified_do_not_retry" }) };
        }
      };
    }
  };
  return port;
}
