import { useEffect, useMemo } from "react";
import { dateTime, day } from "../lib/format";
import { NEW_YORK, marketStatus, wallClock } from "../lib/marketHours";
import { quoteStatus } from "../lib/quoteStatus";
import { isStreaming, watchSymbols } from "../state/feed";
import { changePctOf, useQuotes } from "../state/quotes";

export type Shown = { last: number; label: string; /** Since the close before; only known for a live price. */ change: number | null };
/**
 * Prices for a long list, each with its label. `closes` are the delayed prices of all exchanges; the first `live`
 * shares also get a live one.
 */
export function useShownPrices(symbols: readonly string[], closes: ReadonlyMap<string, { day: string; close: number }>, live = 12): Map<string, Shown> {
  const key = symbols.join();
  useEffect(() => watchSymbols(symbols.slice(0, live)), [key, live]); // eslint-disable-line
  const quotes = useQuotes(symbols);
  const { phase } = marketStatus(NEW_YORK, Date.now());
  return useMemo(() => new Map(symbols.flatMap((s): [string, Shown][] => {
    const quote = quotes.get(s);
    const row = closes.get(s);
    if (quote && (!row || wallClock(quote.time, NEW_YORK.zone).day >= row.day)) return [[s, { last: quote.last, label: `${quoteStatus({ ...quote, streaming: isStreaming(s) }, phase, Date.now())}, ${dateTime(quote.time)}`, change: changePctOf(quote) }]];
    return row ? [[s, { last: row.close, label: `${phase === "open" ? "VERTRAAGD" : "SLOTKOERS"}, ${day(row.day)}`, change: null }]] : [];
  })), [quotes, closes, key, phase]); // eslint-disable-line
}
