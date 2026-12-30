import type { MoversAnswer } from "../../shared/movers.ts";
import { outcomeOf } from "../../shared/movers.ts";
import { cached } from "../cache.ts";
import { history } from "../history.ts";
import { daily } from "./alpaca.ts";
import { covered, movers } from "./movers.ts";

type Saved = { day: string; symbols: string[]; outcome?: MoversAnswer["results"][number]["outcome"] };
const DAY = 86_400_000;

/** Writes down the list of each trading day after the close, and later how it turned out, so nobody has to believe it. */
export const record = (): Promise<MoversAnswer["results"]> => cached("movers-log", 30 * 60_000, async () => {
  const now = Date.now();
  const { list, save } = await history<Saved>("movers");
  const today = await movers();
  let next = list;
  if (covered(today.day, now) === 1 && today.movers.length > 0 && !list.some((l) => l.day === today.day)) next = [...next, { day: today.day, symbols: today.movers.map((m) => m.symbol) }].slice(-90);
  // One old list at a time is enough: there is one for each day.
  const due = next.find((l) => !l.outcome && now - Date.parse(l.day) > 7 * DAY);
  if (due) {
    const outcome = outcomeOf(due.day, due.symbols, await daily([...due.symbols, "SPY"], now));
    if (outcome) next = next.map((l) => (l === due ? { ...l, outcome } : l));
  }
  if (next !== list) await save(next);
  return next.map((l) => ({ day: l.day, outcome: l.outcome ?? null }));
});
