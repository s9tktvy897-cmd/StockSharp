import { type QueryClient, keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import type { Analysts, Company, EarningsDate, NewsAnswer, NewsItem, Statements } from "../../shared/company";
import type { Attention, Breadth, DailyRow, Macro } from "../../shared/macro";
import type { Blocks, Deals, Economy, Fund, FundHit } from "../../shared/markets";
import type { MoversAnswer } from "../../shared/movers";
import type { Filing, Holders, Ownership, Politicians, ShortData } from "../../shared/ownership";
import type { Borrow, Credit, OptionsView, ReportView, Revisions } from "../../shared/research";
import type { Energy, Heat, Hours } from "../../shared/signals";
import type { Rate, WorldNews } from "../../shared/world";
import type { Day } from "../lib/analysis";
import type { InsiderTrade } from "../lib/insiders";
import { api } from "./client";
import { alpacaQueue, finnhubQueue } from "./market";

const HOUR = 3_600_000;
const via = <T,>(path: string, cost: number, priority = 2) => finnhubQueue.add(() => api<T>(path), { cost, priority });

/** Moments at which something about a share changed. A question after that skips what the server still remembers. */
const changedAt = new Map<string, number>();
const since = (symbol: string) => (changedAt.has(symbol) ? `?after=${changedAt.get(symbol)}` : "");
/** There were results, or another day for them: everything that hangs on that is asked again at once. */
export function refreshFigures(client: QueryClient, symbol: string): void {
  changedAt.set(symbol, Date.now());
  const parts = new Set(["next", "analysts", "company", "statements"]);
  void client.invalidateQueries({ predicate: ({ queryKey: [part, of, rest] }) => of === symbol && parts.has(String(part)) && rest !== "options" });
}

/** Right after news about results the question does not wait in line behind the rest of the app. */
const nextOf = (symbol: string) => {
  const ask = () => api<{ next: EarningsDate | null }>(`/company/${symbol}/next${since(symbol)}`);
  return Date.now() - (changedAt.get(symbol) ?? 0) < 60_000 ? ask() : finnhubQueue.add(ask, { cost: 3, priority: 3 });
};

/** Reports that came in live and that the longer list of a source may not have yet. */
let arrived: NewsItem[] = [];
const fits = (item: NewsItem, symbol: string) => !symbol || item.symbols.includes(symbol);
const join = (items: readonly NewsItem[], symbol: string): NewsItem[] => {
  const known = new Set(items.map((i) => i.id));
  return [...arrived.filter((i) => fits(i, symbol) && !known.has(i.id)), ...items].sort((a, b) => b.time - a.time);
};
/** Puts new reports on every screen that shows news, without asking the server again. */
export function addNews(client: QueryClient, items: readonly NewsItem[]): void {
  const known = new Set(items.map((i) => i.id));
  arrived = [...items, ...arrived.filter((i) => !known.has(i.id))].slice(0, 300);
  for (const query of client.getQueryCache().findAll({ queryKey: ["news"] }))
    client.setQueryData<NewsAnswer>(query.queryKey, (old) => old && { ...old, items: join(old.items, String(query.queryKey[1])) }, { updatedAt: query.state.dataUpdatedAt });
}

const newsOf = (symbol: string | null) => ({
  queryKey: ["news", symbol ?? ""],
  queryFn: async () => {
    const answer = await via<NewsAnswer>(symbol ? `/news/${symbol}` : "/news", 1);
    return { ...answer, items: join(answer.items, symbol ?? "") };
  },
  refetchInterval: 5 * 60_000,
});
export const useGeneralNews = () => useQuery(newsOf(null));
export const useNewsOf = (symbols: readonly string[]) => useQueries({ queries: symbols.map(newsOf) });

export const useCompany = (symbol: string) => useQuery({ queryKey: ["company", symbol], queryFn: () => via<Company>(`/company/${symbol}/profile${since(symbol)}`, 2), staleTime: HOUR });
export const useAnalysts = (symbol: string) => useQuery({ queryKey: ["analysts", symbol], queryFn: () => via<Analysts>(`/company/${symbol}/analysts${since(symbol)}`, 7), staleTime: HOUR });
export const useStatements = (symbol: string) => useQuery({ queryKey: ["statements", symbol], queryFn: () => api<Statements>(`/company/${symbol}/statements${since(symbol)}`), staleTime: HOUR });
const research = <T,>(symbol: string, part: string) => ({ queryKey: ["company", symbol, part], queryFn: () => api<T>(`/company/${symbol}/${part}${since(symbol)}`), staleTime: HOUR });
export const useReport = (symbol: string) => useQuery(research<ReportView>(symbol, "report"));
export const useCredit = (symbol: string) => useQuery(research<Credit>(symbol, "credit"));
export const useRevisions = (symbol: string) => useQuery({ ...research<Revisions>(symbol, "revisions"), queryFn: () => via<Revisions>(`/company/${symbol}/revisions`, 1, 3) });
export const useOptions = (symbol: string) => useQuery({ ...research<OptionsView>(symbol, "options"), queryFn: () => alpacaQueue.add(() => api<OptionsView>(`/company/${symbol}/options`), { cost: 6, priority: 2 }), staleTime: 10 * 60_000, retry: false });
export const useEarnings = () => useQuery({ queryKey: ["earnings"], queryFn: () => via<{ dates: EarningsDate[]; fetchedAt: number }>("/earnings", 5, 3), staleTime: HOUR / 6, refetchInterval: HOUR / 2 });
/**
 * The calendar with, for the user's own shares, the date that the company announced instead of the guess. A guess about
 * an own share stays away until it is checked, because it is wrong too often. `checking`: how many of those are left.
 */
export function useAgenda(mine: ReadonlySet<string>) {
  const calendar = useEarnings();
  const guesses = calendar.data?.dates ?? [];
  const own = [...new Set(guesses.filter((d) => mine.has(d.symbol)).map((d) => d.symbol))].slice(0, 40);
  const checks = useQueries({ queries: own.map((s) => ({ queryKey: ["next", s], queryFn: () => nextOf(s), staleTime: HOUR / 6, refetchInterval: HOUR })) });
  const sure = new Map(own.flatMap((s, i) => { const answer = checks[i]!.data; return answer ? [[s, answer.next] as const] : []; }));
  const open = new Set(own.filter((s, i) => !sure.has(s) && !checks[i]!.error && !guesses.some((d) => d.symbol === s && d.basis)));
  const dates = [...guesses.filter((d) => !sure.has(d.symbol) && !open.has(d.symbol)), ...[...sure.values()].filter((d) => d !== null)].sort((a, b) => a.date.localeCompare(b.date) || (b.revenueEstimate ?? 0) - (a.revenueEstimate ?? 0));
  return { calendar, dates, checking: open.size };
}

const of = <T,>(symbol: string, part: string) => ({ queryKey: ["ownership", symbol, part], queryFn: () => api<T>(`/ownership/${symbol}/${part}`), staleTime: HOUR });
/** While reports are still unread, the next request reads the next ones. */
export const useInsiders = (symbol: string, enabled = true) => useQuery({ ...of<Ownership>(symbol, "insiders"), enabled, staleTime: 10 * 60_000 });
export const useHolders = (symbol: string) => useQuery(of<{ holders: Holders | null }>(symbol, "holders"));
export const usePoliticians = (symbol: string) => useQuery(of<Politicians>(symbol, "politicians"));
export const useBorrow = (symbol: string) => useQuery(of<Borrow>(symbol, "borrow"));
export const useShort = (symbol: string) => useQuery(of<ShortData>(symbol, "short"));
export const useFilings = (symbol: string) => useQuery({ ...of<{ filings: Filing[] }>(symbol, "filings"), staleTime: 10 * 60_000 });
export type RecentEvents = { trades: InsiderTrade[]; notices: Filing[] };
/** One share at a time: the SEC allows ten questions a second, and each share takes several. */
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const mine = turn.then(run, run);
  turn = mine.catch(() => {});
  return mine;
}
export const useRecent = (symbols: readonly string[]) => useQueries({
  queries: symbols.map((s) => ({ queryKey: ["ownership", s, "recent"], queryFn: ({ signal }: { signal: AbortSignal }) => inTurn(() => (signal.aborted ? Promise.reject(signal.reason) : api<RecentEvents>(`/ownership/${s}/recent`))), staleTime: HOUR, retry: false })),
});

export const usePeers = (symbol: string) => useQuery({ queryKey: ["peers", symbol], queryFn: () => via<{ peers: string[] }>(`/company/${symbol}/peers`, 1, 3), staleTime: 24 * HOUR });
export const useCompanies = (symbols: readonly string[]) => useQueries({ queries: symbols.map((s) => ({ queryKey: ["company", s], queryFn: () => via<Company>(`/company/${s}/profile`, 2, 3), staleTime: HOUR })) });
export const useAttention = (symbol: string) => useQuery({ queryKey: ["attention", symbol], queryFn: () => via<Attention>(`/company/${symbol}/attention`, 7, 3), staleTime: HOUR });
export const useMacro = () => useQuery({ queryKey: ["macro"], queryFn: () => api<Macro>("/macro"), staleTime: HOUR });
export const useBreadth = () => useQuery({ queryKey: ["breadth"], queryFn: () => alpacaQueue.add(() => api<Breadth>("/breadth"), { cost: 12, priority: 3 }), staleTime: 10 * 60_000, retry: false });

export const useEconomy = () => useQuery({ queryKey: ["economy"], queryFn: () => api<Economy>("/economy"), staleTime: HOUR });
export const useFund = (cik: number) => useQuery({ queryKey: ["fund", cik], queryFn: () => api<Fund>(`/funds?cik=${cik}`), staleTime: HOUR });
export const useFundSearch = (q: string) => useQuery({ queryKey: ["funds", q], queryFn: () => api<{ funds: FundHit[] }>(`/funds?q=${encodeURIComponent(q)}`), enabled: q !== "", staleTime: Infinity, placeholderData: keepPreviousData });
/** The server reads a part of the documents per question, so the list asks again until everything is read. */
export const useDeals = () => useQuery({ queryKey: ["deals"], queryFn: () => api<Deals>("/deals"), staleTime: HOUR / 2, refetchInterval: ({ state }) => (state.data?.pending ? 800 : false) });
export const useBlocks = (symbol: string) => useQuery({ queryKey: ["blocks", symbol], queryFn: () => alpacaQueue.add(() => api<Blocks>(`/blocks/${symbol}`), { cost: 16, priority: 2 }), staleTime: 5 * 60_000, retry: false });

export const useHeat = () => useQuery({ queryKey: ["heat"], queryFn: () => api<Heat>("/heat"), staleTime: HOUR / 2, refetchInterval: HOUR });
export const useEnergy = () => useQuery({ queryKey: ["energy"], queryFn: () => api<Energy>("/energy"), staleTime: HOUR });
export const useHours = (id: string) => useQuery({ queryKey: ["hours", id], queryFn: () => api<Hours>(`/energy/${id}`), staleTime: HOUR / 2 });

/** The whole market takes the server a few seconds, so it is asked at most every ten minutes. */
export const useMovers = () => useQuery({ queryKey: ["movers"], queryFn: () => alpacaQueue.add(() => api<MoversAnswer>("/kansen"), { cost: 20, priority: 2 }), staleTime: 10 * 60_000, refetchInterval: 10 * 60_000, retry: false });

export const useRate = (day: string | null = null) => useQuery({ queryKey: ["rate", day], queryFn: () => api<Rate>(`/rate${day ? `?date=${day}` : ""}`), staleTime: day ? Infinity : HOUR });
export const useWorldNews = () => useQuery({ queryKey: ["world"], queryFn: () => api<WorldNews>("/world"), staleTime: 10 * 60_000, refetchInterval: 15 * 60_000, retry: false });

/** A year of days for several shares. The server takes sixty at a time. */
export const useDaily = (symbols: readonly string[]) => {
  const list = [...new Set(symbols)].sort().slice(0, 60);
  return useQuery({
    queryKey: ["daily", list.join()], enabled: list.length > 0, staleTime: 5 * 60_000, retry: false,
    queryFn: async () => {
      const { series } = await alpacaQueue.add(() => api<{ series: Record<string, DailyRow[]> }>(`/daily?symbols=${list.join()}`), { cost: 3, priority: 2 });
      return new Map(Object.entries(series).map(([s, rows]) => [s, rows.map(([day, open, high, low, close, volume, vwap]): Day => ({ day, open, high, low, close, volume, vwap }))]));
    },
  });
};
