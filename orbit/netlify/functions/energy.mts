import type { Config } from "@netlify/functions";
import { json, secured } from "../../server/http.ts";
import { energy, hours } from "../../server/sources/energy.ts";

export default secured(async (_req, context) => json(await (context.params.grid ? hours(context.params.grid) : energy())));

export const config: Config = { path: ["/api/energy", "/api/energy/:grid"], method: "GET" };
