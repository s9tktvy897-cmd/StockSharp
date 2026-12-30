import { getStore } from "@netlify/blobs";
import type { SearchHit } from "../../shared/market.ts";
import { SYMBOL } from "../../shared/market.ts";
import { cached } from "../cache.ts";
import { finnhub } from "./finnhub.ts";

/** NYSE, Nasdaq, NYSE Arca, NYSE American and Cboe. Over-the-counter shares are left out on purpose. */
const US_EXCHANGES = new Set(["XNYS", "XNAS", "ARCX", "XASE", "BATS"]);
type RawSymbol = { symbol?: string; description?: string; mic?: string; type?: string };
export type Listing = [symbol: string, name: string, type: string];
type Directory = { at: number; list: Listing[] };
const WEEK = 7 * 86_400_000;

const tidyName = (name: string): string =>
  name.toLowerCase().replace(/(^|[\s\-/&.(])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase())
    .replace(/\b(Etf|Spdr|Adr|Nv|Sa|Plc|Llc|Lp|Usa|Us|Ai|Ii|Iii|Iv|Qqq|Msci|Ftse)\b/g, (w) => w.toUpperCase());

export function toListings(raw: readonly RawSymbol[]): Listing[] {
  return raw.flatMap((r) =>
    r.symbol && SYMBOL.test(r.symbol) && US_EXCHANGES.has(r.mic ?? "") ? [[r.symbol, tidyName(r.description ?? ""), r.type ?? ""] as Listing] : []);
}

/** All US listings. The source sends several megabytes, so the short version is kept for a week. */
export const directory = (): Promise<Listing[]> => cached("directory", 6 * 3_600_000, async () => {
  const store = getStore({ name: "orbit-cache" });
  const saved = (await store.get("directory-v1", { type: "json" }).catch(() => null)) as Directory | null;
  if (saved && Date.now() - saved.at < WEEK) return saved.list;
  try {
    const list = toListings(await finnhub<RawSymbol[]>("/stock/symbol", { exchange: "US" }));
    if (list.length > 0) await store.setJSON("directory-v1", { at: Date.now(), list } satisfies Directory);
    return list;
  } catch (error) {
    if (saved) return saved.list;
    throw error;
  }
});

/** Exact symbol first, then symbols that start with the text, then names. */
export function searchListings(list: readonly Listing[], query: string): SearchHit[] {
  const q = query.trim().toUpperCase();
  if (!q) return [];
  const rank = ([symbol, name]: Listing): number => {
    const upper = name.toUpperCase();
    if (symbol === q) return 0;
    if (upper.startsWith(q)) return q.length > 2 ? 1 : 3;
    if (symbol.startsWith(q)) return 2;
    if (upper.includes(` ${q}`)) return 4;
    return q.length > 2 && upper.includes(q) ? 5 : 9;
  };
  return list.map((l) => ({ l, r: rank(l) })).filter((x) => x.r < 9)
    // A short name is more often the company itself than one of the many funds around it.
    .sort((a, b) => a.r - b.r || Number(a.l[2] !== "Common Stock") - Number(b.l[2] !== "Common Stock") || a.l[1].length - b.l[1].length || a.l[0].localeCompare(b.l[0]))
    .slice(0, 8).map(({ l: [symbol, name, type] }) => ({ symbol, name, type }));
}
