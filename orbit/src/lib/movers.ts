import type { Mover } from "../../shared/movers.ts";
import { num, pct, shortDay } from "./format.ts";

/** Facts about today, in a few words. None of them says which way it goes. */
export function reasons(m: Mover, results?: string): string[] {
  return [
    results ? `Cijfers ${shortDay(results)}` : "",
    m.volume !== null && m.volume >= 1.5 ? `${num(m.volume, 1)}× normaal volume` : "",
    Math.abs(m.gap) >= 3 ? `Koersgat ${pct(m.gap, 1)}` : "",
    m.high ? "Top van 20 dagen" : "",
    m.week !== null && Math.abs(m.week) >= 10 ? `${pct(m.week, 0)} in een week` : "",
    `Beweegt ${num(m.range, 1)}% per dag`,
  ].filter(Boolean);
}
