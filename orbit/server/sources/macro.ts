import type { CurvePoint, Macro } from "../../shared/macro.ts";
import { blobCached } from "../blobcache.ts";
import { ApiError } from "../http.ts";
import { finite, getJson, getText } from "./upstream.ts";

const rows = (csv: string): string[][] => csv.trim().split(/\r?\n/).map((l) => l.split(",").map((c) => c.replaceAll('"', "").trim()));

/** One line per day, newest first, with a column per maturity such as "1.5 Month" or "10 Yr". */
export function parseCurve(csv: string): { date: string; points: CurvePoint[] }[] {
  const [head = [], ...body] = rows(csv);
  return body.flatMap((r) => {
    const [m, d, y] = (r[0] ?? "").split("/");
    if (!y) return [];
    const points = head.slice(1).flatMap((name, i): CurvePoint[] => {
      const [n, unit] = [Number.parseFloat(name), name.includes("Yr") ? "jr" : "mnd"];
      const value = Number.parseFloat(r[i + 1] ?? "");
      return Number.isFinite(n) && Number.isFinite(value) ? [{ label: `${String(n).replace(".", ",")} ${unit}`, years: unit === "jr" ? n : n / 12, value }] : [];
    });
    return [{ date: `${y}-${m}-${d}`, points }];
  }).sort((a, b) => a.date.localeCompare(b.date));
}
async function curve(now: number): Promise<Macro["curve"]> {
  const year = new Date(now).getUTCFullYear();
  const get = async (y: number) => parseCurve(await getText("US Treasury", `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${y}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${y}&page&_format=csv`));
  let days = await get(year);
  if (days.length < 25) days = [...(await get(year - 1)), ...days]; // the first weeks of a year
  const last = days.at(-1);
  if (!last) throw new ApiError(502, "NO_DATA", "US Treasury gaf geen rentes.");
  const month = new Date(Date.parse(last.date) - 30 * 86_400_000).toISOString().slice(0, 10);
  return { ...last, monthAgo: days.findLast((d) => d.date <= month)?.points ?? null };
}

const FRED: { id: string; label: string; unit: "%" | "punten"; yearly?: boolean; back: number }[] = [
  { id: "CPIAUCSL", label: "Inflatie over 12 maanden", unit: "%", yearly: true, back: 1 },
  { id: "UNRATE", label: "Werkloosheid", unit: "%", back: 1 },
  { id: "BAMLH0A0HYM2", label: "Kredietopslag van risicovolle bedrijven", unit: "%", back: 21 },
  { id: "VIXCLS", label: "VIX, slotstand", unit: "punten", back: 21 },
];
export const observations = (csv: string) => rows(csv).slice(1).map((r) => ({ date: r[0] ?? "", value: Number.parseFloat(r[1] ?? "") })).filter((r) => Number.isFinite(r.value));
/** Per week, on the Wednesday of the balance sheet. WALCL and WTREGEN are in millions, RRPONTSYD is in billions of dollars. */
export function toLiquidity(balance: string, treasury: string, repo: string): Macro["liquidity"] {
  const [cash, parked] = [observations(treasury), observations(repo)];
  return observations(balance).flatMap(({ date, value }) => {
    const t = cash.findLast((o) => o.date <= date);
    // A holiday has no overnight number, so the last one before it counts.
    const r = parked.findLast((o) => o.date <= date);
    if (!t || !r) return [];
    const row = { balance: value / 1000, treasury: t.value / 1000, repo: r.value };
    return [{ date, net: row.balance - row.treasury - row.repo, ...row }];
  });
}
/** `back`: how many observations earlier the comparison is. Inflation is the change of the index over twelve months. */
export function readFred(csv: string, yearly: boolean, back: number): { date: string; value: number; before: number | null } | null {
  const list = observations(csv);
  const at = (r: { date: string; value: number } | undefined): number | null => {
    if (!r) return null;
    if (!yearly) return r.value;
    // By date and not by position, because a month can be missing.
    const then = list.find((x) => x.date === `${Number(r.date.slice(0, 4)) - 1}${r.date.slice(4)}`);
    return then ? (r.value / then.value - 1) * 100 : null;
  };
  const last = list.at(-1);
  const value = at(last);
  return last && value !== null ? { date: last.date, value, before: at(list.at(-1 - back)) } : null;
}

type Cot = Record<string, string>;
async function futures(): Promise<Macro["futures"]> {
  const url = "https://publicreporting.cftc.gov/resource/gpe5-46if.json?$limit=2&$order=report_date_as_yyyy_mm_dd%20DESC&cftc_contract_market_code=13874A";
  const [now, before] = await getJson<Cot[]>("CFTC", url);
  if (!now) throw new ApiError(502, "NO_DATA", "CFTC gaf geen posities.");
  const net = (r: Cot | undefined, key: string) => {
    const [long, short] = [finite(Number(r?.[`${key}_positions_long`])), finite(Number(r?.[`${key}_positions_short`]))];
    return long !== null && short !== null ? long - short : null;
  };
  return {
    date: now.report_date_as_yyyy_mm_dd!.slice(0, 10),
    groups: [["Vermogensbeheerders", "asset_mgr"], ["Hedgefondsen", "lev_money"]].flatMap(([name, key]) => {
      const value = net(now, key!);
      return value === null ? [] : [{ name: name!, net: value, before: net(before, key!) }];
    }),
  };
}

export const macro = (): Promise<Macro> => blobCached("macro-v2", 3 * 3_600_000, async () => {
  const now = Date.now();
  const since = new Date(now - 800 * 86_400_000).toISOString().slice(0, 10);
  const fred = (id: string) => getText("FRED", `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${since}`);
  const [c, f, l, ...series] = await Promise.allSettled([
    curve(now), futures(), Promise.all(["WALCL", "WTREGEN", "RRPONTSYD"].map(fred)).then(([a, b, r]) => toLiquidity(a!, b!, r!)),
    ...FRED.map(async (s): Promise<Macro["series"][number]> => {
      const read = readFred(await fred(s.id), s.yearly ?? false, s.back);
      if (!read) throw new ApiError(502, "NO_DATA", `FRED gaf geen cijfer voor ${s.label.toLowerCase()}.`);
      return { id: s.id, label: s.label, unit: s.unit, source: "FRED", ...read };
    }),
  ] as const);
  const problems = [c, f, l, ...series].flatMap((r) => (r.status === "rejected" ? [r.reason instanceof ApiError ? r.reason.message : "Een bron antwoordt niet."] : []));
  if (problems.length === 3 + FRED.length) throw new ApiError(502, "SOURCE_DOWN", "Geen van de economische bronnen antwoordt.");
  return {
    curve: c.status === "fulfilled" ? c.value : null, futures: f.status === "fulfilled" ? f.value : null, liquidity: l.status === "fulfilled" ? l.value.slice(-104) : [],
    series: series.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])), problems: [...new Set(problems)], fetchedAt: now,
  };
});
