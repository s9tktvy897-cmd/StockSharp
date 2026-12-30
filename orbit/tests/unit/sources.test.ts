import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "../../server/cache.ts";
import { candles, olderCandles } from "../../server/sources/alpaca.ts";
import { searchListings, toListings } from "../../server/sources/directory.ts";
import { quote } from "../../server/sources/finnhub.ts";
import { momentFrom } from "../../server/params.ts";
import { extend, join } from "../../src/lib/history.ts";
import { wallClock } from "../../src/lib/marketHours.ts";
import { resetRest } from "../../server/sources/upstream.ts";

const fetchMock = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>();
beforeEach(() => {
  clearCache();
  resetRest();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("FINNHUB_API_KEY", "test-key");
  vi.stubEnv("ALPACA_API_KEY_ID", "id");
  vi.stubEnv("ALPACA_API_SECRET_KEY", "secret");
});
const answer = (body: unknown, status = 200) => async () => Response.json(body, { status });

describe("Finnhub", () => {
  it("reads the documented quote, keeps the key out of the address, and caches", async () => {
    fetchMock.mockImplementation(answer({ c: 261.74, h: 263.31, l: 260.68, o: 261.07, pc: 259.45, t: 1582641000 }));
    expect(await quote("AAPL")).toMatchObject({ last: 261.74, previousClose: 259.45, time: 1582641000000 });
    await quote("AAPL");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]![0])).not.toContain("test-key");
  });
  it("treats zeros as an unknown symbol", async () => {
    fetchMock.mockImplementation(answer({ c: 0, h: 0, l: 0, o: 0, pc: 0, t: 0 }));
    expect(await quote("ZZZZ")).toBeNull();
  });
  it.each([
    [401, "SOURCE_KEY"], [403, "SOURCE_PLAN"], [500, "SOURCE_ERROR"],
  ])("explains status %i", async (status, code) => {
    fetchMock.mockImplementation(answer({}, status));
    await expect(quote("AAPL")).rejects.toMatchObject({ code });
  });
  it("stays away after a 429, without asking again", async () => {
    fetchMock.mockImplementation(answer({}, 429));
    await expect(quote("AAPL")).rejects.toMatchObject({ status: 429, retryAfter: 10 });
    await expect(quote("MSFT")).rejects.toMatchObject({ status: 429 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("reports a broken connection and a missing key", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    await expect(quote("AAPL")).rejects.toMatchObject({ code: "SOURCE_DOWN" });
    vi.stubEnv("FINNHUB_API_KEY", "");
    await expect(quote("MSFT")).rejects.toMatchObject({ code: "NO_KEY" });
  });
});

describe("directory of names", () => {
  const raw = (symbol: string, description: string, mic: string, type = "Common Stock") => ({ symbol, description, mic, type });
  const list = toListings([
    raw("NVDA", "NVIDIA CORP", "XNAS"), raw("NVDL", "GRANITESHARES 2X LONG NVDA ETF", "XNAS", "ETP"), raw("AAPL", "APPLE INC", "XNAS"),
    raw("APLE", "APPLE HOSPITALITY REIT INC", "XNYS"), raw("NVDAX", "NVIDIA OTC", "OOTC"), raw("ASML.AS2", "ASML", "XNAS"),
  ]);
  it("keeps only shares on US exchanges", () => expect(list.map((l) => l[0])).toEqual(["NVDA", "NVDL", "AAPL", "APLE"]));
  it("finds by name and by symbol", () => {
    expect(searchListings(list, "apple").map((h) => h.symbol)).toEqual(["AAPL", "APLE"]);
    expect(searchListings(list, "nvda")[0]).toMatchObject({ symbol: "NVDA", name: "Nvidia Corp" });
    expect(searchListings(list, "nvidia").map((h) => h.symbol)).toEqual(["NVDA"]);
  });
});

describe("Alpaca", () => {
  const now = Date.parse("2027-01-12T16:00:00Z");
  const bar = (t: string, v: number) => ({ t, o: 1, h: 2, l: 0.5, c: 1.5, v });
  it("completes the last minutes with IEX and says from when", async () => {
    fetchMock.mockImplementation(async (url) => {
      const feed = url.searchParams.get("feed");
      if (feed === "sip") expect(Date.parse(url.searchParams.get("end")!)).toBeLessThanOrEqual(now - 15 * 60_000);
      return Response.json({ bars: { NVDA: feed === "sip"
        ? [bar("2027-01-12T15:35:00Z", 900), bar("2027-01-12T15:40:00Z", 700)]
        : [bar("2027-01-12T15:40:00Z", 20), bar("2027-01-12T15:45:00Z", 30)] }, next_page_token: null });
    });
    const set = await candles("NVDA", "5m", now);
    expect(set.candles.map((c) => c.volume)).toEqual([900, 20, 30]);
    expect(set.iexFrom).toBe(Date.parse("2027-01-12T15:40:00Z"));
  });
  it("follows pages, and uses no IEX for days", async () => {
    fetchMock.mockImplementationOnce(answer({ bars: { NVDA: [bar("2027-01-08T05:00:00Z", 1)] }, next_page_token: "p2" }))
      .mockImplementationOnce(answer({ bars: { NVDA: [bar("2027-01-11T05:00:00Z", 2)] }, next_page_token: null }));
    const set = await candles("NVDA", "1D", now);
    expect(set.candles).toHaveLength(2);
    expect(set.iexFrom).toBeNull();
    expect(fetchMock.mock.calls[1]![0].searchParams.get("page_token")).toBe("p2");
  });
});

describe("older candles", () => {
  const c = (time: number, close = 1) => ({ time, open: 1, high: 1, low: 1, close, volume: 1 });
  it("asks for the piece before a moment, and stops in 2016", async () => {
    fetchMock.mockImplementation(answer({ bars: { NVDA: [{ t: "2026-11-02T15:00:00Z", o: 1, h: 1, l: 1, c: 1, v: 1 }] } }));
    const before = Date.parse("2026-12-09T14:30:00Z");
    // 21 days × 1.5 = 31.5 days earlier, at the start of that day.
    expect(await olderCandles("NVDA", "5m", before)).toMatchObject({ start: Date.parse("2026-11-08T00:00:00Z"), done: false });
    const url = fetchMock.mock.calls[0]![0];
    expect(new URL(url).searchParams.get("end")).toBe("2026-12-09T14:29:59.999Z");
    expect(await olderCandles("NVDA", "1D", Date.parse("2020-12-31T05:00:00Z"))).toMatchObject({ start: Date.parse("2016-01-01T00:00:00Z"), done: true });
    fetchMock.mockImplementation(answer({ bars: {} }));
    expect(await olderCandles("NEWCO", "5m", before)).toMatchObject({ candles: [], done: true });
    fetchMock.mockClear();
    expect(await olderCandles("NVDA", "1D", Date.parse("2016-01-01T00:00:00Z"))).toMatchObject({ candles: [], done: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("accepts only a moment in the past", () => {
    expect(momentFrom(null)).toBeNull();
    expect(momentFrom("1700000000000")).toBe(1700000000000);
    for (const bad of ["", "abc", "1e12", "9999999999999", "-1"]) expect(() => momentFrom(bad)).toThrow();
  });
  it("joins without gaps or doubles, also after the latest answer moved up a day", () => {
    const past = extend(null, [c(3), c(4)], { candles: [c(1), c(2), c(3, 9)], start: 1, done: false });
    expect(past.candles.map((x) => [x.time, x.close])).toEqual([[1, 1], [2, 1], [3, 1], [4, 1]]);
    expect(join(past, [c(4, 5), c(5)]).map((x) => [x.time, x.close])).toEqual([[1, 1], [2, 1], [3, 1], [4, 5], [5, 1]]);
    expect(extend(past, [c(4), c(5)], { candles: [c(0)], start: 0, done: true })).toMatchObject({ start: 0, done: true, candles: [{ time: 0 }, { time: 1 }, { time: 2 }, { time: 3 }, { time: 4 }, { time: 5 }] });
  });
  it("reads the clock the same way with its memory, also when the clocks change", () => {
    const f = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York", dateStyle: "short", timeStyle: "short" });
    for (const from of ["2026-03-08T04:00:00Z", "2026-11-01T04:00:00Z", "2026-12-31T03:00:00Z"])
      for (let i = 0; i < 40; i++) {
        const at = Date.parse(from) + i * 7 * 60_000 + 1234;
        const { day, minutes } = wallClock(at, "America/New_York");
        expect(`${day} ${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`).toBe(f.format(at));
      }
  });
});
