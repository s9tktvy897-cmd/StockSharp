export type Currency = "USD" | "EUR";
export type Transaction = {
  id: string;
  symbol: string;
  /** A split multiplies the number of shares by `quantity` (4 for a 4-for-1 split). */
  side: "buy" | "sell" | "split";
  quantity: number;
  /** Price per share and total cost, both in `currency`. */
  price: number;
  fee: number;
  currency: Currency;
  /** YYYY-MM-DD */
  date: string;
  /** Dollars per euro on that date. */
  usdPerEur: number;
};

export type Position = {
  symbol: string;
  quantity: number;
  costUsd: number;
  costEur: number;
  averageUsd: number;
  realizedUsd: number;
  realizedEur: number;
};

export class PortfolioError extends Error {}

const amounts = (t: Transaction, value: number) =>
  t.currency === "USD" ? { usd: value, eur: value / t.usdPerEur } : { usd: value * t.usdPerEur, eur: value };

/** Rounding leftovers of fractional shares below this size count as zero. */
const DUST = 1e-9;

export function sortTransactions(list: readonly Transaction[]): Transaction[] {
  return list.map((t, i) => [t, i] as const).sort(([a, i], [b, j]) => a.date.localeCompare(b.date) || i - j).map(([t]) => t);
}

/** Average-cost method. Buying costs raise the cost price; selling costs lower the proceeds. */
export function positions(list: readonly Transaction[]): Position[] {
  const book = new Map<string, Position>();
  for (const t of sortTransactions(list)) {
    const p = book.get(t.symbol) ?? {
      symbol: t.symbol, quantity: 0, costUsd: 0, costEur: 0, averageUsd: 0, realizedUsd: 0, realizedEur: 0,
    };
    book.set(t.symbol, p);
    if (t.side === "split") {
      p.quantity *= t.quantity;
    } else if (t.side === "buy") {
      const paid = amounts(t, t.quantity * t.price + t.fee);
      p.quantity += t.quantity;
      p.costUsd += paid.usd;
      p.costEur += paid.eur;
    } else {
      if (t.quantity > p.quantity + DUST)
        throw new PortfolioError(`Je verkoopt op ${t.date} meer ${t.symbol} dan je op dat moment had.`);
      const part = Math.min(1, t.quantity / p.quantity);
      const received = amounts(t, t.quantity * t.price - t.fee);
      p.realizedUsd += received.usd - p.costUsd * part;
      p.realizedEur += received.eur - p.costEur * part;
      p.costUsd *= 1 - part;
      p.costEur *= 1 - part;
      p.quantity -= t.quantity;
    }
    if (p.quantity < DUST) p.quantity = p.costUsd = p.costEur = 0;
    p.averageUsd = p.quantity > 0 ? p.costUsd / p.quantity : 0;
  }
  return [...book.values()];
}

export type Valuation = {
  valueUsd: number;
  valueEur: number;
  unrealizedUsd: number;
  unrealizedEur: number;
  /** The two parts of `unrealizedEur`: from the share price, and from the dollar. */
  priceEffectEur: number;
  currencyEffectEur: number;
};

export function valuate(p: Position, lastUsd: number, usdPerEur: number): Valuation {
  const valueUsd = p.quantity * lastUsd;
  const unrealizedUsd = valueUsd - p.costUsd;
  return {
    valueUsd,
    valueEur: valueUsd / usdPerEur,
    unrealizedUsd,
    unrealizedEur: valueUsd / usdPerEur - p.costEur,
    priceEffectEur: unrealizedUsd / usdPerEur,
    currencyEffectEur: p.costUsd / usdPerEur - p.costEur,
  };
}

/** Part of the whole per name, largest first. */
export function shares(rows: readonly { name: string; value: number }[]): { name: string; value: number; percent: number }[] {
  const sums = new Map<string, number>();
  for (const { name, value } of rows) sums.set(name, (sums.get(name) ?? 0) + value);
  const total = [...sums.values()].reduce((a, b) => a + b, 0);
  return total > 0 ? [...sums].map(([name, value]) => ({ name, value, percent: (value / total) * 100 })).sort((a, b) => b.value - a.value) : [];
}

/** Today's result in dollars, counting shares bought or sold today from their own price. */
export function dayResultUsd(
  list: readonly Transaction[], symbol: string, today: string, lastUsd: number, previousCloseUsd: number,
): number {
  const own = list.filter((t) => t.symbol === symbol);
  const quantity = (l: Transaction[]) => positions(l)[0]?.quantity ?? 0;
  let result = quantity(own) * lastUsd - quantity(own.filter((t) => t.date < today)) * previousCloseUsd;
  for (const t of own) {
    if (t.date !== today || t.side === "split") continue;
    const gross = t.quantity * t.price;
    result += t.side === "buy" ? -amounts(t, gross + t.fee).usd : amounts(t, gross - t.fee).usd;
  }
  return result;
}
