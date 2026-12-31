import type { Economy, TradeRow } from "../../shared/markets.ts";
import { blobCached } from "../blobcache.ts";
import { ApiError } from "../http.ts";
import { observations } from "./macro.ts";
import { getText } from "./upstream.ts";

type Point = { date: string; value: number };
/** Names of the series are checked on fred.stlouisfed.org: goods, customs basis for imports and F.A.S. basis for exports. */
const COUNTRIES: [country: string, imports: string, exports: string][] = [
  ["Europese Unie", "IMP0003", "EXP0003"], ["Mexico", "IMPMX", "EXPMX"], ["Canada", "IMPCA", "EXPCA"], ["China", "IMPCH", "EXPCH"], ["Vietnam", "IMP5520", "EXP5520"],
  ["Taiwan", "IMP5830", "EXP5830"], ["Japan", "IMPJP", "EXPJP"], ["Zuid-Korea", "IMPKR", "EXPKR"], ["India", "IMP5330", "EXP5330"], ["Thailand", "IMP5490", "EXP5490"],
  ["Verenigd Koninkrijk", "IMPUK", "EXPUK"], ["Zwitserland", "IMP4419", "EXP4419"], ["Maleisië", "IMP5570", "EXP5570"], ["Singapore", "IMP5590", "EXP5590"], ["Brazilië", "IMP3510", "EXP3510"],
];
/** `unit` turns the number of the series into billions of dollars. */
const DEBT: [name: string, id: string, unit: number][] = [["Buitenland", "FDHBFIN", 1], ["Fed, de centrale bank", "FDHBFRBN", 1], ["Overheidsfondsen, zoals pensioenen", "FDHBATN", 1000]];
const PRICES: [id: string, label: string, unit: string][] = [["DCOILWTICO", "Olie, WTI", "$ per vat"], ["DCOILBRENTEU", "Olie, Brent", "$ per vat"], ["DHHNGSP", "Aardgas, Henry Hub", "$ per mln. BTU"], ["PCOPPUSDM", "Koper", "$ per ton"], ["GASREGW", "Benzine in de VS", "$ per gallon"]];

const sum = (list: readonly Point[]) => list.reduce((a, p) => a + p.value, 0);
/** Twelve months together, in billions, because trade has a season. The series are in millions. */
export function yearOfTrade(country: string, imports: readonly Point[], exports: readonly Point[]): (TradeRow & { until: string }) | null {
  const until = [imports.at(-1)?.date ?? "", exports.at(-1)?.date ?? ""].sort()[0]!;
  const [i, e] = [imports, exports].map((l) => l.filter((p) => p.date <= until)) as [Point[], Point[]];
  if (i.length < 12 || e.length < 12) return null;
  const old = i.length >= 24 && e.length >= 24 ? sum(i.slice(-24, -12)) - sum(e.slice(-24, -12)) : null;
  return { country, until, imports: sum(i.slice(-12)) / 1000, exports: sum(e.slice(-12)) / 1000, balanceBefore: old === null ? null : old / 1000 };
}
/** Total debt minus the known holders is what American investors, banks, funds and states have. All on the date of the newest quarter that every series knows. */
export function debtHolders(total: readonly Point[], parts: readonly { name: string; points: readonly Point[] }[]): Economy["debt"] {
  const at = (points: readonly Point[], date: string) => points.find((p) => p.date === date)?.value;
  const known = total.map((p) => p.date).filter((d) => parts.every((p) => at(p.points, d) !== undefined));
  const [date, before] = [known.at(-1), known.at(-5)]; // four quarters earlier
  if (!date) return null;
  const all = at(total, date)!;
  const split = parts.map(({ name, points }) => ({ name, value: at(points, date)!, before: before ? at(points, before)! : null }));
  const rest = (d: string) => at(total, d)! - parts.reduce((a, p) => a + at(p.points, d)!, 0);
  return { date, total: all, holders: [{ name: "Amerikaanse beleggers, banken en fondsen", value: rest(date), before: before ? rest(before) : null }, ...split].sort((a, b) => b.value - a.value) };
}
const daysBefore = (date: string, days: number) => new Date(Date.parse(date) - days * 86_400_000).toISOString().slice(0, 10);
export function priceNow(points: readonly Point[]): { date: string; value: number; month: number | null; year: number | null } | null {
  const last = points.at(-1);
  if (!last) return null;
  const change = (days: number) => { const old = points.findLast((p) => p.date <= daysBefore(last.date, days)); return old && old.value > 0 ? (last.value / old.value - 1) * 100 : null; };
  return { date: last.date, value: last.value, month: change(30), year: change(365) };
}
export function fearNow(near: readonly Point[], far: readonly Point[]): Economy["fear"] {
  const both = near.flatMap((n) => { const f = far.find((x) => x.date === n.date); return f ? [{ date: n.date, near: n.value, far: f.value }] : []; });
  const last = both.at(-1);
  const old = last && both.findLast((p) => p.date <= daysBefore(last.date, 30));
  return last ? { ...last, monthAgo: old ? { near: old.near, far: old.far } : null } : null;
}

export const economy = (): Promise<Economy> => blobCached("economy-v1", 6 * 3_600_000, async () => {
  const now = Date.now();
  const since = new Date(now - 1000 * 86_400_000).toISOString().slice(0, 10);
  const wanted = ["IMP0015", "EXP0015", "GFDEBTN", "VIXCLS", "VXVCLS", ...COUNTRIES.flatMap(([, i, e]) => [i, e]), ...DEBT.map(([, id]) => id), ...PRICES.map(([id]) => id)];
  const series = new Map<string, Point[]>();
  // Eight at a time: FRED is free and has no stated limit, so we stay modest.
  const work = [...wanted];
  const worker = async () => {
    for (let id = work.shift(); id; id = work.shift()) {
      const csv = await getText("FRED", `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${since}`).catch(() => null);
      // An unknown series gives a page instead of a table.
      if (csv && !csv.trimStart().startsWith("<")) series.set(id, observations(csv));
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  if (series.size === 0) throw new ApiError(502, "SOURCE_DOWN", "FRED is nu niet bereikbaar.");
  const get = (id: string) => series.get(id) ?? [];
  const missing = wanted.filter((id) => !series.has(id)).length;
  const world = yearOfTrade("Wereld", get("IMP0015"), get("EXP0015"));
  const rows = COUNTRIES.flatMap(([country, i, e]) => yearOfTrade(country, get(i), get(e)) ?? []).sort((a, b) => b.imports + b.exports - a.imports - a.exports);
  const scale = (points: readonly Point[], unit: number) => points.map((p) => ({ date: p.date, value: p.value / unit }));
  return {
    trade: rows[0] ? { until: rows[0].until, world, rows } : null,
    debt: debtHolders(scale(get("GFDEBTN"), 1000), DEBT.map(([name, id, unit]) => ({ name, points: scale(get(id), unit) }))),
    prices: PRICES.flatMap(([id, label, unit]) => { const p = priceNow(get(id)); return p ? [{ id, label, unit, ...p }] : []; }),
    fear: fearNow(get("VIXCLS"), get("VXVCLS")),
    problems: missing > 0 ? [`FRED gaf ${missing} van de ${wanted.length} reeksen nu niet.`] : [], fetchedAt: now,
  };
});
