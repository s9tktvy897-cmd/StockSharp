/** What the option market expects. All percentages are of the price of the share. */
export type Expiry = { date: string; days: number; /** Implied volatility at the price of the share, per year, in percent. */ iv: number; /** One standard deviation until the expiry, in percent. */ move: number };
export type OptionsView = {
  symbol: string; price: number; priceDay: string; expiries: Expiry[];
  /** Difference in implied volatility between a put and a call that are equally far away (25 delta). */
  skew: { date: string; days: number; put: number; call: number } | null;
  iv30: number | null; /** How much the price really moved in the last 21 trading days, per year, in percent. */ realized: number | null;
  /** Implied volatility on earlier days that this app looked. */
  history: { day: string; iv: number }[]; fetchedAt: number;
};
export type Relation = { symbol: string; name: string; role: "klant" | "leverancier" | "klant of leverancier" | "concurrent"; text: string };
export type ReportView = {
  form: string; filed: string; url: string; beforeFiled: string | null; beforeUrl: string | null;
  risks: { added: string[]; removed: string[]; sentences: number; words: number; wordsBefore: number } | null;
  dependence: string[]; relations: Relation[]; fetchedAt: number;
};
export type Credit = {
  currency: string; asOf: string | null; debt: number | null; cash: number | null; interest: number | null; operatingIncome: number | null; year: string | null;
  /** Interest as part of the debt, in percent. */ rate: number | null; coverage: number | null;
  /** Debt to be paid back per year after the balance sheet date; the last one is everything later. */
  due: { label: string; amount: number }[]; dueFrom: string | null;
  spreads: { label: string; value: number; before: number | null; date: string }[]; problems: string[]; url: string; fetchedAt: number;
};
export type Borrow = {
  status: "easy" | "hard" | "none" | null; problem: string | null;
  /** Shares that were sold but not delivered in time, per settlement day. */
  fails: { date: string; shares: number }[]; failsUntil: string | null; fetchedAt: number;
};
export type EstimatePoint = { day: string; eps: number | null; revenue: number | null };
export type Estimate = { date: string; quarter: number; year: number; points: EstimatePoint[] };
export type Revisions = { /** One entry per quarter that analysts look at, oldest first. */ estimates: Estimate[]; since: string; fetchedAt: number };
