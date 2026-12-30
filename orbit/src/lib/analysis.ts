import { NEW_YORK, wallClock } from "./marketHours.ts";

/** One trading day. `day` is the date in New York. */
export type Day = { day: string; open: number; high: number; low: number; close: number; volume: number; vwap: number | null };
export const pctChange = (from: number, to: number): number => (to / from - 1) * 100;
export const mean = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0) / list.length;
/** Spread of a sample, so divided by n - 1. */
export function deviation(list: readonly number[]): number {
  if (list.length < 2) return 0;
  const m = mean(list);
  return Math.sqrt(list.reduce((a, b) => a + (b - m) ** 2, 0) / (list.length - 1));
}

/** Daily changes in percent, per date. */
export function changes(days: readonly Day[]): Map<string, number> {
  const out = new Map<string, number>();
  for (let i = 1; i < days.length; i++) out.set(days[i]!.day, pctChange(days[i - 1]!.close, days[i]!.close));
  return out;
}
/** Changes of several series on the days they all have. */
export function aligned(series: readonly (readonly Day[])[], last?: number): number[][] {
  const maps = series.map(changes);
  const days = [...(maps[0]?.keys() ?? [])].filter((d) => maps.every((m) => m.has(d))).sort();
  return maps.map((m) => (last ? days.slice(-last) : days).map((d) => m.get(d)!));
}
export function correlation(a: readonly number[], b: readonly number[]): number {
  const [ma, mb] = [mean(a), mean(b)];
  let [ab, aa, bb] = [0, 0, 0];
  for (let i = 0; i < a.length; i++) {
    const [x, y] = [a[i]! - ma, b[i]! - mb];
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

export type Split = { market: number; sector: number; own: number; betaMarket: number; betaSector: number; days: number };
export const SPLIT_MIN_DAYS = 120;
/**
 * Splits today's move. From the past year follows how strongly the share moves with the market, and with what the sector
 * does on top of the market (least squares with a constant). What those two do not explain belongs to the share itself.
 */
export function splitMove(share: readonly Day[], market: readonly Day[], sector: readonly Day[] | null, today: { share: number; market: number; sector: number }): Split | null {
  const [y, m, s] = aligned(sector ? [share, market, sector] : [share, market], 250);
  if (!y || !m || y.length < SPLIT_MIN_DAYS) return null;
  const extra = s ? s.map((v, i) => v - m[i]!) : m.map(() => 0);
  const cov = (a: readonly number[], b: readonly number[]) => {
    const [ma, mb] = [mean(a), mean(b)];
    return a.reduce((sum, v, i) => sum + (v - ma) * (b[i]! - mb), 0);
  };
  const [mm, me, ee, my, ey] = [cov(m, m), cov(m, extra), cov(extra, extra), cov(m, y), cov(extra, y)];
  const det = mm * ee - me * me;
  const [betaMarket, betaSector] = det > 1e-9 * mm * mm ? [(my * ee - ey * me) / det, (ey * mm - my * me) / det] : [mm ? my / mm : 0, 0];
  const [fromMarket, fromSector] = [betaMarket * today.market, betaSector * (today.sector - today.market)];
  return { market: fromMarket, sector: fromSector, own: today.share - fromMarket - fromSector, betaMarket, betaSector, days: y.length };
}

export type Reaction = { day: string; reported: number; change: number; gap: number; after5: number | null };
/** The first trading day that could react: the day itself for a report before the close, otherwise the next one. */
export function reactions(days: readonly Day[], reports: readonly number[]): Reaction[] {
  return reports.flatMap((at) => {
    const { day, minutes } = wallClock(at, NEW_YORK.zone);
    const i = days.findIndex((d) => (minutes < 16 * 60 ? d.day >= day : d.day > day));
    const [before, now] = [days[i - 1], days[i]];
    if (!before || !now) return [];
    const later = days[i + 4];
    return [{ day: now.day, reported: at, change: pctChange(before.close, now.close), gap: pctChange(before.close, now.open), after5: later ? pctChange(before.close, later.close) : null }];
  });
}

export type MonthStat = { month: number; mean: number; deviation: number; up: number; years: number };
/** Average change per calendar month. The running month is left out, because it is not finished. */
export function seasonality(months: readonly { time: number; close: number }[], now: number): MonthStat[] {
  const groups: number[][] = Array.from({ length: 12 }, () => []);
  const current = new Date(now).toISOString().slice(0, 7);
  // Month bars start on the first of the month in New York, which is the same date in UTC.
  for (let i = 1; i < months.length; i++) {
    const date = new Date(months[i]!.time);
    if (date.toISOString().slice(0, 7) !== current) groups[date.getUTCMonth()]!.push(pctChange(months[i - 1]!.close, months[i]!.close));
  }
  return groups.map((g, month) => ({ month, years: g.length, mean: g.length ? mean(g) : 0, deviation: deviation(g), up: g.filter((v) => v > 0).length }));
}

/** Change over a number of trading days, or null when the history is shorter. */
export function changeOver(days: readonly Day[], n: number): number | null {
  const [then, now] = [days[days.length - 1 - n], days.at(-1)];
  return then && now ? pctChange(then.close, now.close) : null;
}

/**
 * The number of separate positions that would carry the same risk, if every share moved equally much: 1 / sum of
 * weight x weight x correlation. Two shares that always move together count as one.
 */
export function effectivePositions(weights: readonly number[], matrix: readonly (readonly number[])[]): number {
  let sum = 0;
  weights.forEach((a, i) => weights.forEach((b, j) => (sum += a * b * matrix[i]![j]!)));
  return sum > 0 ? 1 / sum : weights.length;
}

export type Signal = { symbol: string; kind: "volume" | "hoog" | "laag" | "gat" | "vwap" | "insider" | "8-K" | "cijfers"; text: string; basis: string; strength: number; day: string; url?: string };
const nl = (v: number, digits = 2) => v.toLocaleString("nl-NL", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const signed = (v: number) => `${v > 0 ? "+" : ""}${nl(v, 1)}%`;

/** What stands out on the last day of a series. `part` is the share of the trading day that has passed. */
export function daySignals(symbol: string, days: readonly Day[], part: number): Signal[] {
  const now = days.at(-1);
  const before = days.at(-2);
  if (!now || !before) return [];
  const out: Signal[] = [];
  const add = (kind: Signal["kind"], text: string, basis: string, strength: number) => out.push({ symbol, kind, text, basis, strength, day: now.day });
  const past = days.slice(-21, -1);
  if (past.length === 20 && part > 0.05) {
    const usual = mean(past.map((d) => d.volume));
    const ratio = usual ? now.volume / usual : 0;
    // Trading is not spread evenly over the day, so in the first half the limit stays at a full normal day.
    if (ratio >= 2 * Math.max(part, 0.5)) add("volume", `Volume ${nl(ratio, 1)}× het daggemiddelde${part < 1 ? ", en de dag is nog niet om" : ""}`, `${nl(now.volume, 0)} aandelen, tegen gemiddeld ${nl(usual, 0)} over de 20 dagen ervoor`, ratio);
  }
  const year = days.slice(-253, -1);
  if (year.length >= 240) {
    const [high, low] = [Math.max(...year.map((d) => d.high)), Math.min(...year.map((d) => d.low))];
    if (now.high > high) add("hoog", "Hoogste koers in 52 weken", `Vandaag ${nl(now.high)}, vorige top ${nl(high)}`, 2);
    if (now.low < low) add("laag", "Laagste koers in 52 weken", `Vandaag ${nl(now.low)}, vorige bodem ${nl(low)}`, 2);
  }
  const gap = pctChange(before.close, now.open);
  if (Math.abs(gap) >= 2) add("gat", `Koersgat bij de opening van ${signed(gap)}`, `Opening ${nl(now.open)}, vorig slot ${nl(before.close)}. Grens: 2%`, Math.abs(gap) / 2);
  if (now.vwap) {
    const [start, end] = [now.open - now.vwap, now.close - now.vwap];
    if (start * end < 0 && Math.abs(end / now.vwap) > 0.002) add("vwap", `${end > 0 ? "Boven" : "Onder"} de VWAP gekomen`, `Opening ${nl(now.open)}, VWAP ${nl(now.vwap)}, laatste ${nl(now.close)}`, 1);
  }
  return out;
}
