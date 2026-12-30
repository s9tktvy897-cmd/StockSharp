import type { Config } from "@netlify/functions";
import { json, secured } from "../../server/http.ts";
import { deals } from "../../server/sources/deals.ts";

export default secured(async () => json(await deals()));

export const config: Config = { path: "/api/deals", method: "GET" };
