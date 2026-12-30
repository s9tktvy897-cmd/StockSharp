import { describe, expect, it } from "vitest";
import { calendar, easter } from "../../src/lib/holidays";
import { EXCHANGES, marketStatus, toUtc } from "../../src/lib/marketHours";

const ex = (id: string) => EXCHANGES.find((e) => e.id === id)!;
const at = (id: string, isoUtc: string) => marketStatus(ex(id), Date.parse(isoUtc));
const weekdaysOnly = (days: Iterable<string>) =>
  [...days].filter((d) => new Date(d).getUTCDay() % 6 !== 0).sort();

describe("New York holidays match the published NYSE calendar", () => {
  it.each([
    [2026, ["2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19", "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25"], ["2026-11-27", "2026-12-24"]],
    [2027, ["2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24"], ["2027-11-26"]],
    [2028, ["2028-01-17", "2028-02-21", "2028-04-14", "2028-05-29", "2028-06-19", "2028-07-04", "2028-09-04", "2028-11-23", "2028-12-25"], ["2028-07-03", "2028-11-24"]],
  ])("%i", (year, closed, early) => {
    expect([...calendar("NYSE", year).closed.keys()].sort()).toEqual(closed);
    expect([...calendar("NYSE", year).early.keys()].sort()).toEqual(early);
  });
});

describe("other exchanges", () => {
  it("computes Easter", () => {
    expect([2024, 2026, 2027].map(easter)).toEqual(["2024-03-31", "2026-04-05", "2027-03-28"]);
  });
  it("Hong Kong 2027: fourth day of Lunar New Year replaces the Sunday", () => {
    const { closed, early } = calendar("HKEX", 2027);
    expect(closed.has("2027-02-08")).toBe(true);
    expect(closed.has("2027-02-09")).toBe(true);
    expect(closed.has("2027-02-10")).toBe(false);
    expect([...early.keys()].sort()).toEqual(["2027-02-05", "2027-12-24", "2027-12-31"]);
  });
  it("Tokyo 2027", () => {
    const days = weekdaysOnly(calendar("TSE", 2027).closed.keys());
    for (const d of ["2027-01-01", "2027-01-11", "2027-09-20", "2027-11-03", "2027-11-23", "2027-12-31"])
      expect(days).toContain(d);
    expect(days).toContain("2027-03-22"); // equinox on Sunday 21 March
    expect(days).not.toContain("2027-01-04");
  });
  it("London moves Christmas 2027 to Monday and Tuesday", () => {
    const { closed } = calendar("LSE", 2027);
    expect(closed.has("2027-12-27") && closed.has("2027-12-28")).toBe(true);
  });
});

describe("opening hours and clock changes", () => {
  it("opens New York at 14:30 UTC in winter and 13:30 UTC in summer", () => {
    expect(at("NYSE", "2027-01-12T14:29:00Z").phase).toBe("voorbeurs");
    expect(at("NYSE", "2027-01-12T14:30:00Z").phase).toBe("open");
    expect(at("NYSE", "2027-07-13T13:30:00Z").phase).toBe("open");
  });
  it("handles the weeks in March when only New York is on summer time", () => {
    // US clocks change on 14 March 2027, European clocks on 28 March.
    expect(at("NYSE", "2027-03-15T13:30:00Z").phase).toBe("open");
    expect(at("AMS", "2027-03-15T08:00:00Z").phase).toBe("open");
    expect(at("AMS", "2027-03-30T07:00:00Z").phase).toBe("open");
  });
  it("counts down over a weekend with a clock change", () => {
    const status = at("NYSE", "2027-03-12T21:00:00Z"); // Friday 16:00 New York
    expect(status).toMatchObject({ phase: "nabeurs", next: { kind: "open" } });
    expect(new Date(status.next.at).toISOString()).toBe("2027-03-15T13:30:00.000Z");
  });
  it("knows after-hours, the daily pause, the night session and the weekend", () => {
    expect(at("NYSE", "2027-01-13T00:59:00Z").phase).toBe("nabeurs");
    expect(at("NYSE", "2027-01-13T01:30:00Z").phase).toBe("gesloten");
    expect(at("NYSE", "2027-01-13T02:00:00Z").phase).toBe("nacht");
    expect(at("NYSE", "2027-01-16T03:00:00Z").phase).toBe("gesloten"); // Friday 22:00
    expect(at("NYSE", "2027-01-11T02:30:00Z").phase).toBe("nacht"); // Sunday 21:30
  });
  it("closes early after Thanksgiving and says why", () => {
    const status = at("NYSE", "2027-11-26T18:00:00Z");
    expect(status.phase).toBe("nabeurs");
    expect(status.note).toContain("Thanksgiving");
  });
  it("skips a holiday", () => {
    const status = at("NYSE", "2026-12-31T22:00:00Z");
    expect(new Date(status.next.at).toISOString()).toBe("2027-01-04T14:30:00.000Z");
  });
  it("shows the lunch break in Tokyo and Hong Kong", () => {
    expect(at("TSE", "2027-01-12T03:00:00Z").phase).toBe("lunch");
    expect(at("HKEX", "2027-01-12T04:30:00Z").phase).toBe("lunch");
    expect(at("HKEX", "2027-01-12T05:00:00Z").phase).toBe("open");
  });
  it("converts wall time to UTC", () => {
    expect(new Date(toUtc("2027-07-01", 570, "America/New_York")).toISOString()).toBe("2027-07-01T13:30:00.000Z");
  });
});
