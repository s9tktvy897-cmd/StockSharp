import { cached } from "../cache.ts";
import { env } from "../env.ts";
import { finite, getJson, requireKey } from "./upstream.ts";
import type { QuoteDto } from "../../shared/market.ts";

const NAME = "Finnhub";
export const finnhubKey = (): string => requireKey(env("FINNHUB_API_KEY"), NAME, "FINNHUB_API_KEY");

/** The key goes in a header, so it cannot end up in a log of addresses. */
export function finnhub<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(`https://finnhub.io/api/v1${path}`);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  return getJson<T>(NAME, url, { "X-Finnhub-Token": finnhubKey() });
}

type RawQuote = { c?: unknown; h?: unknown; l?: unknown; o?: unknown; pc?: unknown; t?: unknown };

/** Null when Finnhub does not know the symbol: it then answers with zeros. */
export async function quote(symbol: string): Promise<QuoteDto | null> {
  const raw = await cached(`quote/${symbol}`, 8_000, () => finnhub<RawQuote>("/quote", { symbol }));
  const last = finite(raw.c);
  const time = finite(raw.t);
  if (!last || !time) return null;
  return {
    symbol, last, time: time * 1000,
    previousClose: finite(raw.pc) || null, high: finite(raw.h) || null, low: finite(raw.l) || null, open: finite(raw.o) || null,
    source: NAME,
  };
}
