import { describe, expect, it } from "vitest";
import { parseRss } from "../../server/sources/news";
import { periods, toStatements } from "../../server/sources/sec";
import { httpsUrl, plainText } from "../../server/text";
import type { NewsItem } from "../../shared/company";
import { filterNews, mergeNews } from "../../src/lib/news";

const item = (id: string, title: string, minute: number, more: Partial<NewsItem> = {}): NewsItem =>
  ({ id, title, time: minute * 60_000, summary: "", source: "A", url: "https://example.com/" + id, lang: "en", symbols: [], ...more });

describe("text from outside", () => {
  it("becomes plain text", () => {
    expect(plainText("<p>AEX &amp; Dow <b>dalen</b></p><script>x</script>")).toBe("AEX & Dow dalen x");
    expect(plainText("a &#8364; b &#x26; c &lt;b&gt;")).toBe("a € b & c <b>");
    expect(plainText("woord ".repeat(100), 20).length).toBeLessThanOrEqual(21);
  });
  it("only keeps https links", () => {
    expect(httpsUrl("https://nos.nl/a")).toBe("https://nos.nl/a");
    for (const bad of ["http://nos.nl", "javascript:alert(1)", "data:text/html,x", "", null]) expect(httpsUrl(bad)).toBeNull();
  });
  it("reads RSS, also with one item", () => {
    const xml = (link: string) => `<rss><channel><item><title><![CDATA[Beurs & meer]]></title><link>${link}</link><description><![CDATA[<p>Tekst</p>]]></description><pubDate>Wed, 30 Dec 2026 12:00:00 +0100</pubDate></item></channel></rss>`;
    expect(parseRss(xml("https://nos.nl/l/1"), "NOS")).toEqual([
      { id: "https://nos.nl/l/1", time: Date.parse("2026-12-30T11:00:00Z"), title: "Beurs & meer", summary: "Tekst", source: "NOS", url: "https://nos.nl/l/1", lang: "nl", symbols: [] },
    ]);
    expect(parseRss(xml("javascript:x"), "NOS")).toEqual([]);
    expect(parseRss("<rss><channel></channel></rss>", "NOS")).toEqual([]);
  });
});

describe("mergeNews", () => {
  it("joins the same news and keeps the earliest", () => {
    const list = mergeNews([
      item("2", "Nvidia shares fall after new export rules", 5, { source: "B", symbols: ["NVDA"] }),
      item("1", "Nvidia shares fall after new export rules - update", 1, { symbols: ["AMD"] }),
      item("3", "Oil rises on supply worries", 3),
    ]);
    expect(list.map((s) => s.id)).toEqual(["3", "1"]);
    expect(list[1]).toMatchObject({ also: [{ source: "B" }], symbols: ["AMD", "NVDA"] });
  });
  it("keeps different news apart, and joins one report under two companies", () => {
    expect(mergeNews([item("1", "Apple raises prices", 1), item("2", "Apple cuts prices", 2)])).toHaveLength(2);
    const [one, ...rest] = mergeNews([item("1", "Chips and more", 1, { symbols: ["AMD"] }), item("1", "Chips and more", 1, { symbols: ["NVDA"] })]);
    expect(rest).toEqual([]);
    expect(one!.symbols).toEqual(["AMD", "NVDA"]);
  });
  it("filters", () => {
    const list = mergeNews([item("1", "Apple raises prices", 1), item("2", "Olie wordt duurder", 100, { lang: "nl", source: "NOS" })]);
    const none = { source: "", lang: "", hours: 0, text: "" };
    expect(filterNews(list, { ...none, lang: "nl" }, 0)).toHaveLength(1);
    expect(filterNews(list, { ...none, hours: 1 }, 101 * 60_000).map((s) => s.id)).toEqual(["2"]);
    expect(filterNews(list, { ...none, text: "APPLE" }, 0).map((s) => s.id)).toEqual(["1"]);
    expect(filterNews(list, { ...none, source: "NOS" }, 0)).toHaveLength(1);
  });
});

describe("SEC facts", () => {
  const f = (start: string, end: string, val: number, filed = "2026-01-01") => ({ start, end, val, filed });
  const year = [f("2025-01-01", "2025-03-31", 10), f("2025-01-01", "2025-06-30", 25), f("2025-01-01", "2025-09-30", 45), f("2025-01-01", "2025-12-31", 70)];
  it("takes quarters from running totals", () => {
    const { quarters, years } = periods(year, true);
    expect([...quarters].map(([end, q]) => [end, q.val])).toEqual([["2025-03-31", 10], ["2025-06-30", 15], ["2025-09-30", 20], ["2025-12-31", 25]]);
    expect([...years.values()].map((y) => y.val)).toEqual([70]);
  });
  it("does not subtract profit per share, and prefers the latest filing", () => {
    expect([...periods(year, false).quarters.keys()]).toEqual(["2025-03-31"]);
    expect(periods([f("2025-01-01", "2025-03-31", 1, "2025-05-01"), f("2025-01-01", "2025-03-31", 2, "2026-05-01")], true).quarters.get("2025-03-31")!.val).toBe(2);
  });
  it("does not make a quarter out of a gap", () => {
    expect([...periods([year[0]!, year[2]!], true).quarters.keys()]).toEqual(["2025-03-31"]);
  });
  it("uses the main currency and the first concept that has a period", () => {
    const s = toStatements({ facts: { "us-gaap": {
      Revenues: { units: { EUR: year, USD: [f("2025-01-01", "2025-12-31", 77)] } },
      NetIncomeLoss: { units: { EUR: year.map((x) => ({ ...x, val: x.val / 10 })) } },
    } } });
    expect(s.currency).toBe("EUR");
    expect(s.years).toEqual([{ start: "2025-01-01", end: "2025-12-31", filed: "2026-01-01", revenue: 70, netIncome: 7 }]);
  });
});
