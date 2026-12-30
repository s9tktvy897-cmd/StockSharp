import { describe, expect, it, vi } from "vitest";
import { byGrid, toHours, toSeries } from "../../server/sources/energy.ts";
import { YEAR, byYear, meanOf, overYear, summarize, weeks } from "../../src/lib/energy.ts";

vi.mock("@netlify/blobs", () => ({ getStore: () => ({ get: async () => null, setJSON: async () => {} }) }));

describe("electricity", () => {
  it("reads the answers of the EIA, with numbers as text", () => {
    expect(byGrid([{ period: "2027-01-01", respondent: "PJM", value: "2000000" }, { period: "2027-01-02", respondent: "PJM", value: null }])).toEqual({ PJM: { "2027-01-01": 2_000_000 } });
    expect(toHours([{ period: "2027-01-01T05", value: 9 }, { period: "2027-01-01T04", value: "8" }, { period: "x", value: 1 }])).toEqual([{ time: Date.parse("2027-01-01T04:00:00Z"), value: 8 }, { time: Date.parse("2027-01-01T05:00:00Z"), value: 9 }]);
  });
  it("leaves missing days empty, and days that cannot be true", () => {
    const days = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`2027-01-0${i + 1}`, i === 4 ? 9000 : 100 + i]));
    delete days["2027-01-03"];
    expect(toSeries(days, "2027-01-01", "2027-01-10")).toEqual([100, 101, null, 103, null, 105, 106, 107, 108, null]);
  });
  it("compares the same days of the week a year earlier", () => {
    const v = [...Array<number>(YEAR).fill(100), ...Array<number>(YEAR).fill(110)];
    expect(overYear(v, v.length - 1, 7)).toBeCloseTo(10, 8);
    expect(weeks(v, v.length - 1)).toHaveLength(52);
    expect(weeks(v, v.length - 1)[0]).toBeCloseTo(10, 8);
    expect(overYear(v, 100, 7)).toBeNull();
    expect(meanOf([1, null, null, 4, 5], 4, 5)).toBeNull();
    expect(meanOf([1, null, 3, 4, 5], 4, 5)).toBe(3.25);
  });
  it("sums up a series by hand-checked numbers", () => {
    // Four years from 1 January 2023; every day of a year has the same value.
    const start = "2023-01-01";
    const end = Date.parse("2026-11-30");
    const v = Array.from({ length: (end - Date.parse(start)) / 86_400_000 + 1 }, (_, i) => ({ 2023: 90, 2024: 100, 2025: 110, 2026: 121 })[new Date(Date.parse(start) + i * 86_400_000).getUTCFullYear()]!);
    const s = summarize([...v, null], start)!;
    expect(s.last).toBe(121);
    expect(s.week).toBeCloseTo(10, 8);
    expect(s.yearToDate).toBeCloseTo(10, 8);
    expect(s.threeYears).toBeCloseTo(21, 8); // 121 against the mean of 110, 100 and 90
    expect(s.place).toBe(1);
    expect(summarize([null, null], start)).toBeNull();
    const years = byYear(v, start, 7);
    expect(years.map((y) => [y.year, y.values.length])).toEqual([[2023, 365], [2024, 366], [2025, 365], [2026, 334]]);
    expect(years[3]!.values.at(-1)).toBe(121);
  });
});
