import { type Candle, type PlanKey, isIntraday } from "../../shared/market";
import { wallClock } from "./marketHours";

export type { Candle };
export type Point = { time: number; value: number };

const ZONE = "America/New_York";
const OPEN = 570;
const CLOSE = 960;
const MINUTES: Partial<Record<PlanKey, number>> = { "1m": 1, "5m": 5, "15m": 15, "30m": 30, "1u": 60, "4u": 240 };

export function inRegularSession(ms: number): boolean {
  const { minutes } = wallClock(ms, ZONE);
  return minutes >= OPEN && minutes < CLOSE;
}

/** Start of the candle that a moment belongs to. Intraday candles count from the opening at 9:30 New York. */
export function bucketStart(ms: number, key: PlanKey): number {
  const size = MINUTES[key];
  if (size) {
    const { minutes } = wallClock(ms, ZONE);
    const inBucket = (((minutes - OPEN) % size) + size) % size;
    return Math.floor(ms / 60_000) * 60_000 - inBucket * 60_000;
  }
  const day = new Date(wallClock(ms, ZONE).day);
  if (key === "1W") day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  if (key === "1M") day.setUTCDate(1);
  return day.getTime();
}

/** Joins candles into larger ones. Daily and longer candles get midnight UTC of their New York date as time. */
export function regroup(candles: readonly Candle[], key: PlanKey): Candle[] {
  const out: Candle[] = [];
  for (const c of candles) {
    const time = bucketStart(c.time, key);
    const last = out.at(-1);
    if (last?.time === time) {
      last.high = Math.max(last.high, c.high);
      last.low = Math.min(last.low, c.low);
      last.close = c.close;
      last.volume += c.volume;
    } else out.push({ ...c, time });
  }
  return out;
}

export function prepare(candles: readonly Candle[], key: PlanKey, extended: boolean): Candle[] {
  return regroup(isIntraday(key) && !extended ? candles.filter((c) => inRegularSession(c.time)) : candles, key);
}

export type Trade = { price: number; volume: number; time: number };

/** Adds a trade to the last candle, or starts a new one. Returns the changed candle, or null if the trade is too old. */
export function applyTrade(candles: Candle[], trade: Trade, key: PlanKey): Candle | null {
  const time = bucketStart(trade.time, key);
  const last = candles.at(-1);
  if (last && time < last.time) return null;
  if (last && time === last.time) {
    last.high = Math.max(last.high, trade.price);
    last.low = Math.min(last.low, trade.price);
    last.close = trade.price;
    last.volume += trade.volume;
    return last;
  }
  const fresh = { time, open: trade.price, high: trade.price, low: trade.price, close: trade.price, volume: trade.volume };
  candles.push(fresh);
  return fresh;
}
