import { beforeEach, describe, expect, it, vi } from "vitest";
import { atTheMoney, earningsMove, expiriesOf, readContract, realized, skewOf, thirtyDays, type Contract } from "../../shared/options.ts";
import { dependence, fresh, relations, reportLines, riskLines, sentences, shortName } from "../../server/report.ts";
import { parseFails } from "../../server/sources/borrow.ts";
import { readCredit } from "../../server/sources/credit.ts";
import { toLiquidity } from "../../server/sources/macro.ts";
import { addEstimate } from "../../server/sources/revisions.ts";
import type { Facts } from "../../server/sources/sec.ts";
import { clearCache } from "../../server/cache.ts";
import { resetRest } from "../../server/sources/upstream.ts";

const blobs = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@netlify/blobs", () => ({ getStore: () => ({ get: async (k: string) => blobs.get(k) ?? null, setJSON: async (k: string, v: unknown) => void blobs.set(k, v) }) }));

const c = (expiry: string, type: "C" | "P", strike: number, iv: number, delta: number | null = null): Contract => ({ expiry, type, strike, iv, delta });

describe("options", () => {
  it("reads the contract code, and drops changed contracts and those without a buyer", () => {
    expect(readContract("NVDA270115P00152500", { impliedVolatility: 0.4, greeks: { delta: -0.25 }, latestQuote: { bp: 1 } }, "NVDA")).toEqual({ expiry: "2027-01-15", type: "P", strike: 152.5, iv: 0.4, delta: -0.25 });
    expect(readContract("NVDA1270115P00152500", { impliedVolatility: 0.4 }, "NVDA")).toBeNull();
    expect(readContract("NVDA270115P00152500", { impliedVolatility: 0.4, latestQuote: { bp: 0 } }, "NVDA")).toBeNull();
    expect(readContract("NVDA270115P00152500", {}, "NVDA")).toBeNull();
  });
  it("takes the volatility between the two nearest strikes", () => {
    // Put and call at 100: 0.42 on average. At 105: 0.32. A price of 102 lies at two fifths: 0.42 - 0.04.
    expect(atTheMoney([c("x", "C", 100, 0.4), c("x", "P", 100, 0.44), c("x", "C", 105, 0.32)], 102)).toBeCloseTo(0.38, 10);
    expect(atTheMoney([c("x", "C", 80, 0.4), c("x", "C", 105, 0.32)], 102)).toBeNull();
    expect(atTheMoney([c("x", "C", 100, 0.4)], 102)).toBeNull();
  });
  it("turns volatility into a move: 40% a year is 10% in a sixteenth of a year", () => {
    const now = Date.parse("2027-01-01T21:00:00Z");
    const [e] = expiriesOf([c("2027-01-24", "C", 100, 0.4)], 100, now);
    expect(e!.days).toBe(23);
    expect(e!.move).toBeCloseTo(40 * Math.sqrt(23 / 365), 10); // 10.04
    expect(e!.move).toBeCloseTo(10.04, 2);
  });
  it("splits the move of the results from ordinary days", () => {
    const list = [{ date: "2027-01-11", days: 10, iv: 40, move: 0 }, { date: "2027-01-18", days: 17, iv: 60, move: 0 }];
    // 60² × 17/365 = 167.67, ordinary days 40² × 17/365 = 74.52, difference 93.15, root 9.65.
    expect(earningsMove(list, { date: "2027-01-14", hour: "na" })!.day).toBeCloseTo(9.65, 2);
    // Without an earlier expiry the later one tells: (50²×30 − 60²×17)/(13×365) = 2.908 a day; 167.67 − 17×2.908 = 118.23, root 10.87.
    expect(earningsMove([list[1]!, { date: "2027-01-31", days: 30, iv: 50, move: 0 }], { date: "2027-01-14", hour: "na" })!.day).toBeCloseTo(10.87, 2);
    // Results after the close of the last trading day are not in that expiry; before the open they are.
    expect(earningsMove(list, { date: "2027-01-18", hour: "na" })).toBeNull();
    expect(earningsMove(list, { date: "2027-01-18", hour: "voor" })!.until.date).toBe("2027-01-18");
  });
  it("measures thirty days, skew and what really happened", () => {
    // Variance: 40²×20 = 32000 and 50²×40 = 100000, halfway 66000; / 30 = 2200, root 46.90.
    expect(thirtyDays([{ date: "a", days: 20, iv: 40, move: 0 }, { date: "b", days: 40, iv: 50, move: 0 }])).toBeCloseTo(46.9, 2);
    const now = Date.parse("2027-01-01T21:00:00Z");
    expect(skewOf([c("2027-01-31", "P", 90, 0.5, -0.24), c("2027-01-31", "P", 80, 0.6, -0.1), c("2027-01-31", "C", 110, 0.42, 0.26)], now)).toMatchObject({ days: 30, put: 50, call: 42 });
    expect(skewOf([c("2027-01-31", "P", 90, 0.5, -0.24)], now)).toBeNull();
    // Up and down 1% in turn: the deviation is ln(1.01), corrected for n − 1.
    const closes = Array.from({ length: 23 }, (_, i) => (i % 2 ? 101 : 100));
    expect(realized(closes, 22)).toBeCloseTo(Math.log(1.01) * Math.sqrt((22 / 21) * 252) * 100, 6);
    expect(realized([1, 2])).toBeNull();
  });
});

const risk = (n: number, extra = "") => Array.from({ length: n }, (_, i) => `<p>Our operations in region ${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${"abcdefghijklmnopqrstuvwxyz"[i % 25]}land could suffer serious harm from storm type ${"xyzuvwrst"[i % 9]}storm this year.</p>`).join("") + extra;
describe("yearly report", () => {
  it("finds the risk part, not the table of contents", () => {
    const html = `<ix:header><p>Item 1A. hidden</p></ix:header><p>Item 1A. Risk Factors</p><p>Item 1B. Staff</p><div>Item&#160;1A.</div>${risk(30)}<p>12</p><p>Item 1B. Staff</p><p>Later</p>`;
    expect(riskLines(reportLines(html))).toHaveLength(30);
    // Without item numbers.
    expect(riskLines(reportLines(`<p>Risk Factors</p>${risk(30)}<p>CYBERSECURITY</p>`))).toHaveLength(30);
  });
  it("joins a sentence that a page break cuts, and splits a paragraph", () => {
    expect(sentences(["The first sentence of this part is cut by a", "page break in the middle of it. The second sentence of this part has enough words."])).toEqual([
      "The first sentence of this part is cut by a page break in the middle of it.", "The second sentence of this part has enough words."]);
  });
  it("sees a new subject, but not changed numbers or a small edit", () => {
    const before = ["Two direct customers represented 12% and 11% of total revenue in fiscal year 2025.", "Tariffs could raise the cost of components that we purchase abroad."];
    const now = ["Three direct customers represented 22% and 14% of total revenue in fiscal year 2026.", "New tariffs could raise the cost of components that we purchase abroad.", "Licensed artificial intelligence technology may infringe patents owned by competitors."];
    expect(fresh(now, before)).toEqual([now[2]]);
  });
  it("finds dependence and sorts companies by the words around them", () => {
    const all = ["One customer represented 22% of total revenue this year in our main segment.", "We purchase memory chips from Micron Technology, Inc. and other suppliers.", "Our main competitors include Advanced Micro Devices and several private firms.", "Our target is to grow while Intel Corporation remains a customer of our foundry partners.", "Prior to joining us, Ms. Test worked at Cisco Systems as a supplier manager.", "Encryption vendors that we rely on for privacy are a single point of failure."];
    expect(dependence(all)).toEqual([all[0]]);
    const names = [["MU", "MICRON TECHNOLOGY INC"], ["AMD", "ADVANCED MICRO DEVICES INC"], ["TGT", "TARGET CORP"], ["CSCO", "CISCO SYSTEMS, INC."], ["NVDA", "NVIDIA CORP"]] as const;
    expect(relations(all, names, "NVDA").map((r) => [r.symbol, r.role])).toEqual([["MU", "leverancier"], ["AMD", "concurrent"]]);
    expect(shortName("Micron Technology, Inc.")).toBe("Micron Technology");
  });
});

describe("debt, borrowing, estimates and liquidity", () => {
  it("adds up debt, and pairs interest with its own year", () => {
    const fact = (end: string, val: number, start?: string) => ({ end, val, filed: "2027-02-01", ...(start ? { start } : {}) });
    const usd = (...list: ReturnType<typeof fact>[]) => ({ units: { USD: list } });
    const raw: Facts = { facts: { "us-gaap": {
      LongTermDebtNoncurrent: usd(fact("2026-12-31", 900), fact("2020-12-31", 1)), LongTermDebtCurrent: usd(fact("2026-12-31", 60)), CommercialPaper: usd(fact("2026-12-31", 40)),
      CashAndCashEquivalentsAtCarryingValue: usd(fact("2026-12-31", 100)), MarketableSecuritiesCurrent: usd(fact("2026-12-31", 50)),
      InterestExpense: usd(fact("2026-12-31", 50, "2026-01-01")), OperatingIncomeLoss: usd(fact("2026-12-31", 400, "2026-01-01")),
      LongTermDebtMaturitiesRepaymentsOfPrincipalInNextTwelveMonths: usd(fact("2026-12-31", 60)), LongTermDebtMaturitiesRepaymentsOfPrincipalInYearTwo: usd(fact("2026-12-31", 200)),
    } } };
    // Debt 900 + 60 + 40 = 1000, interest 50 / 1000 = 5%, 400 / 50 = 8.
    expect(readCredit(raw, Date.parse("2027-03-01"))).toMatchObject({ asOf: "2026-12-31", debt: 1000, cash: 150, interest: 50, rate: 5, coverage: 8, due: [{ label: "1e jaar", amount: 60 }, { label: "2e jaar", amount: 200 }] });
    expect(readCredit({}, Date.now())).toMatchObject({ debt: null, interest: null, due: [] });
  });
  it("reads only the lines of this share", () => {
    const text = "SETTLEMENT DATE|CUSIP|SYMBOL|QUANTITY (FAILS)|DESCRIPTION|PRICE\r\n20261116|084670702|BRKB|10224|BERKSHIRE|592.94\r\n20261117|1|GME|5|A|B|1\r\nTrailer record count 2";
    expect(parseFails(text, "BRK.B")).toEqual([{ date: "2026-11-16", shares: 10224 }]);
  });
  it("adds a point only when analysts change their estimate", () => {
    const next = { date: "2027-02-20", quarter: 4, year: 2026, epsEstimate: 1, revenueEstimate: 10 };
    let saved = addEstimate(null, next, "2027-01-01");
    saved = addEstimate(saved, next, "2027-01-02");
    expect(saved).toMatchObject({ since: "2027-01-01", checked: "2027-01-02" });
    expect(saved.estimates[0]!.points).toHaveLength(1);
    saved = addEstimate(saved, { ...next, epsEstimate: 1.1 }, "2027-01-03");
    saved = addEstimate(saved, { ...next, quarter: 1, year: 2027 }, "2027-03-01");
    expect(saved.estimates.map((e) => [e.quarter, e.points.length])).toEqual([[4, 2], [1, 1]]);
    expect(addEstimate(saved, null, "2027-03-02").estimates).toHaveLength(2);
  });
  it("brings millions and billions together", () => {
    const row = toLiquidity("d,v\n2026-12-23,6758063", "d,v\n2026-12-23,900374", "d,v\n2026-12-22,1.415\n2026-12-23,.")[0]!;
    expect(row.net).toBeCloseTo(6758.063 - 900.374 - 1.415, 6);
  });
});

describe("option chain", () => {
  beforeEach(() => { clearCache(); resetRest(); blobs.clear(); vi.stubEnv("ALPACA_API_KEY_ID", "id"); vi.stubEnv("ALPACA_API_SECRET_KEY", "secret"); });
  it("asks for the free feed, follows the pages and writes today down once", async () => {
    const now = Date.parse("2027-01-12T20:00:00Z");
    const urls: URL[] = [];
    vi.stubGlobal("fetch", async (input: URL | string) => {
      const url = new URL(input);
      urls.push(url);
      if (url.pathname.endsWith("/bars")) return Response.json({ bars: { NVDA: [{ t: "2027-01-12T05:00:00Z", o: 100, h: 100, l: 100, c: 100, v: 1 }] } });
      const code = url.searchParams.get("page_token") ? "NVDA270219C00100000" : "NVDA270205C00100000";
      return Response.json({ snapshots: { [code]: { impliedVolatility: 0.5, greeks: { delta: 0.5 }, latestQuote: { bp: 1, ap: 2 } } }, next_page_token: url.searchParams.get("page_token") ? null : "next" });
    });
    const { options } = await import("../../server/sources/options.ts");
    const o = await options("NVDA", now);
    expect(o).toMatchObject({ price: 100, skew: null, history: [{ day: "2027-01-12", iv: 50 }] });
    expect(o.expiries.map((e) => e.date)).toEqual(["2027-02-05", "2027-02-19"]);
    const chain = urls.filter((u) => u.pathname === "/v1beta1/options/snapshots/NVDA");
    expect(chain).toHaveLength(4);
    expect(chain.every((u) => u.searchParams.get("feed") === "indicative")).toBe(true);
    clearCache();
    expect((await options("NVDA", now + 1000)).history).toHaveLength(1);
  });
});
