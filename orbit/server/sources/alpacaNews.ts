import type { NewsItem } from "../../shared/company.ts";
import { SYMBOL } from "../../shared/market.ts";
import { cached } from "../cache.ts";
import { httpsUrl, plainText } from "../text.ts";
import { alpacaHeaders } from "./alpaca.ts";
import { getJson } from "./upstream.ts";

/** A name of its own, so a limit on the news never stops the prices. */
const NAME = "Alpaca (nieuws)";
export type RawAlpacaNews = { id?: number; headline?: string; summary?: string; source?: string; url?: string | null; symbols?: string[]; created_at?: string };

export function fromAlpaca(raw: readonly RawAlpacaNews[]): NewsItem[] {
  return raw.flatMap((r) => {
    const [url, title, time] = [httpsUrl(r.url), plainText(r.headline, 220), Date.parse(r.created_at ?? "")];
    if (!url || !title || !Number.isFinite(time)) return [];
    const [source, summary] = [plainText(r.source, 40), plainText(r.summary)];
    return [{ id: `al-${r.id ?? url}`, time, title, summary: summary === title ? "" : summary, source: source.charAt(0).toUpperCase() + source.slice(1), url, lang: "en" as const, symbols: (r.symbols ?? []).filter((s) => SYMBOL.test(s)) }];
  });
}
/** The newest first. The source gives at most fifty at a time. */
async function ask(start: number, symbols?: readonly string[]): Promise<NewsItem[]> {
  const url = new URL("https://data.alpaca.markets/v1beta1/news");
  for (const [name, value] of Object.entries({ start: new Date(start).toISOString(), sort: "desc", limit: "50", ...(symbols ? { symbols: symbols.join(",") } : {}) })) url.searchParams.set(name, value);
  return fromAlpaca((await getJson<{ news?: RawAlpacaNews[] }>(NAME, url, alpacaHeaders())).news ?? []);
}
const DAY = 86_400_000;
export const latestNews = (): Promise<NewsItem[]> => cached("news-latest", 10_000, () => ask(Date.now() - 4 * DAY));
export const newsAbout = (symbol: string, days: number): Promise<NewsItem[]> => cached(`news-about/${symbol}/${days}`, days > 7 ? 1_800_000 : 60_000, () => ask(Date.now() - days * DAY, [symbol]));
export const newsOfMany = (symbols: readonly string[], days: number): Promise<NewsItem[]> => cached(`news-many/${[...symbols].sort().join()}/${days}`, 300_000, () => ask(Date.now() - days * DAY, symbols));
