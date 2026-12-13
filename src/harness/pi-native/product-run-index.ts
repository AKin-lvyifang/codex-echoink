import { atomicWriteJsonFile, readJsonFileIfPresent, stablePathToken } from "./file-store-utils";

export interface ProductRunIndexEntry {
  fileName: string;
  conversationKey: string;
  fileStamp?: string;
  initialActivity: boolean;
  updatedAt?: number;
}

type IndexRow = [fileName: string, conversationKey: string, fileStamp: string, initialActivity: boolean, updatedAt?: number];
const fileNamePattern = /^[a-f0-9]{64}\.json$/u;
const hashPattern = /^[a-f0-9]{64}$/u;
const stampPattern = /^(?:-?\d+:){4}\d+$/u;

/** Device-local optimization only. Any invalid hint is rebuilt from the run files. */
export async function loadProductRunIndex(file: string): Promise<ProductRunIndexEntry[]> {
  try {
    const value = await readJsonFileIfPresent(file, "ProductRun index") as { version: number; rows: IndexRow[]; checksum: string } | null;
    if (value?.version !== 1 || !Array.isArray(value.rows) || stablePathToken(JSON.stringify(value.rows)) !== value.checksum) return [];
    const found = new Set<string>();
    const entries: ProductRunIndexEntry[] = [];
    for (const row of value.rows) {
      if (!Array.isArray(row) || (row.length !== 4 && row.length !== 5)) return [];
      const [fileName, conversationKey, fileStamp, initialActivity, updatedAt] = row;
      if (typeof fileName !== "string" || !fileNamePattern.test(fileName) || found.has(fileName)
        || typeof conversationKey !== "string" || !hashPattern.test(conversationKey)
        || typeof fileStamp !== "string" || !stampPattern.test(fileStamp)
        || typeof initialActivity !== "boolean"
        || (row.length === 5 && (typeof updatedAt !== "number" || !Number.isSafeInteger(updatedAt) || updatedAt < 0))) return [];
      found.add(fileName);
      entries.push({ fileName, conversationKey, fileStamp, initialActivity, updatedAt });
    }
    return entries;
  } catch {
    return [];
  }
}

export async function saveProductRunIndex(file: string, entries: Iterable<ProductRunIndexEntry>): Promise<void> {
  const rows: IndexRow[] = [];
  for (const entry of entries) {
    if (entry.fileStamp === undefined) continue;
    const row: IndexRow = [entry.fileName, entry.conversationKey, entry.fileStamp, entry.initialActivity];
    if (entry.updatedAt !== undefined) row.push(entry.updatedAt);
    rows.push(row);
  }
  const cache = { version: 1, rows, checksum: stablePathToken(JSON.stringify(rows)) };
  await atomicWriteJsonFile(file, cache, "ProductRun index", () => cache);
}
