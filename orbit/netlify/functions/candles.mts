import type { Config } from "@netlify/functions";
import { json, secured } from "../../server/http.ts";
import { planFrom, symbolFrom } from "../../server/params.ts";
import { candles } from "../../server/sources/alpaca.ts";

export default secured(async (req, context) =>
  json(await candles(symbolFrom(context.params.symbol), planFrom(new URL(req.url).searchParams.get("tf")))),
);

export const config: Config = { path: "/api/candles/:symbol", method: "GET" };
