import type { Config } from "@netlify/functions";
import { json, secured } from "../../server/http.ts";
import { heat } from "../../server/sources/heat.ts";

export default secured(async () => json(await heat()));

export const config: Config = { path: "/api/heat", method: "GET" };
