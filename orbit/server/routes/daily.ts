import type { Route } from "../router.ts";
import { json, secured } from "../http.ts";
import { symbolsFrom } from "../params.ts";
import { daily } from "../sources/alpaca.ts";

export default secured(async (req) => json({ series: await daily(symbolsFrom(req, 60)), source: "Alpaca", fetchedAt: Date.now() }));

export const config: Route = { path: "/api/daily", method: "GET" };
