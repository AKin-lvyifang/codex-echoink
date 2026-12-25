import { userJournal } from "../../diary-organizer/journal-sections";
import { getFrontMatterInfo } from "obsidian";

// Obsidian counts the Markdown source after frontmatter. Han and kana characters
// count individually, and numbers, hyphenations and contractions count as words.
function noteWords(markdown: string) {
  markdown = userJournal(markdown);
  const frontmatter = getFrontMatterInfo(markdown);
  const text = frontmatter.exists ? markdown.slice(frontmatter.contentStart) : markdown;
  const words = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|(?:(?:[0-9]+(?:[,.][0-9]+)*)|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])\p{L})|[-'’])+/gu;
  return { text, words };
}

export function noteWordCount(markdown: string): number {
  const { text, words } = noteWords(markdown);
  let count = 0;
  while (words.exec(text)) count++;
  return count;
}

export async function countNoteWordsInSlices(markdown: string, nextSlice: () => Promise<() => boolean>, hasTime: () => boolean): Promise<number> {
  if (!hasTime()) hasTime = await nextSlice();
  const { text, words } = noteWords(markdown);
  let count = 0;
  while (words.exec(text)) {
    count++;
    if (count % 256 === 0 && !hasTime()) hasTime = await nextSlice();
  }
  return count;
}
