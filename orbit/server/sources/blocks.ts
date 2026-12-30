import type { Block, Blocks } from "../../shared/markets.ts";
import { cached } from "../cache.ts";
import { ApiError } from "../http.ts";
import { type RawBar, SIP_DELAY, alpacaPages, manyBars, newYorkDay } from "./alpaca.ts";
import { finite } from "./upstream.ts";

/** The usual line for a block on American exchanges. */
export const isBlock = (price: number, size: number): boolean => size >= 10_000 || price * size >= 200_000;
/** Reading a whole day of a large share is millions of trades. Blocks are in the busiest minutes. */
const MINUTES = 12;
type RawTrade = { t?: string; x?: string; p?: unknown; s?: unknown };

export function busiest(rows: readonly RawBar[], count = MINUTES): { day: string; minutes: number[]; covered: number } | null {
  const list = rows.flatMap((r) => { const time = Date.parse(r.t ?? ""); return Number.isFinite(time) ? [{ time, day: newYorkDay.format(time), volume: finite(r.v) ?? 0 }] : []; });
  const day = list.at(-1)?.day;
  if (!day) return null;
  const today = list.filter((r) => r.day === day);
  const top = [...today].sort((a, b) => b.volume - a.volume).slice(0, count);
  const sum = (l: typeof list) => l.reduce((a, r) => a + r.volume, 0);
  return { day, minutes: top.map((r) => r.time).sort((a, b) => a - b), covered: sum(today) > 0 ? (sum(top) / sum(today)) * 100 : 0 };
}

export const blocks = (symbol: string, now = Date.now()): Promise<Blocks> => cached(`blocks/${symbol}`, 5 * 60_000, async () => {
  const until = now - SIP_DELAY;
  const rows = (await manyBars([symbol], "1Min", "sip", until - 5 * 86_400_000, until)).get(symbol) ?? [];
  const busy = busiest(rows);
  if (!busy) throw new ApiError(404, "NO_DATA", `Er is de laatste dagen niet gehandeld in ${symbol}.`);
  const parts = await Promise.all(busy.minutes.map((from) => alpacaPages<RawTrade>("trades", { symbols: symbol, feed: "sip", start: new Date(from).toISOString(), end: new Date(Math.min(from + 59_999, until)).toISOString() }, 2)));
  const found: Block[] = parts.flatMap((p) => p.get(symbol) ?? []).flatMap((t) => {
    const [time, price, size] = [Date.parse(t.t ?? ""), finite(t.p), finite(t.s)];
    // D: reported by FINRA, for trades that were not made on an exchange.
    return Number.isFinite(time) && price && size && isBlock(price, size) ? [{ time, price, size, off: t.x === "D" }] : [];
  });
  const value = (list: readonly Block[]) => list.reduce((a, b) => a + b.price * b.size, 0);
  const all = value(found);
  return {
    symbol, day: busy.day, until, count: found.length, offShare: all > 0 ? (value(found.filter((b) => b.off)) / all) * 100 : null,
    blocks: [...found].sort((a, b) => b.price * b.size - a.price * a.size).slice(0, 20), minutes: busy.minutes.length, covered: busy.covered, fetchedAt: now,
  };
}, now);
