import { describe, expect, it } from "vitest";
import { type Alert, checkAlert, rearm } from "../../src/lib/alerts";
import type { Candle } from "../../src/lib/candles";
import { parseCommand } from "../../src/lib/commands";
import { duration, num, parseNumber, pct, price } from "../../src/lib/format";
import { ema, macd, rsi } from "../../src/lib/indicators";
import { type InsiderTrade, buyingCluster, classify, perDay } from "../../src/lib/insiders";
import { type Transaction, dayResultUsd, positions, valuate } from "../../src/lib/portfolio";
import { subsolarPoint } from "../../src/lib/sun";
import { anchoredVwap, periodVwap, relativeVolume, volumeProfile } from "../../src/lib/vwap";

const candle = (iso: string, p: number, volume: number): Candle => ({
  time: Date.parse(iso), open: p, high: p + 1, low: p - 1, close: p, volume,
});

describe("VWAP, checked by hand", () => {
  // Typical prices 10, 12, 11 with volumes 100, 300, 100.
  // VWAP: 10; 4600/400 = 11.5; 5700/500 = 11.4
  // Variance 2: (100 x 2.25 + 300 x 0.25)/400 = 0.75
  // Variance 3: (100 x 1.96 + 300 x 0.36 + 100 x 0.16)/500 = 0.64, so sd = 0.8
  const day = [
    candle("2027-01-12T14:30:00Z", 10, 100),
    candle("2027-01-12T14:35:00Z", 12, 300),
    candle("2027-01-12T14:40:00Z", 11, 100),
  ];
  it("gives the average and the standard deviation", () => {
    const out = periodVwap(day, "day");
    expect(out.map((p) => p.vwap)).toEqual([10, 11.5, expect.closeTo(11.4, 10)]);
    expect(out[0]!.sd).toBe(0);
    expect(out[1]!.sd).toBeCloseTo(Math.sqrt(0.75), 10);
    expect(out[2]!.sd).toBeCloseTo(0.8, 10);
  });
  it("starts again on a new day, but not within the same week", () => {
    const two = [...day, candle("2027-01-13T14:30:00Z", 20, 100)];
    expect(periodVwap(two, "day").at(-1)!.vwap).toBe(20);
    expect(periodVwap(two, "week").at(-1)!.vwap).toBeCloseTo(7700 / 600, 10);
    const nextWeek = [...two, candle("2027-01-19T14:30:00Z", 30, 100)];
    expect(periodVwap(nextWeek, "week").at(-1)!.vwap).toBe(30);
    expect(periodVwap(nextWeek, "month").at(-1)!.vwap).toBeCloseTo(10700 / 700, 10);
  });
  it("anchors at the chosen candle", () => {
    const out = anchoredVwap(day, day[1]!.time);
    expect(out).toHaveLength(2);
    expect(out[1]!.vwap).toBeCloseTo((12 * 300 + 11 * 100) / 400, 10);
    expect(out[1]!.sd).toBeCloseTo(Math.sqrt((300 * 0.0625 + 100 * 0.5625) / 400), 10);
  });
  it("ignores candles without volume", () => {
    expect(anchoredVwap([candle("2027-01-12T14:30:00Z", 10, 0)], 0)).toEqual([]);
  });
  it("keeps all volume in the profile", () => {
    const rows = volumeProfile(day, 7);
    expect(rows.reduce((s, r) => s + r.volume, 0)).toBeCloseTo(500, 8);
  });
  it("compares volume up to the same minute only", () => {
    const list = [
      candle("2027-01-11T14:30:00Z", 10, 100),
      candle("2027-01-11T20:00:00Z", 10, 9000),
      candle("2027-01-12T14:30:00Z", 10, 250),
    ];
    expect(relativeVolume(list)).toEqual({ ratio: 2.5, days: 1 });
    expect(relativeVolume(list.slice(2))).toBeNull();
  });
});

describe("indicators", () => {
  it("EMA starts from the simple average", () => {
    expect(ema([1, 2, 3, 4], 3)).toEqual([null, null, 2, 3]);
  });
  it("RSI with length 2, by hand", () => {
    // changes +1, -1, +2: averages 0.5/0.5 = 50; then 1.25/0.25 gives 83.33
    const out = rsi([10, 11, 10, 12], 2);
    expect(out[2]).toBe(50);
    expect(out[3]).toBeCloseTo(83.3333, 3);
    expect(rsi([1, 2, 3], 2)[2]).toBe(100);
  });
  it("MACD of a flat price is zero and waits for enough data", () => {
    const out = macd(Array.from({ length: 40 }, () => 5));
    expect(out[24]!.macd).toBeNull();
    expect(out[25]).toMatchObject({ macd: 0, signal: null });
    expect(out[33]).toEqual({ macd: 0, signal: 0, histogram: 0 });
  });
});

const tx = (over: Partial<Transaction>): Transaction => ({
  id: "x", symbol: "NVDA", side: "buy", quantity: 10, price: 100, fee: 0, currency: "USD", date: "2027-01-04", usdPerEur: 1.25, ...over,
});

describe("portfolio", () => {
  it("average price with costs, and a partial sale", () => {
    const list = [
      tx({ fee: 10 }), // 1010
      tx({ price: 200, fee: 10, date: "2027-01-05" }), // 2010 -> average 151
      tx({ side: "sell", quantity: 5, price: 250, fee: 5, date: "2027-01-06" }),
    ];
    const [p] = positions(list);
    expect(p!.averageUsd).toBeCloseTo(151, 10);
    expect(p!.quantity).toBe(15);
    expect(p!.costUsd).toBeCloseTo(2265, 10);
    expect(p!.realizedUsd).toBeCloseTo(1245 - 755, 10);
  });
  it("splits the euro result into price and currency", () => {
    const [p] = positions([tx({})]); // $1000 = EUR 800
    const v = valuate(p!, 110, 1.1); // $1100 = EUR 1000
    expect(v.unrealizedUsd).toBeCloseTo(100, 10);
    expect(v.unrealizedEur).toBeCloseTo(200, 10);
    expect(v.priceEffectEur).toBeCloseTo(100 / 1.1, 10);
    expect(v.priceEffectEur + v.currencyEffectEur).toBeCloseTo(v.unrealizedEur, 10);
  });
  it("accepts a purchase in euros", () => {
    const [p] = positions([tx({ currency: "EUR", price: 80, fee: 8 })]);
    expect(p!.costEur).toBe(808);
    expect(p!.costUsd).toBe(1010);
  });
  it("sorts by date, refuses selling too much, and closes to exactly zero", () => {
    const sell = tx({ side: "sell", date: "2027-01-05" });
    expect(positions([sell, tx({})])[0]).toMatchObject({ quantity: 0, costUsd: 0, averageUsd: 0 });
    expect(() => positions([tx({}), { ...sell, quantity: 11 }])).toThrow(/meer NVDA/);
    const dust = [tx({ quantity: 0.1 }), tx({ quantity: 0.2 }), tx({ side: "sell", quantity: 0.3, date: "2027-01-05" })];
    expect(positions(dust)[0]!.quantity).toBe(0);
  });
  it("a split changes the number of shares, not the cost", () => {
    const [p] = positions([tx({}), tx({ side: "split", quantity: 4, date: "2027-01-05" })]);
    expect(p).toMatchObject({ quantity: 40, costUsd: 1000, averageUsd: 25 });
  });
  it("day result counts a purchase today from its own price", () => {
    const list = [tx({}), tx({ quantity: 5, price: 108, date: "2027-01-05" })];
    // 10 x (110 - 105) + 5 x (110 - 108)
    expect(dayResultUsd(list, "NVDA", "2027-01-05", 110, 105)).toBeCloseTo(60, 10);
  });
});

describe("alerts", () => {
  const base: Alert = { id: "1", symbol: "NVDA", rule: "above", level: 150, createdAt: 0 };
  it("goes off once and stays quiet afterwards", () => {
    let a = checkAlert(base, { price: 149.99, at: 1 });
    expect(a).toBe(base);
    a = checkAlert(a, { price: 150, at: 2 });
    expect(a).toMatchObject({ triggeredAt: 2, triggeredPrice: 150 });
    expect(checkAlert(a, { price: 140, at: 3 })).toBe(a);
    expect(checkAlert(a, { price: 160, at: 4 })).toBe(a);
    expect(checkAlert(rearm(a), { price: 160, at: 5 }).triggeredAt).toBe(5);
  });
  it("day move works both ways and needs a previous close", () => {
    const move: Alert = { ...base, rule: "move", level: 5 };
    expect(checkAlert(move, { price: 94, previousClose: 100, at: 1 }).triggeredAt).toBe(1);
    expect(checkAlert(move, { price: 104, previousClose: 100, at: 1 })).toBe(move);
    expect(checkAlert(move, { price: 200, at: 1 })).toBe(move);
  });
  it("VWAP alert needs a real crossing", () => {
    let a: Alert = { ...base, rule: "vwap", level: 0 };
    a = checkAlert(a, { price: 11, vwap: 10, at: 1 });
    expect(a.triggeredAt).toBeUndefined();
    a = checkAlert(a, { price: 10, vwap: 10, at: 2 });
    a = checkAlert(a, { price: 9, vwap: 10, at: 3 });
    expect(a.triggeredAt).toBe(3);
  });
});

describe("insider trades", () => {
  it("tells real purchases from options, tax and planned sales", () => {
    expect(["P", "S", "M", "A", "F", "G", "J"].map((c) => classify(c))).toEqual(
      ["aankoop", "verkoop", "optie", "toekenning", "belasting", "schenking", "overig"]);
    expect(classify("S", true)).toBe("geplande verkoop");
  });
  it("sees a cluster only with different people, real purchases and recent dates", () => {
    const t = (owner: string, date: string, code = "P"): InsiderTrade => ({
      owner, date, code, role: "", planned: false, shares: 1, price: 1, filedAt: date, url: "",
    });
    expect(buyingCluster([t("A", "2027-01-10"), t("B", "2027-01-20")], "2027-01-31")).toEqual(["A", "B"]);
    expect(buyingCluster([t("A", "2027-01-10"), t("A", "2027-01-20")], "2027-01-31")).toEqual([]);
    expect(buyingCluster([t("A", "2027-01-10"), t("B", "2027-01-20", "M")], "2027-01-31")).toEqual([]);
    expect(buyingCluster([t("A", "2026-12-10"), t("B", "2027-01-20")], "2027-01-31")).toEqual([]);
  });
});

describe("commands", () => {
  it.each([
    ["nvda", { kind: "symbol", symbol: "NVDA" }],
    ["brk-b", { kind: "symbol", symbol: "BRK.B" }],
    ["NVDA 1d", { kind: "timeframe", symbol: "NVDA", timeframe: "1D" }],
    ["NVDA 1m", { kind: "timeframe", symbol: "NVDA", timeframe: "1m" }],
    ["NVDA 1M", { kind: "timeframe", symbol: "NVDA", timeframe: "1M" }],
    ["NVDA 4h", { kind: "timeframe", symbol: "NVDA", timeframe: "4u" }],
    ["NVDA NIEUWS", { kind: "tab", symbol: "NVDA", tab: "nieuws" }],
    ["NVDA RATINGS", { kind: "tab", symbol: "NVDA", tab: "analisten" }],
    ["NVDA WAAROM", { kind: "tab", symbol: "NVDA", tab: "waarom" }],
    ["NVDA VWAP", { kind: "vwap", symbol: "NVDA" }],
    ["VS NVDA AMD", { kind: "compare", symbols: ["NVDA", "AMD"] }],
    ["VS", { kind: "symbol", symbol: "VS" }],
    ["ADD AAPL", { kind: "add", symbol: "AAPL" }],
    ["ALERT NVDA > 150", { kind: "alert", symbol: "NVDA", rule: "above", level: 150 }],
    ["alert nvda<1.234,50", { kind: "alert", symbol: "NVDA", rule: "below", level: 1234.5 }],
    ["ALERT NVDA 5%", { kind: "alert", symbol: "NVDA", rule: "move", level: 5 }],
    ["PORT", { kind: "screen", screen: "portefeuille" }],
    ["$PORT", { kind: "symbol", symbol: "PORT" }],
    ["HEAT", { kind: "screen", screen: "heatmap" }],
    ["help", { kind: "help" }],
  ])("%s", (input, expected) => expect(parseCommand(input)).toEqual(expected));
  it.each(["", "ALERT NVDA", "ALERT NVDA > abc", "ALERT NVDA > 0", "VS NVDA", "VS NVDA NVDA", "TOOLONG", "NVDA FOO", "NVDA CONSTRUCTOR", "123"])(
    "explains what is wrong with %j", (input) => expect(parseCommand(input).kind).toBe("error"));
});

describe("Dutch notation", () => {
  it("writes numbers", () => {
    expect(num(1234.56)).toBe("1.234,56");
    expect(pct(-1.234)).toBe("\u22121,23%");
    expect(pct(0.001)).toBe("0,00%");
    expect([price(0.1234), price(null), price(Number.NaN)]).toEqual(["0,1234", "–", "–"]);
    expect(duration(93_784_000)).toBe("1d 02u 03m");
  });
  it("reads numbers", () => {
    expect(["1.234,56", "1234,5", "150.5", "1.234", "12a", "1,2,3"].map(parseNumber)).toEqual([1234.56, 1234.5, 150.5, 1234, null, null]);
  });
});

it("puts the sun near Greenwich at noon, north in June and south in December", () => {
  const [lon, lat] = subsolarPoint(Date.parse("2027-06-21T12:00:00Z"));
  expect(Math.abs(lon)).toBeLessThan(2);
  expect(lat).toBeCloseTo(23.4, 0);
  expect(subsolarPoint(Date.parse("2027-12-21T12:00:00Z"))[1]).toBeCloseTo(-23.4, 0);
});

describe("insider trades per day", () => {
  it("joins the parts of one sale with the average price, and keeps people and kinds apart", () => {
    const t = (owner: string, code: string, shares: number, price: number | null): InsiderTrade => ({ owner, code, shares, price, role: "", planned: false, date: "2026-09-18", filedAt: "2026-09-20", url: "" });
    // (100 x 10 + 300 x 20) / 400 = 17.5
    expect(perDay([t("A", "S", -100, 10), t("A", "S", -300, 20), t("B", "S", -5, 9), t("A", "G", -7, null)]).map((r) => [r.owner, r.code, r.shares, r.price, r.parts]))
      .toEqual([["A", "S", -400, 17.5, 2], ["B", "S", -5, 9, 1], ["A", "G", -7, null, 1]]);
  });
});
