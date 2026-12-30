import { type Energy, GRIDS, type Hours, PASSENGERS } from "../../shared/signals.ts";
import { blobCached } from "../blobcache.ts";
import { env } from "../env.ts";
import { ApiError } from "../http.ts";
import { getJson, getText, requireKey } from "./upstream.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
type Days = Record<string, number>;

/** The site of the TSA has a table per year with a day and a number of people. */
export function parsePassengers(html: string): Days {
  const cells = [...html.matchAll(/<td[^>]*>\s*(?:<[^>]+>\s*)*([^<]*)/g)].map((m) => m[1]!.trim());
  const out: Days = {};
  cells.forEach((cell, i) => {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(cell);
    const people = Number((cells[i + 1] ?? "").replaceAll(",", ""));
    if (m && people > 0) out[`${m[3]}-${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}`] = people;
  });
  return out;
}
const TSA = "https://www.tsa.gov/travel/passenger-volumes";
const passengers = (year: number, thisYear: number): Promise<Days> => blobCached(`tsa-v1/${year}`, year === thisYear ? 4 * HOUR : 7 * DAY, async () => {
  const days = parsePassengers(await getText("TSA", year === thisYear ? TSA : `${TSA}/${year}`));
  return Object.fromEntries(Object.entries(days).filter(([day]) => day.startsWith(String(year))));
});

type EiaRow = { period?: string; respondent?: string; value?: string | number | null };
type EiaAnswer = { response?: { data?: EiaRow[] } };
/** The key of the EIA only works in the address, as its documentation says. */
async function eia(path: string, params: [string, string][]): Promise<EiaRow[]> {
  const url = new URL(`https://api.eia.gov/v2/electricity/rto/${path}/data/`);
  for (const [k, v] of [["api_key", requireKey(env("EIA_API_KEY"), "de EIA", "EIA_API_KEY")], ["data[0]", "value"], ["facets[type][]", "D"], ["length", "5000"], ...params]) url.searchParams.append(k!, v!);
  const rows = (await getJson<EiaAnswer>("EIA", url, {}, 20_000).catch((e: unknown) => {
    // Its site refuses some networks before it looks at the key, so blaming the key would be wrong.
    throw e instanceof ApiError && e.code === "SOURCE_PLAN" ? new ApiError(502, "SOURCE_PLAN", "De EIA laat onze server er nu niet in. De stroomcijfers ontbreken daardoor.") : e;
  })).response?.data;
  if (!Array.isArray(rows)) throw new ApiError(502, "SOURCE_ERROR", "De EIA gaf een onleesbaar antwoord.");
  return rows;
}
const amount = (v: EiaRow["value"]) => (v === null || v === undefined || v === "" ? NaN : Number(v));

export function byGrid(rows: readonly EiaRow[]): Record<string, Days> {
  const out: Record<string, Days> = {};
  for (const r of rows) {
    const value = amount(r.value);
    if (r.respondent && r.period && value > 0) (out[r.respondent] ??= {})[r.period.slice(0, 10)] = value;
  }
  return out;
}
const demand = (year: number, thisYear: number): Promise<Record<string, Days>> => blobCached(`eia-v1/${year}`, year === thisYear ? 3 * HOUR : 7 * DAY, async () =>
  byGrid(await eia("daily-region-data", [["frequency", "daily"], ["facets[timezone][]", "Eastern"], ...GRIDS.map((g): [string, string] => ["facets[respondent][]", g.id]), ["start", `${year}-01-01`], ["end", `${year}-12-31`]])));

/** One value per day without gaps in the dates. A day that is far off from the days around it is a fault in the report. */
export function toSeries(days: Days, start: string, end: string): (number | null)[] {
  const out: (number | null)[] = [];
  for (let at = Date.parse(start); at <= Date.parse(end); at += DAY) out.push(days[new Date(at).toISOString().slice(0, 10)] ?? null);
  return out.map((v, i) => {
    if (v === null) return null;
    const near = out.slice(Math.max(0, i - 10), i + 11).filter((x): x is number => x !== null).sort((a, b) => a - b);
    const middle = near[Math.floor(near.length / 2)]!;
    return near.length >= 7 && (v < middle * 0.4 || v > middle * 2.5) ? null : v;
  });
}

export async function energy(): Promise<Energy> {
  const now = new Date();
  const thisYear = now.getUTCFullYear();
  const years = [4, 3, 2, 1, 0].map((back) => thisYear - back);
  const start = `${years[0]}-01-01`;
  const end = now.toISOString().slice(0, 10);
  const problems: string[] = [];
  const whole = async <T,>(load: (year: number) => Promise<T>): Promise<T[]> => {
    const parts = await Promise.allSettled(years.map(load));
    const failed = parts.find((p) => p.status === "rejected");
    if (failed) problems.push(failed.reason instanceof ApiError ? failed.reason.message : "Een bron antwoordt niet.");
    return parts.flatMap((p) => (p.status === "fulfilled" ? [p.value] : []));
  };
  const [power, people] = await Promise.all([whole((y) => demand(y, thisYear)), whole((y) => passengers(y, thisYear))]);
  const series = [...GRIDS.map((g) => ({ id: g.id, days: Object.assign({}, ...power.map((p) => p[g.id] ?? {})) as Days })), { id: PASSENGERS.id, days: Object.assign({}, ...people) as Days }]
    .filter((s) => Object.keys(s.days).length > 0).map((s) => ({ id: s.id, values: toSeries(s.days, start, end) }));
  if (series.length === 0) throw new ApiError(502, "SOURCE_DOWN", problems[0] ?? "Er zijn nu geen cijfers.");
  return { start, series, problems: [...new Set(problems)], fetchedAt: Date.now() };
}

export function toHours(rows: readonly EiaRow[]): Hours["hours"] {
  return rows.flatMap((r) => {
    const time = Date.parse(`${r.period}:00:00Z`);
    const value = amount(r.value);
    return Number.isFinite(time) && value > 0 ? [{ time, value }] : [];
  }).sort((a, b) => a.time - b.time);
}
export function hours(id: string): Promise<Hours> {
  if (!GRIDS.some((g) => g.id === id)) throw new ApiError(404, "UNKNOWN", "Dit stroomgebied ken ik niet.");
  return blobCached(`eia-hours-v1/${id}`, 30 * 60_000, async () => {
    const from = new Date(Date.now() - 15 * DAY).toISOString().slice(0, 13);
    return { id, hours: toHours(await eia("region-data", [["frequency", "hourly"], ["facets[respondent][]", id], ["start", from]])), fetchedAt: Date.now() };
  });
}
