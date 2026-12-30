import type { Config } from "@netlify/functions";
import { json, secured, sessionExpiry } from "../../server/http.ts";

export default secured(async (req) => json({ expiresAt: sessionExpiry(req) }));

export const config: Config = { path: "/api/session", method: "GET" };
