import type { TFile } from "obsidian";
import { yieldSearchTask } from "./search/scheduling";

const SUMMARY_READS = 6;
const SUMMARY_BYTES = 512 * 1024;

/** Overlap small Vault reads. A large or unmeasured note still gets a turn on
 * its own. Readers return summaries, never a batch of full bodies. */
export async function* fileSummaryBatches<T extends { file: TFile } | { size: number }, R>(
  entries: readonly T[], read: (entry: T) => Promise<R>, current: () => boolean = () => true
): AsyncGenerator<R[]> {
  let since = performance.now();
  let start = 0;
  while (start < entries.length && current()) {
    let end = start, bytes = 0;
    while (end < entries.length && end - start < SUMMARY_READS) {
      const entry = entries[end];
      const size = "size" in entry ? entry.size : entry.file.stat?.size;
      const weight = Number.isFinite(size) && size >= 0 ? size : SUMMARY_BYTES;
      if (end > start && bytes + weight > SUMMARY_BYTES) break;
      end++;
      bytes += weight;
      if (bytes >= SUMMARY_BYTES) break;
    }
    yield await Promise.all(entries.slice(start, end).map(read));
    start = end;
    if (start < entries.length && performance.now() - since >= 8) {
      await yieldSearchTask();
      since = performance.now();
    }
  }
}
