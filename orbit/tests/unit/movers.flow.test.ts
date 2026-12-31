import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "../../server/cache.ts";
import { live } from "../../server/sources/news.ts";
import { movers } from "../../server/sources/movers.ts";
import { record } from "../../server/sources/moversLog.ts";

const blobs = vi.hoisted(() => new Map<string, string>());
vi.mock("@netlify/blobs", () => ({ getStore: ({ name }: { name: string }) => ({
  get: async (key: string) => JSON.parse(blobs.get(`${name}/${key}`) ?? "null") as unknown,
  setJSON: async (key: string, value: unknown) => { blobs.set(`${name}/${key}`, JSON.stringify(value)); return { modified: true }; },
}) }));

/** A stand-in for the sources, with made-up figures, for this test only. */
const NOW = Date.parse("2026-12-30T21:40:00Z"); // 16:40 in New York
const asked: URL[] = [];
let days = 300;
function bars(symbol: string, start: number) {
  const out = [];
  for (let i = days; i >= 0; i--) {
    const t = Date.parse("2026-12-30T05:00:00Z") - i * 86_400_000 + (days - 300) * 86_400_000;
    if (t < start || [0, 6].includes(new Date(t).getUTCDay())) continue;
    const c = symbol === "WILD" ? 50 + (i % 5) * 4 : 50 + (i % 2) * 0.2;
    out.push({ t: new Date(t).toISOString(), o: c, h: c * 1.02, l: c * 0.98, c, v: symbol === "THIN" ? 100 : 2e6, vw: c });
  }
  return out;
}
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  clearCache(); blobs.clear(); asked.length = 0; days = 300;
  for (const k of ["ALPACA_API_KEY_ID", "ALPACA_API_SECRET_KEY", "FINNHUB_API_KEY", "SEC_CONTACT"]) vi.stubEnv(k, "test");
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL) => {
    const url = new URL(input);
    asked.push(url);
    const list = (url.searchParams.get("symbols") ?? "").split(",");
    if (url.pathname.endsWith("/stock/symbol")) return Response.json(["WILD", "CALM", "THIN"].map((symbol) => ({ symbol, description: `${symbol} INC`, mic: "XNAS", type: "Common Stock" })).concat({ symbol: "FUND", description: "FUND", mic: "ARCX", type: "ETP" }));
    if (url.pathname.endsWith("/stocks/bars")) return Response.json({ bars: Object.fromEntries(list.map((s) => [s, bars(s, Date.parse(url.searchParams.get("start")!))])), next_page_token: null });
    if (url.pathname.endsWith("/v1beta1/news")) return Response.json({ news: [{ id: 1, headline: "Wild Inc Q3 results beat", summary: "", source: "benzinga", url: "https://www.benzinga.com/1", symbols: ["WILD"], created_at: "2026-12-30T21:30:00Z", updated_at: "2026-12-30T21:30:00Z", author: "x", content: "", images: [] }], next_page_token: null });
    if (url.pathname.endsWith("company_tickers_exchange.json")) return Response.json({ data: [[7, "Wild Inc", "WILD", "Nasdaq"]] });
    if (url.pathname.endsWith("browse-edgar")) return new Response(url.searchParams.get("type") === "8-K" ? `<feed><entry><title>8-K - Wild Inc (0000000007) (Filer)</title><link href="https://www.sec.gov/w"/><summary type="html">Item 2.02: x</summary><updated>2026-12-30T16:31:00-05:00</updated><id>urn:tag:sec.gov,2008:accession-number=0000000007-26-000001</id></entry></feed>` : "<feed></feed>");
    if (url.hostname === "feeds.nos.nl") return new Response("<rss><channel></channel></rss>");
    return Response.json([]);
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("the whole way from the sources to the answer", () => {
  it("finds the restless shares, without funds and shares that hardly trade", async () => {
    const { movers: list, scanned, day, problems } = await movers();
    expect([list.map((m) => m.symbol), scanned, day, problems]).toEqual([["WILD", "CALM"], 3, "2026-12-30", []]);
    expect(list[0]).toMatchObject({ name: "Wild Inc", news: { title: "Wild Inc Q3 results beat", source: "Benzinga" } });
    expect(list[0]!.rate.up).toBeGreaterThan(50);
    expect(list[1]!.rate).toMatchObject({ up: 0, down: 0 });
  });
  it("writes a list down once a day, and later how it turned out", async () => {
    expect(await record()).toEqual([{ day: "2026-12-30", outcome: null }]);
    clearCache();
    expect(await record()).toHaveLength(1);
    days = 310;
    vi.setSystemTime(NOW + 9 * 86_400_000);
    clearCache(); blobs.delete("orbit-cache/movers-v1");
    const later = await record();
    expect(later[0]!.outcome).toMatchObject({ day: "2026-12-30", n: 2 });
    expect(later).toHaveLength(2);
  });
  it("joins the live sources, and answers with nothing when nothing changed", async () => {
    const first = await live(["WILD"], "");
    expect(first.items.map((i) => [i.title, i.results])).toEqual([["Wild Inc: resultaten", true], ["Wild Inc Q3 results beat", true]]);
    expect(first.problems).toEqual([]);
    expect(await live(["WILD"], first.tag)).toMatchObject({ items: [], tag: first.tag });
    expect((await live(["NVDA"], "")).items).toHaveLength(1);
  });
});
