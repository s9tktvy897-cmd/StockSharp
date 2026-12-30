import { describe, expect, it, vi } from "vitest";
import { HEAT_REGIONS, type Hot } from "../../shared/signals.ts";
import { byGrid, parsePassengers, toHours, toSeries } from "../../server/sources/energy.ts";
import { countHeat, normalOf, parseHeat, pointsToDraw } from "../../server/sources/heat.ts";
import { YEAR, byYear, meanOf, overYear, summarize, weeks } from "../../src/lib/energy.ts";
import { coordinates, fit, layers, toLat, toLon, toX, toY } from "../../src/lib/tiles.ts";

vi.mock("@netlify/blobs", () => ({ getStore: () => ({ get: async () => null, setJSON: async () => {} }) }));

describe("heat", () => {
  const head = "latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,confidence,version,bright_ti5,frp,daynight";
  const row = (lat: number, lon: number, day: string, time: string, sure: string, frp: number) => `${lat},${lon},300,0.4,0.4,${day},${time},N20,${sure},2.0NRT,290,${frp},N`;
  it("reads the file, without uncertain or old measurements", () => {
    const csv = [head, row(1, 2, "2027-01-02", "5", "high", 10), row(3, 4, "2027-01-02", "1530", "nominal", 5), row(5, 6, "2027-01-02", "1600", "low", 5), row(7, 8, "2027-01-01", "0", "high", 5)].join("\n");
    expect(parseHeat(csv, Date.parse("2027-01-02T00:00:00Z"))).toEqual({ points: [[1, 2, 10], [3, 4, 5]], until: Date.parse("2027-01-02T15:30:00Z") });
    expect(() => parseHeat("<html>")).toThrow(/onleesbaar/);
  });
  it("counts in each area and names a flame once", () => {
    const golf = countHeat([[27, 50, 30], [27.01, 50.01, 25], [25, 52, 9.4], [0, 0, 99]]).find((r) => r.id === "golf");
    expect(golf).toEqual({ id: "golf", count: 3, power: 64, top: [[27, 50, 30], [25, 52, 9.4]] });
  });
  it("draws weak points in an area too, and no point twice", () => {
    const points: Hot[] = [[0, -30, 90], [27, 50, 80], [27.5, 50, 1], [28, 50, 0.5], [0, -31, 2]];
    expect(pointsToDraw(points, 2, 2)).toEqual([[0, -30, 90], [27, 50, 80], [27.5, 50, 1]]);
  });
  it("knows what is normal only after a week, and leaves today out", () => {
    const days = Object.fromEntries([5, 1, 9, 3, 7, 2, 1000].map((n, i) => [`2027-01-0${i + 1}`, { golf: n }]));
    expect(normalOf(days, "golf", "2027-01-08")).toEqual({ normal: 5, days: 7 });
    expect(normalOf(days, "golf", "2027-01-07")).toEqual({ normal: null, days: 6 });
    expect(normalOf({}, "golf", "2027-01-07")).toEqual({ normal: null, days: 0 });
  });
  it("has areas that are real boxes with their own name", () => {
    for (const { box: [w, s, e, n] } of HEAT_REGIONS) expect(w < e && s < n && s > -90 && n < 90).toBe(true);
    expect(new Set(HEAT_REGIONS.map((r) => r.id)).size).toBe(HEAT_REGIONS.length);
  });
});

describe("map", () => {
  it("goes from a place to the map and back", () => {
    expect([toX(0), toY(0), toX(-180), toX(180)]).toEqual([0.5, 0.5, 0, 1]);
    expect(toLat(toY(52.37))).toBeCloseTo(52.37, 8);
    expect(toLon(toX(4.9))).toBeCloseTo(4.9, 8);
    // 85.0511 degrees is the known edge of this kind of map.
    expect(toLat(0)).toBeCloseTo(85.0511, 3);
  });
  it("fits an area between the lists", () => {
    const even = fit([40, 20, 50, 30], 1400, 800);
    const moved = fit([40, 20, 50, 30], 1400, 800, 300, 0);
    expect(even.x).toBeCloseTo(toX(45), 8);
    expect(moved.x).toBeLessThan(even.x);
    expect(even.zoom).toBeGreaterThan(3);
  });
  it("writes a place in degrees and asks for days that are complete", () => {
    expect(coordinates(25.25, 51.5333)).toBe("25°15'N 51°32'O");
    expect(coordinates(-1.9999, -45.7)).toBe("2°00'Z 45°42'W");
    const [night, before, day] = layers(Date.parse("2027-01-10T12:00:00Z"));
    expect([night!.day, before!.day, day!.day]).toEqual(["2027-01-07", "2026-01-08", "2027-01-09"]);
    expect(night!.url(5, 20, 13)).toBe("https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_GapFilled_BRDF_Corrected_DayNightBand_Radiance/default/2027-01-07/GoogleMapsCompatible_Level8/5/13/20.png");
  });
});

describe("electricity and passengers", () => {
  it("reads the table of the TSA", () => {
    expect(parsePassengers('<tr><td class="x">12/9/2026</td> <td class="x"> 2,744,738 </td></tr><tr><td>1/2/2026</td><td></td></tr>')).toEqual({ "2026-12-09": 2_744_738 });
  });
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
