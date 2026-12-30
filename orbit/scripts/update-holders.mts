/**
 * Makes server/data/holders from the quarterly 13F files of the SEC: per share the ten largest funds and their change.
 * And server/data/funds.json: every fund that reports, and the ticker behind each security code (CUSIP).
 *   node scripts/update-holders.mts <newest.zip> <previous.zip> <finnhub-symbols.json>
 * The files are on https://www.sec.gov/data-research/sec-markets-data/form-13f-data-sets, about 100 MB each. That is too
 * much for a function on the server, so the short version is part of the code and is renewed four times a year.
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const [newest, previous, symbolFile] = process.argv.slice(2);
if (!newest || !previous || !symbolFile) throw new Error("Usage: update-holders.mts <newest.zip> <previous.zip> <symbols.json>");
const TOP = 10;

async function table(zip: string, name: string, columns: string[], row: (values: string[]) => void): Promise<void> {
  const lines = createInterface({ input: spawn("unzip", ["-p", zip, `*${name}.tsv`]).stdout });
  let at: number[] | null = null;
  for await (const line of lines) {
    const cells = line.split("\t");
    if (!at) {
      at = columns.map((c) => cells.indexOf(c));
      if (at.includes(-1)) throw new Error(`${name}: columns changed`);
    } else row(at.map((i) => cells[i] ?? ""));
  }
}
const MONTHS = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" ");
const iso = (d: string) => `${d.slice(7)}-${String(MONTHS.indexOf(d.slice(3, 6)) + 1).padStart(2, "0")}-${d.slice(0, 2)}`;

type Quarter = { period: string; shares: Map<string, Map<string, number>>; names: Map<string, string>; values: Map<string, number>; figis: Map<string, Map<string, number>> };
async function quarter(zip: string): Promise<Quarter> {
  const filings = new Map<string, { cik: string; period: string; filed: string; type: string }>();
  const count = new Map<string, number>();
  await table(zip, "SUBMISSION", ["ACCESSION_NUMBER", "FILING_DATE", "SUBMISSIONTYPE", "CIK", "PERIODOFREPORT"], ([id, filed, type, cik, period]) => {
    if (!type!.startsWith("13F-HR")) return;
    filings.set(id!, { cik: cik!, period: iso(period!), filed: iso(filed!), type: type! });
    count.set(iso(period!), (count.get(iso(period!)) ?? 0) + 1);
  });
  const period = [...count].sort((a, b) => b[1] - a[1])[0]![0];
  const names = new Map<string, string>();
  const additions = new Set<string>();
  await table(zip, "COVERPAGE", ["ACCESSION_NUMBER", "AMENDMENTTYPE", "FILINGMANAGER_NAME"], ([id, type, name]) => {
    const f = filings.get(id!);
    if (f) names.set(f.cik, name!.trim());
    if (type === "NEW HOLDINGS") additions.add(id!);
  });
  // The latest full report of a fund counts, and amendments that only add holdings come on top.
  const full = new Map<string, string>();
  for (const [id, f] of filings)
    if (f.period === period && !additions.has(id) && (!full.has(f.cik) || f.filed >= filings.get(full.get(f.cik)!)!.filed)) full.set(f.cik, id);
  const use = new Set([...full.values(), ...[...additions].filter((id) => filings.get(id)?.period === period)]);
  const values = new Map<string, number>();
  const main = new Map([...full].map(([cik, id]) => [id, cik]));
  await table(zip, "SUMMARYPAGE", ["ACCESSION_NUMBER", "TABLEVALUETOTAL"], ([id, value]) => { if (main.has(id!)) values.set(main.get(id!)!, Number(value) || 0); });
  const shares: Quarter["shares"] = new Map();
  const figis: Quarter["figis"] = new Map();
  await table(zip, "INFOTABLE", ["ACCESSION_NUMBER", "CUSIP", "FIGI", "SSHPRNAMT", "SSHPRNAMTTYPE", "PUTCALL"], ([id, cusip, figi, amount, kind, option]) => {
    if (!use.has(id!) || kind !== "SH" || option) return;
    const key = cusip!.toUpperCase().padStart(9, "0");
    const cik = filings.get(id!)!.cik;
    const of = shares.get(key) ?? shares.set(key, new Map()).get(key)!;
    of.set(cik, (of.get(cik) ?? 0) + Number(amount));
    if (figi) {
      const f = figis.get(key) ?? figis.set(key, new Map()).get(key)!;
      f.set(figi, (f.get(figi) ?? 0) + 1);
    }
  });
  return { period, shares, names, values, figis };
}

const [now, before] = await Promise.all([quarter(newest), quarter(previous)]);
const symbols = new Map<string, string>();
for (const s of JSON.parse(readFileSync(symbolFile, "utf8")) as Record<string, string>[])
  if (["XNYS", "XNAS", "ARCX", "XASE", "BATS"].includes(s.mic!)) for (const f of [s.figi, s.figiComposite, s.shareClassFIGI]) if (f) symbols.set(f, s.symbol!);

const median = (list: number[]) => list.sort((a, b) => a - b)[list.length >> 1] ?? 1;
const title = (name: string) => (name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s/&(.-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()).replace(/\b(Llc|Lp|Llp|Na|Ubs|Fmr|Plc|Sa|Ag|Nv)\b/g, (w) => w.toUpperCase()) : name);
type Row = { funds: number; shares: number; comparable: boolean; top: [name: string, shares: number, before: number | null][] };
const files = new Map<string, Record<string, Row>>();
const codes: Record<string, string> = {};
let known = 0;
for (const [cusip, holders] of now.shares) {
  const figi = [...(now.figis.get(cusip) ?? [])].sort((a, b) => b[1] - a[1]).find(([f]) => symbols.has(f))?.[0];
  if (!figi) continue;
  const symbol = symbols.get(figi)!;
  codes[cusip] = symbol;
  if (holders.size < 5) continue;
  const old = before.shares.get(cusip);
  // After a stock split every fund has "bought" or "sold"; then the quarters cannot be compared.
  const ratio = old ? median([...holders].flatMap(([cik, n]) => (old.get(cik) ? [n / old.get(cik)!] : []))) : 0;
  const comparable = ratio > 0.75 && ratio < 1.35;
  const letter = symbol[0]!;
  const file = files.get(letter) ?? files.set(letter, {}).get(letter)!;
  const total = [...holders.values()].reduce((a, b) => a + b, 0);
  if (file[symbol] && file[symbol].funds > holders.size) continue;
  known++;
  file[symbol] = {
    funds: holders.size, shares: total, comparable,
    top: [...holders].sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([cik, n]) => [title(now.names.get(cik) ?? cik).slice(0, 60), n, comparable ? (old!.get(cik) ?? 0) : null]),
  };
}
const folder = new URL("../server/data/holders/", import.meta.url);
mkdirSync(folder, { recursive: true });
for (const [letter, rows] of files)
  writeFileSync(new URL(`${letter}.json`, folder), JSON.stringify({ period: now.period, before: before.period, rows: Object.fromEntries(Object.entries(rows).sort(([a], [b]) => a.localeCompare(b))) }));
// A fund without a value reports through another one; there is nothing to show for it.
const funds = [...now.values].filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]).map(([cik]) => [Number(cik), title(now.names.get(cik) ?? cik).slice(0, 60)]);
writeFileSync(new URL("../funds.json", folder), JSON.stringify({ period: now.period, funds, codes }));
console.log(`${funds.length} funds, ${Object.keys(codes).length} codes, ${known} shares, ${now.period} against ${before.period}`);
