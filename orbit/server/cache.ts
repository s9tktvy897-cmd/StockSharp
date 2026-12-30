type Entry = { until: number; value: Promise<unknown> };
const entries = new Map<string, Entry>();

/** Keeps an answer in memory for `ttl` ms. Simultaneous callers share one request; failures are not kept. */
export function cached<T>(key: string, ttl: number, load: () => Promise<T>, now = Date.now()): Promise<T> {
  const found = entries.get(key);
  if (found && found.until > now) return found.value as Promise<T>;
  if (entries.size > 500) for (const [k, e] of entries) if (e.until <= now) entries.delete(k);
  const value = load();
  const entry = { until: now + ttl, value };
  entries.set(key, entry);
  value.catch(() => entries.get(key) === entry && entries.delete(key));
  return value;
}
export const forget = (key: string): void => void entries.delete(key);
export const clearCache = (): void => entries.clear();
