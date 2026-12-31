import { describe, expect, it } from "vitest";
import { readConfig, readGrid, withVwap } from "../../src/chart/config";
import { distanceTo, fibPrices, timeToIndex } from "../../src/lib/drawings";

describe("drawings", () => {
  it("places Fibonacci levels between the end (0%) and the start (100%) of a move", () => {
    const levels = fibPrices(100, 200);
    expect(levels[0]).toEqual({ level: 0, price: 200 });
    expect(levels.find((l) => l.level === 0.618)!.price).toBeCloseTo(138.2);
    expect(levels.at(-1)!.price).toBe(100);
  });
  it("keeps a moment in place on another scale, also outside the candles", () => {
    const times = [0, 10, 20, 50];
    expect(timeToIndex(times, 10)).toBe(1);
    expect(timeToIndex(times, 35)).toBe(2.5);
    expect(timeToIndex([0, 10, 20], 40)).toBe(4);
    expect(timeToIndex([0, 10, 20], -10)).toBe(-1);
    expect(timeToIndex([], 5)).toBeNull();
  });
  it("measures the distance to a piece of line, not to the endless line", () => {
    expect(distanceTo(5, 3, [0, 0], [10, 0])).toBe(3);
    expect(distanceTo(13, 4, [0, 0], [10, 0])).toBe(5);
  });
});

describe("saved chart choices", () => {
  it("survive nonsense from an old backup", () => {
    expect(readConfig({ tf: "7x", style: 3, ema: "ja", rsi: true })).toMatchObject({ tf: "1D", style: "candles", ema: true, rsi: true });
    expect(readGrid({ count: 3, cells: "x" })).toMatchObject({ count: 1, mode: "live" });
    expect(readGrid(null).cells).toHaveLength(4);
  });
  it("switching the VWAP on leaves a daily chart, where it means nothing", () => {
    expect(withVwap(readConfig({ tf: "1D" }), "day")).toEqual({ vwap: "day", tf: "5m" });
    expect(withVwap(readConfig({ tf: "15m" }), "day")).toEqual({ vwap: "day" });
  });
});
