import { describe, expect, it } from "vitest";
import { parseRates } from "../../server/sources/ecb";
import { mergeStories, parseGkg } from "../../server/sources/gdelt";
import { shares } from "../../src/lib/portfolio";
import type { WorldStory } from "../../shared/world";

describe("ECB rates", () => {
  it("takes the dollar column and skips days without a rate", () => {
    expect(parseRates("Date,JPY,USD,GBP,\n2026-12-29,173.57,1.0662,0.8,\n2026-12-25,1,N/A,1,\n")).toEqual([["2026-12-29", 1.0662]]);
  });
});

describe("shares", () => {
  it("adds up the same name and sorts", () => {
    expect(shares([{ name: "a", value: 10 }, { name: "b", value: 60 }, { name: "a", value: 30 }]).map((s) => [s.name, s.percent])).toEqual([["b", 60], ["a", 40]]);
    expect(shares([{ name: "a", value: 0 }])).toEqual([]);
  });
});

const line = (title: string, { themes = "ECON_INFLATION,10;ECON_STOCKMARKET,20;ECON_STOCKMARKET,40", places = "1#India#IN#IN##20#77#IN#5;4#Mumbai, Maharashtra, India#IN#IN16#1#18.975#72.8258#-20#9;4#Mumbai, Maharashtra, India#IN#IN16#1#18.975#72.8258#-20#50", url = "https://news.test/a", at = "20261230120000" } = {}) => {
  const c = Array<string>(27).fill("");
  c[1] = "20261230140000"; c[3] = "news.test"; c[4] = url; c[8] = themes; c[10] = places;
  c[26] = `<PAGE_TITLE>${title}</PAGE_TITLE><PAGE_PRECISEPUBTIMESTAMP>${at}</PAGE_PRECISEPUBTIMESTAMP>`;
  return c.join("\t");
};
describe("GDELT", () => {
  it("takes the place that is named most", () => {
    expect(parseGkg(line("Rupee falls &amp; shares drop in Mumbai"))).toEqual([{
      id: "https://news.test/a", title: "Rupee falls & shares drop in Mumbai", url: "https://news.test/a", source: "news.test",
      time: Date.UTC(2026, 11, 30, 12), place: "Mumbai, India", lat: 18.975, lon: 72.8258, exact: true,
    }]);
  });
  it("leaves out other subjects, advertisements, places without a position and links that are not https", () => {
    const title = "Rupee falls and shares drop in Mumbai";
    expect(parseGkg([line(title, { themes: "ECON_STOCKMARKET,2" }), line("Shareholder Alert: contact this law firm"), line(title, { places: "1#India#IN#IN###" }), line(title, { url: "http://news.test" }), ""].join("\n"))).toEqual([]);
  });
  it("does not believe a time in the future", () => {
    expect(parseGkg(line("Rupee falls and shares drop in Mumbai", { at: "20261231120000" }))[0]!.time).toBe(Date.UTC(2026, 11, 30, 14));
  });
  it("shows a headline once and drops old news", () => {
    const s = (id: string, title: string, time: number): WorldStory => ({ id, title, time, url: id, source: id, place: id, lat: 0, lon: 0, exact: true });
    const now = 1e12;
    expect(mergeStories([s("a", "Same title", now - 5), s("b", "Same title!", now - 2), s("c", "Old", now - 13 * 3_600_000)], now).map((x) => x.id)).toEqual(["b"]);
  });
});
