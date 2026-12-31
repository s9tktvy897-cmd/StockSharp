import { type Day, aligned, correlation, deviation, mean } from "./analysis.ts";

/** Trading days in a year. */
export const YEAR = 252;
const LONG = 200;

export type Fall = { depth: number; from: string; to: string };
export type Risk = {
  days: number; from: string; to: string;
  /** Percent per year. */
  growth: number; volatility: number; volatilityNow: number;
  sharpe: number; sortino: number; worst: Fall;
  beta: number | null; correlation: number | null;
  /** The loss in percent that one day in twenty, or in a hundred, goes beyond. */
  var95: number; var99: number; shortfall95: number;
  worstDay: number; bestDay: number; up: number; skew: number; kurtosis: number;
  /** How much a day resembles the day before, and from where that is more than chance. */
  echo: number; echoLimit: number;
};

/** Daily changes in percent. */
export const returns = (days: readonly Day[]): number[] => days.slice(1).map((d, i) => (d.close / days[i]!.close - 1) * 100);

/** The value below which a part of the list lies, with a straight line between two values. */
export function quantile(sorted: readonly number[], part: number): number {
  const at = (sorted.length - 1) * part;
  const low = Math.floor(at);
  const [a, b] = [sorted[low]!, sorted[Math.ceil(at)]!];
  return a + (b - a) * (at - low);
}

/** How far the price is below its highest close so far, in percent. */
export function falls(days: readonly Day[]): number[] {
  let top = 0;
  return days.map((d) => { top = Math.max(top, d.close); return (d.close / top - 1) * 100; });
}
export function worstFall(days: readonly Day[]): Fall {
  let [top, found] = [days[0]!, { depth: 0, from: days[0]!.day, to: days[0]!.day }];
  for (const d of days) {
    if (d.close > top.close) top = d;
    const depth = (d.close / top.close - 1) * 100;
    if (depth < found.depth) found = { depth, from: top.day, to: d.day };
  }
  return found;
}

/** Restlessness in which last week weighs more than last year: every day counts for 94% of the day after it. In percent per year. */
export function restlessness(list: readonly number[]): number {
  let variance = mean(list.slice(0, 20).map((r) => r * r));
  for (const r of list.slice(20)) variance = 0.94 * variance + 0.06 * r * r;
  return Math.sqrt(variance * YEAR);
}

/** `rate` is what money yields without risk, in percent per year. Null when there is too little history. */
export function riskOf(days: readonly Day[], market: readonly Day[] | null, rate: number): Risk | null {
  const list = returns(days);
  const n = list.length;
  if (n < 60) return null;
  const [m, sd] = [mean(list), deviation(list)];
  if (sd === 0) return null;
  const sorted = [...list].sort((a, b) => a - b);
  const daily = rate / YEAR;
  const below = Math.sqrt(mean(list.map((r) => Math.min(0, r - daily) ** 2)));
  const moment = (power: number) => mean(list.map((r) => ((r - m) / sd) ** power));
  const [own, other] = market ? aligned([days, market]) : [];
  const both = own && other && own.length >= 60 ? { r: correlation(own, other), own, other } : null;
  const limit = quantile(sorted, 0.05);
  return {
    days: n, from: days[0]!.day, to: days.at(-1)!.day,
    growth: ((days.at(-1)!.close / days[0]!.close) ** (YEAR / n) - 1) * 100,
    volatility: sd * Math.sqrt(YEAR), volatilityNow: restlessness(list),
    sharpe: ((m - daily) / sd) * Math.sqrt(YEAR), sortino: below ? ((m - daily) / below) * Math.sqrt(YEAR) : 0,
    worst: worstFall(days),
    beta: both && (both.r * deviation(both.own)) / deviation(both.other), correlation: both && both.r,
    var95: -limit, var99: -quantile(sorted, 0.01), shortfall95: -mean(sorted.filter((r) => r <= limit)),
    worstDay: sorted[0]!, bestDay: sorted.at(-1)!, up: (list.filter((r) => r > 0).length / n) * 100,
    skew: moment(3), kurtosis: moment(4) - 3,
    echo: correlation(list.slice(1), list.slice(0, -1)), echoLimit: 2 / Math.sqrt(n),
  };
}

export type Bin = { from: number; to: number; count: number; /** What a normal distribution would give. */ normal: number };
/** Days per size of change, in equal steps around zero. The outer two hold everything beyond. */
export function spread(list: readonly number[], half = 10): Bin[] {
  const [m, sd] = [mean(list), deviation(list)];
  const step = [0.1, 0.2, 0.25, 0.5, 1, 2, 5].find((s) => s * half >= sd * 3) ?? 10;
  return Array.from({ length: half * 2 }, (_, i): Bin => {
    const [from, to] = [(i - half) * step, (i + 1 - half) * step];
    const inside = (r: number) => (i === 0 || r >= from) && (i === half * 2 - 1 || r < to);
    const middle = (from + to) / 2;
    return { from, to, count: list.filter(inside).length, normal: (list.length * step * Math.exp(-(((middle - m) / sd) ** 2) / 2)) / (sd * Math.sqrt(2 * Math.PI)) };
  });
}

/** Chance with a fixed start, so the same figures always give the same picture. */
function dice(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Cone = {
  /** Per day the price that 5, 25, 50, 75 and 95% of the paths stay below. The first is today. */
  bands: number[][];
  /** Percent of the paths that end this much higher or lower, and that touch it on some day. */
  up: number; down: number; touchUp: number; touchDown: number;
};
export const PATHS = 3000;
/**
 * Draws many possible paths from real days of the past year. The average is taken out, because a good past year says
 * nothing about the next, and the size is brought to how restless the share is now.
 */
export function cone(days: readonly Day[], length: number, goal: number, paths = PATHS): Cone | null {
  const list = returns(days.slice(-YEAR - 1)).map((r) => Math.log(1 + r / 100));
  if (list.length < 120) return null;
  const [m, sd] = [mean(list), deviation(list)];
  if (sd === 0) return null;
  const scale = restlessness(list) / (sd * Math.sqrt(YEAR));
  const steps = list.map((r) => (r - m) * scale);
  const [price, next] = [days.at(-1)!.close, dice(7)];
  const [high, low] = [Math.log(1 + goal / 100), Math.log(1 - goal / 100)];
  const at = new Float64Array(paths);
  const [top, bottom] = [new Float64Array(paths), new Float64Array(paths)];
  const bands = [Array.from({ length: 5 }, () => price)];
  for (let day = 0; day < length; day++) {
    for (let p = 0; p < paths; p++) {
      const value = (at[p]! += steps[Math.floor(next() * steps.length)]!);
      if (value > top[p]!) top[p] = value;
      if (value < bottom[p]!) bottom[p] = value;
    }
    const sorted = Float64Array.from(at).sort() as unknown as number[];
    bands.push([0.05, 0.25, 0.5, 0.75, 0.95].map((q) => price * Math.exp(quantile(sorted, q))));
  }
  const part = (values: Float64Array, hit: (v: number) => boolean) => (values.reduce((a, v) => a + (hit(v) ? 1 : 0), 0) / paths) * 100;
  return { bands, up: part(at, (v) => v >= high), down: part(at, (v) => v <= low), touchUp: part(top, (v) => v >= high), touchDown: part(bottom, (v) => v <= low) };
}

export type RuleId = "vasthouden" | "trend" | "kruising" | "momentum" | "uitbraak" | "dip";
/** Per day whether the rule wants to own the share, decided on closing prices up to and including that day. */
type Rule = (closes: readonly number[]) => boolean[];
const average = (list: readonly number[], length: number): (number | null)[] => {
  let sum = 0;
  return list.map((v, i) => { sum += v - (i >= length ? list[i - length]! : 0); return i >= length - 1 ? sum / length : null; });
};
/** Holds a position until the rule says otherwise. */
const holding = (n: number, enter: (i: number) => boolean, leave: (i: number) => boolean): boolean[] => {
  let own = false;
  return Array.from({ length: n }, (_, i) => (own = own ? !leave(i) : enter(i)));
};
const RULES: Record<RuleId, Rule> = {
  vasthouden: (c) => c.map(() => true),
  trend: (c) => { const slow = average(c, LONG); return c.map((v, i) => slow[i] !== null && v > slow[i]!); },
  kruising: (c) => { const [fast, slow] = [average(c, 50), average(c, LONG)]; return c.map((_, i) => slow[i] !== null && fast[i]! > slow[i]!); },
  momentum: (c) => c.map((_, i) => i >= YEAR && c[i - 21]! > c[i - YEAR]!),
  uitbraak: (c) => holding(c.length, (i) => i >= 20 && c[i]! > Math.max(...c.slice(i - 20, i)), (i) => c[i]! < Math.min(...c.slice(Math.max(0, i - 10), i))),
  dip: (c) => {
    // The RSI over 14 days, smoothed the way Wilder did.
    const rsi: (number | null)[] = [null];
    let [gain, loss] = [0, 0];
    for (let i = 1; i < c.length; i++) {
      const move = c[i]! - c[i - 1]!;
      const [g, l] = [Math.max(move, 0), Math.max(-move, 0)];
      if (i <= 14) { gain += g / 14; loss += l / 14; } else { gain = (gain * 13 + g) / 14; loss = (loss * 13 + l) / 14; }
      rsi.push(i < 14 ? null : gain + loss === 0 ? 50 : (100 * gain) / (gain + loss));
    }
    return holding(c.length, (i) => rsi[i] !== null && rsi[i]! < 30, (i) => rsi[i]! > 50);
  },
};
export const RULE_IDS = Object.keys(RULES) as RuleId[];

export type Test = {
  id: RuleId;
  /** What 100 became, per day. The first value is 100. */
  line: number[];
  total: number; growth: number; volatility: number; sharpe: number; worst: number; trades: number; /** Percent of the days with the share. */ inside: number;
  /** Result in percent over the first and the second half. */
  halves: [number, number];
};
export type Tests = { days: string[]; tests: Test[] };
/**
 * What simple rules would have done. A rule decides after the close and trades at the next opening, so it never uses a
 * price it could not know. `cost` is the percentage lost at every purchase and sale. Money on the side yields nothing.
 */
export function testRules(days: readonly Day[], cost: number): Tests | null {
  // Every rule starts on the same day, when the slowest one has enough history.
  const start = YEAR;
  if (days.length < start + 120) return null;
  const closes = days.map((d) => d.close);
  const shown = days.slice(start);
  const tests = RULE_IDS.map((id): Test => {
    const wants = RULES[id](closes);
    let [value, own, trades, inside] = [100, false, 0, 0];
    const line = [100];
    for (let i = start + 1; i < days.length; i++) {
      const [day, before] = [days[i]!, days[i - 1]!];
      if (own) value *= day.open / before.close;
      const want = wants[i - 1]!;
      if (want !== own) { value *= 1 - cost / 100; trades++; own = want; }
      if (own) { value *= day.close / day.open; inside++; }
      line.push(value);
    }
    const moves = line.slice(1).map((v, i) => (v / line[i]! - 1) * 100);
    const sd = deviation(moves);
    const middle = Math.floor(line.length / 2);
    let top = 0;
    return {
      id, line, trades, total: value - 100, growth: ((value / 100) ** (YEAR / moves.length) - 1) * 100, volatility: sd * Math.sqrt(YEAR),
      sharpe: sd ? (mean(moves) / sd) * Math.sqrt(YEAR) : 0, inside: (inside / moves.length) * 100,
      worst: Math.min(...line.map((v) => { top = Math.max(top, v); return (v / top - 1) * 100; })),
      halves: [(line[middle]! / 100 - 1) * 100, (value / line[middle]! - 1) * 100],
    };
  });
  return { days: shown.map((d) => d.day), tests };
}

export type FactorRow = {
  symbol: string;
  /** Change over the past year without the last month, distance to the 200-day average, restlessness: all in percent. */
  momentum: number; trend: number; calm: number; month: number; beta: number | null;
  /** 0 to 100: the average place among the others on momentum, trend and calm. */
  score: number;
};
export const FACTOR_MIN = 4;
/** Ranks the shares among each other. A share with less than a year of history is left out. */
export function factors(series: ReadonlyMap<string, readonly Day[]>, symbols: readonly string[], market: readonly Day[] | null): FactorRow[] {
  const rows = symbols.flatMap((symbol): FactorRow[] => {
    const days = series.get(symbol);
    if (!days || days.length <= YEAR) return [];
    const c = days.map((d) => d.close);
    const back = (n: number) => c[c.length - 1 - n]!;
    const [own, other] = market ? aligned([days, market], YEAR) : [];
    return [{
      symbol, momentum: (back(21) / back(YEAR) - 1) * 100, trend: (back(0) / mean(c.slice(-LONG)) - 1) * 100, calm: deviation(returns(days.slice(-61))) * Math.sqrt(YEAR),
      month: (back(0) / back(21) - 1) * 100, beta: own && other && own.length >= 60 && deviation(other) ? (correlation(own, other) * deviation(own)) / deviation(other) : null, score: 0,
    }];
  });
  if (rows.length < FACTOR_MIN) return [];
  const place = (value: (r: FactorRow) => number) => (r: FactorRow) => {
    const [below, same] = [rows.filter((o) => value(o) < value(r)).length, rows.filter((o) => value(o) === value(r)).length - 1];
    return ((below + same / 2) / (rows.length - 1)) * 100;
  };
  const places = [place((r) => r.momentum), place((r) => r.trend), place((r) => -r.calm)];
  return rows.map((r) => ({ ...r, score: mean(places.map((p) => p(r))) })).sort((a, b) => b.score - a.score);
}

export type Pair = { a: string; b: string; correlation: number; /** How many standard deviations the ratio of the prices is from its average of 60 days. */ z: number };
/** Shares that usually move together, the ones that drifted apart most first. */
export function pairs(series: ReadonlyMap<string, readonly Day[]>, symbols: readonly string[], least = 0.6): Pair[] {
  const known = symbols.filter((s) => (series.get(s)?.length ?? 0) > 120);
  return known.flatMap((a, i) => known.slice(i + 1).flatMap((b): Pair[] => {
    const [x, y] = [series.get(a)!, series.get(b)!];
    const [mx, my] = aligned([x, y], YEAR);
    if (!mx || !my || mx.length < 120) return [];
    const r = correlation(mx, my);
    if (r < least) return [];
    const other = new Map(y.map((d) => [d.day, d.close]));
    const ratio = x.flatMap((d) => (other.has(d.day) ? [Math.log(d.close / other.get(d.day)!)] : [])).slice(-60);
    const sd = deviation(ratio);
    return sd > 1e-9 ? [{ a, b, correlation: r, z: (ratio.at(-1)! - mean(ratio)) / sd }] : [];
  })).sort((p, q) => Math.abs(q.z) - Math.abs(p.z));
}
