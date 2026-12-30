import { describe, expect, it } from "vitest";
import { bollinger } from "../../src/lib/indicators";
import { isDrawing } from "../../src/lib/drawings";
import { atr, coneOf, historyOf, keepOrder, outcomeOf, planOf, sharesFor, snap, startPosition } from "../../src/lib/position";

const candle = (time: number, low: number, high: number, close = (low + high) / 2) => ({ time, open: close, low, high, close, volume: 1 });
const points = (entry: number, target: number, stop: number, until = 10) => [{ time: 0, price: entry }, { time: until, price: target }, { time: 0, price: stop }];

describe("a position", () => {
  it("compares what can be won with what can be lost", () => {
    const plan = planOf(points(100, 120, 90));
    expect(plan).toMatchObject({ reward: 20, risk: 10, ratio: 2, rewardPct: 20, riskPct: 10 });
    expect(plan.breakEven).toBeCloseTo(33.333);
  });
  it("buys no more shares than the loss allows", () => {
    expect(sharesFor(10_000, 1, 3)).toBe(33);
    expect(sharesFor(10_000, 1, 0.1)).toBe(1000);
    expect(sharesFor(0, 1, 3)).toBe(0);
    expect(sharesFor(Number.NaN, 1, 3)).toBe(0);
  });
  it("keeps target and stop on their own side of the entry", () => {
    expect(keepOrder("long", points(100, 90, 110, -5), 1).map((p) => p.price)).toEqual([100, 100.01, 99.99]);
    expect(keepOrder("short", points(100, 90, 110), 1).map((p) => p.price)).toEqual([100, 90, 110]);
    expect(keepOrder("long", points(100, 120, 90, -5), 1)[1]!.time).toBe(1);
  });
  it("starts with distances that fit the share", () => {
    const list = Array.from({ length: 20 }, (_, i) => candle(i, 99, 101));
    expect(atr(list)).toBe(2);
    expect(startPosition("short", { time: 19, price: 100 }, list, 1).map((p) => p.price)).toEqual([100, 92, 104]);
  });
  it("tells what happened, and admits when a candle does not say it", () => {
    const start = candle(0, 99, 101);
    const p = points(100, 110, 95);
    expect(outcomeOf("long", p, [start, candle(1, 99, 105), candle(2, 104, 111)])).toEqual({ state: "doel", time: 2 });
    expect(outcomeOf("long", p, [start, candle(1, 94, 105)])).toEqual({ state: "stop", time: 1 });
    expect(outcomeOf("long", p, [start, candle(1, 94, 112)])).toEqual({ state: "onbekend", time: 1 });
    expect(outcomeOf("long", p, [candle(0, 101, 103), candle(1, 102, 111)])).toEqual({ state: "wacht" });
    expect(outcomeOf("long", p, [start, candle(1, 99, 101)])).toEqual({ state: "loopt" });
    expect(outcomeOf("long", p, [start, candle(1, 99, 101), candle(11, 99, 120)])).toEqual({ state: "verlopen" });
    expect(outcomeOf("short", points(100, 90, 105), [start, candle(1, 89, 101)])).toEqual({ state: "doel", time: 1 });
  });
});

describe("the past as a yardstick", () => {
  it("counts how often a move happened before", () => {
    // Up 1% every candle: a target of 2% is always reached in 3 candles, a stop never.
    const rising = Array.from({ length: 200 }, (_, i) => candle(i, 100 * 1.01 ** i, 100 * 1.01 ** i));
    expect(historyOf(rising, 2, -2, 3)).toEqual({ count: 197, target: 100, stop: 0, neither: 0 });
    expect(historyOf(rising, -2, 2, 3)).toMatchObject({ target: 0, stop: 100 });
    expect(historyOf(rising, 50, null, 3)).toMatchObject({ neither: 100 });
    expect(historyOf(rising.slice(0, 50), 2, -2, 3)).toBeNull();
  });
  it("counts a candle that touches both sides as a loss", () => {
    const wild = Array.from({ length: 150 }, (_, i) => candle(i, 90, 110, 100));
    expect(historyOf(wild, 5, -5, 5)).toMatchObject({ target: 0, stop: 100 });
  });
  it("draws the band from counted moves", () => {
    const still = Array.from({ length: 200 }, (_, i) => candle(i, 100, 100));
    expect(coneOf(still).at(-1)).toEqual({ bars: 30, low95: 100, low68: 100, high68: 100, high95: 100 });
    const zigzag = Array.from({ length: 301 }, (_, i) => candle(i, 1, 200, i % 2 ? 110 : 100));
    const [one] = coneOf(zigzag);
    expect(one!.low68).toBeCloseTo(100 / 1.1);
    expect(one!.high68).toBeCloseTo(110);
    expect(coneOf(still.slice(0, 100))).toEqual([]);
  });
});

it("snaps to a price of the candle only when near", () => {
  const c = { time: 0, open: 10, high: 14, low: 8, close: 12, volume: 1 };
  expect(snap(13.8, c, 0.5)).toBe(14);
  expect(snap(13, c, 0.5)).toBe(13);
  expect(snap(13, undefined, 9)).toBe(13);
});

it("refuses a drawing that is damaged", () => {
  const good = { id: "a", kind: "trend", points: [{ time: 1, price: 2 }, { time: 2, price: 3 }] };
  expect(isDrawing(good)).toBe(true);
  expect(isDrawing({ ...good, kind: "long" })).toBe(false);
  expect(isDrawing({ ...good, kind: "toString" })).toBe(false);
  expect(isDrawing({ ...good, points: [null, null] })).toBe(false);
  expect(isDrawing(null)).toBe(false);
});

it("puts the Bollinger bands two standard deviations around the average", () => {
  const bands = bollinger([2, 4, 4, 4, 5, 5, 7, 9], 8);
  expect(bands.slice(0, 7).every((b) => b === null)).toBe(true);
  expect(bands[7]).toEqual({ upper: 9, middle: 5, lower: 1 });
});
