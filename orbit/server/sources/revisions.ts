import type { Estimate, Revisions } from "../../shared/research.ts";
import { cached } from "../cache.ts";
import { history, today } from "../history.ts";
import { nextEarnings } from "./company.ts";

type Saved = { estimates: Estimate[]; since: string; checked: string };
/** Adds what analysts expect today. A day without a change adds nothing. */
export function addEstimate(saved: Saved | null, next: { date: string; quarter: number; year: number; epsEstimate: number | null; revenueEstimate: number | null } | null, day: string): Saved {
  const old = saved ?? { estimates: [], since: day, checked: "" };
  if (!next || (next.epsEstimate === null && next.revenueEstimate === null)) return { ...old, checked: day };
  const same = old.estimates.find((e) => e.year === next.year && e.quarter === next.quarter);
  const last = same?.points.at(-1);
  const changed = !last || last.eps !== next.epsEstimate || last.revenue !== next.revenueEstimate;
  const points = [...(same?.points ?? []), ...(changed ? [{ day, eps: next.epsEstimate, revenue: next.revenueEstimate }] : [])].slice(-200);
  return { since: old.since, checked: day, estimates: [...old.estimates.filter((e) => e !== same), { date: next.date, quarter: next.quarter, year: next.year, points }].slice(-8) };
}

/** The free source only tells what analysts expect now. So it is written down every day, and the past grows from there. */
export const revisions = (symbol: string, now = Date.now()): Promise<Revisions> => cached(`revisions/${symbol}`, 3_600_000, async () => {
  const { list, save } = await history<Saved>(`estimate/${symbol}`);
  const day = today(now);
  let saved = list[0] ?? null;
  if (saved?.checked !== day) {
    saved = addEstimate(saved, await nextEarnings(symbol), day);
    await save([saved]);
  }
  return { estimates: saved.estimates, since: saved.since, fetchedAt: now };
}, now);
