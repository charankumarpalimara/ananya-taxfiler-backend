interface CacheEntry<T = any> {
  value: T;
  expiresAt: number;
}

const store = new Map<string, CacheEntry>();

export async function cached<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const now = Date.now();
  const entry = store.get(key);
  if (entry && entry.expiresAt > now) {
    return entry.value as T;
  }
  const value = await loader();
  store.set(key, { value, expiresAt: now + ttlMs });
  return value;
}

export function cacheInvalidate(...prefixes: string[]): void {
  if (prefixes.length === 0) {
    store.clear();
    return;
  }
  for (const key of Array.from(store.keys())) {
    if (prefixes.some((prefix) => key.startsWith(prefix))) {
      store.delete(key);
    }
  }
}
