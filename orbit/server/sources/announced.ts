import type { EarningsDate } from "../../shared/company.ts";
import { history } from "../history.ts";

/** What a check of one company gave: the announced day, or null when nothing was announced yet. */
export type Checked = { symbol: string; at: number; next: EarningsDate | null };
const DAY = 86_400_000;

export const checked = async (): Promise<Checked[]> => (await history<Checked>("announced")).list;

/** Keeps the outcome for the calendar of all companies. Writes only when something changed or got old. */
export async function remember(symbol: string, next: EarningsDate | null, now = Date.now()): Promise<void> {
  const { list, save } = await history<Checked>("announced");
  const sure = next?.basis ? next : null;
  const old = list.find((c) => c.symbol === symbol);
  if (old && now - old.at < DAY / 4 && old.next?.date === sure?.date && old.next?.hour === sure?.hour) return;
  await save([...list.filter((c) => c.symbol !== symbol && now - c.at < 30 * DAY), { symbol, at: now, next: sure }]);
}

/** Puts announced days in place of the guesses of the calendar. */
export function correct(dates: readonly EarningsDate[], known: readonly Checked[], now: number): EarningsDate[] {
  const today = new Date(now).toISOString().slice(0, 10);
  const sure = new Map(known.flatMap((c) => (c.next && now - c.at < 14 * DAY && c.next.date >= today ? [[c.symbol, c.next] as const] : [])));
  const apart = (d: EarningsDate, s: EarningsDate) => Math.abs(Date.parse(d.date) - Date.parse(s.date)) / DAY;
  const others = dates.filter((d) => { const s = sure.get(d.symbol); return !s || apart(d, s) > 35; });
  return [...others, ...sure.values()].sort((a, b) => a.date.localeCompare(b.date) || (b.revenueEstimate ?? 0) - (a.revenueEstimate ?? 0));
}
