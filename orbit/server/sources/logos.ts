import { getStore } from "@netlify/blobs";
import type { Logos } from "../../shared/logos.ts";
import { httpsUrl } from "../text.ts";
import { shrinkPng } from "../png.ts";
import { finnhub } from "./finnhub.ts";

const HOST = "https://static2.finnhub.io/";
const SIDE = 60;
const DAY = 86_400_000;
/** Finnhub answers sixty questions a minute, and the prices need most of them. */
const LOOKUPS = 4;

/** `sure`: Finnhub named this picture for this company. Otherwise it was found under the symbol, which can be an older logo. */
type Saved = { at: number; image: string | null; sure: boolean };

async function picture(url: string): Promise<string | null> {
  const r = await fetch(url, { signal: AbortSignal.timeout(6_000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(String(r.status));
  const small = shrinkPng(Buffer.from(await r.arrayBuffer()), SIDE);
  return small && `data:image/png;base64,${small.toString("base64")}`;
}
const direct = (symbol: string) => `${HOST}file/publicdatany/finnhubimage/stock_logo/${symbol}.png`;
/** Fresh for a quarter of a year; "there is no logo" for a month. */
const fresh = (s: Saved, now: number) => now - s.at < (s.image ? 90 : 30) * DAY;

/** Small logos as pictures inside the answer, so a list of forty shares takes one request. */
export async function logos(symbols: readonly string[], now = Date.now()): Promise<Logos> {
  const store = getStore({ name: "orbit-cache" });
  const name = (s: string) => encodeURIComponent(`logo-v1/${s}`);
  const saved = new Map<string, Saved>();
  await Promise.all(symbols.map(async (s) => {
    const found = (await store.get(name(s), { type: "json" }).catch(() => null)) as Saved | null;
    if (found && fresh(found, now)) saved.set(s, found);
  }));
  const keep = async (s: string, value: Saved) => { saved.set(s, value); await store.setJSON(name(s), value).catch(() => {}); };

  const pending = new Set<string>();
  const missing = symbols.filter((s) => !saved.has(s));
  const work = async () => {
    for (let s = missing.shift(); s; s = missing.shift()) {
      const image = await picture(direct(s)).catch(() => undefined);
      if (image) await keep(s, { at: now, image, sure: false });
      else pending.add(s);
    }
  };
  await Promise.all(Array.from({ length: 6 }, work));

  // First the ones without a picture, then a few that still have to be confirmed.
  const ask = [...pending, ...symbols.filter((s) => saved.has(s) && !saved.get(s)!.sure)].slice(0, LOOKUPS);
  await Promise.all(ask.map(async (s) => {
    try {
      const url = httpsUrl((await finnhub<{ logo?: string }>("/stock/profile2", { symbol: s })).logo);
      const old = saved.get(s);
      const image = !url?.startsWith(HOST) ? null : url === direct(s) && old ? old.image : await picture(url);
      await keep(s, { at: now, image, sure: true });
      pending.delete(s);
    } catch { /* another time */ }
  }));
  return { logos: Object.fromEntries([...saved].map(([s, v]) => [s, v.image])), pending: [...pending] };
}
