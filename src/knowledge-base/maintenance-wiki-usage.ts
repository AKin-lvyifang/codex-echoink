import type { MaintenanceFrontmatterPropertyReader } from "./maintenance-source-frontmatter";

export const WIKI_USAGE_KEYS = ["何时需要", "何时不需要"] as const;
export type WikiUsageKey = typeof WIKI_USAGE_KEYS[number];
export type WikiUsage = Record<WikiUsageKey, string>;
export const WIKI_USAGE_LIMIT = 80;

export function isWikiUsageSentence(value: unknown): value is string {
  return typeof value === "string" && !!value.trim() && !/[\p{Cc}\u2028\u2029]/u.test(value);
}

export function readWikiUsage(read: MaintenanceFrontmatterPropertyReader): Partial<WikiUsage> {
  const values: Partial<WikiUsage> = {};
  for (const key of WIKI_USAGE_KEYS) {
    const field = read(key);
    if (!field.error && isWikiUsageSentence(field.value)) values[key] = field.value.trim();
  }
  return values;
}

/** Exact alias matches force a duplicate check. Never add object-free questions as names. */
export function genericWikiAlias(value: string): boolean {
  const phrase = value.normalize("NFKC").trim().replace(/[?。！!]+$/u, "").trim();
  return /^(?:(?:这(?:个|种|些)?|它)?(?:怎么|怎样|如何)(?:用|使用|操作|做|处理|设置|办)|是什么|有什么用|什么时候用|怎么回事|why|what is (?:it|this)|how to (?:use|do)(?: it| this)?|how (?:do i|can i) use (?:it|this))$/iu.test(phrase);
}
