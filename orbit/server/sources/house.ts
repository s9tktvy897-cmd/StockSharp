import { inflateRawSync } from "node:zlib";
import { extractText } from "unpdf";
import { type PoliticianTrade, type Politicians } from "../../shared/ownership.ts";
import { ApiError } from "../http.ts";
import { getStore } from "@netlify/blobs";
import { cached } from "../cache.ts";
import seed from "../data/house.json" with { type: "json" };

/** Reports of members of the House of Representatives. The Senate only shows its reports after a click on its terms. */
const BASE = "https://disclosures-clerk.house.gov/public_disc";
export type Report = { id: string; name: string; state: string; filed: string; year: string };
/** Short rows, because this list becomes part of the code: report, symbol, kind, date, amount. */
export type StoredTrade = [report: string, symbol: string, kind: string, date: string, amount: string];
export type HouseData = { reports: Record<string, [name: string, state: string, filed: string]>; trades: StoredTrade[]; unreadable: string[] };

/** The one text file in the yearly archive. */
export function unzipText(zip: Buffer, extension: string): string {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0) throw new Error("Not a zip file");
  for (let at = zip.readUInt32LE(end + 16), n = zip.readUInt16LE(end + 10); n > 0; n--) {
    const [size, name, extra, comment] = [zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32)];
    if (zip.toString("utf8", at + 46, at + 46 + name).endsWith(extension)) {
      const local = zip.readUInt32LE(at + 42);
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      return inflateRawSync(zip.subarray(start, start + size)).toString("utf8");
    }
    at += 46 + name + extra + comment;
  }
  throw new Error(`No ${extension} in the zip file`);
}
const isoDate = (us: string): string => {
  const [m = "", d = "", y = ""] = us.split("/");
  return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
};
/** Prefix, Last, First, Suffix, FilingType, StateDst, Year, FilingDate, DocID; type P is a report of trades. */
export const parseIndex = (text: string): Report[] =>
  text.split(/\r?\n/).slice(1).flatMap((line) => {
    const [, last, first, suffix, type, state, year, filed, id] = line.split("\t");
    return type === "P" && id && /^\d+$/.test(id.trim()) ? [{ id: id.trim(), name: [first, last, suffix].filter(Boolean).join(" "), state: state!.slice(0, 2), year: year!, filed: isoDate(filed!) }] : [];
  });

const KINDS: Record<string, string> = { P: "aankoop", S: "verkoop", E: "ruil" };
/** Shares and funds with a ticker; the reports also hold bonds and crypto. */
export function parseReport(id: string, text: string): StoredTrade[] {
  // The small headings use letters without a meaning; they come out as zeros.
  const clean = text.replace(/\0+/g, "").replace(/\s+/g, " ");
  const rows = clean.matchAll(/\(([A-Z]{1,5}(?:[./][A-Z]{1,2})?)\) ?\[(?:ST|EF|OT)\] ?([PSE])(?: \(partial\))? (\d\d\/\d\d\/\d{4}) (\d\d\/\d\d\/\d{4}) (\$[\d,]+(?: - \$[\d,]+)?|(?:Spouse\/DC )?Over \$[\d,]+)/g);
  return [...rows].map(([, symbol, kind, date, , amount]) => [id, symbol!.replace("/", "."), KINDS[kind!]!, isoDate(date!), amount!.replaceAll(",", ".").replace(/.*Over/, "Meer dan")]);
}

async function download(url: string): Promise<Buffer> {
  const response = await fetch(url, { headers: { "User-Agent": "orbit-terminal/0.1" }, signal: AbortSignal.timeout(12_000) }).catch(() => null);
  if (!response?.ok) throw new ApiError(502, "SOURCE_DOWN", "Het archief van het Huis van Afgevaardigden is niet bereikbaar.");
  return Buffer.from(await response.arrayBuffer());
}
export const reportUrl = (id: string, filed: string): string => `${BASE}/ptr-pdfs/${filed.slice(0, 4)}/${id}.pdf`;

/** Reads reports that are not in the list yet, at most `max` at a time. */
export async function update(data: HouseData, years: number[], max: number): Promise<{ data: HouseData; pending: number }> {
  const index = (await Promise.all(years.map(async (y) => {
    try {
      return parseIndex(unzipText(await download(`${BASE}/financial-pdfs/${y}FD.zip`), ".txt"));
    } catch (error) {
      // In the first days of January the archive of the new year does not exist yet.
      if (y === Math.max(...years) && years.length > 1) return [];
      throw error;
    }
  }))).flat();
  const seen = new Set([...Object.keys(data.reports), ...data.unreadable]);
  const fresh = index.filter((r) => !seen.has(r.id)).sort((a, b) => b.filed.localeCompare(a.filed));
  const out: HouseData = { reports: { ...data.reports }, trades: [...data.trades], unreadable: [...data.unreadable] };
  const todo = fresh.slice(0, max);
  for (let i = 0; i < todo.length; i += 6)
    await Promise.all(todo.slice(i, i + 6).map(async (r) => {
      const file = await download(reportUrl(r.id, r.filed));
      const { text } = await extractText(new Uint8Array(file), { mergePages: true }).catch(() => ({ text: "" }));
      if (text.trim().length < 50) return void out.unreadable.push(r.id);
      out.reports[r.id] = [r.name, r.state, r.filed];
      out.trades.push(...parseReport(r.id, text));
    }));
  return { data: out, pending: Math.max(0, fresh.length - max) };
}

export const politicians = (): Promise<Politicians> => cached("house", 6 * 3_600_000, async () => {
  const store = getStore({ name: "orbit-cache" });
  const saved = (await store.get("house-v1", { type: "json" }).catch(() => null)) as HouseData | null;
  const start = saved ?? (seed as unknown as HouseData);
  const year = new Date().getUTCFullYear();
  const { data, pending } = await update(start, [year - 1, year].filter((y) => y >= 2026), 24).catch(() => ({ data: start, pending: 0 }));
  if (data !== start) await store.setJSON("house-v1", data).catch(() => {});
  const trades = data.trades.flatMap(([id, symbol, kind, date, amount]): PoliticianTrade[] => {
    const report = data.reports[id];
    // A date after the report itself is a mistake of the reporter.
    return report && date <= report[2] ? [{ name: report[0], state: report[1], symbol, kind: kind as PoliticianTrade["kind"], date, filed: report[2], amount, url: reportUrl(id, report[2]) }] : [];
  }).sort((a, b) => b.filed.localeCompare(a.filed) || b.date.localeCompare(a.date));
  return { trades, unreadable: data.unreadable.length, pending, until: trades[0]?.filed ?? "" };
});
