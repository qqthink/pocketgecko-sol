/**
 * Lightweight in-memory TTL cache with singleflight request deduplication
 * and stale-while-error fallback for polite public API consumption.
 */
export class SmartCache {
  constructor(maxEntries = 2000) {
    this.store = new Map();
    this.inflight = new Map();
    this.maxEntries = maxEntries;
    this.stats = { hits: 0, misses: 0, staleFallbacks: 0 };
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() <= entry.expiresAt) {
      this.stats.hits++;
      return entry.value;
    }
    return null;
  }

  getStale(key) {
    const entry = this.store.get(key);
    return entry ? entry.value : null;
  }

  set(key, value, ttlMs) {
    if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) this.store.delete(oldestKey);
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
      updatedAt: Date.now(),
    });
  }

  async getOrFetch(key, ttlMs, fetcher, { forceRefresh = false } = {}) {
    if (!forceRefresh) {
      const fresh = this.get(key);
      if (fresh !== null) return { data: fresh, cached: true, stale: false };
    }

    if (this.inflight.has(key)) {
      return this.inflight.get(key);
    }

    this.stats.misses++;
    const promise = (async () => {
      try {
        const data = await fetcher();
        this.set(key, data, ttlMs);
        return { data, cached: false, stale: false };
      } catch (err) {
        const stale = this.getStale(key);
        if (stale !== null) {
          this.stats.staleFallbacks++;
          return { data: stale, cached: true, stale: true, warning: err.message };
        }
        throw err;
      } finally {
        this.inflight.delete(key);
      }
    })();

    this.inflight.set(key, promise);
    return promise;
  }

  getStats() {
    return {
      size: this.store.size,
      inflight: this.inflight.size,
      ...this.stats,
    };
  }
}

export const cache = new SmartCache(3000);
