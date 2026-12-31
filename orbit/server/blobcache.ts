import { getStore } from "@netlify/blobs";
import { cached, outdated } from "./cache.ts";

type Saved<T> = { at: number; value: T };

/**
 * For answers that are large or slow: kept in memory and in Netlify Blobs. When the source is down, an old answer is
 * better than none; every answer carries its own date.
 */
export const blobCached = <T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> => cached(`blob/${key}`, Math.min(ttl, 600_000), async () => {
  const store = getStore({ name: "orbit-cache" });
  const name = encodeURIComponent(key);
  const saved = (await store.get(name, { type: "json" }).catch(() => null)) as Saved<T> | null;
  if (saved && Date.now() - saved.at < ttl && !outdated(key, saved.at)) return saved.value;
  try {
    const value = await load();
    await store.setJSON(name, { at: Date.now(), value } satisfies Saved<T>).catch(() => {});
    return value;
  } catch (error) {
    if (saved && Date.now() - saved.at < 14 * 86_400_000) return saved.value;
    throw error;
  }
});
