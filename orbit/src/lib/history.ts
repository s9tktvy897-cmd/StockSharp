import type { Candle, OlderCandles } from "../../shared/market";

/** More than this makes every new price slow to draw, and nobody can read it on one screen. */
export const MAX_CANDLES = 60_000;
/** Everything that was loaded so far, also from before the latest answer of the server began. */
export type Past = { candles: Candle[]; start: number; done: boolean };

/** Puts an older piece in front. `now` is the latest answer, which moves up a day at midnight and would leave a gap. */
export function extend(past: Past | null, now: readonly Candle[], piece: OlderCandles): Past {
  const known = join(past, now);
  const first = known[0]?.time ?? Infinity;
  const candles = [...piece.candles.filter((c) => c.time < first), ...known];
  return { candles, start: piece.start, done: piece.done || candles.length >= MAX_CANDLES };
}
/** The past followed by the latest answer, which wins where they overlap. */
export function join(past: Past | null, now: readonly Candle[]): Candle[] {
  const first = now[0]?.time;
  return past === null ? [...now] : first === undefined ? past.candles : [...past.candles.filter((c) => c.time < first), ...now];
}
