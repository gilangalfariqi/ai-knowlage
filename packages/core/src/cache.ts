/**
 * Deterministic bounded LRU cache for hot retrieval/routing lookups.
 * Keys include index/vault fingerprints so stale entries invalidate automatically.
 */
export class RetrievalCache<T> {
  private readonly store = new Map<string, T>();
  private readonly maxEntries: number;
  private hits = 0;
  private misses = 0;

  constructor(maxEntries = 200) {
    this.maxEntries = Math.max(10, maxEntries);
  }

  get(key: string): T | undefined {
    const val = this.store.get(key);
    if (val === undefined) {
      this.misses += 1;
      return undefined;
    }
    this.hits += 1;
    // Refresh recency
    this.store.delete(key);
    this.store.set(key, val);
    return val;
  }

  set(key: string, value: T): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, value);
  }

  clear(): void {
    this.store.clear();
  }

  stats(): { size: number; hits: number; misses: number } {
    return { size: this.store.size, hits: this.hits, misses: this.misses };
  }
}
