import type { Config } from "@netlify/functions";
import { json, secured } from "../../server/http.ts";
import { symbolsFrom } from "../../server/params.ts";
import { daily } from "../../server/sources/alpaca.ts";

export default secured(async (req) => json({ series: await daily(symbolsFrom(req, 60)), source: "Alpaca", fetchedAt: Date.now() }));

export const config: Config = { path: "/api/daily", method: "GET" };
