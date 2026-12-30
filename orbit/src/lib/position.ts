import type { Candle } from "./candles";
import type { Anchor } from "./drawings";

export type Side = "long" | "short";
const TICK = 0.01;

/** Average true range: how far the price usually moves in one candle. */
export function atr(candles: readonly Candle[], length = 14): number | null {
  const part = candles.slice(-length - 1);
  if (part.length < 2) return null;
  let sum = 0;
  for (let i = 1; i < part.length; i++) {
    const [c, before] = [part[i]!, part[i - 1]!];
    sum += Math.max(c.high - c.low, Math.abs(c.high - before.close), Math.abs(c.low - before.close));
  }
  return sum / (part.length - 1);
}

/** Entry, target and stop of a new position. The distances are only a place to start dragging from. */
export function startPosition(side: Side, at: Anchor, candles: readonly Candle[], step: number): Anchor[] {
  const distance = Math.min((atr(candles) ?? at.price * 0.02) * 2, at.price * 0.4);
  const sign = side === "long" ? 1 : -1;
  return keepOrder(side, [at, { time: at.time + 24 * step, price: at.price + sign * distance * 2 }, { time: at.time, price: at.price - sign * distance }], step);
}

/** Keeps the target on the winning side and the stop on the losing side of the entry, whichever was moved. */
export function keepOrder(side: Side, points: readonly Anchor[], step: number): Anchor[] {
  const [entry, target, stop] = points as [Anchor, Anchor, Anchor];
  const sign = side === "long" ? 1 : -1;
  const beyond = (price: number, direction: number) => Math.max(TICK, direction > 0 ? Math.max(price, entry.price + TICK) : Math.min(price, entry.price - TICK));
  return [
    { ...entry, price: Math.max(2 * TICK, entry.price) },
    { time: Math.max(target.time, entry.time + step), price: beyond(target.price, sign) },
    { time: entry.time, price: beyond(stop.price, -sign) },
  ];
}

export type Plan = { reward: number; risk: number; ratio: number; rewardPct: number; riskPct: number; breakEven: number };
export function planOf(points: readonly Anchor[]): Plan {
  const [entry, target, stop] = points as [Anchor, Anchor, Anchor];
  const reward = Math.abs(target.price - entry.price);
  const risk = Math.abs(entry.price - stop.price);
  return { reward, risk, ratio: reward / risk, rewardPct: (reward / entry.price) * 100, riskPct: (risk / entry.price) * 100, breakEven: (risk / (risk + reward)) * 100 };
}

/** Whole shares for which the loss at the stop stays within the chosen part of the account. */
export function sharesFor(account: number, riskPct: number, risk: number): number {
  if (!(account > 0) || !(riskPct > 0) || !(risk > 0)) return 0;
  // Rounded first, because 100 / 0.1 would otherwise give 999.999.
  return Math.floor(Math.round(((account * riskPct) / 100 / risk) * 1e6) / 1e6);
}

export type Outcome = { state: "wacht" | "loopt" | "doel" | "stop" | "onbekend" | "verlopen"; time?: number };
/** What the candles did with a position after it was drawn. A candle that touches both sides does not tell which came first. */
export function outcomeOf(side: Side, points: readonly Anchor[], candles: readonly Candle[]): Outcome {
  const [entry, target, stop] = points as [Anchor, Anchor, Anchor];
  const last = candles.at(-1);
  let inside = false;
  for (const c of candles) {
    if (c.time < entry.time) continue;
    if (c.time > target.time) break;
    if (!inside) {
      // The order of prices within the candle of the entry is unknown, so counting starts at the next one.
      inside = c.low <= entry.price && c.high >= entry.price;
      continue;
    }
    const won = side === "long" ? c.high >= target.price : c.low <= target.price;
    const lost = side === "long" ? c.low <= stop.price : c.high >= stop.price;
    if (won || lost) return { state: won && lost ? "onbekend" : won ? "doel" : "stop", time: c.time };
  }
  if (last && last.time > target.time) return { state: "verlopen" };
  return { state: inside ? "loopt" : "wacht" };
}

export type History = { count: number; target: number; stop: number; neither: number };
/**
 * How often, from every earlier candle, the same distances were reached within the same number of candles.
 * A candle that touches both counts for the stop, so the result is not flattered. `null`: too little history.
 */
export function historyOf(candles: readonly Candle[], targetPct: number, stopPct: number | null, bars: number): History | null {
  const count = candles.length - bars;
  if (bars < 1 || count < 100) return null;
  const seen = { target: 0, stop: 0, neither: 0 };
  for (let i = 0; i < count; i++) {
    const from = candles[i]!.close;
    const target = from * (1 + targetPct / 100);
    const stop = stopPct === null ? null : from * (1 + stopPct / 100);
    let result: keyof typeof seen = "neither";
    for (let j = i + 1; j <= i + bars; j++) {
      const c = candles[j]!;
      if (stop !== null && (stop < from ? c.low <= stop : c.high >= stop)) { result = "stop"; break; }
      if (target >= from ? c.high >= target : c.low <= target) { result = "target"; break; }
    }
    seen[result]++;
  }
  return { count, target: (seen.target / count) * 100, stop: (seen.stop / count) * 100, neither: (seen.neither / count) * 100 };
}

export type ConePoint = { bars: number; low95: number; low68: number; high68: number; high95: number };
const HORIZONS = [1, 2, 3, 5, 8, 12, 16, 20, 25, 30] as const;
/** The area in which the price stayed in 68% and 95% of the earlier cases, counted and not modelled. */
export function coneOf(candles: readonly Candle[]): ConePoint[] {
  const part = candles.slice(-500);
  const last = part.at(-1);
  if (!last || part.length < 150) return [];
  return HORIZONS.map((bars) => {
    const moves = part.slice(bars).map((c, i) => c.close / part[i]!.close).sort((a, b) => a - b);
    const at = (share: number) => last.close * moves[Math.round(share * (moves.length - 1))]!;
    return { bars, low95: at(0.025), low68: at(0.16), high68: at(0.84), high95: at(0.975) };
  });
}

/** The nearest open, high, low or close, when it is close enough. */
export function snap(price: number, candle: Candle | undefined, reach: number): number {
  if (!candle) return price;
  const best = [candle.open, candle.high, candle.low, candle.close].reduce((a, b) => (Math.abs(b - price) < Math.abs(a - price) ? b : a));
  return Math.abs(best - price) <= reach ? best : price;
}
