import { XMLParser } from "fast-xml-parser";
import type { NewsAnswer, NewsItem } from "../../shared/company.ts";
import { cached } from "../cache.ts";
import { ApiError } from "../http.ts";
import { httpsUrl, plainText } from "../text.ts";
import { finnhub } from "./finnhub.ts";
import { getText } from "./upstream.ts";

type RawNews = { id?: number; datetime?: number; headline?: string; summary?: string; source?: string; url?: string; related?: string };
const FEEDS = [{ name: "NOS Economie", url: "https://feeds.nos.nl/nosnieuwseconomie" }];

function fromFinnhub(raw: RawNews[], symbol?: string): NewsItem[] {
  return raw.flatMap((r) => {
    const [url, source] = [httpsUrl(r.url), plainText(r.source, 40)];
    // Google News adds " - Reuters" to the title, and repeats the title as the summary.
    const title = plainText(r.headline, 220).replace(new RegExp(`\\s+[-–]\\s+${source.replace(/\W/g, "\\$&")}$`, "i"), "");
    if (!url || !title || !r.datetime) return [];
    const summary = plainText(r.summary);
    return [{
      id: `fh-${r.id ?? url}`, time: r.datetime * 1000, title, source, url, lang: "en" as const, symbols: symbol ? [symbol] : [],
      summary: summary.toLowerCase().startsWith(title.toLowerCase().slice(0, 60)) ? "" : summary,
    }];
  });
}

export function parseRss(xml: string, source: string): NewsItem[] {
  const parsed = new XMLParser({ ignoreAttributes: true, processEntities: false }).parse(xml) as { rss?: { channel?: { item?: unknown } } };
  return [parsed.rss?.channel?.item ?? []].flat().flatMap((item) => {
    const r = item as Record<string, unknown>;
    const [url, title, time] = [httpsUrl(r.link), plainText(r.title, 220), Date.parse(String(r.pubDate))];
    if (!url || !title || !Number.isFinite(time)) return [];
    return [{ id: url, time, title, summary: plainText(r.description), source, url, lang: "nl" as const, symbols: [] }];
  });
}

const failure = (e: unknown) => (e instanceof ApiError ? e.message : "Een nieuwsbron antwoordt niet.");

/** One broken source never hides the others. */
export async function generalNews(): Promise<NewsAnswer> {
  const jobs = [
    cached("news/general", 120_000, async () => fromFinnhub(await finnhub<RawNews[]>("/news", { category: "general" }))),
    ...FEEDS.map((f) => cached(`rss/${f.url}`, 300_000, async () => parseRss(await getText(f.name, f.url), f.name))),
  ];
  const results = await Promise.allSettled(jobs);
  const items = results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])).sort((a, b) => b.time - a.time);
  return { items, problems: results.flatMap((r) => (r.status === "rejected" ? [failure(r.reason)] : [])) };
}

export async function companyNews(symbol: string, now = Date.now()): Promise<NewsAnswer> {
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const items = await cached(`news/${symbol}`, 300_000, async () =>
    fromFinnhub(await finnhub<RawNews[]>("/company-news", { symbol, from: day(now - 7 * 86_400_000), to: day(now) }), symbol));
  return { items: [...items].sort((a, b) => b.time - a.time).slice(0, 120), problems: [] };
}

/** Five weeks: long enough for the announcement of the next results. */
export const recentCompanyNews = (symbol: string, now: number): Promise<NewsItem[]> => {
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return cached(`news-long/${symbol}`, 3_600_000, async () => fromFinnhub(await finnhub<RawNews[]>("/company-news", { symbol, from: day(now - 35 * 86_400_000), to: day(now) }), symbol));
};
