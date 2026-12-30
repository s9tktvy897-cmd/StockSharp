import type { Config } from "@netlify/functions";
import { json, secured } from "../../server/http.ts";
import { macro } from "../../server/sources/macro.ts";

export default secured(async () => json(await macro()));

export const config: Config = { path: "/api/macro", method: "GET" };
