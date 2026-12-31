import type { Expiry, OptionsView } from "./research.ts";

export type Contract = { expiry: string; type: "C" | "P"; strike: number; iv: number; delta: number | null };
export type RawSnapshot = { impliedVolatility?: unknown; greeks?: { delta?: unknown } | null; latestQuote?: { bp?: unknown; ap?: unknown } | null };
const number = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** "NVDA270115C00150000": the share, the date, call or put, and the price times a thousand. A number in the name means a changed contract. */
export function readContract(code: string, raw: RawSnapshot, root: string): Contract | null {
  const m = /^([A-Z]+)(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/.exec(code);
  const iv = number(raw.impliedVolatility);
  if (!m || m[1] !== root || iv === null || iv <= 0.01 || iv > 5) return null;
  // Without a buyer the volatility is a guess.
  if (raw.latestQuote && !(number(raw.latestQuote.bp)! > 0)) return null;
  return { expiry: `20${m[2]}-${m[3]}-${m[4]}`, type: m[5] as "C" | "P", strike: Number(m[6]) / 1000, iv, delta: number(raw.greeks?.delta) };
}
const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length;

/** Implied volatility at the price of the share: between the nearest strike below and above it. Null when the strikes are too far away. */
export function atTheMoney(list: readonly Contract[], price: number): number | null {
  const strikes = new Map<number, number[]>();
  for (const c of list) strikes.set(c.strike, [...(strikes.get(c.strike) ?? []), c.iv]);
  const all = [...strikes.keys()].sort((a, b) => a - b);
  const [low, high] = [all.findLast((s) => s <= price), all.find((s) => s >= price)];
  if (low === undefined || high === undefined || price - low > price * 0.08 || high - price > price * 0.08) return null;
  const [a, b] = [mean(strikes.get(low)!), mean(strikes.get(high)!)];
  return high === low ? a : a + ((b - a) * (price - low)) / (high - low);
}

const DAY = 86_400_000;
/** Options stop at 16:00 in New York, which is 21:00 UTC in winter. An hour does not matter here, a whole day does. */
export const daysTo = (date: string, now: number): number => (Date.parse(`${date}T21:00:00Z`) - now) / DAY;

export function expiriesOf(contracts: readonly Contract[], price: number, now: number): Expiry[] {
  const groups = new Map<string, Contract[]>();
  for (const c of contracts) groups.set(c.expiry, [...(groups.get(c.expiry) ?? []), c]);
  return [...groups].sort((a, b) => a[0].localeCompare(b[0])).flatMap(([date, list]) => {
    const days = daysTo(date, now);
    const iv = atTheMoney(list, price);
    return iv === null || days < 0.5 ? [] : [{ date, days, iv: iv * 100, move: iv * Math.sqrt(days / 365) * 100 }];
  });
}
/** At exactly thirty days, from the variance of the expiry before and after it. */
export function thirtyDays(list: readonly Expiry[]): number | null {
  const [before, after] = [list.findLast((e) => e.days <= 30), list.find((e) => e.days > 30)];
  if (!before || !after) { const near = before ?? after; return near && Math.abs(near.days - 30) < 12 ? near.iv : null; }
  const total = (e: Expiry) => e.iv ** 2 * e.days;
  return Math.sqrt((total(before) + ((total(after) - total(before)) * (30 - before.days)) / (after.days - before.days)) / 30);
}
/**
 * The move that the option market adds for the day of the results. The first expiry after the results holds that day
 * and ordinary days; the expiry before it, or otherwise the one after it, tells what an ordinary day costs.
 */
export function earningsMove(list: readonly Expiry[], report: { date: string; hour: "voor" | "na" | "tijdens" | null }): { until: Expiry; day: number | null } | null {
  // After the close, or at an unknown hour, only a later expiry surely holds the reaction.
  const holds = (e: Expiry) => (report.hour === "voor" || report.hour === "tijdens" ? e.date >= report.date : e.date > report.date);
  const i = list.findIndex(holds);
  const until = list[i];
  if (!until) return null;
  const total = (e: Expiry) => (e.iv ** 2 * e.days) / 365;
  const [before, next] = [list.slice(0, i).findLast((e) => e.days >= 2 && (e.date < report.date || report.hour === "na")), list[i + 1]];
  const ordinary = before ? before.iv ** 2 / 365 : next ? (total(next) - total(until)) / (next.days - until.days) : null;
  const extra = ordinary === null || ordinary < 0 ? null : total(until) - ordinary * until.days;
  return { until, day: extra !== null && extra > 0 ? Math.sqrt(extra) : null };
}
/** The month closest to thirty days that has a put and a call with a delta of about 0.25. */
export function skewOf(contracts: readonly Contract[], now: number): OptionsView["skew"] {
  const dates = [...new Set(contracts.map((c) => c.expiry))].map((date) => ({ date, days: daysTo(date, now) })).filter((d) => d.days > 14 && d.days < 70).sort((a, b) => Math.abs(a.days - 30) - Math.abs(b.days - 30));
  for (const { date, days } of dates) {
    const near = (type: "C" | "P") => contracts.filter((c) => c.expiry === date && c.type === type && c.delta !== null && Math.abs(Math.abs(c.delta) - 0.25) < 0.08)
      .sort((a, b) => Math.abs(Math.abs(a.delta!) - 0.25) - Math.abs(Math.abs(b.delta!) - 0.25))[0];
    const [put, call] = [near("P"), near("C")];
    if (put && call) return { date, days, put: put.iv * 100, call: call.iv * 100 };
  }
  return null;
}
/** Yearly standard deviation of the daily changes, in percent. */
export function realized(closes: readonly number[], n = 21): number | null {
  const part = closes.slice(-n - 1);
  if (part.length < n + 1) return null;
  const moves = part.slice(1).map((c, i) => Math.log(c / part[i]!));
  const middle = mean(moves);
  return Math.sqrt(moves.reduce((a, m) => a + (m - middle) ** 2, 0) / (moves.length - 1) * 252) * 100;
}
