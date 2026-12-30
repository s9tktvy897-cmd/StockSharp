import { useSyncExternalStore } from "react";

export type QuoteStatus = "LIVE" | "VERTRAAGD" | "SLOTKOERS" | "OFFLINE";
export type Quote = {
  symbol: string;
  last: number;
  previousClose: number | null;
  high: number | null;
  low: number | null;
  open: number | null;
  /** Moment of the last trade, ms UTC. */
  time: number;
  status: Exclude<QuoteStatus, "OFFLINE">;
  source: string;
};

/**
 * Prices live outside React. Updates are gathered and handed out once per frame, and a component
 * only renders again when one of its own symbols changed.
 */
const quotes = new Map<string, Quote>();
const listeners = new Map<string, Set<() => void>>();
const anyListeners = new Set<(changed: ReadonlySet<string>) => void>();
let pending = new Set<string>();
let frame = 0;

function flush(): void {
  frame = 0;
  const changed = pending;
  pending = new Set();
  for (const symbol of changed) for (const listener of listeners.get(symbol) ?? []) listener();
  for (const listener of anyListeners) listener(changed);
}

export function putQuote(symbol: string, change: Partial<Quote> & Pick<Quote, "last" | "time" | "status" | "source">): void {
  const old = quotes.get(symbol);
  if (old && change.time < old.time) return;
  quotes.set(symbol, { previousClose: null, high: null, low: null, open: null, ...old, ...change, symbol });
  pending.add(symbol);
  frame ||= requestAnimationFrame(flush);
}

export const getQuote = (symbol: string): Quote | undefined => quotes.get(symbol);

export function onQuotes(listener: (changed: ReadonlySet<string>) => void): () => void {
  anyListeners.add(listener);
  return () => anyListeners.delete(listener);
}

export function useQuote(symbol: string): Quote | undefined {
  return useSyncExternalStore(
    (listener) => {
      const set = listeners.get(symbol) ?? new Set();
      listeners.set(symbol, set.add(listener));
      return () => set.delete(listener);
    },
    () => quotes.get(symbol),
  );
}

export const changeOf = (q: Quote | undefined): number | null =>
  q?.previousClose ? q.last - q.previousClose : null;
export const changePctOf = (q: Quote | undefined): number | null =>
  q?.previousClose ? (q.last / q.previousClose - 1) * 100 : null;
