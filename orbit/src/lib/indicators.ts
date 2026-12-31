import type { Candle, Point } from "./candles";

/** Exponential average, starting from the simple average of the first `length` values. */
export function ema(values: readonly number[], length: number): (number | null)[] {
  const factor = 2 / (length + 1);
  let current: number | null = null;
  let sum = 0;
  return values.map((value, i) => {
    if (current === null) {
      sum += value;
      if (i === length - 1) current = sum / length;
    } else current += (value - current) * factor;
    return current;
  });
}

/** Relative strength index with Wilder's smoothing. */
export function rsi(values: readonly number[], length = 14): (number | null)[] {
  let gain = 0;
  let loss = 0;
  return values.map((value, i) => {
    if (i === 0) return null;
    const change = value - values[i - 1]!;
    const up = Math.max(change, 0);
    const down = Math.max(-change, 0);
    if (i <= length) {
      gain += up / length;
      loss += down / length;
      if (i < length) return null;
    } else {
      gain = (gain * (length - 1) + up) / length;
      loss = (loss * (length - 1) + down) / length;
    }
    if (gain === 0 && loss === 0) return 50;
    return 100 - 100 / (1 + gain / loss);
  });
}

export type Band = { upper: number; middle: number; lower: number };
/** Bollinger bands: the simple average, and two standard deviations above and below it. */
export function bollinger(values: readonly number[], length = 20, width = 2): (Band | null)[] {
  return values.map((_, i) => {
    if (i < length - 1) return null;
    const part = values.slice(i - length + 1, i + 1);
    const middle = part.reduce((a, b) => a + b, 0) / length;
    const far = width * Math.sqrt(part.reduce((sum, v) => sum + (v - middle) ** 2, 0) / length);
    return { upper: middle + far, middle, lower: middle - far };
  });
}

export type Macd = { macd: number | null; signal: number | null; histogram: number | null };

export function macd(values: readonly number[], fast = 12, slow = 26, smooth = 9): Macd[] {
  const quick = ema(values, fast);
  const calm = ema(values, slow);
  const line = values.map((_, i) => (quick[i] != null && calm[i] != null ? quick[i]! - calm[i]! : null));
  const start = line.findIndex((v) => v !== null);
  const signal = start < 0 ? [] : ema(line.slice(start) as number[], smooth);
  return line.map((m, i) => {
    const s = i >= start && start >= 0 ? (signal[i - start] ?? null) : null;
    return { macd: m, signal: s, histogram: m !== null && s !== null ? m - s : null };
  });
}

export const toPoints = (candles: readonly Candle[], values: readonly (number | null)[]): Point[] =>
  candles.flatMap((c, i) => (values[i] == null ? [] : [{ time: c.time, value: values[i]! }]));
