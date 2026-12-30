import { getStore } from "@netlify/blobs";
import { XMLParser } from "fast-xml-parser";
import type { Line, Statement, Statements } from "../../shared/company.ts";
import type { Filing, Ownership, Stake } from "../../shared/ownership.ts";
import type { InsiderTrade } from "../../src/lib/insiders.ts";
import { blobCached } from "../blobcache.ts";
import { cached, forget } from "../cache.ts";
import { env } from "../env.ts";
import { ApiError } from "../http.ts";
import { finite, getBytes, getJson, getStart, getText } from "./upstream.ts";

const NAME = "SEC EDGAR";
/** The SEC asks for a recognisable client with a contact address, and at most ten requests a second. */
function headers(): Record<string, string> {
  const contact = env("SEC_CONTACT");
  if (!contact) throw new ApiError(503, "NO_KEY", "De SEC eist een contactadres. Zet SEC_CONTACT (een e-mailadres) in de environment variables (zie README).");
  return { "User-Agent": `ORBIT personal terminal ${contact}` };
}
let next = 0;
async function turn(): Promise<void> {
  const now = Date.now();
  next = Math.max(now, next + 150);
  if (next > now) await new Promise((r) => setTimeout(r, next - now));
}
export async function secJson<T>(url: string): Promise<T> {
  const h = headers();
  await turn();
  return getJson<T>(NAME, url, h, 20_000);
}
export async function secText(url: string): Promise<string> {
  const h = headers();
  await turn();
  return getText(NAME, url, h, 20_000);
}

export async function secBytes(url: string): Promise<Buffer> {
  const h = headers();
  await turn();
  return getBytes(NAME, url, h);
}

/** Only the first part of a very long document. */
export async function secStart(url: string, bytes: number): Promise<string> {
  const h = headers();
  await turn();
  return getStart(NAME, url, bytes, h);
}

type Tickers = { data: [cik: number, name: string, ticker: string, exchange: string | null][] };
const companies = () => blobCached("sec-tickers-v2", 86_400_000, async () =>
  (await secJson<Tickers>("https://www.sec.gov/files/company_tickers_exchange.json")).data.map(([cik, name, ticker]): [string, string, number] => [ticker.replace("-", "."), name, cik]));
export const companyNames = async (): Promise<[symbol: string, name: string][]> => (await companies()).map(([symbol, name]) => [symbol, name]);
/** The first share of a company in the list is the main one; the others are preferred shares and warrants. */
export const companyByCik = async (): Promise<Map<number, { symbol: string; name: string }>> => new Map((await companies()).toReversed().map(([symbol, name, cik]) => [cik, { symbol, name }]));
export const cikOf = async (symbol: string): Promise<string> => {
  const cik = (await companies()).findLast(([s]) => s === symbol)?.[2];
  if (!cik) throw new ApiError(404, "NOT_AT_SEC", `${symbol} staat niet als bedrijf bij de SEC. Dat geldt voor veel ETF's.`);
  return String(cik).padStart(10, "0");
};

type Fact = { start?: string; end: string; val: number; filed: string };
export type Facts = { facts?: Record<string, Record<string, { units: Record<string, Fact[]> }>> };
/** Companies use different names for the same line, and change them over the years. First name wins per period. */
const CONCEPTS: Record<Line, string[]> = {
  revenue: ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "RevenuesNetOfInterestExpense", "SalesRevenueNet", "RevenueFromContractWithCustomerIncludingAssessedTax", "Revenue", "RevenueFromContractsWithCustomers"],
  grossProfit: ["GrossProfit"],
  operatingIncome: ["OperatingIncomeLoss", "ProfitLossFromOperatingActivities"],
  netIncome: ["NetIncomeLoss", "ProfitLossAttributableToOwnersOfParent", "ProfitLoss"],
  eps: ["EarningsPerShareDiluted", "DilutedEarningsLossPerShare"],
  operatingCashFlow: ["NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations", "CashFlowsFromUsedInOperatingActivities"],
  capex: ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets", "PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities"],
};
const DAY = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/**
 * Quarters and years from the facts of one concept. The fourth quarter, and most quarters of the cash flow, are not
 * reported by themselves: they are the running total minus the total one quarter earlier. Not possible for profit per
 * share, because the number of shares changes.
 */
export function periods(facts: readonly Fact[], subtract: boolean): { quarters: Map<string, Fact>; years: Map<string, Fact> } {
  // A later filing can restate an earlier number: the latest one counts.
  const latest = new Map<string, Fact>();
  for (const f of facts) {
    if (!f.start) continue;
    const key = `${f.start}/${f.end}`;
    const old = latest.get(key);
    if (!old || f.filed >= old.filed) latest.set(key, f);
  }
  const quarters = new Map<string, Fact>();
  const years = new Map<string, Fact>();
  const byStart = new Map<string, Fact[]>();
  for (const f of latest.values()) {
    const days = daysBetween(f.start!, f.end);
    if (days >= 75 && days <= 105) quarters.set(f.end, f);
    if (days >= 345 && days <= 385) years.set(f.end, f);
    byStart.set(f.start!, [...(byStart.get(f.start!) ?? []), f]);
  }
  if (subtract)
    for (const list of byStart.values()) {
      list.sort((a, b) => a.end.localeCompare(b.end));
      for (let i = 1; i < list.length; i++) {
        const [before, f] = [list[i - 1]!, list[i]!];
        const days = daysBetween(before.end, f.end);
        if (!quarters.has(f.end) && days >= 75 && days <= 105)
          quarters.set(f.end, { start: new Date(Date.parse(before.end) + DAY).toISOString().slice(0, 10), end: f.end, val: f.val - before.val, filed: f.filed });
      }
    }
  return { quarters, years };
}

export function toStatements(raw: Facts): Pick<Statements, "currency" | "quarters" | "years"> {
  const facts = { ...raw.facts?.["ifrs-full"], ...raw.facts?.["us-gaap"] };
  const count = new Map<string, number>();
  for (const names of Object.values(CONCEPTS))
    for (const name of names) for (const [unit, list] of Object.entries(facts[name]?.units ?? {})) if (/^[A-Z]{3}$/.test(unit)) count.set(unit, (count.get(unit) ?? 0) + list.length);
  // Some foreign companies add a few numbers in dollars for convenience; the main currency has the most.
  const currency = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "USD";
  const rows = { quarters: new Map<string, Statement>(), years: new Map<string, Statement>() };
  for (const [line, names] of Object.entries(CONCEPTS) as [Line, string[]][])
    for (const name of names) {
      const list = facts[name]?.units[line === "eps" ? `${currency}/shares` : currency];
      if (!list) continue;
      const found = periods(list, line !== "eps");
      for (const kind of ["quarters", "years"] as const)
        for (const [end, f] of found[kind]) {
          const row = rows[kind].get(end) ?? { start: f.start!, end, filed: f.filed };
          row[line] ??= f.val;
          rows[kind].set(end, row);
        }
    }
  const list = (kind: keyof typeof rows, max: number) =>
    [...rows[kind].values()].filter((r) => r.revenue !== undefined || r.netIncome !== undefined).sort((a, b) => a.end.localeCompare(b.end)).slice(-max);
  return { currency, quarters: list("quarters", 13), years: list("years", 11) };
}

export async function companyFacts(symbol: string): Promise<{ cik: string; raw: Facts }> {
  const cik = await cikOf(symbol);
  const raw = await secJson<Facts>(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`).catch((error: unknown) => {
    if (error instanceof ApiError && error.message.includes("(404)")) throw new ApiError(404, "NO_FIGURES", `${symbol} meldt geen cijfers bij de SEC. Dat geldt voor veel ETF's.`);
    throw error;
  });
  return { cik, raw };
}

export const statements = (symbol: string): Promise<Statements> => blobCached(`statements-v1/${symbol}`, 12 * 3_600_000, async () => {
  const { cik, raw } = await companyFacts(symbol);
  return { ...toStatements(raw), url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}&type=10-&dateb=&owner=include&count=40`, source: NAME, fetchedAt: Date.now() };
});

type Recent = Record<"accessionNumber" | "filingDate" | "acceptanceDateTime" | "form" | "items" | "primaryDocument", string[]>;
export type SecFiling = Filing & { accession: string; document: string };
/** The latest filings of a company: about a thousand, which is a year or more. */
export const filings = async (symbol: string): Promise<{ cik: string; list: SecFiling[] }> => {
  const cik = await cikOf(symbol);
  const list = await cached(`filings/${symbol}`, 3 * 60_000, async () => {
    const { filings: { recent: r } } = await secJson<{ filings: { recent: Recent } }>(`https://data.sec.gov/submissions/CIK${cik}.json`);
    return r.form.map((form, i): SecFiling => {
      const accession = r.accessionNumber[i]!;
      const folder = `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replaceAll("-", "")}`;
      return { form, filed: r.filingDate[i]!, accepted: Date.parse(r.acceptanceDateTime[i]!), items: r.items[i]!.split(",").filter(Boolean), url: `${folder}/${r.primaryDocument[i]}`, accession, document: `${folder}/${r.primaryDocument[i]!.replace(/^xsl[^/]+\//, "")}` };
    });
  });
  return { cik, list };
};

const xml = new XMLParser({ ignoreAttributes: true, removeNSPrefix: true, parseTagValue: false, isArray: (name) => ["reportingOwner", "nonDerivativeTransaction", "coverPageHeaderReportingPersonDetails", "reportingPersonInfo"].includes(name) });
type Node = { [key: string]: Node } & string;
const text = (node: unknown): string => {
  const value = (node as { value?: unknown } | undefined)?.value ?? node;
  return typeof value === "string" ? value.trim() : "";
};
const yes = (node: unknown) => /^(1|true)$/i.test(text(node));

/** Trades in the share itself. The second table of the form holds options and other rights, which are left out. */
export function parseForm4(source: string, filing: Pick<SecFiling, "filed" | "url">): InsiderTrade[] {
  const doc = (xml.parse(source) as { ownershipDocument?: Node }).ownershipDocument;
  if (!doc) return [];
  const owners = (doc.reportingOwner as unknown as Node[] | undefined) ?? [];
  const owner = owners.map((o) => readable(text(o.reportingOwnerId?.rptOwnerName))).join(", ");
  const r = owners[0]?.reportingOwnerRelationship;
  const role = text(r?.officerTitle) || (yes(r?.isDirector) ? "Commissaris" : yes(r?.isTenPercentOwner) ? "Bezit meer dan 10%" : "Bestuurder");
  const rows = (doc.nonDerivativeTable?.nonDerivativeTransaction as unknown as Node[] | undefined) ?? [];
  return rows.flatMap((t) => {
    const [amounts, date] = [t.transactionAmounts, text(t.transactionDate)];
    const shares = Number(text(amounts?.transactionShares));
    const price = Number(text(amounts?.transactionPricePerShare));
    if (!shares || !date) return [];
    return [{ owner, role, code: text(t.transactionCoding?.transactionCode), planned: yes(doc.aff10b5One), shares: text(amounts?.transactionAcquiredDisposedCode) === "D" ? -shares : shares, price: price > 0 ? price : null, date: date.slice(0, 10), filedAt: filing.filed, url: filing.url }];
  });
}
/** "HUDSON DAWN E" becomes "Hudson Dawn E": the SEC writes the last name first. */
const readable = (name: string) => (name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()) : name);

/** The owner with the largest share of the class; null when the company itself is the reporter about another one. */
export function parseStake(source: string, cik: string, filing: Pick<SecFiling, "filed" | "url" | "form">): Stake | null {
  const form = (xml.parse(source) as { edgarSubmission?: Node }).edgarSubmission?.formData;
  const head = form?.coverPageHeader;
  const about = text(head?.issuerInfo?.issuerCik) || text(head?.issuerInfo?.issuerCIK);
  if (Number(about) !== Number(cik)) return null;
  const people = ((form?.coverPageHeaderReportingPersonDetails ?? form?.reportingPersons?.reportingPersonInfo) as unknown as Node[] | undefined) ?? [];
  const read = people.map((p) => ({
    name: text(p.reportingPersonName),
    percent: finite(Number.parseFloat(text(p.classPercent) || text(p.percentOfClass))),
    shares: finite(Number.parseFloat(text(p.reportingPersonBeneficiallyOwnedAggregateNumberOfShares) || text(p.aggregateAmountOwned))),
  })).sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0))[0];
  return read?.name ? { ...read, form: filing.form.includes("13D") ? "13D" : "13G", amended: filing.form.endsWith("/A"), filed: filing.filed, url: filing.url } : null;
}

/** A corrected form repeats the trades of the first one. */
const unique = (list: InsiderTrade[]) => [...new Map(list.map((t, i) => [`${t.owner}|${t.date}|${t.code}|${t.shares}|${t.price}|${list.slice(0, i).filter((x) => x.url === t.url && x.shares === t.shares && x.price === t.price).length}`, t])).values()];

type Read = { trades: Record<string, InsiderTrade[]>; stakes: Record<string, Stake | null> };
const YEAR = 365 * DAY;
/** Every form is read once; a page never waits for more than thirty new ones. */
export async function ownership(symbol: string, days = 365): Promise<Ownership> {
  const key = `ownership/${symbol}/${days}`;
  const answer = await cached(key, 10 * 60_000, () => readOwnership(symbol, days));
  // Not finished yet: the next question reads the next forms.
  if (answer.pending > 0) forget(key);
  return answer;
}
async function readOwnership(symbol: string, days: number): Promise<Ownership> {
  const { cik, list } = await filings(symbol);
  const now = Date.now();
  const after = (ms: number) => new Date(now - ms).toISOString().slice(0, 10);
  const forms4 = list.filter((f) => (f.form === "4" || f.form === "4/A") && f.filed >= after(days * DAY));
  const large = days < 365 ? [] : list.filter((f) => /^SCHEDULE 13[DG]/.test(f.form) && f.filed >= after(2 * YEAR)).slice(0, 30);
  const store = getStore({ name: "orbit-cache" });
  const key = `ownership-v1/${cik}`;
  const read: Read = ((await store.get(encodeURIComponent(key), { type: "json" }).catch(() => null)) as Read | null) ?? { trades: {}, stakes: {} };
  const todo = [...forms4.filter((f) => !(f.accession in read.trades)), ...large.filter((f) => !(f.accession in read.stakes))];
  const batch = todo.slice(0, 30);
  await Promise.all(batch.map(async (f) => {
    const source = await secText(f.document).catch(() => null);
    if (source === null) return;
    try {
      if (f.form.startsWith("4")) read.trades[f.accession] = parseForm4(source, f);
      else read.stakes[f.accession] = parseStake(source, cik, f);
    } catch {
      if (f.form.startsWith("4")) read.trades[f.accession] = [];
      else read.stakes[f.accession] = null;
    }
  }));
  if (batch.length > 0) await store.setJSON(encodeURIComponent(key), read).catch(() => {});
  const stakes = new Map<string, Stake>();
  for (const f of large) {
    const s = read.stakes[f.accession];
    if (s && !stakes.has(s.name)) stakes.set(s.name, s);
  }
  return {
    trades: unique(forms4.flatMap((f) => read.trades[f.accession] ?? [])).sort((a, b) => b.date.localeCompare(a.date)),
    stakes: [...stakes.values()].filter((s) => (s.percent ?? 0) > 0).sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0)),
    pending: Math.max(0, todo.length - batch.length), since: [forms4.at(-1)?.filed ?? "", after(days * DAY)].sort().at(-1)!, fetchedAt: now,
  };
}
