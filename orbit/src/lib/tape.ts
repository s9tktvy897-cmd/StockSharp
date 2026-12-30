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
