import { create } from "zustand";
import { RequestError } from "../api/client";
import { fetchFeedToken, fetchQuotes } from "../api/market";
import type { Trade } from "../lib/candles";
import { type FeedState, LiveSocket } from "../lib/liveSocket";
import { NEW_YORK, marketStatus } from "../lib/marketHours";
import { clearQuotes, getQuote, putQuote, putTrades, takeUpdateCount } from "./quotes";
import { useUser } from "./user";
import { useView } from "./view";

/** `quiet`: the connection is open, but no trade came in although the exchange is open. */
type Store = { feed: FeedState; quiet: boolean; refusal: string | null; perSecond: number; problem: string | null; unknown: ReadonlySet<string> };
export const useFeed = create<Store>(() => ({ feed: "uit", quiet: false, refusal: null, perSecond: 0, problem: null, unknown: new Set() }));

const tradeListeners = new Map<string, Set<(trades: Trade[]) => void>>();
/** Every trade of one symbol, for the live chart. */
export function onTrades(symbol: string, listener: (trades: Trade[]) => void): () => void {
  const set = tradeListeners.get(symbol) ?? new Set();
  tradeListeners.set(symbol, set.add(listener));
  return () => set.delete(listener);
}

const QUIET_AFTER = 30_000;
/** Moment of the latest trade, or of the start of the connection. */
let heardAt = 0;
const socket = new LiveSocket({
  // The token stays in this closure: never in storage, never in the address of a page.
  getUrl: async () => `wss://ws.finnhub.io?token=${encodeURIComponent((await fetchFeedToken()).token)}`,
  onTrades(symbol, trades) {
    heardAt = Date.now();
    putTrades(symbol, trades, "Finnhub live");
    for (const listener of tradeListeners.get(symbol) ?? []) listener(trades);
  },
  onState(feed) {
    if (feed === "live") heardAt = Date.now();
    useFeed.setState({ feed, quiet: false, refusal: null });
  },
  onRefusal: (refusal) => useFeed.setState({ refusal }),
});
export const isStreaming = (symbol: string): boolean => socket.has(symbol) && !useFeed.getState().quiet;

const extra = new Map<symbol, string[]>();
/** Lets a chart or screen ask for symbols that are not in the watchlist. Returns the way to stop. */
export function watchSymbols(symbols: string[]): () => void {
  const key = Symbol();
  extra.set(key, symbols);
  plan();
  return () => {
    extra.delete(key);
    plan();
  };
}

/** Most important first: only the first fifty get a live price. */
function wanted(): string[] {
  const { symbol, listId, compare } = useView.getState();
  const { watchlists, alerts, portfolio } = useUser.getState().data;
  return [...new Set([
    symbol,
    ...(compare ? [compare] : []),
    ...[...extra.values()].flat(),
    ...Object.values(alerts).filter((a) => !a.triggeredAt).map((a) => a.symbol),
    ...(watchlists[listId]?.symbols ?? []),
    ...Object.values(portfolio).map((t) => t.symbol),
    ...(matchMedia("(min-width: 761px)").matches ? Object.values(watchlists).flatMap((l) => l.symbols).slice(0, 30) : []),
  ])];
}

const asked = new Map<string, number>();
let planned = false;
function plan(): void {
  if (planned || !running) return;
  planned = true;
  queueMicrotask(() => {
    planned = false;
    if (!running) return;
    const symbols = wanted();
    socket.want(symbols);
    refresh(symbols);
  });
}

/** Asks for the prices that are missing or old. With a live feed that is only needed for the closing price. */
function refresh(symbols: string[]): void {
  const now = Date.now();
  const { phase } = marketStatus(NEW_YORK, now);
  const maxAge = (symbol: string) => (phase === "gesloten" ? 30 * 60_000 : isStreaming(symbol) ? 10 * 60_000 : 20_000);
  const due = symbols.filter((s) => now - (asked.get(s) ?? 0) > (getQuote(s) ? maxAge(s) : 20_000));
  for (let i = 0; i < due.length; i += 5) {
    const part = due.slice(i, i + 5);
    for (const s of part) asked.set(s, now);
    fetchQuotes(part, i === 0 ? 0 : 3).then(
      ({ quotes, unknown }) => {
        if (!running) return;
        for (const q of quotes) putQuote(q);
        useFeed.setState((s) => {
          const next = new Set(s.unknown);
          for (const u of unknown) next.add(u);
          for (const q of quotes) next.delete(q.symbol);
          return { problem: null, unknown: next };
        });
      },
      (error: unknown) => {
        if (error instanceof RequestError) useFeed.setState({ problem: error.message });
        // A missing or wrong key does not repair itself within seconds.
        if (error instanceof RequestError && /KEY|PLAN/.test(error.code)) for (const s of part) asked.set(s, Date.now() + 5 * 60_000);
      },
    );
  }
}

let running = false;
export function startFeed(): () => void {
  running = true;
  socket.start();
  plan();
  const stops = [useView.subscribe(plan), useUser.subscribe((s, old) => s.data !== old.data && plan())];
  let last = Date.now();
  let counts: number[] = [];
  const tick = setInterval(() => {
    const now = Date.now();
    // A gap means that the laptop slept: the connection may look open but be dead.
    if (now - last > 15_000 && document.visibilityState === "visible") socket.restart();
    last = now;
    // Trades arrive in bursts, so one second says little.
    counts = [...counts.slice(-4), takeUpdateCount()];
    const perSecond = Math.ceil(counts.reduce((a, b) => a + b, 0) / counts.length);
    const quiet = useFeed.getState().feed === "live" && marketStatus(NEW_YORK, now).phase === "open" && now - heardAt > QUIET_AFTER;
    const old = useFeed.getState();
    if (perSecond !== old.perSecond || quiet !== old.quiet) useFeed.setState({ perSecond, quiet });
  }, 1000);
  const poll = setInterval(plan, 5000);
  // One key allows one connection, so a phone in a pocket gives it back to the laptop.
  let release: ReturnType<typeof setTimeout> | undefined;
  const onVisible = () => {
    clearTimeout(release);
    if (document.visibilityState === "visible") {
      if (useFeed.getState().feed === "uit") socket.start();
      plan();
    } else if (matchMedia("(max-width: 760px)").matches) release = setTimeout(() => socket.stop(), 20_000);
  };
  const online = () => socket.restart();
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("online", online);
  return () => {
    running = false;
    clearInterval(tick);
    clearInterval(poll);
    clearTimeout(release);
    for (const stop of stops) stop();
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("online", online);
    socket.stop();
    asked.clear();
    clearQuotes();
  };
}
