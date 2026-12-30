import type { Config } from "@netlify/functions";
import { json, secured } from "../../server/http.ts";
import { finnhubKey } from "../../server/sources/finnhub.ts";

/**
 * Gives the browser the key for the live feed. The websocket accepts it only in its address, so the browser
 * must know it. It is kept in memory there and never stored. See the README for this trade-off.
 */
export default secured(async () => json({ token: finnhubKey() }));

export const config: Config = { path: "/api/feed", method: "GET" };
