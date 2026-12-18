export const REDACTED_SECRET = "[REDACTED_SECRET]" as const;

const VALUE_SECRET_PATTERNS: readonly RegExp[] = [
  /\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/giu,
  /\bsk-[A-Za-z0-9_-]{12,}\b/gu,
  /\bghp_[A-Za-z0-9]{12,}\b/gu,
  /\bgithub_pat_[A-Za-z0-9_]{12,}\b/gu,
  /\bxox[baprs]-[A-Za-z0-9-]{12,}\b/gu,
  /\bAKIA[A-Z0-9]{16}\b/gu,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,}\b/gu
];

// Match labels on a projection only. All replacements use the original UTF-16
// offsets so Markdown, surrogate pairs and note columns before the cut survive.
const FIELD = /(?:authorization|(?:set-?)?cookie|token|api[ -]?key|credential(?:value)?|secret|password|passwd|bearer|session|sid)["' |]*[:=]|--token /iu;
const URL_LOGIN = /\b(https?:\/\/)([^:/?#@\s"']+:[^/?#@\s"']*)@/giu;

function credentialStart(line: string): number {
  if (!/[:：=＝]|--/u.test(line)) return -1;
  const brackets = new Set<number>();
  const opens: number[] = [];
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "[") opens.push(i);
    if (line[i] === "]" && opens.length) {
      brackets.add(opens.pop()!);
      brackets.add(i);
    }
  }

  let normalized = "", previousSpace = false;
  const offsets: number[] = [];
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if ("*_`~".includes(char) || brackets.has(i)) continue;
    const space = /\s/u.test(char);
    if (space && previousSpace) continue;
    previousSpace = space;
    normalized += space ? " " : char === "：" ? ":" : char === "＝" ? "=" : char;
    offsets.push(i + 1);
  }
  const field = FIELD.exec(normalized);
  return field ? offsets[field.index + field[0].length - 1] : -1;
}

function maskCredentials(value: string, mask: (text: string) => string): string {
  let redacted = value.replace(/[^\r\n]+/gu, line => {
    const start = credentialStart(line);
    if (start < 0 || start === line.length) return line;
    const tail = line.slice(start);
    if (tail === REDACTED_SECRET) return line;
    return line.slice(0, start) + mask(tail);
  }).replace(URL_LOGIN, (_, scheme: string, login: string) => scheme + mask(login) + "@");
  for (const pattern of VALUE_SECRET_PATTERNS) {
    redacted = redacted.replace(pattern, match => {
      const scheme = /^(?:Bearer|Basic)\s+/iu.exec(match)?.[0] ?? "";
      return scheme + mask(match.slice(scheme.length));
    });
  }
  return redacted;
}

export function redactEchoInkLocalSecretsV1(value: string): string {
  return maskCredentials(value, () => REDACTED_SECRET);
}

const CLOSERS: Readonly<Record<string, string>> = {
  '"': '"', "'": "'", "`": "`", "(": ")", "<": ">", "[": "]", "“": "”", "‘": "’"
};

function pathEnd(line: string, start: number): number {
  let before = start - 1;
  while (before >= 0 && /\s/u.test(line[before])) before--;
  const open = line[before], close = CLOSERS[open];
  if (!close) return line.length;
  // Nested parentheses in a filename don't close its Markdown link.
  let depth = 1;
  for (let i = start; i < line.length; i++) {
    // Consume escapes in pairs. An even run of backslashes still lets the
    // following delimiter open or close a group.
    if (line[i] === "\\") {
      i++;
      continue;
    }
    if (line[i] === close) {
      if (--depth === 0) return i;
    } else if (line[i] === open) depth++;
  }
  return line.length;
}

// Web addresses can contain balanced parentheses. A closing Markdown
// delimiter or a separator between addresses ends the web address.
function webEnd(line: string, start: number): number {
  let depth = 0;
  for (let i = start; i < line.length; i++) {
    const char = line[i];
    if (/[\s"'`<>[\]，。；、！？]/u.test(char)) return i;
    if (char === "(") depth++;
    if (char === ")") {
      if (!depth) return i;
      depth--;
    }
  }
  return line.length;
}

// A home-shaped component inside an explicit relative link or a vault
// note name belongs to that reference. Formatting alone never suppresses a root.
function inRelativeReference(line: string, start: number): boolean {
  const parent = /(?:^|[\s("'`[<])([\p{L}\p{N}._/-]+)$/u.exec(line.slice(0, start));
  if (!parent) return false;
  const folder = parent[1];
  if (/^\.{1,2}(?:\/|$)/u.test(folder)) return true;
  if (!/^[\p{L}\p{N}]/u.test(folder) || !/[\p{L}\p{N}]$/u.test(folder)) return false;
  return /^[[(<]/u.test(parent[0]) || /^\/[^\s"'`<>[\]()]+\.md(?=$|[\s"'`<>[\]()，。；、！？])/iu.test(line.slice(start));
}

function maskPaths(line: string, mask: (text: string) => string): string {
  // Explicit local prefixes take no left boundary. Retain the stricter
  // fallback for generic POSIX paths so ordinary vault slashes stay intact.
  const starts = /https?:\/\/|(?:file|pi|user-edit):\/\/|[a-z]:[\\/]|\\\\(?=[^\\\s]+\\)|~\/|\/(?:users|home)\/|(?<![\p{L}\p{N}._:/-])\/(?=[^/\s，。；、！？"'<>]+\/|[^/\s]+\.[a-z0-9]+)/giu;
  let result = "", cursor = 0;
  for (let hit = starts.exec(line); hit; hit = starts.exec(line)) {
    if (/^https?:/iu.test(hit[0])) {
      starts.lastIndex = webEnd(line, starts.lastIndex);
      continue;
    }
    const start = hit.index;
    if (hit[0].startsWith("/") && hit[0].length > 1 && inRelativeReference(line, start)) continue;
    const end = pathEnd(line, start);
    result += line.slice(cursor, start) + mask(line.slice(start, end));
    cursor = end;
    starts.lastIndex = end;
  }
  return result + line.slice(cursor);
}

/** Use on the full field, before clipping. Equal-width masking keeps source columns valid. */
export function redactExternalText(value: string, token = "", keepColumns = false): string {
  const hide = (text: string) => keepColumns ? "*".repeat(text.length) : REDACTED_SECRET;
  const text = token ? value.replaceAll(token, () => hide(token)) : value;
  const hidePath = (path: string) => keepColumns ? hide(path) : "[REDACTED_PATH]";
  return maskCredentials(text, hide).replace(/[^\r\n]+/gu, line => maskPaths(line, hidePath));
}

/** Decision text can also contain a pasted bare MCP key. Never apply this to protocol IDs or revision hashes. */
export function redactDecisionText(value: string, keepColumns = false): string {
  return redactExternalText(value, "", keepColumns).replace(/(?<![a-f0-9])[a-f0-9]{64}(?![a-f0-9])/giu,
    key => keepColumns ? "*".repeat(key.length) : REDACTED_SECRET);
}

export function recentTopic(value: string): string {
  return redactDecisionText(value.trim()).slice(-240).replace(/^[\uDC00-\uDFFF]/u, "");
}

/** Literal value replacement shared by Provider errors and report exports. */
export function replaceKnownSecrets(value: string, secrets: readonly string[], replacement: string = REDACTED_SECRET): string {
  for (const secret of [...new Set(secrets)].filter(Boolean).sort((a, b) => b.length - a.length)) value = value.split(secret).join(replacement);
  return value;
}
