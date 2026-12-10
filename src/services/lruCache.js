/**
 * Bounded Least-Recently-Used (LRU) cache with per-entry TTL expiration.
 * Used to cache Gemini rephrased explanations without unbounded memory growth.
 * @module services/lruCache
 */

/**
 * Create a bounded LRU + TTL cache.
 * @param {{ maxEntries?: number, ttlMs?: number, nowFn?: () => number }} [options] - Cache bounds and clock.
 * @returns {{
 *   get: (key: string) => any,
 *   set: (key: string, value: any) => void,
 *   clear: () => void,
 *   size: () => number
 * }} LRU cache interface.
 */
export function createLruTtlCache({
  maxEntries = 100,
  ttlMs = 600_000,
  nowFn = () => Date.now()
} = {}) {
  const entries = new Map();

  /**
   * Read an entry if present and not expired; refreshes LRU recency.
   * @param {string} key - Cache key.
   * @returns {any | undefined} Cached value or undefined.
   */
  function get(key) {
    const record = entries.get(key);
    if (!record) return undefined;

    if (nowFn() - record.createdAt >= ttlMs) {
      entries.delete(key);
      return undefined;
    }

    // Refresh recency by re-inserting at the end of Map iteration order
    entries.delete(key);
    entries.set(key, record);
    return record.value;
  }

  /**
   * Insert or update a cache entry, evicting the oldest entry if full.
   * @param {string} key - Cache key.
   * @param {any} value - Value to cache.
   */
  function set(key, value) {
    if (entries.has(key)) {
      entries.delete(key);
    } else if (entries.size >= maxEntries) {
      const oldestKey = entries.keys().next().value;
      if (oldestKey !== undefined) {
        entries.delete(oldestKey);
      }
    }

    entries.set(key, { value, createdAt: nowFn() });
  }

  /**
   * Remove all cached entries.
   */
  function clear() {
    entries.clear();
  }

  /**
   * Return current entry count.
   * @returns {number} Active cache size.
   */
  function size() {
    return entries.size;
  }

  return { get, set, clear, size };
}
