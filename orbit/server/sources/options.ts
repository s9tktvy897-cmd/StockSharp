import { type Contract, type RawSnapshot, expiriesOf, readContract, realized, skewOf, thirtyDays } from "../../shared/options.ts";
import type { OptionsView } from "../../shared/research.ts";
import { cached } from "../cache.ts";
import { history, today } from "../history.ts";
import { ApiError } from "../http.ts";
import { alpacaHeaders, daily } from "./alpaca.ts";
import { getJson } from "./upstream.ts";

const NAME = "Alpaca (opties)";
const DAY = 86_400_000;
type Page = { snapshots?: Record<string, RawSnapshot> | null; next_page_token?: string | null };

/** `width`: how far the strikes go below and above the price. `days`: the expiries. */
async function chain(symbol: string, price: number, now: number, width: [number, number], days: [number, number]): Promise<Contract[]> {
  const root = symbol.replace(".", "");
  const out: Contract[] = [];
  let token: string | null | undefined;
  // `indicative` is the free feed: late trades and slightly changed quotes, good enough for an expected move.
  for (let page = 0; page < 10; page++) {
    const url = new URL(`https://data.alpaca.markets/v1beta1/options/snapshots/${symbol}`);
    const params: Record<string, string> = {
      feed: "indicative", limit: "1000", strike_price_gte: (price * width[0]).toFixed(2), strike_price_lte: (price * width[1]).toFixed(2),
      expiration_date_gte: today(now + days[0] * DAY), expiration_date_lte: today(now + days[1] * DAY), ...(token ? { page_token: token } : {}),
    };
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    const raw = await getJson<Page>(NAME, url, alpacaHeaders());
    for (const [code, snapshot] of Object.entries(raw.snapshots ?? {})) out.push(...[readContract(code, snapshot, root)].filter((c) => c !== null));
    token = raw.next_page_token;
    if (!token) break;
  }
  return out;
}

export const options = (symbol: string, now = Date.now()): Promise<OptionsView> => cached(`options/${symbol}`, 10 * 60_000, async () => {
  const days = (await daily([symbol], now))[symbol] ?? [];
  const last = days.at(-1);
  if (!last) throw new ApiError(404, "NO_DATA", `Alpaca heeft geen koers van ${symbol}.`);
  // Two questions: a fund such as SPY has too many contracts to ask for them all.
  const [near, month] = await Promise.all([chain(symbol, last[4], now, [0.92, 1.08], [0, 200]), chain(symbol, last[4], now, [0.65, 1.4], [14, 50])]);
  const expiries = expiriesOf(near, last[4], now);
  if (expiries.length === 0) throw new ApiError(404, "NO_OPTIONS", near.length + month.length === 0 ? `Er zijn geen opties op ${symbol}, of Alpaca geeft ze niet.` : `De opties op ${symbol} worden te weinig verhandeld om er iets uit af te lezen.`);
  const iv30 = thirtyDays(expiries);
  const past = await history<{ day: string; iv: number }>(`iv/${symbol}`).catch(() => null);
  const day = today(now);
  let list = past?.list ?? [];
  if (past && iv30 !== null && last[0] === day && list.at(-1)?.day !== day) {
    list = [...list, { day, iv: Math.round(iv30 * 100) / 100 }].slice(-400);
    await past.save(list).catch(() => {});
  }
  return { symbol, price: last[4], priceDay: last[0], expiries, skew: skewOf(month, now), iv30, realized: realized(days.map((d) => d[4])), history: list, fetchedAt: now };
}, now);
