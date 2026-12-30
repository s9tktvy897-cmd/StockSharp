import type { Candle } from "./candles";
import { wallClock } from "./marketHours";

export type VwapPoint = { time: number; vwap: number; sd: number };
export type VwapPeriod = "day" | "week" | "month";

const ZONE = "America/New_York";
export const typicalPrice = (c: Candle): number => (c.high + c.low + c.close) / 3;

function run(candles: readonly Candle[], restart: (c: Candle, previous: Candle | undefined) => boolean): VwapPoint[] {
  let volume = 0;
  let mean = 0;
  let spread = 0; // sum of volume x (price - mean)^2, kept up to date the numerically stable way
  let previous: Candle | undefined;
  const out: VwapPoint[] = [];
  for (const candle of candles) {
    if (restart(candle, previous)) volume = mean = spread = 0;
    previous = candle;
    if (candle.volume > 0) {
      const p = typicalPrice(candle);
      volume += candle.volume;
      const step = p - mean;
      mean += (step * candle.volume) / volume;
      spread += candle.volume * step * (p - mean);
    }
    if (volume > 0) out.push({ time: candle.time, vwap: mean, sd: Math.sqrt(Math.max(0, spread) / volume) });
  }
  return out;
}

function periodKey(ms: number, period: VwapPeriod): string {
  const { day } = wallClock(ms, ZONE);
  if (period === "day") return day;
  if (period === "month") return day.slice(0, 7);
  const monday = new Date(day);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday.toISOString().slice(0, 10);
}

/** VWAP that starts again every New York day, week or month. */
export const periodVwap = (candles: readonly Candle[], period: VwapPeriod): VwapPoint[] =>
  run(candles, (c, previous) => !previous || periodKey(c.time, period) !== periodKey(previous.time, period));

/** VWAP from one chosen candle onwards. */
export const anchoredVwap = (candles: readonly Candle[], from: number): VwapPoint[] =>
  run(candles.filter((c) => c.time >= from), () => false);

export const distancePct = (price: number, vwap: number): number => (price / vwap - 1) * 100;

export type ProfileRow = { from: number; to: number; volume: number };

/** Spreads the volume of each candle evenly between its low and high. */
export function volumeProfile(candles: readonly Candle[], rows = 24): ProfileRow[] {
  if (candles.length === 0) return [];
  const low = Math.min(...candles.map((c) => c.low));
  const high = Math.max(...candles.map((c) => c.high));
  if (high === low) return [{ from: low, to: high, volume: candles.reduce((sum, c) => sum + c.volume, 0) }];
  const size = (high - low) / rows;
  const out = Array.from({ length: rows }, (_, i) => ({ from: low + i * size, to: low + (i + 1) * size, volume: 0 }));
  for (const c of candles) {
    const first = Math.min(rows - 1, Math.floor((c.low - low) / size));
    const last = Math.min(rows - 1, Math.floor((c.high - low) / size));
    if (c.high === c.low) {
      out[first]!.volume += c.volume;
      continue;
    }
    for (let i = first; i <= last; i++) {
      const row = out[i]!;
      const overlap = Math.max(0, Math.min(c.high, row.to) - Math.max(c.low, row.from));
      row.volume += (c.volume * overlap) / (c.high - c.low);
    }
  }
  return out;
}

/**
 * Volume so far today against the average of earlier days up to the same minute.
 * Days without any volume by that time are left out. Null when there is nothing to compare with.
 */
export function relativeVolume(candles: readonly Candle[]): { ratio: number; days: number } | null {
  const last = candles.at(-1);
  if (!last) return null;
  const now = wallClock(last.time, ZONE);
  const totals = new Map<string, number>();
  for (const c of candles) {
    const { day, minutes } = wallClock(c.time, ZONE);
    if (minutes <= now.minutes) totals.set(day, (totals.get(day) ?? 0) + c.volume);
  }
  const today = totals.get(now.day) ?? 0;
  totals.delete(now.day);
  const earlier = [...totals.values()].filter((v) => v > 0);
  if (earlier.length === 0) return null;
  return { ratio: today / (earlier.reduce((a, b) => a + b, 0) / earlier.length), days: earlier.length };
}
