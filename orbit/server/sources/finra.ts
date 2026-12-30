import type { ShortData } from "../../shared/ownership.ts";
import { blobCached } from "../blobcache.ts";
import { ApiError } from "../http.ts";

const NAME = "FINRA";
type Filter = { compareType: "EQUAL" | "GTE"; fieldName: string; fieldValue: string };
async function query<T>(name: string, filters: Filter[]): Promise<T[]> {
  const response = await fetch(`https://api.finra.org/data/group/otcMarket/name/${name}`, {
    method: "POST", signal: AbortSignal.timeout(15_000),
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ limit: 1000, compareFilters: filters }),
  }).catch(() => null);
  if (!response) throw new ApiError(502, "SOURCE_DOWN", `${NAME} is niet bereikbaar.`);
  if (response.status === 204) return [];
  if (!response.ok) throw new ApiError(502, "SOURCE_ERROR", `${NAME} gaf een fout (${response.status}).`);
  return (await response.json()) as T[];
}
type RawInterest = { settlementDate: string; currentShortPositionQuantity: number; averageDailyVolumeQuantity: number; daysToCoverQuantity: number };
type RawVolume = { tradeReportDate: string; shortParQuantity: number; totalParQuantity: number };

/** FINRA writes a share class with a slash or without anything, never with a dot. */
export const shortData = (symbol: string): Promise<ShortData> => blobCached(`short-v1/${symbol}`, 3 * 3_600_000, async () => {
  const now = Date.now();
  const since = (days: number) => new Date(now - days * 86_400_000).toISOString().slice(0, 10);
  const [interest, volume] = await Promise.allSettled([
    query<RawInterest>("consolidatedShortInterest", [
      { compareType: "EQUAL", fieldName: "symbolCode", fieldValue: symbol.replace(".", "") }, { compareType: "GTE", fieldName: "settlementDate", fieldValue: since(400) }]),
    query<RawVolume>("regShoDaily", [
      { compareType: "EQUAL", fieldName: "securitiesInformationProcessorSymbolIdentifier", fieldValue: symbol.replace(".", "/") }, { compareType: "GTE", fieldName: "tradeReportDate", fieldValue: since(60) }]),
  ]);
  if (interest.status === "rejected" && volume.status === "rejected") throw interest.reason;
  const days = new Map<string, { date: string; short: number; total: number }>();
  for (const v of volume.status === "fulfilled" ? volume.value : []) {
    const day = days.get(v.tradeReportDate) ?? { date: v.tradeReportDate, short: 0, total: 0 };
    day.short += v.shortParQuantity;
    day.total += v.totalParQuantity;
    days.set(v.tradeReportDate, day);
  }
  return {
    interest: (interest.status === "fulfilled" ? interest.value : [])
      .map((i) => ({ date: i.settlementDate, shares: i.currentShortPositionQuantity, averageVolume: i.averageDailyVolumeQuantity, days: i.daysToCoverQuantity }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    volume: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
    problems: [interest, volume].flatMap((r) => (r.status === "rejected" ? [r.reason instanceof Error ? r.reason.message : `${NAME} antwoordt niet.`] : [])),
    fetchedAt: now,
  };
});
