/** Types for news and company data, used by the server and the browser. */
export type NewsItem = {
  id: string;
  time: number;
  title: string;
  summary: string;
  source: string;
  /** Always https; the server drops everything else. */
  url: string;
  lang: "nl" | "en";
  symbols: string[];
  /** It is about results or their date, so the figures of this company may have changed. */
  results?: true;
};
/** `tag` stands for this set of reports: with the same tag nothing is new, and `items` stays empty. */
export type Live = { items: NewsItem[]; tag: string; problems: string[]; checkedAt: number };
export type NewsAnswer = { items: NewsItem[]; problems: string[] };

export type Profile = {
  name: string;
  exchange: string;
  industry: string;
  country: string;
  ipo: string;
  website: string | null;
  /** In US dollars. */
  marketCap: number | null;
  shares: number | null;
};
export const FIGURES = {
  pe: "peTTM", forwardPe: "forwardPE", ps: "psTTM", pb: "pbQuarterly", evEbitda: "evEbitdaTTM", pfcf: "pfcfShareTTM", peg: "pegTTM",
  grossMargin: "grossMarginTTM", operatingMargin: "operatingMarginTTM", netMargin: "netProfitMarginTTM", roe: "roeTTM", roi: "roiTTM",
  revenueGrowth: "revenueGrowthTTMYoy", epsGrowth: "epsGrowthTTMYoy", revenueGrowth5: "revenueGrowth5Y",
  debtToEquity: "totalDebt/totalEquityQuarterly", currentRatio: "currentRatioQuarterly", interestCover: "netInterestCoverageTTM",
  dividendYield: "currentDividendYieldTTM", payout: "payoutRatioTTM", beta: "beta", high52: "52WeekHigh", low52: "52WeekLow",
} as const;
export type FigureKey = keyof typeof FIGURES;
export type Company = { profile: Profile | null; figures: Partial<Record<FigureKey, number>>; high52Date: string | null; low52Date: string | null; source: string; fetchedAt: number };

export type Rating = { period: string; strongBuy: number; buy: number; hold: number; sell: number; strongSell: number };
export type EarningsResult = { year: number; quarter: number; estimate: number | null; actual: number | null };
export type EarningsDate = { symbol: string; date: string; hour: "voor" | "na" | "tijdens" | null; epsEstimate: number | null; revenueEstimate: number | null; quarter: number; year: number;
  /** Who says so. Without it the date is a guess of the calendar. */
  basis?: { kind: "bedrijf" | "bericht"; source: string; url: string; time: number };
  /** The date the calendar still gives, when that is another one. */
  guessed?: string };
export type Analysts = { ratings: Rating[]; earnings: EarningsResult[]; next: EarningsDate | null; source: string; fetchedAt: number };

export const LINES = ["revenue", "grossProfit", "operatingIncome", "netIncome", "eps", "operatingCashFlow", "capex"] as const;
export type Line = (typeof LINES)[number];
export type Statement = { start: string; end: string; filed: string } & Partial<Record<Line, number>>;
export type Statements = { currency: string; quarters: Statement[]; years: Statement[]; url: string; source: string; fetchedAt: number };
