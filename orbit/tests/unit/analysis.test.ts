import { describe, expect, it } from "vitest";
import { parseIndex, parseReport } from "../../server/sources/house";
import { unzipText } from "../../server/unzip";
import { parseForm4, parseStake } from "../../server/sources/sec";
import { type Day, aligned, correlation, daySignals, deviation, effectivePositions, reactions, seasonality, splitMove } from "../../src/lib/analysis";
import { deflateRawSync } from "node:zlib";

const day = (i: number) => new Date(Date.UTC(2026, 0, 1) + i * 86_400_000).toISOString().slice(0, 10);
/** Closing prices from daily changes in percent. */
const series = (moves: number[]): Day[] => {
  let close = 100;
  return [0, ...moves].map((m, i) => {
    const open = close;
    close *= 1 + m / 100;
    return { day: day(i), open, high: Math.max(open, close), low: Math.min(open, close), close, volume: 1000, vwap: null };
  });
};
const noise = (n: number, seed: number) => Array.from({ length: n }, (_, i) => Math.sin(i * seed) * 1.3 + Math.cos(i * seed * 1.7));

describe("splitMove", () => {
  const [m, e, x] = [noise(260, 1.1), noise(260, 2.3), noise(260, 3.7)];
  const market = series(m);
  const sector = series(m.map((v, i) => v + e[i]!));
  it("finds the sensitivities that made the series", () => {
    const share = series(m.map((v, i) => 1.5 * v + 0.5 * e[i]!));
    const split = splitMove(share, market, sector, { share: 5, market: 2, sector: 3 })!;
    expect(split.betaMarket).toBeCloseTo(1.5, 6);
    expect(split.betaSector).toBeCloseTo(0.5, 6);
    // 1.5 x 2 = 3 from the market, 0.5 x (3 - 2) = 0.5 from the sector, 1.5 left.
    expect([split.market, split.sector, split.own].map((v) => +v.toFixed(6))).toEqual([3, 0.5, 1.5]);
  });
  it("always adds up, works without a sector, and refuses a short history", () => {
    const share = series(m.map((v, i) => v + x[i]!));
    const s = splitMove(share, market, null, { share: -4, market: 1, sector: 0 })!;
    expect(s.market + s.own).toBeCloseTo(-4, 9);
    expect(s.sector).toBeCloseTo(0, 9);
    expect(splitMove(share.slice(0, 100), market, sector, { share: 1, market: 1, sector: 1 })).toBeNull();
  });
});

describe("statistics", () => {
  it("matches a hand calculation", () => {
    // Mean 5, squares 9 1 1 1 0 0 4 16 = 32, divided by 7.
    expect(deviation([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(Math.sqrt(32 / 7), 12);
    expect(correlation([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 12);
    expect(correlation([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1, 12);
    expect(correlation([1, 1, 1], [3, 2, 1])).toBe(0);
  });
  it("compares only days that all series have", () => {
    const a = series([1, 2, 3, 4]);
    expect(aligned([a, a.filter((d) => d.day !== day(2))])[0]).toHaveLength(3);
  });
  it("counts equal shares as one, and unrelated ones apart", () => {
    expect(effectivePositions([0.5, 0.5], [[1, 1], [1, 1]])).toBeCloseTo(1);
    expect(effectivePositions([0.5, 0.5], [[1, 0], [0, 1]])).toBeCloseTo(2);
    expect(effectivePositions([0.8, 0.2], [[1, 0], [0, 1]])).toBeCloseTo(1 / 0.68);
  });
  it("averages per calendar month without the running month", () => {
    const month = (y: number, m: number, close: number) => ({ time: Date.UTC(y, m, 1, 5), close });
    const stats = seasonality([month(2024, 11, 100), month(2025, 0, 110), month(2025, 11, 100), month(2026, 0, 90), month(2026, 1, 99)], Date.UTC(2026, 1, 15));
    expect(stats[0]).toMatchObject({ years: 2, up: 1 });
    expect(stats[0]!.mean).toBeCloseTo(0, 9);
    expect(stats[0]!.deviation).toBeCloseTo(Math.sqrt(200), 9);
    expect(stats[1]!.years).toBe(0);
  });
});

describe("reactions to results", () => {
  const days = series([0, 0, 10, 0, 0, 0, 0, 5]);
  it("takes the next day after the close, and the same day before the opening", () => {
    const after = Date.parse(`${day(2)}T21:05:00Z`); // 16:05 in New York
    const before = Date.parse(`${day(3)}T12:00:00Z`); // 07:00
    for (const r of reactions(days, [after, before])) {
      expect(r.day).toBe(day(3));
      expect(r.change).toBeCloseTo(10, 9);
    }
  });
  it("leaves out reports without prices around them", () => {
    expect(reactions(days, [Date.parse("2020-01-01T12:00:00Z"), Date.parse("2030-01-01T12:00:00Z")])).toEqual([]);
  });
});

describe("daySignals", () => {
  const calm = series(Array(260).fill(0));
  const last = (change: Partial<Day>) => [...calm.slice(0, -1), { ...calm.at(-1)!, ...change }];
  const kinds = (d: Day[], part = 1) => daySignals("T", d, part).map((s) => s.kind);
  it("is silent on a normal day", () => expect(kinds(calm)).toEqual([]));
  it("sees volume, records, gaps and the VWAP", () => {
    expect(kinds(last({ volume: 2000 }))).toEqual(["volume"]);
    expect(kinds(last({ volume: 900 }), 0.5)).toEqual([]);
    expect(kinds(last({ high: 101 }))).toEqual(["hoog"]);
    expect(kinds(last({ low: 99 }))).toEqual(["laag"]);
    expect(kinds(last({ open: 98, low: 100 }))).toEqual(["gat"]);
    expect(kinds(last({ open: 99.5, vwap: 99.7 }))).toEqual(["vwap"]);
  });
  it("does not speak of 52 weeks with a short history", () => expect(kinds(last({ high: 101 }).slice(-100))).toEqual([]));
});

describe("SEC forms", () => {
  const form = (code: string, planned: string, way: string) => `<?xml version="1.0"?><ownershipDocument><reportingOwner><reportingOwnerId><rptOwnerName>DOE JANE A</rptOwnerName></reportingOwnerId><reportingOwnerRelationship><isDirector>1</isDirector><officerTitle></officerTitle></reportingOwnerRelationship></reportingOwner><aff10b5One>${planned}</aff10b5One><nonDerivativeTable><nonDerivativeTransaction><transactionDate><value>2026-12-01</value></transactionDate><transactionCoding><transactionCode>${code}</transactionCode></transactionCoding><transactionAmounts><transactionShares><value>100</value></transactionShares><transactionPricePerShare><value>12.5</value></transactionPricePerShare><transactionAcquiredDisposedCode><value>${way}</value></transactionAcquiredDisposedCode></transactionAmounts></nonDerivativeTransaction></nonDerivativeTable><derivativeTable></derivativeTable></ownershipDocument>`;
  const filing = { filed: "2026-12-03", url: "https://www.sec.gov/x" };
  it("reads a trade, its direction and its plan", () => {
    expect(parseForm4(form("P", "0", "A"), filing)).toEqual([{ owner: "Doe Jane A", role: "Commissaris", code: "P", planned: false, shares: 100, price: 12.5, date: "2026-12-01", filedAt: "2026-12-03", url: filing.url }]);
    expect(parseForm4(form("S", "true", "D"), filing)[0]).toMatchObject({ planned: true, shares: -100 });
    expect(parseForm4("<other/>", filing)).toEqual([]);
  });
  it("skips a 13G in which the company reports about another one", () => {
    const g = (issuer: string) => `<s:edgarSubmission xmlns:s="x"><s:formData><s:coverPageHeader><s:issuerInfo><s:issuerCik>${issuer}</s:issuerCik></s:issuerInfo></s:coverPageHeader><s:coverPageHeaderReportingPersonDetails><s:reportingPersonName>Fund</s:reportingPersonName><s:reportingPersonBeneficiallyOwnedAggregateNumberOfShares>500</s:reportingPersonBeneficiallyOwnedAggregateNumberOfShares><s:classPercent>7.5</s:classPercent></s:coverPageHeaderReportingPersonDetails></s:formData></s:edgarSubmission>`;
    const f = { ...filing, form: "SCHEDULE 13G/A" };
    expect(parseStake(g("0000000042"), "42", f)).toMatchObject({ name: "Fund", percent: 7.5, shares: 500, form: "13G", amended: true });
    expect(parseStake(g("43"), "42", f)).toBeNull();
  });
});

describe("House reports", () => {
  it("reads shares, wrapped names and share classes, and skips bonds", () => {
    const text = "Name: X\nF\0\0\0 S\0\0: New\nNVIDIA Corporation - Common\nStock (NVDA) [ST]\nS (partial) 10/01/2026 10/05/2026 $1,001 - $15,000\nBerkshire (BRK/B) [ST] P 01/02/2026 01/03/2026 $100,001 -\n$250,000\nTreasury Bill [GS] P 12/14/2026 12/14/2026 $15,001 - $50,000";
    expect(parseReport("1", text)).toEqual([["1", "NVDA", "verkoop", "2026-10-01", "$1.001 - $15.000"], ["1", "BRK.B", "aankoop", "2026-01-02", "$100.001 - $250.000"]]);
  });
  it("reads the index out of a zip file", () => {
    const text = "Prefix\tLast\tFirst\tSuffix\tFilingType\tStateDst\tYear\tFilingDate\tDocID\r\nHon.\tDoe\tJane\t\tP\tCA12\t2026\t3/9/2026\t200123\r\n\tNo\tOne\t\tC\tCA12\t2026\t3/9/2026\t1\r\n";
    const body = deflateRawSync(Buffer.from(text));
    const name = Buffer.from("2026FD.txt");
    const local = Buffer.alloc(30);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt16LE(name.length, 28);
    const end = Buffer.alloc(22);
    end.set([0x50, 0x4b, 5, 6]);
    end.writeUInt16LE(1, 10);
    end.writeUInt32LE(30 + name.length + body.length, 16);
    const zip = Buffer.concat([local, name, body, central, name, end]);
    expect(parseIndex(unzipText(zip, ".txt"))).toEqual([{ id: "200123", name: "Jane Doe", state: "CA", year: "2026", filed: "2026-03-09" }]);
  });
});
