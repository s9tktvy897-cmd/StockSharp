import { describe, expect, it } from "vitest";
import type { Day } from "../../src/lib/analysis";
import { cone, factors, pairs, quantile, riskOf, spread, testRules, worstFall } from "../../src/lib/quant";

const date = (i: number) => new Date(Date.UTC(2020, 0, 1) + i * 86_400_000).toISOString().slice(0, 10);
/** Days that open at the close before. */
const closes = (list: number[]): Day[] => list.map((close, i) => ({ day: date(i), open: list[i - 1] ?? close, high: close, low: close, close, volume: 1, vwap: null }));
const walk = (moves: number[], from = 100) => closes(moves.reduce((l, m) => [...l, l.at(-1)! * (1 + m / 100)], [from]));
const noise = (n: number, seed: number, size = 1) => Array.from({ length: n }, (_, i) => size * (Math.sin(i * seed) + Math.cos(i * seed * 1.7)));

describe("risk", () => {
  it("works out a series that was calculated by hand", () => {
    // Up 2% and down 1% in turn: the average is 0.5%, every day lies 1.5% from it.
    const moves = Array.from({ length: 100 }, (_, i) => (i % 2 ? -1 : 2));
    const r = riskOf(walk(moves), null, 0)!;
    const sd = Math.sqrt((100 * 1.5 ** 2) / 99);
    expect(r.volatility).toBeCloseTo(sd * Math.sqrt(252), 6);
    expect(r.sharpe).toBeCloseTo((0.5 / sd) * Math.sqrt(252), 6);
    expect(r.sortino).toBeCloseTo((0.5 / Math.sqrt(0.5)) * Math.sqrt(252), 6);
    expect(r.growth).toBeCloseTo(((1.02 * 0.99) ** (50 * 252 / 100) - 1) * 100, 6);
    expect([r.var95, r.shortfall95, r.up, r.worstDay, r.bestDay].map((v) => Number(v.toFixed(6)))).toEqual([1, 1, 50, -1, 2]);
    expect(r.worst.depth).toBeCloseTo(-1, 6);
    expect(r.skew).toBeCloseTo(0, 6);
    expect(r.echo).toBeLessThan(-0.99);
  });
  it("measures how much a share moves with the market", () => {
    const market = noise(300, 0.7);
    const r = riskOf(walk(market.map((m) => m * 1.5)), walk(market), 4)!;
    expect(r.beta).toBeCloseTo(1.5, 6);
    expect(r.correlation).toBeCloseTo(1, 6);
  });
  it("finds the deepest fall and its days, and refuses a short history", () => {
    expect(worstFall(closes([100, 120, 90, 110, 60, 130, 100]))).toEqual({ depth: -50, from: date(1), to: date(4) });
    expect(riskOf(closes([1, 2, 3]), null, 0)).toBeNull();
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
  });
  it("counts every day once in the spread", () => {
    const list = [...noise(200, 0.9), 40, -40];
    const bins = spread(list);
    expect(bins.reduce((a, b) => a + b.count, 0)).toBe(202);
    expect([bins[0]!.count, bins.at(-1)!.count].every((n) => n >= 1)).toBe(true);
  });
});

describe("cone", () => {
  it("starts at the price, widens, leans to no side, and is the same each time", () => {
    const days = walk(noise(300, 0.7).map((m) => m + 0.4)); // a strong year must not become a forecast
    const c = cone(days, 20, 10)!;
    const price = days.at(-1)!.close;
    expect(c.bands[0]).toEqual([price, price, price, price, price]);
    expect(c.bands).toHaveLength(21);
    expect(Math.abs(c.bands[20]![2]! / price - 1)).toBeLessThan(0.02);
    expect(c.bands[20]![4]! - c.bands[20]![0]!).toBeGreaterThan(c.bands[5]![4]! - c.bands[5]![0]!);
    expect(c.touchUp).toBeGreaterThanOrEqual(c.up);
    expect(c.touchDown).toBeGreaterThanOrEqual(c.down);
    expect(cone(days, 20, 10)).toEqual(c);
    expect(cone(days.slice(0, 50), 20, 10)).toBeNull();
  });
});

describe("rules", () => {
  it("holding gives the return of the share, less one purchase", () => {
    const days = walk(noise(500, 0.6));
    const hold = testRules(days, 0.5)!.tests[0]!;
    // It buys at the first opening after the start, which is the close before it here.
    expect(hold.total).toBeCloseTo((days.at(-1)!.close / days[252]!.close) * 0.995 * 100 - 100, 6);
    expect([hold.trades, hold.inside]).toEqual([1, 100]);
    expect((1 + hold.halves[0] / 100) * (1 + hold.halves[1] / 100)).toBeCloseTo(1 + hold.total / 100, 8);
  });
  it("decides without knowing the next day", () => {
    const days = walk(noise(600, 0.37, 1.5));
    const all = testRules(days, 0.1)!;
    const early = testRules(days.slice(0, 500), 0.1)!;
    all.tests.forEach((t, i) => expect(t.line.slice(0, early.days.length)).toEqual(early.tests[i]!.line));
  });
  it("trades at the opening after the signal, so a jump overnight is missed", () => {
    // Falls slowly for a long time, then jumps far above the average overnight and stays there.
    const days = closes([...Array.from({ length: 380 }, (_, i) => 200 - i * 0.2), 300, 300, 300, 300]);
    days[380] = { ...days[380]!, open: 300 };
    const trend = testRules(days, 0)!.tests.find((t) => t.id === "trend")!;
    expect(trend.trades).toBe(1);
    expect(trend.total).toBeCloseTo(0, 8);
  });
  it("buys a dip and sells after the recovery", () => {
    const flat = Array.from({ length: 300 }, (_, i) => 100 + (i % 2));
    const down = Array.from({ length: 15 }, (_, i) => 99 - i * 2);
    const up = Array.from({ length: 100 }, (_, i) => 72 + i);
    const dip = testRules(closes([...flat, ...down, ...up]), 0)!.tests.find((t) => t.id === "dip")!;
    expect(dip.trades).toBe(2);
    expect(testRules(closes(flat), 0)).toBeNull();
  });
});

describe("shares among each other", () => {
  const series = new Map<string, Day[]>([
    ["UP", walk(noise(260, 0.7, 0.3).map((m) => m + 0.3))], ["FLAT", walk(noise(260, 0.8, 0.5))], ["DOWN", walk(noise(260, 0.9, 2).map((m) => m - 0.3))], ["MID", walk(noise(260, 1.1, 0.8).map((m) => m + 0.1))], ["NEW", walk(noise(40, 1))],
  ]);
  it("puts the steady riser first and leaves out a short history", () => {
    const rows = factors(series, [...series.keys()], null);
    expect([rows[0]!.symbol, rows.at(-1)!.symbol, rows.length]).toEqual(["UP", "DOWN", 4]);
    expect([rows[0]!.score, rows.at(-1)!.score]).toEqual([100, 0]);
    expect(factors(series, ["UP", "FLAT"], null)).toEqual([]);
  });
  it("finds a pair that drifted apart", () => {
    const base = noise(200, 0.7);
    const twin = base.map((m, i) => (i > 194 ? m + 2 : m + (i % 2 ? 0.1 : -0.1)));
    const found = pairs(new Map([["A", walk(base)], ["B", walk(twin)], ["C", walk(noise(200, 1.9))]]), ["A", "B", "C"]);
    expect(found).toHaveLength(1);
    expect([found[0]!.a, found[0]!.b]).toEqual(["A", "B"]);
    expect(found[0]!.z).toBeLessThan(-2);
  });
});
