import type { Phase } from "./marketHours";

export type QuoteStatus = "LIVE" | "VERTRAAGD" | "SLOTKOERS" | "OFFLINE";
export type QuoteAge = {
  /** Moment of the last trade. */
  time: number;
  /** Moment at which we last heard anything about this price. */
  seen: number;
  /** True while the live feed is open and subscribed to this symbol. */
  streaming: boolean;
};

/** Says honestly what a price is. Without a live feed, a price counts as live for one minute after the trade. */
export function quoteStatus(q: QuoteAge | undefined, phase: Phase, now: number): QuoteStatus {
  if (!q) return "OFFLINE";
  const trading = phase !== "gesloten" && phase !== "lunch";
  if (now - q.time <= 60_000) return "LIVE";
  if (phase === "open") {
    if (q.streaming) return now - q.time <= 15 * 60_000 ? "LIVE" : "VERTRAAGD";
    return now - q.seen > 5 * 60_000 ? "OFFLINE" : "VERTRAAGD";
  }
  // Outside the regular session many shares do not trade for minutes; an older price is then the closing price.
  return trading && now - q.time <= 15 * 60_000 ? "VERTRAAGD" : "SLOTKOERS";
}
