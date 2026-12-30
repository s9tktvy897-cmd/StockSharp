import type { DailyRow } from "./macro.ts";

/**
 * Shares that move a lot. Nobody can say beforehand which way: in our own research over nine years, sharp rises and
 * sharp falls followed about equally often, and no way of choosing made money after costs. So both always go together.
 */
export const LEAP = 10;
/** Trading days in which it has to happen. */
export const WITHIN = 5;
export type Rate = { /** Part of the days after which the price rose at least LEAP percent within WITHIN days, 0 to 100. */ up: number; down: number; days: number };
export type Mover = {
  symbol: string; name: string; price: number; day: string;
  change: number; /** Opening against the close before it. */ gap: number;
  /** Volume so far against a normal day at the same moment; null in the first minutes. */ volume: number | null;
  /** Mean distance between the highest and lowest price of a day, in percent. */ range: number;
  /** Mean value traded per day, in dollars. */ turnover: number;
  week: number | null; /** At its highest price of twenty days. */ high: boolean;
  rate: Rate; news: { title: string; url: string; source: string; time: number } | null;
};
/** How an earlier list turned out: of `n` shares, how many rose or fell LEAP percent, and the mean change after WITHIN days. */
export type Outcome = { day: string; n: number; up: number; down: number; mean: number; spy: number | null };
export type Movers = { movers: Mover[]; scanned: number; day: string; problems: string[]; fetchedAt: number };
export type MoversAnswer = Movers & { results: { day: string; outcome: Outcome | null }[] };

const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length;
const change = (from: number, to: number) => (to / from - 1) * 100;

export type Look = Pick<Mover, "price" | "day" | "change" | "gap" | "volume" | "range" | "turnover" | "week" | "high">;
/** `part`: the part of the trading day that the last row covers, 1 for a whole day. */
export function look(rows: readonly DailyRow[], part: number): Look | null {
  if (rows.length < 12) return null;
  const [day, open, high, low, close, volume] = rows.at(-1)!;
  const before = rows.slice(-21, -1);
  const previous = before.at(-1)![4];
  const usual = mean(before.map((r) => r[5]));
  const week = rows.at(-6);
  return {
    price: close, day, change: change(previous, close), gap: change(previous, open),
    volume: part >= 0.08 && usual > 0 ? volume / (usual * part) : null,
    range: mean([...before.map((r) => ((r[2] - r[3]) / r[4]) * 100), ...(part === 1 ? [((high - low) / close) * 100] : [])]),
    turnover: mean(before.map((r) => r[5] * r[4])), week: week ? change(week[4], close) : null, high: high >= Math.max(...before.map((r) => r[2])),
  };
}
/** Enough trade to be able to get in and out, and no share of a few cents, where one tick is already a percent. */
export const tradable = (l: Look): boolean => l.price >= 3 && l.turnover >= 20e6;
/** How much is going on. Says nothing about the direction. */
export const unrest = (l: Look): number => l.range * (1 + 0.5 * Math.min(4, Math.max(0, (l.volume ?? 1) - 1))) + Math.abs(l.gap) / 2;

/** What followed on every earlier day of the past year. */
export function rateOf(rows: readonly DailyRow[]): Rate {
  let [up, down, days] = [0, 0, 0];
  const list = rows.slice(-253);
  for (let i = 0; i + WITHIN < list.length; i++) {
    const close = list[i]![4];
    const next = list.slice(i + 1, i + 1 + WITHIN);
    days++;
    if (Math.max(...next.map((r) => r[2])) >= close * (1 + LEAP / 100)) up++;
    if (Math.min(...next.map((r) => r[3])) <= close * (1 - LEAP / 100)) down++;
  }
  return { up: days ? (up / days) * 100 : 0, down: days ? (down / days) * 100 : 0, days };
}

/** What happened to a list after its day; null while the days have not passed yet. */
export function outcomeOf(day: string, symbols: readonly string[], series: Readonly<Record<string, readonly DailyRow[]>>): Outcome | null {
  const after = (s: string) => {
    const rows = series[s] ?? [];
    const at = rows.findIndex((r) => r[0] === day);
    const next = at < 0 ? [] : rows.slice(at + 1, at + 1 + WITHIN);
    if (next.length < WITHIN) return null;
    const close = rows[at]![4];
    return { up: change(close, Math.max(...next.map((r) => r[2]))) >= LEAP, down: change(close, Math.min(...next.map((r) => r[3]))) <= -LEAP, end: change(close, next.at(-1)![4]) };
  };
  const known = symbols.flatMap((s) => after(s) ?? []);
  if (known.length === 0) return null;
  return { day, n: known.length, up: known.filter((k) => k.up).length, down: known.filter((k) => k.down).length, mean: mean(known.map((k) => k.end)), spy: after("SPY")?.end ?? null };
}
