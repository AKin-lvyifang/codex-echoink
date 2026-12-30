export type ObsidianCliEffect = "read" | "ui" | "note_write" | "plugin_write" | "other_write";
export interface ObsidianFinanceInput {
  date: string; merchant: string; amountCents: number; kind: "expense" | "income" | "refund" | "transfer";
  category?: string; account?: string; description?: string; currency?: string; note?: string; billPlanId?: string;
}
export interface ObsidianCliRequest {
  command: string;
  [key: string]: unknown;
  topic?: string; to?: string | number; out?: string; template?: string; heading?: string;
  raw?: boolean; overwrite?: boolean; toggle?: boolean; on?: boolean; off?: boolean; url?: string;
  path?: string; file?: string; folder?: string; query?: string; ext?: string;
  name?: string; title?: string; view?: string; content?: string; id?: string; ref?: string;
  info?: string; format?: string; sort?: string; filter?: string; status?: string; paneType?: string;
  limit?: number; line?: number; version?: number; from?: number;
  total?: boolean; counts?: boolean; verbose?: boolean; active?: boolean; daily?: boolean;
  done?: boolean; todo?: boolean; case?: boolean; words?: boolean; characters?: boolean;
  resolve?: boolean; newtab?: boolean; open?: boolean; inline?: boolean; versions?: boolean; enable?: boolean;
  finance?: ObsidianFinanceInput;
}
const DRAWING = "obsidian-excalidraw-plugin";
const READ = new Set([
  "help", "version", "vault", "vaults", "commands", "hotkey", "hotkeys", "bookmarks", "recents", "tabs", "workspace",
  "file", "files", "folder", "folders", "read", "outline", "wordcount", "aliases", "backlinks", "links", "unresolved",
  "orphans", "deadends", "search", "search:context", "tag", "tags", "properties", "property:read", "tasks",
  "daily:path", "daily:read", "template:read", "templates", "bases", "base:query", "base:views", "diff", "history",
  "history:list", "history:read", "sync:status", "sync:deleted", "sync:history", "sync:read", "plugin", "plugins",
  "plugins:enabled", "theme", "themes", "snippets", "snippets:enabled",
  ...["help", "skill", "schema", "api", "status", "list", "read", "result"].map(action => DRAWING + ":" + action)
]);
const UI = new Set(["open", "tab:open", "search:open", "history:open", "sync:open", "web", DRAWING + ":open"]);
const FILE_COMMANDS = new Set(["file", "read", "outline", "wordcount", "backlinks", "links", "property:read", "base:query", "base:create", "open", "history", "history:read", "history:restore", "history:open", "diff",
  "move", "rename", "delete", "append", "prepend", "property:set", "property:remove", "sync:history", "sync:read", "sync:restore", "sync:open"]);
export function obsidianCliEffect(request: ObsidianCliRequest): ObsidianCliEffect {
  const command = request.command;
  if (command === "task") return request.toggle || request.done || request.todo || request.status !== undefined ? "note_write" : "read";
  if (command === "plugins:restrict" && !request.on && !request.off) return "read";
  if (READ.has(command)) return "read";
  if (UI.has(command)) return "ui";
  if (["daily", "daily:append", "daily:prepend", "base:create", "history:restore", "sync:restore", "create", "move", "rename", "delete",
    "append", "prepend", "property:set", "property:remove", "template:insert"].includes(command)) return "note_write";
  if (["plugin:install", "plugin:enable", "plugin:disable", "plugin:reload", "plugin:uninstall"].includes(command)) return "plugin_write";
  return "other_write";
}
export function obsidianCliWrites(effect: ObsidianCliEffect): boolean {
  return effect === "note_write" || effect === "plugin_write" || effect === "other_write";
}
/** Command semantics only; actual file/active/daily selectors are checked after native resolution. */
export function obsidianCliCapabilityScope(request: ObsidianCliRequest): {
  capability: string; write: boolean; exactTarget: boolean; broad: boolean;
} {
  const command = request.command;
  const write = obsidianCliWrites(obsidianCliEffect(request));
  const broad = ["files", "folders", "search", "search:context", "search:open", "unresolved", "orphans", "deadends", "tags", "tag", "aliases", "properties", "tasks", "templates", "bases", "history:list"].includes(command) && !request.daily;
  const capability = command === "version" ? "conversation"
    : command.startsWith("plugin") ? "obsidian-plugins"
      : command === "daily" || command.startsWith("daily:") || request.daily ? "journal"
        : request.finance ? "finance"
          : command === "task" || command === "tasks" ? "todos" : broad ? "knowledge" : "conversation";
  return { capability, write,
    exactTarget: FILE_COMMANDS.has(command) || ["folder", "base:views", "task"].includes(command) || request.active === true,
    broad };
}
export function normalizeObsidianCliRequest(args: Record<string, unknown>): ObsidianCliRequest {
  const command = args.command;
  if (typeof command !== "string" || !/^[a-zA-Z0-9][\w:.-]*$/u.test(command)
    || /^(?:eval$|dev:|devtools$|restart$)/iu.test(command) || command === DRAWING || command === DRAWING + ":script"
    || command === "plugins:restrict" && args.on !== undefined && args.on !== false
    || command === "delete" && args.permanent !== undefined && args.permanent !== false) throw new Error("obsidian_cli_command_not_allowed");
  const result: Record<string, unknown> = { command };
  for (const [key, value] of Object.entries(args)) {
    if (key === "command" || value === undefined) continue;
    if (!/^[a-zA-Z][\w.-]*$/u.test(key) || /^(?:vault|input|json|script|__proto__|constructor|prototype)$/iu.test(key)) throw new Error("obsidian_cli_parameter_not_allowed");
    if (key === "finance" && command === "base:create") { result[key] = normalizeFinanceInput(value); continue; }
    if (typeof value !== "boolean" && !(typeof value === "number" && Number.isFinite(value))
      && !(typeof value === "string" && value.length <= 24_000 && !(key === "content" ? /\0/u : /[\0\r\n]/u).test(value))) throw new Error("obsidian_invalid_request");
    if (["file", "path", "folder", "template", "out", "id", "ref", "name", "topic", "content"].includes(key) && typeof value !== "string") throw new Error("obsidian_invalid_request");
    result[key] = key === "content" && typeof value === "string" ? value.replaceAll("\r\n", "\n") : value;
  }
  const request = result as unknown as ObsidianCliRequest;
  if (command === "web" && request.url !== undefined && (typeof request.url !== "string" || !/^https?:\/\//iu.test(request.url) || !URL.canParse(request.url))) throw new Error("obsidian_invalid_request");
  if (command === "vaults") { delete request.verbose; request.total = true; }
  if (command === "vault" && (!request.info || request.info === "path")) request.info = "name";
  if (request.path && request.file || request.daily && (request.path || request.file || request.active) || request.active && (request.path || request.file)) throw new Error("obsidian_cli_target_ambiguous");
  if (FILE_COMMANDS.has(command) && !request.path && !request.file) throw new Error("obsidian_cli_exact_target_required");
  if (["plugin", "plugin:enable", "plugin:disable", "plugin:install", "plugin:uninstall", "plugin:reload"].includes(command)
    && (typeof request.id !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/u.test(request.id))) throw new Error("obsidian_invalid_plugin_id");
  if (command === "base:create" && !request.finance && (!request.name || /[\\/:*?"<>|]/u.test(request.name) || [".", ".."].includes(request.name))) throw new Error("obsidian_cli_new_name_required");
  if (request.finance && command !== "base:create") throw new Error("obsidian_cli_parameter_not_allowed");
  if (request.finance && ["name", "content", "view", "open", "newtab"].some(key => result[key] !== undefined)) throw new Error("obsidian_cli_finance_arguments_invalid");
  return Object.freeze(request);
}

/** Read only command headers and their indented arguments, never words in descriptions. */
export function obsidianCliHelp(text: string): Map<string, string> {
  const entries = new Map<string, string>();
  text = text.replaceAll("\r\n", "\n").split("\nCommands:\n").at(-1)!;
  for (const match of text.matchAll(/^ {2}([\w:.-]+)(?=\[|[ \t]|$)[^\n]*(?:\n {4}[^\n]*)*/gmu)) entries.set(match[1], match[0]);
  return entries;
}

export function cliParameterError(request: ObsidianCliRequest, usage: string): string | undefined {
  const fields = new Map<string, string | undefined>();
  for (const row of usage.split("\n").slice(1)) {
    const match = /^ {4}([\w.-]+)(?:=(\S+))?\s+-\s+/u.exec(row);
    if (!match) continue;
    fields.set(match[1], match[2]);
    if (row.includes("(required)") && request[match[1]] === undefined) return "obsidian_invalid_request";
  }
  if (request.command === "help") fields.set("topic", "<command>");
  // Older releases require the active Base and do not advertise file/path.
  if (request.command === "base:views") { fields.set("path", "<path>"); fields.set("file", "<name>"); }
  for (const [key, value] of Object.entries(request)) {
    if (key === "command" || key === "finance" && request.command === "base:create") continue;
    if (!fields.has(key)) return "obsidian_cli_parameter_not_allowed";
    const format = fields.get(key);
    if (format === undefined ? typeof value !== "boolean" : typeof value === "boolean" && key !== "value"
      || format.includes("|") && !format.split("|").includes(String(value))
      || format === "<n>" && (!Number.isSafeInteger(value) || Number(value) < 1)
      || request.command === "files" && key === "ext" && !/^[a-zA-Z0-9]+$/u.test(String(value))
      || (request.command === "tasks" || request.command === "task") && key === "status" && String(value).length !== 1
      || typeof value === "string" && !value.trim() && !(request.command === "theme:set" && key === "name")) return "obsidian_invalid_request";
  }
  if (request.command === "task" && (!(request.ref ? !request.path && !request.file && !request.daily && !request.line
      : request.line && (!!request.daily !== !!(request.path || request.file))) || [request.done, request.todo, request.toggle, request.status].filter(Boolean).length > 1)) return "obsidian_invalid_request";
  return undefined;
}
export function normalizeFinanceInput(value: unknown): ObsidianFinanceInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("obsidian_invalid_finance_entry");
  const input = value as Record<string, unknown>;
  const fields = ["date", "merchant", "amountCents", "kind", "category", "account", "description", "currency", "note", "billPlanId"];
  if (Object.keys(input).some(key => !fields.includes(key)) || !Number.isSafeInteger(input.amountCents) || Number(input.amountCents) <= 0
    || !["expense", "income", "refund", "transfer"].includes(String(input.kind)) || typeof input.date !== "string"
    || !/^\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2}:\d{2})?$/u.test(input.date) || input.merchant !== undefined && typeof input.merchant !== "string") throw new Error("obsidian_invalid_finance_entry");
  for (const key of fields.filter(key => !["amountCents", "kind"].includes(key))) if (input[key] !== undefined && (typeof input[key] !== "string" || String(input[key]).length > 1_000 || /\0/u.test(String(input[key])))) throw new Error("obsidian_invalid_finance_entry");
  const normalized: Record<string, unknown> = { ...input, merchant: typeof input.merchant === "string" ? input.merchant.trim() : "" };
  if (typeof input.billPlanId === "string") {
    if (input.billPlanId.trim()) normalized.billPlanId = input.billPlanId.trim();
    else delete normalized.billPlanId;
  }
  return Object.freeze(normalized) as unknown as ObsidianFinanceInput;
}
/** Arguments remain separate argv elements; no shell, model program or Vault selector. */
export function obsidianCliArgv(request: ObsidianCliRequest): string[] {
  if (request.command === "help") return request.topic ? ["help", request.topic] : ["help"];
  return [request.command, ...Object.entries(request).flatMap(([key, value]) => {
    if (key === "command" || key === "finance") return [];
    if (typeof value === "boolean" && key !== "value") return value ? [key] : [];
    // CLI decodes escapes in content only. Escaping query again breaks path regexes.
    if (key !== "content" || request.raw) return [`${key}=${String(value)}`];
    return [`${key}=${String(value).replaceAll("\\", "\\\\").replaceAll("\r\n", "\n").replaceAll("\n", "\\n").replaceAll("\t", "\\t")}`];
  })];
}

export function isObsidianCliRead(toolName: string, args: unknown): boolean {
  if (toolName !== "obsidian_cli" || !args || typeof args !== "object" || Array.isArray(args)) return false;
  try { return obsidianCliEffect(normalizeObsidianCliRequest(args as Record<string, unknown>)) === "read"; }
  catch { return false; } // The normal tool validation owns invalid arguments.
}
