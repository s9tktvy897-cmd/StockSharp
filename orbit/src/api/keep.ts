import { type DehydratedState, type QueryClient, dehydrate, hydrate } from "@tanstack/react-query";

/**
 * Slow, public figures are kept on this device, so a screen opens with the last ones while newer ones are on their way.
 * Every figure carries its own date. Prices, candles and account data are never kept here.
 */
const KEY = "orbit-figures-v1";
const KEEP = new Set(["macro", "economy", "energy", "deals", "fund", "breadth", "company", "analysts", "statements", "peers", "names", "ownership", "news", "earnings", "next", "movers", "heat"]);
const MAX_AGE = 3 * 86_400_000;
/** Browsers give about five million characters; this leaves room for the rest of the app. */
const MAX_SIZE = 1_500_000;

export function restore(client: QueryClient): void {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { at: number; state: DehydratedState } | null;
    if (saved && Date.now() - saved.at < MAX_AGE) hydrate(client, saved.state);
  } catch {
    forgetFigures();
  }
}
export function forgetFigures(): void {
  localStorage.removeItem(KEY);
}
export function save(client: QueryClient): void {
  const state = dehydrate(client, { shouldDehydrateQuery: (q) => q.state.status === "success" && KEEP.has(String(q.queryKey[0])) && Date.now() - q.state.dataUpdatedAt < MAX_AGE });
  // The newest first, until it is full.
  state.queries.sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt);
  let size = 0;
  state.queries = state.queries.filter((q) => (size += JSON.stringify(q).length) < MAX_SIZE);
  try {
    localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), state }));
  } catch {
    forgetFigures(); // full: the app works without it
  }
}
/** Saves when someone leaves the page, and now and then in between. */
export function startKeeping(client: QueryClient): () => void {
  const now = () => document.visibilityState === "hidden" && save(client);
  document.addEventListener("visibilitychange", now);
  const timer = setInterval(() => save(client), 60_000);
  return () => { document.removeEventListener("visibilitychange", now); clearInterval(timer); };
}
