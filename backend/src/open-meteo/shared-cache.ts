import { metrics } from '@opentelemetry/api';

interface Options {
  /** Tells the caches apart on the dashboard. */
  name: string;
  /** How long a copy is served without asking again. */
  freshMs: number;
  /** How old a copy may be and still stand in when loading a new one fails. */
  fallbackMs: number;
  /** How long to wait after a failed load before asking again. */
  retryMs: number;
  maxEntries: number;
}

interface Entry<T> {
  value: T;
  fetchedAt: number;
  /** Set after a failed load, so a service that is down isn't asked on every request. */
  retryAt: number;
}

export interface Cached<T> {
  value: T;
  fetchedAt: number;
  /** True when a newer copy was wanted but couldn't be loaded. */
  stale: boolean;
}

/** Keeps loaded values in memory and shares them, and any load in progress, between callers. */
export class SharedCache<T> {
  // A Map keeps insertion order, so the first key is the least recently used.
  private readonly entries = new Map<string, Entry<T>>();
  private readonly loading = new Map<string, Promise<Cached<T>>>();

  // Does nothing unless telemetry.ts was loaded.
  private readonly lookups = metrics.getMeter('weather').createCounter('weather.cache.lookups', {
    description: 'Cache lookups, by cache and by how each was answered',
  });

  constructor(private readonly options: Options) {}

  /** Whether asking for this now would start a new load. */
  needsLoad(key: string): boolean {
    const now = Date.now();
    const entry = this.entries.get(key);
    const usable =
      entry &&
      (now - entry.fetchedAt < this.options.freshMs ||
        (now - entry.fetchedAt < this.options.fallbackMs && now < entry.retryAt));
    return !usable && !this.loading.has(key);
  }

  async get(key: string, load: () => Promise<T>): Promise<Cached<T>> {
    const now = Date.now();
    const entry = this.entries.get(key);
    if (entry) {
      this.store(key, entry);
      const age = now - entry.fetchedAt;
      if (age < this.options.freshMs) {
        this.count('hit');
        return { ...entry, stale: false };
      }
      if (age < this.options.fallbackMs && now < entry.retryAt) {
        this.count('out of date');
        return { ...entry, stale: true };
      }
    }

    let pending = this.loading.get(key);
    if (pending) {
      this.count('shared a call');
    } else {
      this.count('called Open-Meteo');
      pending = this.refresh(key, load).finally(() => this.loading.delete(key));
      this.loading.set(key, pending);
    }
    return pending;
  }

  private async refresh(key: string, load: () => Promise<T>): Promise<Cached<T>> {
    try {
      const entry = { value: await load(), fetchedAt: Date.now(), retryAt: 0 };
      this.store(key, entry);
      return { ...entry, stale: false };
    } catch (error) {
      const now = Date.now();
      const entry = this.entries.get(key);
      if (!entry || now - entry.fetchedAt >= this.options.fallbackMs) throw error;
      entry.retryAt = now + this.options.retryMs;
      return { ...entry, stale: true };
    }
  }

  private count(result: string) {
    this.lookups.add(1, { cache: this.options.name, result });
  }

  /** Saves the entry as the most recently used one, and drops the oldest if there are too many. */
  private store(key: string, entry: Entry<T>) {
    this.entries.delete(key);
    this.entries.set(key, entry);
    if (this.entries.size > this.options.maxEntries) {
      const [oldest] = this.entries.keys();
      this.entries.delete(oldest!);
    }
  }
}
