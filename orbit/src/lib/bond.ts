import type { CurvePoint } from "../../shared/macro";

/** An American company bond: interest twice a year, and months of thirty days (30/360). Prices are per 100 of face value. */
export type Bond = { settle: string; maturity: string; /** Percent per year. */ coupon: number };

const parts = (iso: string) => iso.split("-").map(Number) as [number, number, number];
export function days360(from: string, to: string): number {
  const [[y1, m1, d1], [y2, m2, d2]] = [parts(from), parts(to)];
  const start = Math.min(d1, 30);
  return (y2 - y1) * 360 + (m2 - m1) * 30 + ((d2 === 31 && start === 30 ? 30 : d2) - start);
}
/** How far the next interest payment is, as part of half a year, and how many payments follow. */
function schedule({ settle, maturity }: Bond): { part: number; count: number } | null {
  const days = days360(settle, maturity);
  if (!(days > 0)) return null;
  const count = Math.ceil(days / 180);
  return { count, part: days / 180 - (count - 1) };
}
export const accrued = (bond: Bond): number => { const s = schedule(bond); return s ? (bond.coupon / 2) * (1 - s.part) : 0; };

/** The price without the interest since the last payment, for a yield in percent per year. */
export function priceOf(bond: Bond, yieldPct: number): number {
  const s = schedule(bond);
  if (!s) return Number.NaN;
  const step = 1 + yieldPct / 200;
  let sum = 0;
  for (let k = 0; k < s.count; k++) sum += (bond.coupon / 2 + (k === s.count - 1 ? 100 : 0)) / step ** (s.part + k);
  return sum - accrued(bond);
}
/** The yield to maturity in percent. A higher yield always means a lower price, so halving the space finds it. */
export function yieldOf(bond: Bond, price: number): number | null {
  if (!schedule(bond) || !(price > 0) || !(bond.coupon >= 0)) return null;
  let [low, high] = [-90, 400];
  if (priceOf(bond, low) < price || priceOf(bond, high) > price) return null;
  for (let i = 0; i < 80; i++) {
    const middle = (low + high) / 2;
    if (priceOf(bond, middle) > price) low = middle; else high = middle;
  }
  return (low + high) / 2;
}
/** By how many percent the price falls when the yield rises one percentage point. */
export function duration(bond: Bond, yieldPct: number): number {
  const [up, down, now] = [priceOf(bond, yieldPct + 0.01), priceOf(bond, yieldPct - 0.01), priceOf(bond, yieldPct) + accrued(bond)];
  return ((down - up) / 0.02 / now) * 100;
}
export const yearsOf = (bond: Bond): number => days360(bond.settle, bond.maturity) / 360;
/** The yield of the government for the same time, on a straight line between the two nearest points. */
export function onCurve(points: readonly CurvePoint[], years: number): number | null {
  const [first, last] = [points[0], points.at(-1)];
  if (!first || !last) return null;
  if (years <= first.years) return first.value;
  if (years >= last.years) return last.value;
  const i = points.findIndex((p) => p.years >= years);
  const [a, b] = [points[i - 1]!, points[i]!];
  return a.value + ((b.value - a.value) * (years - a.years)) / (b.years - a.years);
}
