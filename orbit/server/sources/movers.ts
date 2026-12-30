import type { DailyRow } from "../../shared/macro.ts";
import { type Mover, type Movers, look, rateOf, tradable, unrest } from "../../shared/movers.ts";
import { NEW_YORK, marketStatus, wallClock } from "../../src/lib/marketHours.ts";
import { blobCached } from "../blobcache.ts";
import { ApiError } from "../http.ts";
import { SIP_DELAY, daily, manyBars, toRows } from "./alpaca.ts";
import { newsOfMany } from "./alpacaNews.ts";
import { directory } from "./directory.ts";

const DAY = 86_400_000;
const LIST = 40;

/** The part of the regular session that the delayed figures of `day` cover. */
export function covered(day: string, now: number): number {
  const seen = wallClock(now - SIP_DELAY, NEW_YORK.zone);
  if (day < seen.day || (seen.minutes >= 570 && marketStatus(NEW_YORK, now - SIP_DELAY).phase !== "open")) return 1;
  return Math.min(1, Math.max(0, (seen.minutes - 570) / 390));
}

/** Goes through every common share on NYSE, Nasdaq and NYSE American, and keeps the ones where most is going on. */
export const movers = (): Promise<Movers> => blobCached("movers-v1", 10 * 60_000, async () => {
  const now = Date.now();
  const names = new Map((await directory()).filter(([, , type]) => type === "Common Stock" || type === "ADR").map(([symbol, name]) => [symbol, name]));
  const symbols = [...names.keys()];
  const parts: string[][] = [];
  for (let i = 0; i < symbols.length; i += 400) parts.push(symbols.slice(i, i + 400));
  const pages = await Promise.all(parts.map((p) => manyBars(p, "1Day", "sip", now - 34 * DAY, now - SIP_DELAY)));
  const all = new Map(pages.flatMap((page) => [...page].map(([s, bars]): [string, DailyRow[]] => [s, toRows(bars)])));
  const day = [...all.values()].map((rows) => rows.at(-1)?.[0] ?? "").sort().at(-1) ?? "";
  if (!day) throw new ApiError(502, "NO_DATA", "Alpaca gaf geen dagkoersen van de markt.");
  const part = covered(day, now);
  const found = [...all].flatMap(([symbol, rows]) => {
    // Without a trade today the last row says nothing about now.
    const l = rows.at(-1)?.[0] === day ? look(rows, part) : null;
    return l && tradable(l) ? [{ symbol, ...l }] : [];
  }).sort((a, b) => unrest(b) - unrest(a)).slice(0, LIST);
  const chosen = found.map((f) => f.symbol);
  const [series, news] = await Promise.all([daily(chosen, now), newsOfMany(chosen, 3).catch(() => null)]);
  const list: Mover[] = found.map((f) => {
    // A report about this share alone says more than a list in which it is one of twenty.
    const about = (news ?? []).filter((n) => n.symbols.includes(f.symbol) && n.symbols.length <= 4)[0];
    return { ...f, name: names.get(f.symbol) ?? "", rate: rateOf(series[f.symbol] ?? []), news: about ? { title: about.title, url: about.url, source: about.source, time: about.time } : null };
  }).filter((m) => m.rate.days >= 60).sort((a, b) => b.rate.up - a.rate.up);
  return { movers: list, scanned: all.size, day, problems: news ? [] : ["Het nieuws bij deze aandelen is nu niet te laden."], fetchedAt: now };
});
