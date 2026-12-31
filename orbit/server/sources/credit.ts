import type { Credit } from "../../shared/research.ts";
import { blobCached } from "../blobcache.ts";
import { readFred } from "./macro.ts";
import { type Facts, companyFacts, periods } from "./sec.ts";
import { getText } from "./upstream.ts";

type Point = { date: string; value: number };
const REPAY = "LongTermDebtMaturitiesRepaymentsOfPrincipal";
const DUE: [string, string][] = [["InNextTwelveMonths", "1e jaar"], ["InYearTwo", "2e jaar"], ["InYearThree", "3e jaar"], ["InYearFour", "4e jaar"], ["InYearFive", "5e jaar"], ["AfterYearFive", "Later"]];
const SPREADS: [string, string][] = [["BAMLC0A1CAAA", "AAA, de veiligste"], ["BAMLC0A3CA", "A"], ["BAMLC0A4CBBB", "BBB"], ["BAMLH0A1HYBB", "BB, risicovol"], ["BAMLH0A3HYC", "CCC, zeer risicovol"]];

export function readCredit(raw: Facts, now: number): Omit<Credit, "spreads" | "problems" | "url" | "fetchedAt"> {
  const facts = raw.facts?.["us-gaap"] ?? {};
  const unit = (name: string) => facts[name]?.units.USD ?? [];
  /** The latest filing counts for each balance sheet date. */
  const stock = (name: string): Map<string, number> => new Map([...unit(name)].filter((f) => !f.start).sort((a, b) => a.filed.localeCompare(b.filed)).map((f) => [f.end, f.val]));
  const [total, later, soon, both, current, paper, short] = ["LongTermDebt", "LongTermDebtNoncurrent", "LongTermDebtCurrent", "LongTermDebtAndCapitalLeaseObligations", "DebtCurrent", "CommercialPaper", "ShortTermBorrowings"].map(stock) as [Map<string, number>, Map<string, number>, Map<string, number>, Map<string, number>, Map<string, number>, Map<string, number>, Map<string, number>];
  const debtOn = (d: string): number | null => {
    // `DebtCurrent` already holds the short loans; the others do not.
    const loans = short.get(d) ?? paper.get(d) ?? 0;
    if (total.has(d)) return total.get(d)! + loans;
    if (later.has(d)) return later.get(d)! + (current.get(d) ?? (soon.get(d) ?? 0) + loans);
    return both.has(d) ? both.get(d)! + (current.get(d) ?? loans) : null;
  };
  const recent = new Date(now - 500 * 86_400_000).toISOString().slice(0, 10);
  const asOf = [...total.keys(), ...later.keys(), ...both.keys()].filter((d) => d >= recent).sort().at(-1) ?? null;
  const at = (names: string[], date: string | null): number | null => { for (const n of names) { const v = date && stock(n).get(date); if (typeof v === "number") return v; } return null; };
  const bank = at(["CashCashEquivalentsAndShortTermInvestments"], asOf);
  const cash = at(["CashAndCashEquivalentsAtCarryingValue", "Cash"], asOf);

  const yearly = (names: string[]): Point[] => {
    const lists = names.map((n) => [...periods(unit(n), false).years].map(([date, f]) => ({ date, value: f.val })).sort((a, b) => a.date.localeCompare(b.date))).filter((l) => l.length > 0);
    return lists.sort((a, b) => b.at(-1)!.date.localeCompare(a.at(-1)!.date))[0] ?? [];
  };
  const interest = yearly(["InterestExpense", "InterestExpenseNonoperating", "InterestExpenseDebt", "InterestPaidNet"]).filter((p) => p.date >= recent).at(-1) ?? null;
  const inYear = (names: string[]) => (interest ? (yearly(names).find((p) => p.date === interest.date)?.value ?? null) : null);
  // Without an operating result, such as at GE: the profit before tax with the interest added back.
  const BEFORE_TAX = "IncomeLossFromContinuingOperationsBeforeIncomeTaxes";
  const beforeTax = inYear([`${BEFORE_TAX}ExtraordinaryItemsNoncontrollingInterest`, `${BEFORE_TAX}MinorityInterestAndIncomeLossFromEquityMethodInvestments`]);
  const operating = inYear(["OperatingIncomeLoss"]) ?? (interest && beforeTax !== null ? beforeTax + interest.value : null);
  const then = interest ? debtOn(interest.date) : null;

  const maturities = DUE.map(([name, label]) => ({ label, points: stock(REPAY + name) }));
  const dueFrom = [...maturities[0]!.points.keys(), ...maturities[1]!.points.keys()].filter((d) => d >= recent).sort().at(-1) ?? null;
  return {
    currency: "USD", asOf, debt: asOf ? debtOn(asOf) : null, cash: bank ?? (cash === null ? null : cash + (at(["MarketableSecuritiesCurrent", "ShortTermInvestments", "AvailableForSaleSecuritiesDebtSecuritiesCurrent"], asOf) ?? 0)),
    interest: interest?.value ?? null, operatingIncome: operating, year: interest?.date ?? null,
    rate: interest && then ? (interest.value / then) * 100 : null, coverage: then !== null && interest && operating !== null && interest.value > 0 ? operating / interest.value : null,
    due: dueFrom ? maturities.flatMap(({ label, points }) => (points.has(dueFrom) ? [{ label, amount: points.get(dueFrom)! }] : [])) : [], dueFrom,
  };
}

const spreads = () => blobCached("spreads-v1", 6 * 3_600_000, async () => {
  const since = new Date(Date.now() - 120 * 86_400_000).toISOString().slice(0, 10);
  const read = await Promise.all(SPREADS.map(async ([id, label]) => ({ label, point: readFred(await getText("FRED", `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${since}`), false, 21) })));
  return read.flatMap(({ label, point }) => (point ? [{ label, ...point }] : []));
});

export const credit = (symbol: string): Promise<Credit> => blobCached(`credit-v1/${symbol}`, 12 * 3_600_000, async () => {
  const now = Date.now();
  const [{ cik, raw }, list] = await Promise.all([companyFacts(symbol), spreads().catch(() => null)]);
  return { ...readCredit(raw, now), spreads: list ?? [], problems: list ? [] : ["FRED antwoordt niet, dus de opslagen per klasse ontbreken."], url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}&type=10-&dateb=&owner=include&count=40`, fetchedAt: now };
});
