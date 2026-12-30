import { useRef, useSyncExternalStore } from "react";
import type { QuoteDto } from "../../shared/market";
import type { Trade } from "../lib/candles";
import { inRegularSession } from "../lib/candles";
import { wallClock } from "../lib/marketHours";

/** `seen` is the moment at which we last heard about this price; `time` is the moment of the last trade. */
export type Quote = QuoteDto & { seen: number };

/**
 * Prices live outside React. Updates are gathered and handed out once per frame, and a component
 * only renders again when one of its own symbols changed.
 */
const quotes = new Map<string, Quote>();
const listeners = new Map<string, Set<() => void>>();
const anyListeners = new Set<(changed: ReadonlySet<string>) => void>();
let pending = new Set<string>();
let scheduled = false;
let updates = 0;

function flush(): void {
  scheduled = false;
  const changed = pending;
  pending = new Set();
  for (const symbol of changed) for (const listener of listeners.get(symbol) ?? []) listener();
  for (const listener of anyListeners) listener(changed);
}

function store(quote: Quote): void {
  quotes.set(quote.symbol, quote);
  pending.add(quote.symbol);
  updates++;
  if (scheduled) return;
  scheduled = true;
  // Browsers stop drawing frames in a hidden tab, but alerts must keep working there.
  if (document.visibilityState === "visible") requestAnimationFrame(flush);
  else setTimeout(flush, 250);
}

export function putQuote(dto: QuoteDto, now = Date.now()): void {
  const old = quotes.get(dto.symbol);
  // The feed can be ahead of the answer to a request. Keep its price, take the rest.
  if (old && old.time > dto.time) store({ ...dto, last: old.last, time: old.time, source: old.source, high: max(dto.high, old.high), low: min(dto.low, old.low), seen: now });
  else store({ ...dto, seen: now });
}

const max = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.max(a, b));
const min = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));
const newYorkDay = (ms: number) => wallClock(ms, "America/New_York").day;

export function putTrades(symbol: string, trades: readonly Trade[], source: string, now = Date.now()): void {
  const old = quotes.get(symbol);
  const newest = trades.reduce((a, b) => (b.time >= a.time ? b : a));
  if (old && newest.time < old.time) return;
  const regular = inRegularSession(newest.time);
  const prices = trades.map((t) => t.price);
  const sameDay = old !== undefined && newYorkDay(old.time) === newYorkDay(newest.time);
  store({
    symbol,
    last: newest.price,
    time: newest.time,
    source,
    seen: now,
    previousClose: old?.previousClose ?? null,
    open: old?.open ?? null,
    // High and low are those of the regular session, as everywhere else.
    high: !regular ? (old?.high ?? null) : max(sameDay ? old.high : null, Math.max(...prices)),
    low: !regular ? (old?.low ?? null) : min(sameDay ? old.low : null, Math.min(...prices)),
  });
}

export const getQuote = (symbol: string): Quote | undefined => quotes.get(symbol);
export function takeUpdateCount(): number {
  const count = updates;
  updates = 0;
  return count;
}
export function clearQuotes(): void {
  quotes.clear();
}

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

/** Renders again when one of these symbols changed. */
export function useQuotes(symbols: readonly string[]): Map<string, Quote> {
  const key = symbols.join();
  const latest = useRef({ key: "", list: new Map<string, Quote>() });
  const read = () => {
    const list = new Map(symbols.flatMap((s) => { const q = quotes.get(s); return q ? [[s, q] as const] : []; }));
    const old = latest.current;
    const same = old.key === key && old.list.size === list.size && [...list].every(([s, q]) => old.list.get(s) === q);
    if (!same) latest.current = { key, list };
    return latest.current.list;
  };
  return useSyncExternalStore((listener) => onQuotes((changed) => symbols.some((s) => changed.has(s)) && listener()), read);
}

export const changeOf = (q: Quote | undefined): number | null => (q?.previousClose ? q.last - q.previousClose : null);
export const changePctOf = (q: Quote | undefined): number | null =>
  q?.previousClose ? (q.last / q.previousClose - 1) * 100 : null;
