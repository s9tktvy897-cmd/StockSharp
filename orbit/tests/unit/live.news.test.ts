import { describe, expect, it, vi } from "vitest";
import type { EarningsDate } from "../../shared/company.ts";
import type { DailyRow } from "../../shared/macro.ts";
import { look, outcomeOf, rateOf, tradable, unrest } from "../../shared/movers.ts";
import { cached, newerThan } from "../../server/cache.ts";
import { match } from "../../server/router.ts";
import { fromAlpaca } from "../../server/sources/alpacaNews.ts";
import { type Checked, correct } from "../../server/sources/announced.ts";
import { covered } from "../../server/sources/movers.ts";
import { parseNotices } from "../../server/sources/notices.ts";

const NOW = Date.parse("2026-12-30T17:00:00Z");

describe("live news", () => {
  it("reads the news of Alpaca, and drops what has no safe link", () => {
    const raw = { id: 7, headline: "Applied Digital &amp; Q2: what&#39;s next", summary: "<b>Text</b>", source: "benzinga", url: "https://www.benzinga.com/7", symbols: ["APLD", "BTCUSD"], created_at: "2026-12-30T12:00:00Z" };
    expect(fromAlpaca([raw, { ...raw, url: "http://x.test" }, { ...raw, url: "" }, { ...raw, headline: "" }])).toEqual([
      { id: "al-7", time: Date.parse("2026-12-30T12:00:00Z"), title: "Applied Digital & Q2: what's next", summary: "Text", source: "Benzinga", url: "https://www.benzinga.com/7", lang: "en", symbols: ["APLD"] }]);
  });
  it("reads the list of the SEC", () => {
    const entry = (title: string) => `<entry><title>${title}</title><link rel="alternate" type="text/html" href="https://www.sec.gov/a-index.htm"/>
      <summary type="html"> &lt;b&gt;Filed:&lt;/b&gt; 2026-12-30 &lt;br&gt;Item 2.02: Results of Operations &lt;br&gt;Item 9.01: Exhibits</summary><updated>2026-12-30T16:05:14-05:00</updated><id>urn:tag:sec.gov,2008:accession-number=0001144879-26-000123</id></entry>`;
    const found = parseNotices(`<feed>${entry("8-K - Applied Digital Corp. (0001144879) (Filer)")}${entry("10-D - Some Trust (0001144879) (Filer)")}</feed>`);
    expect(found).toEqual([{ cik: 1144879, form: "8-K", items: ["2.02", "9.01"], time: Date.parse("2026-12-30T21:05:14Z"), url: "https://www.sec.gov/a-index.htm", id: "sec-0001144879-26-000123", company: "Applied Digital Corp." }]);
    expect(parseNotices("<feed></feed>")).toEqual([]);
  });
  it("skips older answers about one share after news, and keeps the others", async () => {
    const load = vi.fn(async () => load.mock.calls.length);
    const [a, b] = ["next/APLD", "next/NVDA"];
    expect([await cached(a, 60_000, load, NOW), await cached(b, 60_000, load, NOW)]).toEqual([1, 2]);
    expect(await newerThan("APLD", NOW + 5, () => cached(b, 60_000, load, NOW + 10))).toBe(2);
    expect(await newerThan("APLD", NOW + 5, () => cached(a, 60_000, load, NOW + 10))).toBe(3);
    expect(await newerThan("APLD", NOW + 5, () => cached(a, 60_000, load, NOW + 20))).toBe(3);
  });
  it("finds parts of an address", () => {
    expect(match("/api/company/:symbol/:part", "/api/company/BRK.B/next")).toEqual({ symbol: "BRK.B", part: "next" });
    expect(match("/api/*", "/api/a/b")).toEqual({});
    expect(match("/api/state", "/api/state/x")).toBeNull();
  });
});

describe("announced days in the calendar", () => {
  const date = (symbol: string, d: string, extra: Partial<EarningsDate> = {}): EarningsDate => ({ symbol, date: d, hour: null, epsEstimate: null, revenueEstimate: 1, quarter: 2, year: 2027, ...extra });
  const basis = { kind: "bedrijf" as const, source: "GlobeNewswire", url: "https://x.test", time: 1 };
  const known = (next: EarningsDate | null, at = NOW): Checked => ({ symbol: "APLD", at, next });
  it("replaces the guess, for every screen", () => {
    const sure = date("APLD", "2027-01-07", { basis });
    expect(correct([date("APLD", "2027-01-05"), date("DAL", "2027-01-06")], [known(sure)], NOW).map((d) => [d.symbol, d.date])).toEqual([["DAL", "2027-01-06"], ["APLD", "2027-01-07"]]);
    expect(correct([date("APLD", "2027-01-05")], [known(null)], NOW)[0]!.date).toBe("2027-01-05");
    // Too old, or already past: the calendar counts again.
    expect(correct([date("APLD", "2027-01-05")], [known(sure, NOW - 20 * 86_400_000)], NOW)[0]!.date).toBe("2027-01-05");
    expect(correct([date("APLD", "2027-04-05")], [known(date("APLD", "2026-12-20", { basis }))], NOW).map((d) => d.date)).toEqual(["2027-04-05"]);
  });
});

describe("shares that move a lot", () => {
  const row = (i: number, close: number, o: Partial<{ open: number; high: number; low: number; volume: number }> = {}): DailyRow =>
    [new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), o.open ?? close, o.high ?? close, o.low ?? close, close, o.volume ?? 1e6, null];
  const flat = Array.from({ length: 21 }, (_, i) => row(i, 100, { high: 102, low: 98 }));
  it("measures a day by hand-checked numbers", () => {
    const l = look([...flat, row(21, 110, { open: 105, high: 112, low: 104, volume: 1.5e6 })], 0.5)!;
    expect(l).toMatchObject({ price: 110, high: true, volume: 3, turnover: 1e8 }); // 1,5 mln. in half a day, usual 1 mln. a day
    expect(l.change).toBeCloseTo(10, 8);
    expect(l.gap).toBeCloseTo(5, 8);
    expect(l.week).toBeCloseTo(10, 8);
    expect(l.range).toBeCloseTo(4, 8); // a day that is still going on does not count
    expect(unrest(l)).toBeCloseTo(4 * 2 + 2.5, 8);
    expect(tradable(l)).toBe(true);
    expect(tradable({ ...l, price: 2 })).toBe(false);
    expect(look(flat.slice(0, 5), 1)).toBeNull();
    expect(look([...flat, row(21, 110)], 0.02)!.volume).toBeNull();
  });
  it("counts rises and falls after every day", () => {
    // Ten quiet days, then one day that touches both 111 and 89.
    const rows = [...Array.from({ length: 10 }, (_, i) => row(i, 100)), row(10, 100, { high: 111, low: 89 }), ...Array.from({ length: 5 }, (_, i) => row(11 + i, 100))];
    expect(rateOf(rows)).toEqual({ up: (5 / 11) * 100, down: (5 / 11) * 100, days: 11 });
    expect(rateOf(rows.slice(0, 3))).toEqual({ up: 0, down: 0, days: 0 });
  });
  it("tells how a list turned out, and waits until the days have passed", () => {
    const series = {
      A: [row(0, 100), row(1, 105, { high: 111 }), row(2, 100), row(3, 100), row(4, 100), row(5, 104)],
      B: [row(0, 50), row(1, 50), row(2, 44, { low: 43 }), row(3, 44), row(4, 44), row(5, 45)],
      SPY: [0, 1, 2, 3, 4, 5].map((i) => row(i, 100 + i)),
    };
    const o = outcomeOf("2026-01-01", ["A", "B", "GONE"], series)!;
    expect(o).toMatchObject({ n: 2, up: 1, down: 1 });
    expect(o.mean).toBeCloseTo(-3, 8); // +4% and -10%
    expect(o.spy).toBeCloseTo(5, 8);
    expect(outcomeOf("2026-01-02", ["A", "B"], series)).toBeNull();
  });
  it("knows which part of the day the delayed figures cover", () => {
    expect(covered("2026-12-30", Date.parse("2026-12-30T18:01:00Z"))).toBeCloseTo(195 / 390, 8); // 13:01, data until 12:45
    expect(covered("2026-12-30", Date.parse("2026-12-30T21:30:00Z"))).toBe(1);
    expect(covered("2026-12-30", Date.parse("2026-12-30T13:00:00Z"))).toBe(0); // before the opening nothing is known of today
    expect(covered("2026-12-29", Date.parse("2026-12-30T13:00:00Z"))).toBe(1);
  });
});
