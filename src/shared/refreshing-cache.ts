interface CacheEntry<T> {
  value: T;
  version: number;
  loadedAt: number;
  loading: boolean;
}

export class RefreshingCache<T> {
  private readonly entries = new Map<string, CacheEntry<T>>();
  private readonly refreshMs: number;
  private readonly initial: T;

  constructor(refreshMs: number, initial: T) {
    this.refreshMs = refreshMs;
    this.initial = initial;
  }

  valueOf(key: string, load: () => Promise<T>, version = 0): T {
    const known = this.entries.get(key);
    const entry = known && known.version === version ? known : { value: known?.value ?? this.initial, version, loadedAt: 0, loading: false };
    this.entries.set(key, entry);
    if (!entry.loading && Date.now() - entry.loadedAt > this.refreshMs) {
      entry.loading = true;
      void load()
        .then((value) => {
          entry.value = value;
          entry.loadedAt = Date.now();
        })
        .finally(() => {
          entry.loading = false;
        });
    }
    return entry.value;
  }
}
