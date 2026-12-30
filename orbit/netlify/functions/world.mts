import type { Config } from "@netlify/functions";
import { json, secured } from "../../server/http.ts";
import { worldNews } from "../../server/sources/gdelt.ts";

export default secured(async () => json(await worldNews()));

export const config: Config = { path: "/api/world", method: "GET" };
