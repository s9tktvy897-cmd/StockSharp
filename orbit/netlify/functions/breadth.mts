import type { Config } from "@netlify/functions";
import { json, secured } from "../../server/http.ts";
import { breadth } from "../../server/sources/alpaca.ts";

export default secured(async () => json(await breadth()));

export const config: Config = { path: "/api/breadth", method: "GET" };
