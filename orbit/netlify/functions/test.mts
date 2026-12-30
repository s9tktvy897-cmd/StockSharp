import type { Config } from "@netlify/functions";
import { ApiError, json, secured } from "../../server/http.ts";
import { candles } from "../../server/sources/alpaca.ts";
import { finnhub } from "../../server/sources/finnhub.ts";

/** One small, uncached request per source, for the button on the settings screen. */
const TESTS: Record<string, () => Promise<unknown>> = {
  finnhub: () => finnhub("/stock/market-status", { exchange: "US" }),
  alpaca: () => candles("SPY", "1D"),
};

export default secured(async (_req, context) => {
  const name = context.params.source ?? "";
  if (!Object.hasOwn(TESTS, name)) throw new ApiError(404, "UNKNOWN", "Deze bron bestaat niet.");
  await TESTS[name]!();
  return json({ ok: true });
});

export const config: Config = { path: "/api/test/:source", method: "GET" };
