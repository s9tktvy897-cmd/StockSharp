import type { Config } from "@netlify/functions";
import { deals } from "../../server/sources/deals.ts";
import { confirmDates } from "../../server/sources/company.ts";
import { economy } from "../../server/sources/economy.ts";
import { movers } from "../../server/sources/movers.ts";
import { worldNews } from "../../server/sources/gdelt.ts";
import { macro } from "../../server/sources/macro.ts";

/** The scheduler of Netlify stops waiting after fifteen seconds and then tries again. */
const LIMIT = 9_000;
/**
 * By Netlify itself, a few times a day: reads the slow sources in advance, so the screens open at once. It has no
 * address, so nobody can call it, and it answers nothing.
 */
export default async (): Promise<void> => {
  const until = Date.now() + LIMIT;
  const readDeals = async () => { let left = 1; while (left > 0 && Date.now() < until) left = (await deals()).pending; return left; };
  const [a, b, c, f, g, h] = await Promise.allSettled([macro(), economy(), readDeals(), movers(), confirmDates(8), worldNews()]);
  console.log(`warm: macro ${a.status}, economy ${b.status}, deals ${c.status === "fulfilled" ? `${c.value} left` : "rejected"}, movers ${f.status === "fulfilled" ? `${f.value.movers.length} of ${f.value.scanned} ${f.value.problems.join(" ")}` : `rejected ${String(f.reason)}`}, dates ${g.status === "fulfilled" ? g.value.join(" ") : "rejected"}, world ${h.status === "fulfilled" ? h.value.stories.length : "rejected"}`);
};

export const config: Config = { schedule: "20 */4 * * *" };
