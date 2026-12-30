export type Values = readonly (number | null)[];
/** Exactly 52 weeks, so that a Monday is compared with a Monday. */
export const YEAR = 364;
const DAY = 86_400_000;

export const dayAt = (start: string, i: number): string => new Date(Date.parse(start) + i * DAY).toISOString().slice(0, 10);
export const lastIndex = (v: Values): number => v.findLastIndex((x) => x !== null);

/** The mean over `n` days up to and including `end`; none when more than a fifth of the days is missing. */
export function meanOf(v: Values, end: number, n: number): number | null {
  if (end - n + 1 < 0) return null;
  const known = v.slice(end - n + 1, end + 1).filter((x): x is number => x !== null);
  return known.length > 0 && known.length >= n * 0.8 ? known.reduce((a, b) => a + b, 0) / known.length : null;
}
const change = (now: number | null, then: number | null) => (now === null || then === null || then === 0 ? null : (now / then - 1) * 100);
/** The last `n` days against the same days of the week a year earlier. */
export const overYear = (v: Values, end: number, n: number): number | null => change(meanOf(v, end, n), meanOf(v, end - YEAR, n));

export type Summary = {
  end: number; last: number; week: number | null; month: number | null; yearToDate: number | null; threeYears: number | null;
  /** Where the 7-day mean stands between the lowest and the highest of a year, 0 to 1. */
  place: number | null; spark: number[];
};
export function summarize(v: Values, start: string): Summary | null {
  const end = lastIndex(v);
  if (end < 0) return null;
  const month = meanOf(v, end, 28);
  const before = [1, 2, 3].map((y) => meanOf(v, end - y * YEAR, 28));
  const means = (from: number) => Array.from({ length: end - from + 1 }, (_, i) => meanOf(v, from + i, 7)).filter((x): x is number => x !== null);
  const year = means(Math.max(6, end - YEAR));
  const [low, high] = [Math.min(...year), Math.max(...year)];
  const today = dayAt(start, end);
  const index = (day: string) => Math.round((Date.parse(day) - Date.parse(start)) / DAY);
  const since = index(`${today.slice(0, 4)}-01-01`);
  const [y, rest] = [Number(today.slice(0, 4)) - 1, today.slice(4) === "-02-29" ? "-02-28" : today.slice(4)];
  const [fromBefore, toBefore] = [index(`${y}-01-01`), index(`${y}${rest}`)];
  return {
    end, last: v[end]!, week: overYear(v, end, 7), month: overYear(v, end, 28),
    // The first weeks of a year say little about a year.
    yearToDate: end - since >= 6 && fromBefore >= 0 ? change(meanOf(v, end, end - since + 1), meanOf(v, toBefore, toBefore - fromBefore + 1)) : null,
    threeYears: before.every((b) => b !== null) ? change(month, before.reduce((a: number, b) => a + b!, 0) / 3) : null,
    place: year.length > 0 && high > low ? (year.at(-1)! - low) / (high - low) : null,
    spark: means(Math.max(6, end - 89)),
  };
}

/** Change on a year earlier for each of the last 52 weeks, the oldest first. */
export const weeks = (v: Values, end: number): (number | null)[] => Array.from({ length: 52 }, (_, i) => overYear(v, end - (51 - i) * 7, 7));

/** The years on top of each other: per year the mean of `n` days for each day of that year. */
export function byYear(v: Values, start: string, n: number): { year: number; values: (number | null)[] }[] {
  const out = new Map<number, (number | null)[]>();
  for (let i = 0; i < v.length; i++) {
    const year = Number(dayAt(start, i).slice(0, 4));
    const list = out.get(year) ?? [];
    // On the first days there is no full period yet, and a missing last day would repeat the old mean.
    list.push(v[i] === null ? null : meanOf(v, i, n));
    out.set(year, list);
  }
  return [...out].map(([year, values]) => ({ year, values }));
}
