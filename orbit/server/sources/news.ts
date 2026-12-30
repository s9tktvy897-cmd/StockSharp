import { createHash } from "node:crypto";
import { XMLParser } from "fast-xml-parser";
import type { Live, NewsAnswer, NewsItem } from "../../shared/company.ts";
import { cached } from "../cache.ts";
import { ApiError } from "../http.ts";
import { httpsUrl, plainText } from "../text.ts";
import { latestNews, newsAbout } from "./alpacaNews.ts";
import { finnhub } from "./finnhub.ts";
import { notices } from "./notices.ts";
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

const newestFirst = (items: readonly NewsItem[]) => [...items].sort((a, b) => b.time - a.time);
/** One broken source never hides the others. */
async function gather(jobs: readonly Promise<NewsItem[]>[]): Promise<NewsAnswer> {
  const results = await Promise.allSettled(jobs);
  return {
    items: newestFirst(results.flatMap((r) => (r.status === "fulfilled" ? r.value : []))).map(mark),
    problems: results.flatMap((r) => (r.status === "rejected" ? [failure(r.reason)] : [])),
  };
}

const RESULTS = /\b(earnings|results|revenue|guidance|outlook|eps|q[1-4]|quarterly?)\b/i;
/** A list of many shares is not about the results of one of them. */
const mark = (item: NewsItem): NewsItem => (!item.results && item.symbols.length > 0 && item.symbols.length <= 2 && RESULTS.test(item.title) ? { ...item, results: true } : item);

const general = () => [
  latestNews(),
  cached("news/general", 45_000, async () => fromFinnhub(await finnhub<RawNews[]>("/news", { category: "general" }))),
  ...FEEDS.map((f) => cached(`rss/${f.url}`, 60_000, async () => parseRss(await getText(f.name, f.url), f.name))),
];
export const generalNews = (): Promise<NewsAnswer> => gather(general());

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const fromSource = async (symbol: string, days: number, now: number) => fromFinnhub(await finnhub<RawNews[]>("/company-news", { symbol, from: day(now - days * 86_400_000), to: day(now) }), symbol);
export async function companyNews(symbol: string, now = Date.now()): Promise<NewsAnswer> {
  const { items, problems } = await gather([newsAbout(symbol, 7), cached(`news/${symbol}`, 60_000, () => fromSource(symbol, 7, now))]);
  if (items.length === 0 && problems[0]) throw new ApiError(502, "SOURCE_DOWN", problems[0]);
  return { items: items.slice(0, 160), problems };
}

/** Five weeks: long enough for the announcement of the next results. */
export const recentCompanyNews = async (symbol: string, now: number): Promise<NewsItem[]> => (await gather([
  newsAbout(symbol, 35).catch(() => []), cached(`news-long/${symbol}`, 1_800_000, () => fromSource(symbol, 35, now)),
])).items;

/** Everything of the last hours in one small answer, asked every few seconds while the app is on the screen. */
export async function live(symbols: readonly string[], tag: string, now = Date.now()): Promise<Live> {
  const { items, problems } = await gather([...general(), ...(symbols.length > 0 ? [notices(symbols)] : [])]);
  const recent = items.filter((i) => now - i.time < 6 * 3_600_000).slice(0, 80);
  const mine = createHash("sha256").update(recent.map((i) => i.id).join()).digest("base64url").slice(0, 16);
  return { items: mine === tag ? [] : recent, tag: mine, problems, checkedAt: now };
}
