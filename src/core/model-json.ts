/** Decode one model response. The caller still validates the decoded data. */
export function parseModelJson(text: string): unknown {
  const source = text.trim();
  try { return JSON.parse(source) as unknown; }
  catch (error) {
    const body = markdownJsonBody(source) ?? standaloneJsonBody(source) ?? separateJsonBlock(source);
    if (body === null) throw error;
    return JSON.parse(body.trim()) as unknown;
  }
}

function markdownJsonBody(source: string): string | null {
  const fences = /^[ \t]*(`{3,}|~{3,})([^\r\n]*)\r?$/gmu;
  const opening = fences.exec(source);
  const closing = fences.exec(source);
  if (!opening || !closing || fences.test(source)) return null;
  if (!/^(?:json)?$/iu.test(opening[2].trim()) || closing[2].trim() || !closing[1].startsWith(opening[1])) return null;
  if (!isProse(source.slice(0, opening.index)) || !isProse(source.slice(closing.index + closing[0].length))) return null;
  return source.slice(opening.index + opening[0].length, closing.index);
}

function isProse(text: string): boolean {
  // Structured text or another fence outside the block may be a second result.
  if (/[{}[\]]|```|~~~/u.test(text)) return false;
  for (const line of text.split(/\r?\n/u)) {
    const value = line.trim();
    if (!/^(?:[-\d"]|true$|false$|null$)/u.test(value)) continue;
    try { JSON.parse(value); return false; }
    catch { /* A prose line starting with a quote or number can still be prose. */ }
  }
  return true;
}

/** Explanatory lines may surround one complete object or array. Parsing
 * from the first opening to the last closing delimiter keeps two results,
 * nested fragments and truncated outer objects invalid. */
function separateJsonBlock(source: string): string | null {
  const start = source.search(/[{[]/u);
  const end = Math.max(source.lastIndexOf("}"), source.lastIndexOf("]")) + 1;
  if (start < 0 || end <= start || (start === 0 && end === source.length)) return null;
  const prefix = source.slice(0, start);
  const suffix = source.slice(end);
  if (prefix && !/[\r\n][ \t]*$/u.test(prefix)) return null;
  if (suffix && !/^[ \t]*[\r\n]/u.test(suffix)) return null;
  return isProse(prefix) && isProse(suffix) ? source.slice(start, end) : null;
}

function standaloneJsonBody(source: string): string | null {
  const opening = /^(`{3,}|~{3,})[ \t]*(?:json)?/iu.exec(source);
  const start = opening?.[0].length ?? 0;
  const last = source.at(-1);
  let end = source.length;
  if (last === "`" || last === "~") {
    while (end > start && source[end - 1] === last) end--;
  }
  const closing = source.slice(end);
  if (opening && closing.startsWith(opening[1])) return source.slice(start, end);

  // Older readers also accepted a complete standalone value with just one backtick marker.
  if (opening?.[1] === "```" && !closing) return source.slice(start);
  if (!opening && closing === "```") return source.slice(0, end);
  return null;
}
