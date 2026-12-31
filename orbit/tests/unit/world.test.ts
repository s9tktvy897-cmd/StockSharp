import { describe, expect, it } from "vitest";
import { parseRates } from "../../server/sources/ecb";
import { headline, mergeStories, parseGkg, partOf } from "../../server/sources/gdelt";
import { chooseCallouts } from "../../src/lib/callouts";
import { EMPTY, addToTape, periods } from "../../src/lib/tape";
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
      id: "https://news.test/a", kind: "rente", title: "Rupee falls & shares drop in Mumbai", url: "https://news.test/a", source: "news.test",
      time: Date.UTC(2026, 11, 30, 12), place: "Mumbai, India", lat: 18.975, lon: 72.8258, exact: true, country: "India", part: "Azië", sites: 1,
    }]);
  });
  it("leaves out other subjects, advertisements, places without a position and links that are not https", () => {
    const title = "Rupee falls and shares drop in Mumbai";
    expect(parseGkg([line(title, { themes: "SPORT,2" }), line("A quiet walk along the river in Mumbai"), line("Shareholder Alert: contact this law firm"), line(title, { url: "http://news.test" }), ""].join("\n"))).toEqual([]);
  });
  it("knows war from ordinary crime and from the Salvation Army", () => {
    const kind = (title: string, themes: string) => parseGkg(line(title, { themes }))[0]?.kind;
    expect(kind("Troops cross the border at night", "ARMEDCONFLICT,1;MILITARY,2;MILITARY,9;CEASEFIRE,3")).toBe("conflict");
    expect(kind("Drone strike hits a warehouse", "ARMEDCONFLICT,1;ARMEDCONFLICT,2;KILL,5")).toBeUndefined();
    expect(kind("Army of helpers fills the stockings", "MILITARY,1;MILITARY,2;MILITARY,3;MILITARY,4")).toBeUndefined();
  });
  it("reads the subject from the headline", () => {
    const kind = (title: string) => parseGkg(line(title))[0]?.kind;
    expect(["Fed minutes point to more rate hikes", "Oil prices drop as inventories rise", "New tariffs on steel from Monday", "Wall Street closes lower again", "Chipmaker agrees to a takeover", "Unemployment falls to a record low"].map(kind)).toEqual(["rente", "energie", "handel", "beurs", "bedrijven", "economie"]);
  });
  it("keeps a report on money without a place, for the list only", () => {
    expect(parseGkg(line("Fed minutes point to more rate hikes", { places: "" }))[0]).toMatchObject({ place: null, part: null, country: null });
    expect(parseGkg(line("Troops cross the border at night", { places: "", themes: "ARMEDCONFLICT,1;MILITARY,2;MILITARY,9;CEASEFIRE,3" }))).toEqual([]);
  });
  it("takes the name of the site off a headline, and leaves the headline whole", () => {
    expect(headline("Oil prices drop as inventories rise | News | Daily Post", "dailypost.test")).toBe("Oil prices drop as inventories rise");
    expect(headline("Oil prices drop as inventories rise - Daily Post", "dailypost.test")).toBe("Oil prices drop as inventories rise");
    expect(headline("Oil prices drop on Monday - what comes next", "dailypost.test")).toBe("Oil prices drop on Monday - what comes next");
  });
  it("leaves out town news from America, but not from its capital or another country", () => {
    const at = (name: string, code: string) => parseGkg(line("Unemployment falls to a record low", { places: `3#${name}#${code}#${code}##39#-86#1#5` })).length;
    expect([at("Kokomo, Indiana, United States", "US"), at("Washington, District of Columbia, United States", "US"), at("Mumbai, Maharashtra, India", "IN")]).toEqual([0, 1, 1]);
  });
  it("divides the world", () => {
    const at: [number, number][] = [[40.7, -74], [51.5, 0], [52.4, 4.9], [35.7, 51.4], [32.1, 34.8], [30, 31.2], [9, 38.7], [-26, 28], [19, 73], [35.7, 139.7], [-6.2, 106.8], [-33.9, 151.2], [55.7, 37.6]];
    expect(at.map(([lat, lon]) => partOf(lat, lon))).toEqual(["Amerika", "Europa", "Europa", "Midden-Oosten", "Midden-Oosten", "Afrika", "Afrika", "Afrika", "Azië", "Azië", "Azië", "Oceanië", "Europa"]);
  });
  it("does not believe a time in the future", () => {
    expect(parseGkg(line("Rupee falls and shares drop in Mumbai", { at: "20261231120000" }))[0]!.time).toBe(Date.UTC(2026, 11, 30, 14));
  });
  it("shows a headline once and drops old news", () => {
    const s = (id: string, title: string, time: number): WorldStory => ({ id, kind: "beurs", title, time, url: id, source: id, place: id, lat: 0, lon: 0, exact: true, country: id, part: "Afrika", sites: 1 });
    const now = 1e12;
    expect(mergeStories([s("a", "Same title", now - 5), s("b", "Same title!", now - 2), s("c", "Old", now - 25 * 3_600_000)], now)).toMatchObject([{ id: "a", sites: 2 }]);
    // Twice from one site is one site, and a known paper is shown first.
    const [one] = mergeStories([s("x.test", "Big news", now - 9), { ...s("x2", "Big news", now - 8), source: "x.test" }, s("reuters.com", "Big news", now - 1)], now);
    expect(one).toMatchObject({ source: "reuters.com", sites: 2, time: now - 9 });
  });
});

describe("cards beside the globe", () => {
  const p = (key: string, x: number, y: number, weight = 1, depth = 0.6) => ({ key, x, y, weight, depth });
  it("fills the seats with the busiest places, in the order of their height", () => {
    const got = chooseCallouts([], [p("a", 10, 90, 5), p("b", 20, 10, 4), p("c", 30, 50, 1), p("d", 90, 5), p("edge", 95, 5, 9, 0.1)], 50, 2);
    expect(got.map((c) => c.side + c.key)).toEqual(["leftb", "lefta", "rightd"]);
  });
  it("keeps a card until its place turns away or crosses over", () => {
    const before = chooseCallouts([], [p("c", 480, 50)], 500, 1);
    expect(chooseCallouts(before, [p("c", 520, 50), p("a", 10, 90, 9)], 500, 1)).toEqual(before);
    expect(chooseCallouts(before, [p("c", 560, 50)], 500, 1)[0]!.side).toBe("right");
    expect(chooseCallouts(before, [p("c", 480, 50, 1, 0.1)], 500, 1)).toEqual([]);
  });
});

describe("the tape", () => {
  const t = (price: number, volume: number) => ({ price, volume, time: 0 });
  it("keeps the latest and the largest, with the direction against the trade before", () => {
    let tape = addToTape(EMPTY, [t(10, 1), t(11, 100), t(11, 2)]);
    tape = addToTape(tape, [t(9, 5)]);
    expect(tape.latest.map((x) => [x.price, x.dir])).toEqual([[9, "down"], [11, "up"], [11, "up"], [10, undefined]]);
    expect(tape.largest.map((x) => x.volume)).toEqual([100, 5, 2, 1]);
    expect(tape.count).toBe(4);
  });
  it("counts VWAP and volume back from the last minute", () => {
    const c = (minute: number, close: number, volume: number) => ({ time: minute * 60_000, open: close, high: close, low: close, close, volume });
    // Last two minutes: (20 x 1 + 30 x 3) / 4 = 27.5.
    expect(periods([c(0, 10, 4), c(1, 20, 1), c(2, 30, 3)], [["all", 99], ["two", 2]])).toEqual([{ label: "all", vwap: 18.75, volume: 8, value: 150 }, { label: "two", vwap: 27.5, volume: 4, value: 110 }]);
  });
});
