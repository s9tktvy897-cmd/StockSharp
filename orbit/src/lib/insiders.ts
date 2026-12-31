export type InsiderKind =
  | "aankoop" | "verkoop" | "geplande verkoop" | "geplande aankoop" | "optie" | "toekenning" | "belasting" | "schenking" | "overig";

export type InsiderTrade = {
  owner: string;
  role: string;
  /** Transaction code of SEC Form 4. */
  code: string;
  /** True when the filing says the trade followed a Rule 10b5-1 plan. */
  planned: boolean;
  shares: number;
  price: number | null;
  date: string;
  filedAt: string;
  url: string;
};

/** Only P and S are trades on the market at the insider's own initiative; the rest is pay, tax or paperwork. */
export function classify(code: string, planned = false): InsiderKind {
  switch (code.toUpperCase()) {
    case "P":
      return planned ? "geplande aankoop" : "aankoop";
    case "S":
      return planned ? "geplande verkoop" : "verkoop";
    case "M": case "X": case "C": case "O":
      return "optie";
    case "A":
      return "toekenning";
    case "F":
      return "belasting";
    case "G":
      return "schenking";
    default:
      return "overig";
  }
}

/** The names of insiders with an open-market purchase in the last `days` days, if there are at least two. */
export function buyingCluster(trades: readonly InsiderTrade[], today: string, days = 30): string[] {
  const since = new Date(Date.parse(today) - days * 86_400_000).toISOString().slice(0, 10);
  const names = new Set(
    trades.filter((t) => classify(t.code, t.planned) === "aankoop" && t.date >= since && t.date <= today).map((t) => t.owner),
  );
  return names.size >= 2 ? [...names].sort() : [];
}

/** One sale is often reported in ten parts. Parts of the same person, day and kind become one row with the average price. */
export function perDay(trades: readonly InsiderTrade[]): (InsiderTrade & { parts: number })[] {
  const rows = new Map<string, { row: InsiderTrade; parts: number; paid: number; priced: number }>();
  for (const t of trades) {
    const key = [t.owner, t.date, t.code, t.planned, Math.sign(t.shares)].join("|");
    const found = rows.get(key) ?? { row: { ...t, shares: 0 }, parts: 0, paid: 0, priced: 0 };
    found.row.shares += t.shares;
    found.parts++;
    if (t.price !== null) { found.paid += t.price * t.shares; found.priced += t.shares; }
    rows.set(key, found);
  }
  return [...rows.values()].map(({ row, parts, paid, priced }) => ({ ...row, parts, price: priced ? paid / priced : null }));
}
