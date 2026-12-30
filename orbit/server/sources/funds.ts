import { readFile } from "node:fs/promises";
import type { Fund, FundHit, Position } from "../../shared/markets.ts";
import { blobCached } from "../blobcache.ts";
import { cached } from "../cache.ts";
import { ApiError } from "../http.ts";
import { decode } from "../text.ts";
import { holders } from "./holders.ts";
import { secJson, secText } from "./sec.ts";

/** Made by scripts/update-holders.mts: every fund that reports, largest first, and the ticker behind a security code. */
type File = { period: string; funds: [cik: number, name: string][]; codes: Record<string, string> };
const file = () => cached("funds-file", 86_400_000, async () => JSON.parse(await readFile(`${process.env.ORBIT_DATA_DIR ?? "server/data"}/funds.json`, "utf8")) as File);

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Every word has to be the start of a word in the name. */
export function matchFunds(funds: File["funds"], question: string, max = 12): FundHit[] {
  const words = plain(question).split(" ").filter(Boolean);
  if (words.length === 0) return [];
  return funds.filter(([, name]) => { const parts = plain(name).split(" "); return words.every((w) => parts.some((p) => p.startsWith(w))); }).slice(0, max).map(([cik, name]) => ({ cik, name }));
}
export const searchFunds = async (question: string): Promise<FundHit[]> => matchFunds((await file()).funds, question);

export type Holding = { cusip: string; name: string; option: Position["option"]; value: number; shares: number };
/** The table has a row per manager within the fund; together they are one position. Bonds are left out. */
export function parseTable(xml: string): Holding[] {
  const out = new Map<string, Holding>();
  const field = (row: string, name: string) => new RegExp(`<(?:\\w+:)?${name}>\\s*([^<]*?)\\s*</`, "i").exec(row)?.[1] ?? "";
  for (const [, row] of xml.matchAll(/<(?:\w+:)?infoTable>([\s\S]*?)<\/(?:\w+:)?infoTable>/gi)) {
    if (field(row!, "sshPrnamtType").toUpperCase() !== "SH") continue;
    const cusip = field(row!, "cusip").toUpperCase().padStart(9, "0");
    const option = (field(row!, "putCall").toLowerCase() || null) as Holding["option"];
    const key = `${cusip}/${option}`;
    const seen = out.get(key) ?? { cusip, option, name: decode(field(row!, "nameOfIssuer")), value: 0, shares: 0 };
    seen.value += Number(field(row!, "value")) || 0;
    seen.shares += Number(field(row!, "sshPrnamt")) || 0;
    out.set(key, seen);
  }
  const list = [...out.values()];
  // The value is in dollars since 2023. A few funds still write thousands: then a typical share would cost less than a dollar.
  const each = list.filter((h) => h.shares > 0 && !h.option).map((h) => h.value / h.shares).sort((a, b) => a - b)[Math.floor(list.length / 2)];
  if (each !== undefined && each < 0.9) for (const h of list) h.value *= 1000;
  return list;
}

type Recent = Record<"accessionNumber" | "filingDate" | "reportDate" | "form", string[]>;
type Report = { accession: string; filed: string; period: string; form: string };
const folder = (cik: number, accession: string) => `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replaceAll("-", "")}`;

async function table(cik: number, accession: string): Promise<Holding[]> {
  const base = folder(cik, accession);
  const { directory } = await secJson<{ directory: { item: { name: string }[] } }>(`${base}/index.json`);
  const name = directory.item.map((i) => i.name).find((n) => /\.xml$/i.test(n) && !/^primary_doc/i.test(n));
  return name ? parseTable(await secText(`${base}/${name}`)) : [];
}
/** The report of one quarter. A correction replaces it, or adds positions that were kept secret at first. */
async function quarter(cik: number, reports: readonly Report[], period: string): Promise<{ list: Holding[]; report: Report }> {
  const own = reports.filter((r) => r.period === period).sort((a, b) => a.filed.localeCompare(b.filed));
  let use = own.filter((r) => r.form === "13F-HR").at(-1) ?? own[0]!;
  const extra: Report[] = [];
  for (const r of own.filter((x) => x.form === "13F-HR/A").slice(-3)) {
    const kind = /<(?:\w+:)?amendmentType>\s*([^<]*)/i.exec(await secText(`${folder(cik, r.accession)}/primary_doc.xml`))?.[1] ?? "";
    if (/NEW/i.test(kind)) extra.push(r); else use = r;
  }
  const lists = [await table(cik, use.accession)];
  for (const r of extra) lists.push(await table(cik, r.accession));
  return { list: lists.flat(), report: use };
}

const key = (h: Pick<Holding, "cusip" | "option">) => `${h.cusip}/${h.option}`;
/** `split` says that a share cannot be compared between the two quarters. */
export function compare(now: readonly Holding[], before: readonly Holding[] | null, codes: Record<string, string>, split: ReadonlySet<string>): Pick<Fund, "total" | "totalBefore" | "count" | "positions" | "sold"> {
  const sum = (list: readonly Holding[]) => list.reduce((a, h) => a + h.value, 0);
  const total = sum(now);
  const old = new Map((before ?? []).map((h) => [key(h), h]));
  const ids = new Set(now.map(key));
  return {
    total, totalBefore: before && sum(before), count: now.length,
    positions: [...now].sort((a, b) => b.value - a.value).slice(0, 100).map((h) => ({
      symbol: codes[h.cusip] ?? null, name: h.name, option: h.option, value: h.value, shares: h.shares, weight: total ? (h.value / total) * 100 : 0,
      before: !before || split.has(h.cusip) ? null : (old.get(key(h))?.shares ?? 0),
    })),
    sold: [...old.values()].filter((h) => !ids.has(key(h))).sort((a, b) => b.value - a.value).slice(0, 25).map((h) => ({ symbol: codes[h.cusip] ?? null, name: h.name, option: h.option, value: h.value })),
  };
}

export const fund = (cik: number): Promise<Fund> => blobCached(`fund-v1/${cik}`, 12 * 3_600_000, async () => {
  const [{ codes, funds }, { name, filings: { recent: r } }] = await Promise.all([file(), secJson<{ name: string; filings: { recent: Recent } }>(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`)]);
  const reports = r.form.flatMap((form, i): Report[] => (/^13F-HR(\/A)?$/.test(form) ? [{ form, accession: r.accessionNumber[i]!, filed: r.filingDate[i]!, period: r.reportDate[i]! }] : []));
  const [latest, earlier] = [...new Set(reports.filter((x) => x.form === "13F-HR").map((x) => x.period))].sort().reverse();
  if (!latest) throw new ApiError(404, "NO_13F", "Dit fonds meldt geen aandelen bij de SEC.");
  const now = await quarter(cik, reports, latest);
  const before = earlier ? await quarter(cik, reports, earlier) : null;
  // A share that halved or doubled in price may have been split; the file with all funds knows.
  const old = new Map((before?.list ?? []).map((h) => [key(h), h.value / h.shares]));
  const odd = now.list.filter((h) => { const p = old.get(key(h)); const rate = p ? p / (h.value / h.shares) : 1; return rate > 1.45 || rate < 0.65; });
  const split = new Set((await Promise.all(odd.slice(0, 200).map(async (h) => (codes[h.cusip] && (await holders(codes[h.cusip]!).catch(() => null))?.comparable === false ? h.cusip : "")))).filter(Boolean));
  return {
    cik, name: funds.find(([id]) => id === cik)?.[1] ?? name, period: latest, before: earlier ?? null, filed: now.report.filed, url: `${folder(cik, now.report.accession)}/`,
    ...compare(now.list, before?.list ?? null, codes, split), fetchedAt: Date.now(),
  };
});
