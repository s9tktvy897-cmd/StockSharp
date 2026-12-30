import { describe, expect, it } from "vitest";
import type { NewsItem } from "../../shared/company.ts";
import { announcedDate, settle, shortName, usualHour } from "../../server/sources/reportDate.ts";
import { type Story, newest } from "../../src/lib/news.ts";

const item = (day: string, title: string, summary = "", source = "Benzinga"): NewsItem => ({ id: title + day, time: Date.parse(`${day}T12:00:00Z`), title, summary, source, url: `https://x.test/${day}`, lang: "en", symbols: [] });
const find = (items: NewsItem[], name = "Applied Digital Corp.", symbol = "APLD") => announcedDate(items, name, symbol, "2026-12-30");

describe("the day of the results", () => {
  it("reads the announcement of the company, with the moment", () => {
    expect(find([item("2026-12-22", "Applied Digital Sets Fiscal Second Quarter 2027 Conference Call for Thursday, January 7, 2027, at 5:00 p.m. Eastern Time", "", "GlobeNewswire")]))
      .toMatchObject({ date: "2027-01-07", hour: "na", basis: { kind: "bedrijf", source: "GlobeNewswire" } });
  });
  it("reads it from an article, without a year", () => {
    expect(find([item("2026-12-28", "Applied Digital Gears Up For Q2 Print", "Applied Digital reports Q2 earnings Jan. 7; analysts expect a 22-cent loss. Shares rose 1.6%.")]))
      .toMatchObject({ date: "2027-01-07", hour: null, basis: { kind: "bericht" } });
  });
  it("takes the company itself above articles, and the newest announcement above an older one", () => {
    const articles = ["26", "27", "28"].map((d) => item(`2026-12-${d}`, "Applied Digital reports earnings Jan. 5"));
    const wire = (day: string, date: string) => item(day, `Applied Digital reschedules earnings release to ${date}`, "", "PR Newswire");
    expect(find([...articles, wire("2026-12-10", "January 6"), wire("2026-12-22", "January 7")])?.date).toBe("2027-01-07");
  });
  it("is not misled by other dates or other companies", () => {
    expect(find([
      item("2026-12-28", "Applied Digital results for the quarter ended November 30", "The earnings since January 2 were good."),
      item("2026-12-28", "CoreWeave reports earnings on Jan. 12"),
      item("2026-12-28", "Applied Digital opens a site on January 9"),
      item("2026-12-01", "Applied Digital earnings date is Dec. 3"),
    ])).toBeNull();
  });
  it("knows a company by its short name", () => expect(["Applied Digital Corp.", "The Goldman Sachs Group, Inc.", "Delta Air Lines Inc"].map(shortName)).toEqual(["Applied Digital", "Goldman Sachs", "Delta Air"]));

  const guess = (date: string, extra = {}) => ({ symbol: "APLD", date, hour: "na" as const, epsEstimate: -0.3, revenueEstimate: 1, quarter: 2, year: 2027, ...extra });
  const told = { date: "2027-01-07", hour: null, basis: { kind: "bericht" as const, source: "Benzinga", url: "https://x.test", time: 1 } };
  it("puts the announced day in place of the guess and keeps the estimates", () => {
    expect(settle([guess("2027-01-05"), guess("2027-04-07")], told, "APLD", "2026-12-30")).toMatchObject({ date: "2027-01-07", guessed: "2027-01-05", epsEstimate: -0.3, hour: null });
    expect(settle([], told, "APLD", "2026-12-30")).toMatchObject({ date: "2027-01-07", epsEstimate: null });
    expect(settle([guess("2027-01-07")], told, "APLD", "2026-12-30", "voor")).toMatchObject({ hour: "voor", guessed: undefined });
  });
  it("says that it does not know when a guess passed without results", () => {
    expect(settle([guess("2026-12-28"), guess("2027-04-07")], null, "APLD", "2026-12-30")).toBeNull();
    expect(settle([guess("2026-12-28", { reported: true }), guess("2027-04-07")], null, "APLD", "2026-12-30")).toMatchObject({ date: "2027-04-07" });
  });
  it("learns the usual moment from what the SEC received", () => {
    const at = (t: string) => Date.parse(t);
    expect(usualHour([at("2026-10-08T10:35:00Z"), at("2026-07-09T10:31:00Z"), at("2026-04-08T10:30:00Z")])).toBe("voor");
    expect(usualHour([at("2026-10-07T20:43:00Z"), at("2026-07-27T21:04:00Z")])).toBe("na");
    expect(usualHour([at("2026-10-07T17:00:00Z"), at("2026-07-27T17:04:00Z")])).toBeNull();
    expect(usualHour([])).toBeNull();
  });
});

describe("the latest news", () => {
  const story = (hours: number): Story => ({ id: String(hours), time: -hours * 3_600_000, title: "", summary: "", source: "", url: "", lang: "en", symbols: [], also: [] });
  it("shows one day, and longer only when little happened", () => {
    expect(newest([1, 2, 3, 4, 5, 30].map(story), 0)).toHaveLength(5);
    expect(newest([1, 2, 30, 40, 50, 100].map(story), 0)).toHaveLength(5);
    expect(newest([1, 100].map(story), 0)).toHaveLength(2);
  });
});
