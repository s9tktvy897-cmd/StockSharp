import type { Config } from "@netlify/functions";
import { ApiError, json, secured } from "../../server/http.ts";
import { symbolFrom } from "../../server/params.ts";
import { borrow } from "../../server/sources/borrow.ts";
import { shortData } from "../../server/sources/finra.ts";
import { holders } from "../../server/sources/holders.ts";
import { politicians } from "../../server/sources/house.ts";
import { filings, ownership } from "../../server/sources/sec.ts";

const PARTS: Record<string, (symbol: string) => Promise<unknown>> = {
  insiders: ownership,
  short: shortData,
  borrow,
  holders: async (symbol) => ({ holders: await holders(symbol) }),
  politicians: async (symbol) => {
    const all = await politicians();
    return { ...all, trades: all.trades.filter((t) => t.symbol === symbol) };
  },
  /** For the radar: purchases of the last 30 days, and notices of the last week. */
  recent: async (symbol) => {
    const [{ trades }, { list }] = await Promise.all([ownership(symbol, 30), filings(symbol)]);
    const week = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
    return {
      trades: trades.filter((t) => t.code === "P"),
      notices: list.filter((f) => f.form.startsWith("8-K") && f.filed >= week).map(({ form, filed, accepted, items, url }) => ({ form, filed, accepted, items, url })),
    };
  },
  filings: async (symbol) => {
    const { list } = await filings(symbol);
    const since = new Date(Date.now() - 3 * 365 * 86_400_000).toISOString().slice(0, 10);
    return { filings: list.filter((f) => /^(8-K|10-[QK]|6-K|20-F)/.test(f.form) && f.filed >= since).map(({ form, filed, accepted, items, url }) => ({ form, filed, accepted, items, url })) };
  },
};

export default secured(async (_req, context) => {
  const part = context.params.part ?? "";
  if (!Object.hasOwn(PARTS, part)) throw new ApiError(404, "UNKNOWN", "Dit onderdeel bestaat niet.");
  return json(await PARTS[part]!(symbolFrom(context.params.symbol)));
});

export const config: Config = { path: "/api/ownership/:symbol/:part", method: "GET" };
