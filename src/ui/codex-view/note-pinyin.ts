declare const require: (id: string) => unknown;

export type NotePinyin = readonly [full: string, initials: string];

export function notePinyin(value: string, cache?: Map<string, NotePinyin>): NotePinyin {
  if (!cache) return convertPinyin(value);
  // A non-ASCII parent path needs its own full segmentation. Leave it on
  // the direct path instead of caching a second set of whole-path readings.
  const lastSlash = value.lastIndexOf("/");
  if (lastSlash >= 0 && !/^\p{ASCII}+$/u.test(value.slice(0, lastSlash + 1))) return convertPinyin(value);
  const edges = /^(\p{ASCII}*)(.*\P{ASCII})(\p{ASCII}*)$/su.exec(value);
  if (!edges) return [value, value];
  const [, prefix, body, suffix] = edges;
  // ASCII cannot participate in the pinned dictionaries' phrases. An ASCII
  // prefix does not affect the suffix's right-to-left segmentation. Keep the
  // trailing ASCII length, since its weight can decide ties between readings.
  const key = body + " ".repeat(suffix.length);
  let reading = cache.get(key);
  if (!reading) {
    reading = convertPinyin(key);
    if (suffix.length) reading = [reading[0].slice(0, -suffix.length), reading[1].slice(0, -suffix.length)];
    cache.set(key, reading);
  }
  return [prefix + reading[0] + suffix, prefix + reading[1] + suffix];
}

function convertPinyin(value: string): NotePinyin {
  // The desktop build resolves this local require to the compressed ESM
  // dictionary. Requiring it here keeps dictionary initialization on demand.
  const { pinyin } = require("pinyin-pro") as typeof import("pinyin-pro");
  // "spaced" keeps one array item per source code point. Unchanged items
  // are non-pinyin text and must stay whole in both search keys.
  const syllables = pinyin(value, { type: "array", toneType: "none", nonZh: "spaced" });
  let initials = "";
  let index = 0;
  for (const original of value) {
    const syllable = syllables[index++];
    initials += syllable === original ? original : syllable.slice(0, 1);
  }
  return [syllables.join(""), initials];
}
