import type { TFile } from "obsidian";
import { diaryFingerprint } from "./identity";

export const AUTO_START = "%% echoink-auto-diary:start %%";
const autoEnd = /^%% echoink-auto-diary:end:([a-z0-9]+-[a-z0-9]+-[a-z0-9]+) %%$/u;
const property = "echoink-auto-diary: true";
const flag = /^echoink-auto-diary:[ \t]*true[ \t]*\r?\n/mu;
const front = /^\uFEFF?---[ \t]*\r?\n[\s\S]*?^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/mu;
const ending = (s: string) => s.includes("\r\n") ? "\r\n" : "\n";
export type Jot = { time: string; text: string };

function header(text: string) {
  const match = front.exec(text);
  return match?.index === 0 ? match[0] : "";
}
const bodyKey = (text: string) => diaryFingerprint(text.slice(header(text).length).replace(/^\uFEFF/u, "").replace(/\r\n/gu, "\n").trim());

export function clearAutoFlag(text: string): string {
  const head = header(text);
  return head.replace(flag, "") + text.slice(head.length);
}
function markPure(text: string) {
  const eol = ending(text), head = header(text);
  if (head) {
    if (/^echoink-auto-diary:/mu.test(head)) throw new Error("日记属性冲突");
    const at = head.indexOf("\n") + 1;
    return text.slice(0, at) + property + eol + text.slice(at);
  }
  const bom = text.startsWith("\uFEFF") ? "\uFEFF" : "";
  return bom + ["---", property, "---", text.slice(bom.length)].join(eol);
}

/** Recognize only standalone markers outside frontmatter and fenced Markdown examples. */
export function parseJournal(text: string) {
  const head = header(text);
  const marked = flag.test(head);
  let fence = "", start = -1, end = -1, base = "", invalid = false;
  let jotSection = false, jotEnd = -1, current: Jot | undefined;
  const jots: Jot[] = [];
  const lines = /[^\n]*(?:\n|$)/gu;
  lines.lastIndex = head.length;
  for (let match: RegExpExecArray | null; (match = lines.exec(text)) && match[0];) {
    const line = match[0].replace(/\r?\n$/u, "").replace(/^\uFEFF/u, "");
    if (fence) {
      const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/u.exec(line);
      if (close && close[1].startsWith(fence)) fence = "";
      continue;
    }
    const open = /^ {0,3}(`{3,}|~{3,})/u.exec(line);
    if (open) { fence = open[1]; current = undefined; continue; }
    if (line.trimEnd() === AUTO_START) {
      if (start !== -1 || end !== -1) invalid = true;
      start = match.index;
      if (jotSection) { jotEnd = match.index; jotSection = false; }
      continue;
    }
    const close = autoEnd.exec(line.trimEnd());
    if (close) {
      if (start < 0 || end !== -1) invalid = true;
      base = close[1];
      end = match.index + line.length;
      continue;
    }
    if (start >= 0 && end < 0) continue;
    if (/^ {0,3}#{1,2}(?:\s|$)/u.test(line)) {
      if (jotSection) jotEnd = match.index;
      jotSection = /^##[ \t]+随记[ \t]*$/u.test(line);
      if (jotSection) jotEnd = text.length;
      current = undefined;
    } else if (jotSection) {
      const item = /^- ((?:[01]\d|2[0-3]):[0-5]\d) (.*)$/u.exec(line);
      if (item) { current = { time: item[1], text: item[2] }; jots.push(current); }
      else if (current && line.startsWith("  ")) current.text += "\n" + line.slice(2);
      else current = undefined;
    }
  }
  invalid ||= (start < 0) !== (end < 0) || end < start;
  const hasAuto = start >= 0 && !invalid;
  const before = text.slice(0, start);
  const separator = before.endsWith("\r\n") ? 2 : Number(before.endsWith("\n"));
  const outside = hasAuto ? text.slice(0, start - separator) + text.slice(end) : text;
  const userKey = bodyKey(outside);
  const pure = marked && hasAuto && base === userKey;
  const unsafe = !!fence || !head && /^\uFEFF?---[ \t]*\r?\n/u.test(text);
  return { invalid, unsafe, hasAuto, marked, pure, jots, jotEnd, userKey, base,
    fingerprint: hasAuto ? diaryFingerprint(text.slice(start, end)) : "",
    user: invalid || pure ? "" : marked ? clearAutoFlag(outside) : outside };
}
export function userJournal(text: string) {
  return text.includes("echoink-auto-diary:") ? parseJournal(text).user : text;
}

export function appendAuto(text: string, summary: string, created = false): string {
  const info = parseJournal(text);
  if (info.invalid || info.unsafe) throw new Error("日记边界异常");
  if (info.hasAuto) return text;
  if (!summary.trim() || summary.includes("%%") || /^ {0,3}(?:`{3}|~{3})/mu.test(summary)) throw new Error("日记内容格式异常");
  const prefix = created ? markPure(text) : text, eol = ending(text);
  const result = [prefix, AUTO_START, "## 今日小结", summary.trim().replace(/\r?\n/gu, eol),
    "", `%% echoink-auto-diary:end:${bodyKey(prefix)} %%`].join(eol);
  if (!parseJournal(result).hasAuto) throw new Error("日记边界异常");
  return result;
}
export function appendJot(source: string, time: string, content: string): string {
  const text = clearAutoFlag(source), info = parseJournal(text), eol = ending(text);
  if (!content.trim() || info.invalid || info.unsafe) throw new Error("随记未保存");
  const item = "- " + time + " " + content.trim().replace(/\r\n?|\n/gu, eol + "  ");
  const at = info.jotEnd < 0 ? text.length : info.jotEnd;
  const prefix = text.slice(0, at), suffix = text.slice(at);
  const result = prefix + (prefix && !prefix.endsWith("\n") ? eol : "") + (info.jotEnd < 0 ? "## 随记" + eol : "")
    + item + (suffix ? eol : "") + suffix;
  const after = parseJournal(result);
  if (after.invalid || after.unsafe || after.jots.length !== info.jots.length + 1) throw new Error("随记格式异常");
  return result;
}

const known = new WeakMap<TFile, { mtime: number; pure: boolean; jots: number; userKey: string; fingerprint: string }>();
export function knownJournal(file: TFile, previous = false) {
  const old = known.get(file);
  return previous || old?.mtime === file.stat.mtime ? old : undefined;
}
export function rememberJournal(file: TFile, text: string) {
  const info = parseJournal(text);
  const result = { mtime: file.stat.mtime, pure: info.pure, jots: info.jots.length, userKey: info.userKey, fingerprint: info.fingerprint };
  known.set(file, result);
  return result;
}
