import type { Line, Statement, Statements } from "../../shared/company.ts";
import { blobCached } from "../blobcache.ts";
import { env } from "../env.ts";
import { ApiError } from "../http.ts";
import { getJson, getText } from "./upstream.ts";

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

type Tickers = { data: [cik: number, name: string, ticker: string, exchange: string | null][] };
export const cikOf = async (symbol: string): Promise<string> => {
  const list = await blobCached("sec-tickers-v1", 86_400_000, async () =>
    Object.fromEntries((await secJson<Tickers>("https://www.sec.gov/files/company_tickers_exchange.json")).data.map(([cik, , ticker]) => [ticker.replace("-", "."), cik])));
  const cik = list[symbol];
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

export const statements = (symbol: string): Promise<Statements> => blobCached(`statements-v1/${symbol}`, 12 * 3_600_000, async () => {
  const cik = await cikOf(symbol);
  const raw = await secJson<Facts>(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`).catch((error: unknown) => {
    if (error instanceof ApiError && error.message.includes("(404)")) throw new ApiError(404, "NO_FIGURES", `${symbol} meldt geen omzet en winst bij de SEC. Dat geldt voor veel ETF's.`);
    throw error;
  });
  return { ...toStatements(raw), url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}&type=10-&dateb=&owner=include&count=40`, source: NAME, fetchedAt: Date.now() };
});
