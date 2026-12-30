import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "../../server/cache.ts";
import { candles } from "../../server/sources/alpaca.ts";
import { searchListings, toListings } from "../../server/sources/directory.ts";
import { quote } from "../../server/sources/finnhub.ts";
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
