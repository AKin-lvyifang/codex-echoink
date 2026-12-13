/** Keep I/O bursts small and preserve the caller's order even on slow volumes. */
export async function mapBatches<T, R>(items: readonly T[], limit: number, read: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += limit) {
    results.push(...await Promise.all(items.slice(start, start + limit).map(item => read(item))));
  }
  return results;
}
