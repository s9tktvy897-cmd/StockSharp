import { getStore } from "@netlify/blobs";

/** Small lists that grow by one entry a day, for numbers whose past no free source gives. */
export async function history<T>(key: string): Promise<{ list: T[]; save(list: T[]): Promise<void> }> {
  const store = getStore({ name: "orbit-history" });
  const name = encodeURIComponent(key);
  const list = ((await store.get(name, { type: "json" })) as T[] | null) ?? [];
  return { list, save: async (next) => void (await store.setJSON(name, next)) };
}
const newYork = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
export const today = (now = Date.now()): string => newYork.format(now);
