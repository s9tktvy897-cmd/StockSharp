/** Funds that report their holdings to the SEC (form 13F). */
export type FundHit = { cik: number; name: string };
export type Position = {
  /** Null when the security code is not of a share on an American exchange. */ symbol: string | null; name: string; option: "call" | "put" | null;
  value: number; shares: number; /** In percent of everything the fund reports. */ weight: number;
  /** One quarter earlier. 0: a new position; null: cannot be compared, because of a stock split. */ before: number | null;
};
export type Fund = {
  cik: number; name: string; period: string; before: string | null; filed: string; url: string; total: number; totalBefore: number | null;
  count: number; positions: Position[]; /** Positions that are gone, largest first. */ sold: Pick<Position, "symbol" | "name" | "option" | "value">[]; fetchedAt: number;
};

/** A company that is being bought, read from its own document for the shareholders. */
export type Deal = {
  symbol: string; name: string; form: string; filed: string; url: string;
  /** What a holder gets per share, in dollars; null when the document names no fixed amount. */ cash: number | null;
  /** Besides the money there are also shares, or a right to a later payment. */ extra: "aandelen" | "recht" | null;
  /** When the company expects to finish, in its own words made short. */ expected: string | null;
};
export type Deals = { deals: Deal[]; /** Documents that are not read yet. */ pending: number; since: string; fetchedAt: number };

export type Block = { time: number; price: number; size: number; /** Reported outside an exchange, such as in a dark pool. */ off: boolean };
export type Blocks = {
  symbol: string; day: string; until: number; blocks: Block[]; /** How many trades of at least 10,000 shares or 200,000 dollars were in the minutes that were read. */ count: number;
  offShare: number | null; minutes: number; /** Part of the volume of the day that these minutes hold, in percent. */ covered: number; fetchedAt: number;
};

export type TradeRow = { country: string; imports: number; exports: number; /** Imports minus exports a year earlier. */ balanceBefore: number | null };
export type Economy = {
  /** The last twelve months together, in billions of dollars. */
  trade: { until: string; world: TradeRow | null; rows: TradeRow[] } | null;
  /** Who holds the debt of the American government, in billions of dollars, per quarter. */
  debt: { date: string; total: number; holders: { name: string; value: number; before: number | null }[] } | null;
  prices: { id: string; label: string; unit: string; date: string; value: number; month: number | null; year: number | null }[];
  /** Expected volatility for one and for three months. */
  fear: { date: string; near: number; far: number; monthAgo: { near: number; far: number } | null } | null;
  problems: string[]; fetchedAt: number;
};
