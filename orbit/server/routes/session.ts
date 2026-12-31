import type { Route } from "../router.ts";
import { json, secured, sessionExpiry } from "../http.ts";

export default secured(async (req) => json({ expiresAt: sessionExpiry(req) }));

export const config: Route = { path: "/api/session", method: "GET" };
