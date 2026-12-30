import { FETCH_PLANS, type Candle, type CandleSet, type OlderCandles, type PlanKey, isIntraday } from "../../shared/market.ts";
import type { Breadth, DailyRow } from "../../shared/macro.ts";
import { cached } from "../cache.ts";
import { env } from "../env.ts";
import { ApiError } from "../http.ts";
import { directory } from "./directory.ts";
import { finite, getJson, requireKey } from "./upstream.ts";

const NAME = "Alpaca";
/** The free plan gives data of all exchanges once it is 15 minutes old. One minute extra for clock differences. */
export const SIP_DELAY = 16 * 60_000;
const MAX_PAGES = 4;

export type RawBar = { t?: string; vw?: unknown; o?: unknown; h?: unknown; l?: unknown; c?: unknown; v?: unknown };

function toCandle(raw: RawBar): Candle | null {
  const time = Date.parse(raw.t ?? "");
  const [open, high, low, close] = [finite(raw.o), finite(raw.h), finite(raw.l), finite(raw.c)];
  if (!Number.isFinite(time) || !open || !high || !low || !close) return null;
  return { time, open, high, low, close, volume: finite(raw.v) ?? 0 };
}

export const alpacaHeaders = (): Record<string, string> => ({
  "APCA-API-KEY-ID": requireKey(env("ALPACA_API_KEY_ID"), NAME, "ALPACA_API_KEY_ID"),
  "APCA-API-SECRET-KEY": requireKey(env("ALPACA_API_SECRET_KEY"), NAME, "ALPACA_API_SECRET_KEY"),
});

/** Bars or trades of one or more symbols; the source spreads the rows over pages. */
export async function alpacaPages<T>(kind: "bars" | "trades", params: Record<string, string>, maxPages = MAX_PAGES): Promise<Map<string, T[]>> {
  const headers = alpacaHeaders();
  const out = new Map<string, T[]>();
  let token: string | null | undefined;
  for (let page = 0; page < maxPages; page++) {
    const url = new URL(`https://data.alpaca.markets/v2/stocks/${kind}`);
    for (const [name, value] of Object.entries({ limit: "10000", sort: "asc", ...params, ...(token ? { page_token: token } : {}) })) url.searchParams.set(name, value);
    const raw = await getJson<{ next_page_token?: string | null } & Partial<Record<"bars" | "trades", Record<string, T[] | undefined> | null>>>(NAME, url, headers);
    for (const [symbol, list] of Object.entries(raw[kind] ?? {})) if (list) out.set(symbol, [...(out.get(symbol) ?? []), ...list]);
    token = raw.next_page_token;
    if (!token) return out;
  }
  return out;
}
export const manyBars = (symbols: readonly string[], timeframe: string, feed: "sip" | "iex", start: number, end: number, maxPages = MAX_PAGES): Promise<Map<string, RawBar[]>> =>
  alpacaPages<RawBar>("bars", { symbols: symbols.join(","), timeframe, feed, adjustment: "split", start: new Date(start).toISOString(), end: new Date(end).toISOString() }, maxPages);
async function bars(symbol: string, timeframe: string, feed: "sip" | "iex", start: number, end: number): Promise<Candle[]> {
  return ((await manyBars([symbol], timeframe, feed, start, end)).get(symbol) ?? []).flatMap((b) => toCandle(b) ?? []);
}

const DAY = 86_400_000;

/** History of all exchanges, completed with IEX for the minutes that are too recent for the free plan. */
export async function candles(symbol: string, key: PlanKey, now = Date.now()): Promise<CandleSet> {
  const plan = FETCH_PLANS[key];
  const intraday = isIntraday(key);
  return cached(`bars/${symbol}/${plan.bar}/${plan.days}`, intraday ? 45_000 : 600_000, async () => {
    const start = Math.floor((now - plan.days * DAY) / DAY) * DAY;
    const all = await bars(symbol, plan.bar, "sip", start, now - SIP_DELAY);
    let iexFrom: number | null = null;
    if (intraday) {
      const minutes = Number.parseInt(plan.bar);
      // The bar that contains the cut-off is incomplete, so it is replaced as a whole.
      const cut = Math.floor((now - SIP_DELAY) / (minutes * 60_000)) * minutes * 60_000;
      const recent = await bars(symbol, plan.bar, "iex", cut, now).catch(() => []);
      if (recent.length > 0) {
        while (all.length > 0 && all.at(-1)!.time >= recent[0]!.time) all.pop();
        all.push(...recent);
        iexFrom = recent[0]!.time;
      }
    }
    return { symbol, candles: all, source: NAME, iexFrom, fetchedAt: now };
  }, now);
}

/** The free plan of the source goes back to the start of 2016. */
const FIRST = Date.parse("2016-01-01T00:00:00Z");
/** What came before the first candle on the screen, so the past fills in while someone scrolls to the left. */
export async function olderCandles(symbol: string, key: PlanKey, before: number): Promise<OlderCandles> {
  const plan = FETCH_PLANS[key];
  if (before <= FIRST) return { candles: [], start: FIRST, done: true };
  return cached(`older/${symbol}/${plan.bar}/${plan.days}/${before}`, 3_600_000, async () => {
    // At least two weeks, so a long weekend never gives an empty answer.
    const start = Math.max(FIRST, Math.floor((before - Math.max(14, plan.days * 1.5) * DAY) / DAY) * DAY);
    // The free plan refuses the last 15 minutes, which are never older than the screen anyway.
    const list = await bars(symbol, plan.bar, "sip", start, Math.min(before - 1, Date.now() - SIP_DELAY));
    // Two weeks or more without a trade: the share was not on the exchange yet.
    return { candles: list, start, done: start === FIRST || list.length === 0 };
  });
}

export const newYorkDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
export const toRows = (bars: readonly RawBar[]): DailyRow[] => bars.flatMap((r): DailyRow[] => {
  const c = toCandle(r);
  return c ? [[newYorkDay.format(c.time), c.open, c.high, c.low, c.close, c.volume, finite(r.vw)]] : [];
});
/** A good year of days for several shares, all exchanges, at least 15 minutes old. With the VWAP of each day. */
export async function daily(symbols: readonly string[], now = Date.now()): Promise<Record<string, DailyRow[]>> {
  const list = [...symbols].sort();
  return cached(`daily/${list.join()}`, 5 * 60_000, async () => {
    const found = await manyBars(list, "1Day", "sip", now - 400 * DAY, now - SIP_DELAY);
    return Object.fromEntries([...found].map(([symbol, rows]) => [symbol, toRows(rows)]));
  }, now);
}

/** Rising and falling shares on NYSE, Nasdaq and NYSE American, without funds. */
export const breadth = (now = Date.now()): Promise<Breadth> => cached("breadth", 10 * 60_000, async () => {
  const symbols = (await directory()).filter(([, , type]) => ["Common Stock", "ADR", "REIT"].includes(type)).map(([symbol]) => symbol);
  const parts: string[][] = [];
  for (let i = 0; i < symbols.length; i += 800) parts.push(symbols.slice(i, i + 800));
  const pages = await Promise.all(parts.map((p) => manyBars(p, "1Day", "sip", now - 7 * DAY, now - SIP_DELAY)));
  const last = new Map<string, [RawBar, RawBar]>();
  for (const page of pages) for (const [symbol, rows] of page) if (rows.length > 1) last.set(symbol, [rows.at(-2)!, rows.at(-1)!]);
  const day = [...last.values()].map(([, b]) => b.t ?? "").sort().at(-1) ?? "";
  const out: Breadth = { up: 0, down: 0, flat: 0, day: day ? newYorkDay.format(Date.parse(day)) : "", upVolume: 0, downVolume: 0, fetchedAt: now };
  for (const [before, latest] of last.values()) {
    if (latest.t !== day) continue; // no trade today
    const change = Number(latest.c) - Number(before.c);
    const volume = finite(latest.v) ?? 0;
    if (change > 0) { out.up++; out.upVolume += volume; } else if (change < 0) { out.down++; out.downVolume += volume; } else out.flat++;
  }
  if (out.up + out.down === 0) throw new ApiError(502, "NO_DATA", "Alpaca gaf geen dagkoersen van de markt.");
  return out;
}, now);
