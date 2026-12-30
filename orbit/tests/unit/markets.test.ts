import { describe, expect, it, vi } from "vitest";
import { compare, matchFunds, parseTable } from "../../server/sources/funds.ts";
import { parseIndex, readDeal } from "../../server/sources/deals.ts";
import { debtHolders, fearNow, priceNow, yearOfTrade } from "../../server/sources/economy.ts";
import { busiest, isBlock } from "../../server/sources/blocks.ts";
import { accrued, days360, duration, onCurve, priceOf, yieldOf } from "../../src/lib/bond.ts";
import { GLOSSARY, findTerms } from "../../src/lib/glossary.ts";
import { impact } from "../../src/lib/tape.ts";
import { parseCommand } from "../../src/lib/commands.ts";
import { places } from "../../src/lib/relationMap.ts";
import { room } from "../../src/lib/deals.ts";

vi.mock("@netlify/blobs", () => ({ getStore: () => ({ get: async () => null, setJSON: async () => {} }) }));

describe("funds", () => {
  const row = (name: string, cusip: string, value: number, shares: number, extra = "", type = "SH") => `<ns1:infoTable><ns1:nameOfIssuer>${name}</ns1:nameOfIssuer><ns1:cusip>${cusip}</ns1:cusip><ns1:value>${value}</ns1:value><ns1:shrsOrPrnAmt><ns1:sshPrnamt>${shares}</ns1:sshPrnamt><ns1:sshPrnamtType>${type}</ns1:sshPrnamtType></ns1:shrsOrPrnAmt>${extra}</ns1:infoTable>`;
  it("adds the rows of one share, keeps options apart and leaves out bonds", () => {
    const list = parseTable(`<x>${row("A &amp; B", "00000000A", 1000, 10)}${row("A &amp; B", "00000000a", 500, 5)}${row("A &amp; B", "00000000A", 70, 1, "<ns1:putCall>Put</ns1:putCall>")}${row("BOND", "00000000B", 9, 9, "", "PRN")}</x>`);
    expect(list).toEqual([{ cusip: "00000000A", name: "A & B", option: null, value: 1500, shares: 15 }, { cusip: "00000000A", name: "A & B", option: "put", value: 70, shares: 1 }]);
  });
  it("reads values that a fund wrote in thousands", () => {
    expect(parseTable(row("A", "00000000A", 53, 1000) + row("B", "00000000B", 200, 1000) + row("C", "00000000C", 90, 1000)).map((h) => h.value)).toEqual([53_000, 200_000, 90_000]);
  });
  it("compares two quarters: new, changed, gone, and split", () => {
    const h = (cusip: string, value: number, shares: number) => ({ cusip, name: cusip, option: null, value, shares });
    const f = compare([h("a", 60, 6), h("b", 30, 3), h("c", 10, 100)], [h("a", 50, 5), h("c", 9, 10), h("d", 41, 4)], { a: "AAA", d: "DDD" }, new Set(["c"]));
    expect(f.positions.map((p) => [p.symbol, p.weight, p.before])).toEqual([["AAA", 60, 5], [null, 30, 0], [null, 10, null]]);
    expect(f).toMatchObject({ total: 100, totalBefore: 100, count: 3, sold: [{ symbol: "DDD", value: 41 }] });
  });
  it("finds a fund by the start of its words, in the order of the list", () => {
    const funds: [number, string][] = [[1, "D. E. Shaw & Co., Inc."], [2, "Berkshire Hathaway Inc"], [3, "Bershaw Capital"]];
    expect(matchFunds(funds, "shaw").map((f) => f.cik)).toEqual([1]);
    expect(matchFunds(funds, "hath berk").map((f) => f.cik)).toEqual([2]);
    expect(matchFunds(funds, " . ")).toEqual([]);
  });
});

describe("takeovers", () => {
  it("reads the fixed columns of the list of filings", () => {
    const lines = ["DEFM14A          INSMED Inc                                                    1104506     2026-12-28  edgar/data/1104506/0001.txt         ", "SC 14D9          SOUNDTHINKING, INC.                                           1351636     2026-10-20  edgar/data/1351636/0002.txt", "SC 14D9/A        SOUNDTHINKING, INC.                                           1351636     2026-10-21  edgar/data/1351636/0003.txt", "10-K             OTHER 5 INC 77                                                 1     2026-10-20  edgar/data/1/0002.txt"];
    expect(parseIndex(lines.join("\n"))).toEqual([{ form: "DEFM14A", cik: 1104506, date: "2026-12-28" }, { form: "SC 14D9", cik: 1351636, date: "2026-10-20" }]);
  });
  const main = "each share will be converted into the right to receive $41.00 in cash, without interest. ";
  it("takes the amount that counts, not an earlier bid or a fee", () => {
    const text = `${main}${main}The bidder first offered $38.50 per share in cash. A fee of $25,000,000 in cash is due. We expect to complete the merger in the first quarter of 2027.`;
    expect(readDeal(text)).toEqual({ cash: 41, extra: null, expected: "eerste kwartaal 2027" });
  });
  it("sees that shares or a later payment come on top", () => {
    const mixed = "will be converted into the right to receive (i) 0.3063 shares of common stock and (ii) $0.41 per share in cash. ";
    expect(readDeal(mixed + mixed)).toMatchObject({ cash: 0.41, extra: "aandelen" });
    expect(readDeal(`${"$8.00 per Share, net to the stockholder in cash, plus one contingent value right (CVR). ".repeat(6)}`)).toMatchObject({ cash: 8, extra: "recht" });
  });
  it("leaves out a payment that may never come, and takes the price per ADS of a foreign company", () => {
    const later = "converted into the right to receive (x) $102.50 per share in cash and (y) one CVR, which represents the right to receive up to $12.00 in cash. ";
    expect(readDeal(later.repeat(2) + "up to $12.00 in cash per share. ".repeat(5)).cash).toBe(102.5);
    expect(readDeal("$6.6667 in cash per ordinary share. ".repeat(5) + "holders will receive, for each ADS, an amount equal to $20.00 in cash. ".repeat(2)).cash).toBe(20);
    expect(readDeal("Our preferred share pays $1,000 per share in cash. ".repeat(4) + "converted into the right to receive $90.00 in cash. ").cash).toBe(90);
  });
  it("gives no price when the document names none", () => {
    expect(readDeal("Holders receive 0.5 of a share of the buyer. The company paid $3,000,000 in cash to advisers.")).toEqual({ cash: null, extra: null, expected: null });
  });
  it("shows the room only for an offer that is all money", () => {
    expect(room({ cash: 11, extra: null }, 10)).toBeCloseTo(10, 10);
    expect(room({ cash: 11, extra: "aandelen" }, 10)).toBeNull();
    expect(room({ cash: 11, extra: null }, undefined)).toBeNull();
  });
});

describe("the economy", () => {
  const months = (n: number, value: (i: number) => number) => Array.from({ length: n }, (_, i) => ({ date: new Date(Date.UTC(2024, i, 1)).toISOString().slice(0, 10), value: value(i) }));
  it("adds twelve months of trade, up to the month that both sides know", () => {
    const row = yearOfTrade("X", months(25, (i) => (i < 12 ? 1000 : 2000)), months(24, () => 500));
    expect(row).toEqual({ country: "X", until: "2025-12-01", imports: 24, exports: 6, balanceBefore: 6 });
    expect(yearOfTrade("X", months(11, () => 1), months(24, () => 1))).toBeNull();
  });
  it("gives the rest of the debt to American investors, on a date that every holder knows", () => {
    const q = (values: number[]) => values.map((value, i) => ({ date: `q${i}`, value }));
    const debt = debtHolders(q([100, 100, 100, 100, 120, 130]), [{ name: "Buiten", points: q([30, 30, 30, 30, 36]) }]);
    expect(debt).toEqual({ date: "q4", total: 120, holders: [{ name: "Amerikaanse beleggers, banken en fondsen", value: 84, before: 70 }, { name: "Buiten", value: 36, before: 30 }] });
    expect(debtHolders(q([1]), [{ name: "x", points: [] }])).toBeNull();
  });
  it("compares a price with a month and a year earlier", () => {
    const points = [{ date: "2025-12-01", value: 50 }, { date: "2026-11-30", value: 80 }, { date: "2026-12-30", value: 100 }];
    expect(priceNow(points)).toEqual({ date: "2026-12-30", value: 100, month: 25, year: 100 });
    expect(priceNow(points.slice(-1))).toMatchObject({ month: null, year: null });
  });
  it("uses the days that both volatility series have", () => {
    expect(fearNow([{ date: "2026-11-01", value: 30 }, { date: "2026-12-29", value: 15 }, { date: "2026-12-30", value: 16 }], [{ date: "2026-11-01", value: 28 }, { date: "2026-12-29", value: 18 }])).toEqual({ date: "2026-12-29", near: 15, far: 18, monthAgo: { near: 30, far: 28 } });
  });
});

describe("bonds", () => {
  // The example in the documentation of the YIELD function of Excel: 6.5%, twice a year, 30/360.
  const bond = { settle: "2008-02-15", maturity: "2016-11-15", coupon: 5.75 };
  it("gives the yield of the known example", () => expect(yieldOf(bond, 95.04287)).toBeCloseTo(6.5, 4));
  it("goes back from yield to price", () => expect(priceOf(bond, 6.5)).toBeCloseTo(95.04287, 4));
  it("counts days and accrued interest", () => {
    expect(days360("2008-01-31", "2008-03-31")).toBe(60);
    expect(accrued(bond)).toBeCloseTo(5.75 / 4, 10); // half of a half year
  });
  it("is worth its face value when the coupon equals the yield, and has the duration of a bond without coupon", () => {
    expect(priceOf({ settle: "2027-01-01", maturity: "2037-01-01", coupon: 4 }, 4)).toBeCloseTo(100, 8);
    // Without coupons: years divided by one plus half the yield.
    expect(duration({ settle: "2027-01-01", maturity: "2037-01-01", coupon: 0 }, 4)).toBeCloseTo(10 / 1.02, 4);
  });
  it("refuses what cannot be", () => {
    expect(yieldOf(bond, 0)).toBeNull();
    expect(yieldOf({ ...bond, maturity: "2008-01-01" }, 100)).toBeNull();
  });
  it("reads the curve between two points", () => {
    const curve = [{ label: "2", years: 2, value: 4 }, { label: "10", years: 10, value: 5 }];
    expect([1, 6, 40].map((y) => onCurve(curve, y))).toEqual([4, 4.5, 5]);
  });
});

describe("blocks and minutes", () => {
  it("knows a block by its size or its value", () => expect([isBlock(5, 10_000), isBlock(200, 1_000), isBlock(200, 999)]).toEqual([true, true, false]));
  it("looks in the busiest minutes of the last day only", () => {
    const bar = (t: string, v: number) => ({ t, v });
    const busy = busiest([bar("2027-01-11T20:00:00Z", 999), bar("2027-01-12T15:00:00Z", 10), bar("2027-01-12T15:01:00Z", 60), bar("2027-01-12T15:02:00Z", 30)], 2);
    expect(busy).toEqual({ day: "2027-01-12", minutes: [Date.parse("2027-01-12T15:01:00Z"), Date.parse("2027-01-12T15:02:00Z")], covered: 90 });
    expect(busiest([])).toBeNull();
  });
  it("finds the minutes that moved the price most", () => {
    const c = (time: number, close: number, volume: number) => ({ time, open: close, high: close, low: close, close, volume });
    expect(impact([c(1, 100, 50), c(2, 101, 25), c(3, 101, 5), c(4, 98.98, 20)], 2)).toMatchObject([{ time: 4, volume: 20, part: 20 }, { time: 2, part: 25 }]);
  });
});

describe("the relation map", () => {
  it("keeps every node inside the picture and apart from the others", () => {
    for (const side of ["left", "right", "top", "bottom"] as const) {
      const all = places(6, side);
      expect(new Set(all.map(String)).size).toBe(6);
      for (const [x, y] of all) expect(Math.min(x, y, 100 - x, 100 - y)).toBeGreaterThanOrEqual(5);
    }
  });
});

describe("terms and codes", () => {
  it("finds a term without accents or capitals", () => expect(findTerms("beta").flatMap((g) => g.terms.map((t) => t.name))).toContain("Bèta"));
  it("explains every term once", () => {
    const names = GLOSSARY.flatMap((g) => g.terms.map((t) => t.name));
    expect(new Set(names).size).toBe(names.length);
  });
  it("knows the codes of a Bloomberg terminal, but never hides a listed company", () => {
    expect(["HFS", "MARB", "DEBT", "FLDS"].map(parseCommand)).toEqual(["fondsen", "overnames", "macro", "begrippen"].map((screen) => ({ kind: "screen", screen })));
    expect(["NVDA FA", "NVDA OWN", "NVDA SI", "NVDA RMAP", "NVDA MBTR"].map(parseCommand)).toEqual(["cijfers", "insiders", "short", "relaties", "live"].map((tab) => ({ kind: "tab", symbol: "NVDA", tab })));
    expect(["ECO", "IP", "SI", "FA", "OWN"].map((w) => parseCommand(w).kind)).toEqual(Array(5).fill("symbol"));
    expect(parseCommand("RMAP").kind).toBe("error");
  });
});
