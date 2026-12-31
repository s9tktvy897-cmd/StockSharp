import { AsyncLocalStorage } from "node:async_hooks";

type Entry = { at: number; until: number; value: Promise<unknown> };
const entries = new Map<string, Entry>();

/** Set while a question runs that wants nothing about `symbol` from before `after`, because there was news about it. */
const wanted = new AsyncLocalStorage<{ symbol: string; after: number }>();
export const newerThan = <T>(symbol: string, after: number, run: () => T): T => wanted.run({ symbol, after }, run);
export const outdated = (key: string, at: number): boolean => {
  const w = wanted.getStore();
  return w !== undefined && at < w.after && key.split("/").includes(w.symbol);
};

/** Keeps an answer in memory for `ttl` ms. Simultaneous callers share one request; failures are not kept. */
export function cached<T>(key: string, ttl: number, load: () => Promise<T>, now = Date.now()): Promise<T> {
  const found = entries.get(key);
  if (found && found.until > now && !outdated(key, found.at)) return found.value as Promise<T>;
  if (entries.size > 500) for (const [k, e] of entries) if (e.until <= now) entries.delete(k);
  const value = load();
  const entry = { at: now, until: now + ttl, value };
  entries.set(key, entry);
  value.catch(() => entries.get(key) === entry && entries.delete(key));
  return value;
}
export const forget = (key: string): void => void entries.delete(key);
export const clearCache = (): void => entries.clear();
