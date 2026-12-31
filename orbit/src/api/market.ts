import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { CandleSet, OlderCandles, PlanKey, QuoteDto, SearchHit } from "../../shared/market";
import { RequestQueue } from "../lib/queue";
import { api } from "./client";

/** Finnhub allows 60 a minute. A little room is left for a second device. */
export const finnhubQueue = new RequestQueue(50);
export const alpacaQueue = new RequestQueue(150);

export const fetchQuotes = (symbols: string[], priority: number) =>
  finnhubQueue.add(() => api<{ quotes: QuoteDto[]; unknown: string[] }>(`/quotes?symbols=${symbols.join(",")}`), { cost: symbols.length, priority });
/** The list of names comes from our own server, which keeps it for a week. */
export const useSearch = (q: string) =>
  useQuery({ queryKey: ["search", q], queryFn: () => api<{ hits: SearchHit[] }>(`/search?q=${encodeURIComponent(q)}`), enabled: q !== "", staleTime: Infinity, placeholderData: keepPreviousData });
export function useNames(symbols: readonly string[]): Record<string, string> {
  const list = [...new Set(symbols)].sort().slice(0, 200).join(",");
  const { data } = useQuery({
    queryKey: ["names", list], queryFn: () => api<{ names: Record<string, string> }>(`/names?symbols=${list}`),
    enabled: list !== "", staleTime: Infinity, placeholderData: keepPreviousData,
  });
  return data?.names ?? {};
}
export const fetchCandles = (symbol: string, tf: PlanKey, priority = 1) =>
  alpacaQueue.add(() => api<CandleSet>(`/candles/${symbol}?tf=${tf}`), { cost: 2, priority });
export const fetchOlder = (symbol: string, tf: PlanKey, before: number) =>
  alpacaQueue.add(() => api<OlderCandles>(`/candles/${symbol}?tf=${tf}&before=${before}`), { cost: 2, priority: 0 });
export const fetchFeedToken = () => api<{ token: string }>("/feed");
export const candleKey = (symbol: string, tf: PlanKey) => ["candles", symbol, tf] as const;
