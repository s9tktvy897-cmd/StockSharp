import type { Config } from "@netlify/functions";
import { getStore } from "@netlify/blobs";
import { SYMBOL } from "../../shared/market.ts";
import { record } from "../../server/sources/moversLog.ts";
import { options } from "../../server/sources/options.ts";
import { revisions } from "../../server/sources/revisions.ts";

/** A scheduled function has thirty seconds. */
const LIMIT = 22_000;
type Saved = Record<string, { symbol?: unknown; symbols?: unknown }>;
const symbolsIn = (saved: Saved | null): string[] => Object.values(saved ?? {}).flatMap((v) => [v.symbol, v.symbols].flat()).filter((s): s is string => typeof s === "string" && SYMBOL.test(s));

/**
 * After the close, by Netlify itself: writes down today's estimates and option volatility for the shares in the lists
 * and the portfolio. It has no address, so nobody can call it, and it answers nothing.
 */
export default async (): Promise<void> => {
  const until = Date.now() + LIMIT;
  const kept = await record().then((r) => `${r.length} lists`, (e: unknown) => String(e));
  const store = getStore({ name: "orbit-user" });
  const read = await Promise.all(["portfolio", "watchlists"].map((name) => store.get(name, { type: "json" }) as Promise<Saved | null>));
  const symbols = [...new Set(read.flatMap(symbolsIn))].slice(0, 48);
  const failed: string[] = [];
  const work = [...symbols.map((s) => () => revisions(s)), ...symbols.map((s) => () => options(s))];
  const worker = async () => {
    for (let job = work.shift(); job && Date.now() < until; job = work.shift()) await job().catch((e: unknown) => failed.push(e instanceof Error ? e.message : "?"));
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  console.log(`daily-log: ${symbols.length} symbols, ${work.length} not reached, ${failed.length} failed${failed[0] ? ` (${failed[0]})` : ""}, movers ${kept}`);
};

export const config: Config = { schedule: "40 21 * * 1-5" };
