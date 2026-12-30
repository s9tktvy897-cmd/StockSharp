import { useQueries, useQuery } from "@tanstack/react-query";
import type { Analysts, Company, EarningsDate, NewsAnswer, Statements } from "../../shared/company";
import { api } from "./client";
import { finnhubQueue } from "./market";

const HOUR = 3_600_000;
const via = <T,>(path: string, cost: number, priority = 2) => finnhubQueue.add(() => api<T>(path), { cost, priority });

const newsOf = (symbol: string | null) => ({
  queryKey: ["news", symbol ?? ""],
  queryFn: () => via<NewsAnswer>(symbol ? `/news/${symbol}` : "/news", 1),
  refetchInterval: symbol ? 5 * 60_000 : 2 * 60_000,
});
export const useGeneralNews = () => useQuery(newsOf(null));
export const useNewsOf = (symbols: readonly string[]) => useQueries({ queries: symbols.map(newsOf) });

export const useCompany = (symbol: string) => useQuery({ queryKey: ["company", symbol], queryFn: () => via<Company>(`/company/${symbol}/profile`, 2), staleTime: HOUR });
export const useAnalysts = (symbol: string) => useQuery({ queryKey: ["analysts", symbol], queryFn: () => via<Analysts>(`/company/${symbol}/analysts`, 3), staleTime: HOUR });
export const useStatements = (symbol: string) => useQuery({ queryKey: ["statements", symbol], queryFn: () => api<Statements>(`/company/${symbol}/statements`), staleTime: HOUR });
export const useEarnings = () => useQuery({ queryKey: ["earnings"], queryFn: () => via<{ dates: EarningsDate[]; fetchedAt: number }>("/earnings", 3, 3), staleTime: HOUR });
