import { gunzipSync } from "node:zlib";
import { getStore } from "@netlify/blobs";
import type { Deal, Deals } from "../../shared/markets.ts";
import { blobCached } from "../blobcache.ts";
import { cached, forget } from "../cache.ts";
import { reportLines } from "../report.ts";
import { companyByCik, filings, secBytes, secStart } from "./sec.ts";

/** Documents in which a company tells its shareholders about an offer for all shares. */
const FORMS = new Set(["DEFM14A", "PREM14A", "DEFM14C", "PREM14C", "SC 14D9"]);
const DAY = 86_400_000;
type Row = { cik: number; form: string; date: string };

/** The list of all filings of a quarter has fixed columns: form, company, number, date and file. */
export function parseIndex(text: string): Row[] {
  return text.split("\n").flatMap((line) => {
    const m = /^(\S+(?: \S+)*)\s{2,}.*\s{2,}(\d+)\s+(\d{4}-\d{2}-\d{2})\s+edgar\//.exec(line);
    return m && FORMS.has(m[1]!) ? [{ form: m[1]!, cik: Number(m[2]), date: m[3]! }] : [];
  });
}
const recent = () => blobCached("deal-index-v1", 3 * 3_600_000, async () => {
  const now = new Date();
  const quarters = [0, 1].map((back) => { const d = new Date(Date.UTC(now.getUTCFullYear(), Math.floor(now.getUTCMonth() / 3) * 3 - back * 3, 1)); return `${d.getUTCFullYear()}/QTR${d.getUTCMonth() / 3 + 1}`; });
  const lists = await Promise.all(quarters.map(async (q, i) => {
    // On the first day of a quarter its list does not exist yet.
    const file = await secBytes(`https://www.sec.gov/Archives/edgar/full-index/${q}/form.gz`).catch((e: unknown) => { if (i === 0) return null; throw e; });
    return file ? parseIndex(gunzipSync(file).toString("latin1")) : [];
  }));
  return lists.flat();
});

const CASH = /\$\s?(\d[\d,]*(?:\.\d+)?)\s*(?:\([^)]{0,30}\)\s*)?(?:,?\s*(?:per|for each)\s+(?:[\w-]+\s+){0,4}?(?:share|unit|ADS)s?[^.$]{0,40}?)?,?\s*(?:net to [^.$]{0,70}?)?\bin cash\b/gi;
const TIMES = ["eerste", "tweede", "derde", "vierde"];
const ORDER = ["first", "second", "third", "fourth"];
/** The amount per share that is named most often counts: earlier bids are named only in the story of how it came about. */
export function readDeal(text: string): Pick<Deal, "cash" | "extra" | "expected"> {
  const count = new Map<number, number>();
  const perAds = new Map<number, number>();
  for (const m of text.matchAll(CASH)) {
    const value = Number(m[1]!.replaceAll(",", ""));
    const near = text.slice(Math.max(0, m.index - 160), m.index);
    if (!(value > 0 && value < 5000) || /million|billion|fee|fully diluted/i.test(m[0])) continue;
    // "Up to" belongs to a later payment that may never come, and 1.000 is the face value of a preferred share.
    if (value === 1000 || /\b(up to|additional|aggregate of)\s*$/i.test(near)) continue;
    // A foreign company is listed here as ADS, which can stand for several of its ordinary shares.
    const forAds = /\bADSs?\b|American depositary/i.test(m[0]) || /\beach\b[^.$]{0,30}\b(ADS|American depositary)[^.$]{0,60}$/i.test(near) || /^[^.$]{0,40}\b(per|each|for)\b[^.$]{0,40}(\bADS|American depositary)/i.test(text.slice(m.index + m[0].length, m.index + m[0].length + 90));
    if (forAds) perAds.set(value, (perAds.get(value) ?? 0) + 1);
    // Without the words "per share" it has to say that a share is changed into this amount.
    if (!forAds && !/\b(share|unit|ADS)/i.test(m[0]) && !/right to receive|converted into|offer price|entitled to receive|per share|merger consideration/i.test(near)) continue;
    count.set(value, (count.get(value) ?? 0) + (/right to receive|converted into/i.test(near) ? 3 : 1));
  }
  const most = (list: Map<number, number>) => [...list].sort((a, b) => b[1] - a[1])[0];
  const ads = most(perAds);
  const best = ads && ads[1] >= 2 ? ads : most(count);
  const cash = best && best[1] >= 2 ? best[0] : null;
  // The first time that it says what a share is changed into is about the ordinary shares, later ones are about options.
  const promise = [...text.matchAll(/right to receive(?:\.\d|[^.]){0,400}/gi)].map((m) => m[0]).filter((p) => cash === null || p.includes(String(cash))).slice(0, 1);
  const shares = promise.some((p) => /\b\d*\.\d{1,5}\s+(?:of\s+(?:a|one)\s|validly |newly |shares?\b)|exchange ratio|number of [^.]{0,80}shares/i.test(p));
  // One mention can be part of a story about another bidder.
  const right = (text.match(/contingent value right|\bCVRs?\b/g) ?? []).length >= 10;
  const when = /expect(?:s|ed)?\b[^.]{0,160}?\b(?:clos\w+|complet\w+|consummat\w+)[^.]{0,140}?\b(first|second|third|fourth) (?:calendar |fiscal )?quarter of (?:calendar |fiscal )?(?:year )?(20\d\d)/i.exec(text);
  const half = /expect(?:s|ed)?\b[^.]{0,160}?\b(?:clos\w+|complet\w+|consummat\w+)[^.]{0,140}?\b(first|second) half of (?:calendar |fiscal )?(?:year )?(20\d\d)/i.exec(text);
  return {
    cash, extra: shares ? "aandelen" : right ? "recht" : null,
    expected: when ? `${TIMES[ORDER.indexOf(when[1]!.toLowerCase())]} kwartaal ${when[2]}` : half ? `${TIMES[ORDER.indexOf(half[1]!.toLowerCase())]} helft ${half[2]}` : null,
  };
}

/** Kept per document. `gone`: the share left the exchange, so the deal is done. */
type Read = Record<string, Pick<Deal, "cash" | "extra" | "expected">>;
/** A company set up only to buy another one, or an investment fund, is not a target. */
const OTHER = /\b(acquisition (corp|co|ltd|limited|holdings|i|ii|iii|iv|v)|capital corp [ivx]+|funds?|trust)\b/i;

/** Each question reads at most this many new documents, so nobody waits long; the next question reads the next ones. */
const BATCH = 20;
export async function deals(): Promise<Deals> {
  const answer = await cached("deals", 30 * 60_000, readDeals);
  if (answer.pending > 0) forget("deals");
  return answer;
}
async function readDeals(): Promise<Deals> {
  const now = Date.now();
  const since = new Date(now - 180 * DAY).toISOString().slice(0, 10);
  const byCik = await companyByCik();
  const latest = new Map<number, Row>();
  for (const row of await recent()) if (row.date >= since && (latest.get(row.cik)?.date ?? "") <= row.date) latest.set(row.cik, row);
  const store = getStore({ name: "orbit-cache" });
  const read = ((await store.get("deals-v2", { type: "json" }).catch(() => null)) as Read | null) ?? {};
  const targets = [...latest.values()].flatMap((r) => { const c = byCik.get(r.cik); return c && !OTHER.test(c.name) ? [{ ...r, ...c }] : []; }).sort((a, b) => b.date.localeCompare(a.date));
  const id = (t: { cik: number; date: string }) => `${t.cik}/${t.date}`;
  const open = targets.filter((t) => !(id(t) in read));
  const places = await cached("deal-places", 30 * 60_000, async () => new Map<string, Awaited<ReturnType<typeof filings>>["list"]>());
  const out: Deal[] = [];
  let left = BATCH;
  let pending = 0;
  let changed = false;
  const work = [...targets];
  const worker = async () => {
    for (let t = work.shift(); t; t = work.shift()) {
      if (open.includes(t) && left-- <= 0) { pending++; continue; }
      const list = places.get(t.symbol) ?? (await filings(t.symbol).catch(() => null))?.list;
      if (!list) continue;
      places.set(t.symbol, list);
      const doc = list.find((f) => f.form === t!.form && f.filed === t!.date);
      const after = list.filter((f) => f.filed >= t!.date);
      const gone = after.some((f) => /^(25(-NSE)?|15-12[BG])$/.test(f.form) || (f.items.includes("5.01") && f.items.includes("2.01")));
      if (!doc || gone) continue;
      let found = read[id(t)];
      if (!found) {
        const html = await secStart(doc.document, 700_000).catch(() => null);
        if (html === null) { pending++; continue; }
        found = read[id(t)] = readDeal(reportLines(html).join(" "));
        changed = true;
      }
      out.push({ symbol: t.symbol, name: t.name, form: t.form, filed: t.date, url: doc.url, ...found });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (changed) await store.setJSON("deals-v2", Object.fromEntries(Object.entries(read).filter(([k]) => k.split("/")[1]! >= since))).catch(() => {});
  return { deals: out.sort((a, b) => b.filed.localeCompare(a.filed)), pending, since, fetchedAt: now };
}
