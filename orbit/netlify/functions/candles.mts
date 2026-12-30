import type { Config } from "@netlify/functions";
import { json, secured } from "../../server/http.ts";
import { momentFrom, planFrom, symbolFrom } from "../../server/params.ts";
import { candles, olderCandles } from "../../server/sources/alpaca.ts";

/** `before` asks for the piece of history that ends at that moment. */
export default secured(async (req, context) => {
  const { searchParams } = new URL(req.url);
  const [symbol, plan, before] = [symbolFrom(context.params.symbol), planFrom(searchParams.get("tf")), momentFrom(searchParams.get("before"))];
  return json(before === null ? await candles(symbol, plan) : await olderCandles(symbol, plan, before));
});

export const config: Config = { path: "/api/candles/:symbol", method: "GET" };
