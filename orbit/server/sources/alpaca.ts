import { FETCH_PLANS, type Candle, type CandleSet, type PlanKey, isIntraday } from "../../shared/market.ts";
import { cached } from "../cache.ts";
import { env } from "../env.ts";
import { finite, getJson, requireKey } from "./upstream.ts";

const NAME = "Alpaca";
/** The free plan gives data of all exchanges once it is 15 minutes old. One minute extra for clock differences. */
const SIP_DELAY = 16 * 60_000;
const MAX_PAGES = 4;

type RawBar = { t?: string; o?: unknown; h?: unknown; l?: unknown; c?: unknown; v?: unknown };
type RawBars = { bars?: Record<string, RawBar[] | undefined> | null; next_page_token?: string | null };

function toCandle(raw: RawBar): Candle | null {
  const time = Date.parse(raw.t ?? "");
  const [open, high, low, close] = [finite(raw.o), finite(raw.h), finite(raw.l), finite(raw.c)];
  if (!Number.isFinite(time) || !open || !high || !low || !close) return null;
  return { time, open, high, low, close, volume: finite(raw.v) ?? 0 };
}

async function bars(symbol: string, timeframe: string, feed: "sip" | "iex", start: number, end: number): Promise<Candle[]> {
  const headers = {
    "APCA-API-KEY-ID": requireKey(env("ALPACA_API_KEY_ID"), NAME, "ALPACA_API_KEY_ID"),
    "APCA-API-SECRET-KEY": requireKey(env("ALPACA_API_SECRET_KEY"), NAME, "ALPACA_API_SECRET_KEY"),
  };
  const out: Candle[] = [];
  let token: string | null | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL("https://data.alpaca.markets/v2/stocks/bars");
    const params: Record<string, string> = {
      symbols: symbol, timeframe, feed, adjustment: "split", limit: "10000", sort: "asc",
      start: new Date(start).toISOString(), end: new Date(end).toISOString(), ...(token ? { page_token: token } : {}),
    };
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    const raw = await getJson<RawBars>(NAME, url, headers);
    for (const bar of raw.bars?.[symbol] ?? []) {
      const candle = toCandle(bar);
      if (candle) out.push(candle);
    }
    token = raw.next_page_token;
    if (!token) break;
  }
  return out;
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
