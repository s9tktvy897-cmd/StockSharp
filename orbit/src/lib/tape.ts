import type { Candle, Trade } from "./candles";
import { anchoredVwap } from "./vwap";

export type TapeTrade = Trade & { id: number; dir: "up" | "down" | undefined };
/** The latest trades and the largest ones, newest and largest first. */
export type Tape = { latest: TapeTrade[]; largest: TapeTrade[]; count: number };
export const EMPTY: Tape = { latest: [], largest: [], count: 0 };
const [LATEST, LARGEST] = [40, 12];

/** Adds trades. The colour says whether the price rose or fell against the trade before it. */
export function addToTape(tape: Tape, trades: readonly Trade[]): Tape {
  let { count } = tape;
  let previous = tape.latest[0];
  const fresh = trades.map((t): TapeTrade => {
    const dir = !previous || t.price === previous.price ? previous?.dir : t.price > previous.price ? "up" : "down";
    return (previous = { ...t, id: ++count, dir });
  });
  const value = (t: Trade) => t.price * t.volume;
  return {
    count,
    latest: [...fresh.toReversed(), ...tape.latest].slice(0, LATEST),
    largest: [...tape.largest, ...fresh].sort((a, b) => value(b) - value(a)).slice(0, LARGEST),
  };
}

export type Period = { label: string; vwap: number | null; volume: number; value: number };
/** VWAP and volume of the last minutes and of the whole session, counted back from the last candle. */
export function periods(candles: readonly Candle[], spans: readonly [label: string, minutes: number][]): Period[] {
  const end = (candles.at(-1)?.time ?? 0) + 60_000;
  return spans.map(([label, minutes]) => {
    const from = end - minutes * 60_000;
    const part = candles.filter((c) => c.time >= from);
    const vwap = anchoredVwap(part, from).at(-1)?.vwap ?? null;
    const volume = part.reduce((sum, c) => sum + c.volume, 0);
    return { label, vwap, volume, value: volume * (vwap ?? 0) };
  });
}

export type Impact = { time: number; change: number; volume: number; /** Part of the volume so far, in percent. */ part: number };
/** The minutes that moved the price most, against the close of the minute before. The first minute has none before it. */
export function impact(session: readonly Candle[], count = 6): Impact[] {
  const total = session.reduce((sum, c) => sum + c.volume, 0);
  return session.slice(1)
    .map((c, i) => ({ time: c.time, change: (c.close / session[i]!.close - 1) * 100, volume: c.volume, part: total > 0 ? (c.volume / total) * 100 : 0 }))
    .filter((m) => m.change !== 0).sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, count);
}
