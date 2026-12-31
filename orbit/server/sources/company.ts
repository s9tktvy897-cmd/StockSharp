import { type Analysts, type Company, type EarningsDate, FIGURES, type FigureKey } from "../../shared/company.ts";
import { SYMBOL } from "../../shared/market.ts";
import { blobCached } from "../blobcache.ts";
import { cached } from "../cache.ts";
import { httpsUrl } from "../text.ts";
import { checked, correct, remember } from "./announced.ts";
import { finnhub } from "./finnhub.ts";
import { recentCompanyNews } from "./news.ts";
import { announcedDate, settle, usualHour } from "./reportDate.ts";
import { filings } from "./sec.ts";
import { finite } from "./upstream.ts";

const HOURS = 3_600_000;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
type RawProfile = Partial<Record<"name" | "exchange" | "finnhubIndustry" | "country" | "ipo" | "weburl" | "currency", string>> & { marketCapitalization?: number; shareOutstanding?: number };
type RawMetric = { metric?: Record<string, unknown> };

export const company = (symbol: string): Promise<Company> => blobCached(`company-v1/${symbol}`, 6 * HOURS, async () => {
  const [p, m] = await Promise.all([
    finnhub<RawProfile>("/stock/profile2", { symbol }), finnhub<RawMetric>("/stock/metric", { symbol, metric: "all" }),
  ]);
  const metric = m.metric ?? {};
  const figures: Company["figures"] = {};
  for (const [key, name] of Object.entries(FIGURES) as [FigureKey, string][]) {
    const value = finite(metric[name]);
    if (value !== null) figures[key] = value;
  }
  // The market value comes in millions of the company's own currency; only dollars are shown.
  const cap = p.currency === "USD" ? finite(p.marketCapitalization) : null;
  return {
    profile: p.name ? {
      name: p.name, exchange: p.exchange ?? "", industry: p.finnhubIndustry ?? "", country: p.country ?? "", ipo: p.ipo ?? "", website: httpsUrl(p.weburl),
      marketCap: cap && cap * 1e6, shares: p.shareOutstanding ? p.shareOutstanding * 1e6 : null,
    } : null,
    figures,
    high52Date: typeof metric["52WeekHighDate"] === "string" ? metric["52WeekHighDate"] : null,
    low52Date: typeof metric["52WeekLowDate"] === "string" ? metric["52WeekLowDate"] : null,
    source: "Finnhub", fetchedAt: Date.now(),
  };
});

/** Companies in the same industry, without the company itself. */
export const peers = (symbol: string): Promise<string[]> => blobCached(`peers-v1/${symbol}`, 7 * 24 * HOURS, async () =>
  [...new Set(await finnhub<string[]>("/stock/peers", { symbol }))].filter((s) => s !== symbol && SYMBOL.test(s)).slice(0, 5));

type RawCalendar = { earningsCalendar?: Record<string, unknown>[] };
const MOMENT: Record<string, EarningsDate["hour"]> = { bmo: "voor", amc: "na", dmh: "tijdens" };
function toDates(raw: RawCalendar): EarningsDate[] {
  return (raw.earningsCalendar ?? []).flatMap((r) =>
    typeof r.symbol === "string" && SYMBOL.test(r.symbol) && typeof r.date === "string"
      ? [{ symbol: r.symbol, date: r.date, hour: MOMENT[String(r.hour)] ?? null, epsEstimate: finite(r.epsEstimate), revenueEstimate: finite(r.revenueEstimate), quarter: finite(r.quarter) ?? 0, year: finite(r.year) ?? 0 }]
      : []).sort((a, b) => a.date.localeCompare(b.date));
}

/** From a week ago up to four weeks ahead, for all companies. The source cuts off long periods, so it is asked week by week. */
const calendar = (): Promise<{ dates: EarningsDate[]; fetchedAt: number }> => blobCached(`earnings-v2/${day(Date.now())}`, HOURS / 2, async () => {
  const now = Date.now();
  const weeks = await Promise.all([-1, 0, 1, 2, 3].map((w) =>
    finnhub<RawCalendar>("/calendar/earnings", { from: day(now + w * 7 * 24 * HOURS), to: day(now + (w * 7 + 6) * 24 * HOURS) })));
  return { dates: weeks.flatMap(toDates).sort((a, b) => a.date.localeCompare(b.date) || (b.revenueEstimate ?? 0) - (a.revenueEstimate ?? 0)), fetchedAt: now };
});

/** The calendar, with the days that companies announced themselves where ORBIT found them. */
export async function earningsCalendar(): Promise<{ dates: EarningsDate[]; fetchedAt: number }> {
  const [all, known] = await Promise.all([calendar(), checked().catch(() => [])]);
  return { ...all, dates: correct(all.dates, known, Date.now()) };
}
/** The largest companies whose day was not looked up in the last two days. By Netlify itself, a few at a time. */
export async function confirmDates(count: number): Promise<string[]> {
  const now = Date.now();
  const [all, known] = await Promise.all([calendar(), checked().catch(() => [])]);
  const recent = new Set(known.filter((c) => now - c.at < 48 * HOURS).map((c) => c.symbol));
  const due = [...new Set(all.dates.filter((d) => d.date >= day(now) && (d.revenueEstimate ?? 0) > 1e9 && !recent.has(d.symbol)).map((d) => d.symbol))].slice(0, count);
  // One after the other: they share one limit per minute with the open app.
  for (const symbol of due) await nextEarnings(symbol).catch(() => null);
  return due;
}

export const nextEarnings = (symbol: string): Promise<EarningsDate | null> => cached(`next-earnings/${symbol}`, HOURS / 2, async () => {
  const now = Date.now();
  const today = day(now);
  const [raw, news, about, accepted] = await Promise.all([
    finnhub<RawCalendar>("/calendar/earnings", { symbol, from: day(now - 14 * 24 * HOURS), to: day(now + 100 * 24 * HOURS) }),
    recentCompanyNews(symbol, now).catch(() => []), company(symbol).catch(() => null),
    filings(symbol).then(({ list }) => list.filter((f) => f.items.includes("2.02")).map((f) => f.accepted), () => []),
  ]);
  const done = new Set((raw.earningsCalendar ?? []).filter((r) => finite(r.epsActual) !== null).map((r) => String(r.date)));
  const next = settle(toDates(raw).map((d) => ({ ...d, reported: done.has(d.date) })), announcedDate(news, about?.profile?.name ?? symbol, symbol, today), symbol, today, usualHour(accepted));
  await remember(symbol, next).catch(() => {});
  return next;
});

type RawRating = Record<"period", string> & Record<"strongBuy" | "buy" | "hold" | "sell" | "strongSell", number>;
type RawEarning = { year?: number; quarter?: number; estimate?: number | null; actual?: number | null };

const opinions = (symbol: string): Promise<Omit<Analysts, "next">> => blobCached(`analysts-v2/${symbol}`, 6 * HOURS, async () => {
  const now = Date.now();
  const [ratings, earnings] = await Promise.all([
    finnhub<RawRating[]>("/stock/recommendation", { symbol }), finnhub<RawEarning[]>("/stock/earnings", { symbol }),
  ]);
  return {
    ratings: ratings.map(({ period, strongBuy, buy, hold, sell, strongSell }) => ({ period, strongBuy, buy, hold, sell, strongSell })).sort((a, b) => a.period.localeCompare(b.period)).slice(-12),
    earnings: earnings.map((e) => ({ year: e.year ?? 0, quarter: e.quarter ?? 0, estimate: finite(e.estimate), actual: finite(e.actual) })),
    source: "Finnhub", fetchedAt: now,
  };
});
/** The date is looked up more often than the rest, because companies move it. */
export async function analysts(symbol: string): Promise<Analysts> {
  const [rest, next] = await Promise.all([opinions(symbol), nextEarnings(symbol)]);
  return { ...rest, next };
}
