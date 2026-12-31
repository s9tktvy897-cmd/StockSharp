import type { QueryClient } from "@tanstack/react-query";
import { create } from "zustand";
import type { EarningsDate, Live, NewsItem } from "../../shared/company";
import { addNews, refreshFigures } from "../api/company";
import { api } from "../api/client";
import { shortDay } from "../lib/format";
import { NEW_YORK, marketStatus } from "../lib/marketHours";
import { notify } from "./alertEngine";
import { useUser } from "./user";
import { useView } from "./view";

/** When the news was last checked, and what went wrong then. */
export const useLive = create<{ checkedAt: number | null; problem: string | null }>(() => ({ checkedAt: null, problem: null }));

/** Trade in New York runs from four in the morning until eight at night; outside of it little happens. */
const BUSY = 20_000;
const CALM = 60_000;
/** Behind another window the app only looks now and then. */
const HIDDEN = 180_000;
/** Results reach the news before they reach the source of the figures, so that one is asked again later. */
const AGAIN = [0, 5 * 60_000, 30 * 60_000];

export function mySymbols(): string[] {
  const { watchlists, portfolio, alerts } = useUser.getState().data;
  return [...new Set([useView.getState().symbol, ...Object.values(portfolio).map((t) => t.symbol), ...Object.values(alerts).map((a) => a.symbol), ...Object.values(watchlists).flatMap((l) => l.symbols)])].slice(0, 80);
}
const tell = (title: string, text: string) => {
  useView.getState().toast(`${title}: ${text}`, "alert");
  void notify(`ORBIT: ${title}`, text).catch(() => {});
};

const WHEN = { voor: " voor opening", na: " na sluiting", tijdens: " tijdens de beurs" };
const moment = (d: EarningsDate) => `${shortDay(d.date)}${d.hour ? WHEN[d.hour] : ""}`;
/** Says it when the day of the results of an own share turns out to be another one than ORBIT showed before. */
function watchDates(client: QueryClient): () => void {
  const known = new Map<string, EarningsDate>();
  const read = (key: readonly unknown[], data: unknown) => {
    const next = key[0] === "next" ? (data as { next: EarningsDate | null } | undefined)?.next : undefined;
    if (!next) return;
    const old = known.get(next.symbol);
    known.set(next.symbol, next);
    if (old && old.date !== next.date && old.quarter === next.quarter) tell(next.symbol, `kwartaalcijfers nu op ${moment(next)}, eerst ${moment(old)}`);
  };
  const cache = client.getQueryCache();
  for (const q of cache.findAll({ queryKey: ["next"] })) read(q.queryKey, q.state.data);
  return cache.subscribe((e) => { if (e.type === "updated" && e.action.type === "success") read(e.query.queryKey, e.query.state.data); });
}

/** Asks every few seconds what is new, and puts it on the screen at once. */
export function startLive(client: QueryClient): () => void {
  let stopped = false;
  let tag = "";
  let first = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const later = new Set<ReturnType<typeof setTimeout>>();
  const seen = new Set<string>();
  const small = matchMedia("(max-width: 760px)");

  const refresh = (symbol: string) => {
    for (const wait of AGAIN) {
      const t = setTimeout(() => { later.delete(t); refreshFigures(client, symbol); }, wait);
      later.add(t);
    }
  };
  const take = (items: readonly NewsItem[]) => {
    const fresh = items.filter((i) => !seen.has(i.id));
    for (const i of fresh) seen.add(i.id);
    if (fresh.length === 0) return;
    addNews(client, fresh);
    const mine = new Set(mySymbols());
    // The first answer holds the last hours: that is no news, but figures from before it may be outdated.
    for (const symbol of new Set(fresh.filter((i) => i.results).flatMap((i) => i.symbols).filter((s) => mine.has(s)))) {
      refresh(symbol);
      const item = fresh.find((i) => i.results && i.symbols.includes(symbol))!;
      if (!first) tell(symbol, item.title);
    }
  };
  const ask = async () => {
    clearTimeout(timer);
    try {
      const answer = await api<Live>(`/live?symbols=${mySymbols().join(",")}&tag=${tag}`);
      if (stopped) return;
      tag = answer.tag;
      take(answer.items);
      first = false;
      useLive.setState({ checkedAt: Date.now(), problem: answer.problems[0] ?? null });
    } catch (error) {
      if (!stopped) useLive.setState({ problem: error instanceof Error ? error.message : "Het nieuws is niet te laden." });
    }
    plan();
  };
  const plan = () => {
    clearTimeout(timer);
    if (stopped) return;
    const hidden = document.visibilityState === "hidden";
    if (hidden && small.matches) return;
    timer = setTimeout(() => void ask(), hidden ? HIDDEN : marketStatus(NEW_YORK, Date.now()).phase === "gesloten" ? CALM : BUSY);
  };
  const onVisible = () => (document.visibilityState === "visible" ? void ask() : plan());
  document.addEventListener("visibilitychange", onVisible);
  const stopDates = watchDates(client);
  // The prices go first: they are what someone opens the app for.
  timer = setTimeout(() => void ask(), 1_500);
  return () => {
    stopped = true;
    clearTimeout(timer);
    for (const t of later) clearTimeout(t);
    stopDates();
    document.removeEventListener("visibilitychange", onVisible);
    useLive.setState({ checkedAt: null, problem: null });
  };
}
