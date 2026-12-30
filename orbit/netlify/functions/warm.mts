import type { Config } from "@netlify/functions";
import { deals } from "../../server/sources/deals.ts";
import { confirmDates } from "../../server/sources/company.ts";
import { economy } from "../../server/sources/economy.ts";
import { energy } from "../../server/sources/energy.ts";
import { heat } from "../../server/sources/heat.ts";
import { movers } from "../../server/sources/movers.ts";
import { macro } from "../../server/sources/macro.ts";

/** A scheduled function has thirty seconds. */
const LIMIT = 18_000;
/**
 * By Netlify itself, a few times a day: reads the slow sources in advance, so the screens open at once. It has no
 * address, so nobody can call it, and it answers nothing.
 */
export default async (): Promise<void> => {
  const until = Date.now() + LIMIT;
  const readDeals = async () => { let left = 1; while (left > 0 && Date.now() < until) left = (await deals()).pending; return left; };
  const [a, b, c, d, e, f, g] = await Promise.allSettled([macro(), economy(), readDeals(), heat(), energy(), movers(), confirmDates(8)]);
  console.log(`warm: macro ${a.status}, economy ${b.status}, deals ${c.status === "fulfilled" ? `${c.value} left` : "rejected"}, heat ${d.status}, energy ${e.status === "fulfilled" ? `${e.value.series.length} series ${e.value.problems.join(" ")}` : "rejected"}, movers ${f.status === "fulfilled" ? `${f.value.movers.length} of ${f.value.scanned} ${f.value.problems.join(" ")}` : `rejected ${String(f.reason)}`}, dates ${g.status === "fulfilled" ? g.value.join(" ") : "rejected"}`);
};

export const config: Config = { schedule: "20 */4 * * *" };
