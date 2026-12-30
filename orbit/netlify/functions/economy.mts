import type { Config } from "@netlify/functions";
import { json, secured } from "../../server/http.ts";
import { economy } from "../../server/sources/economy.ts";

export default secured(async () => json(await economy()));

export const config: Config = { path: "/api/economy", method: "GET" };
