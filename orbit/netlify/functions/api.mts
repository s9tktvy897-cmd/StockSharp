import type { Config } from "@netlify/functions";
import { secured } from "../../server/http.ts";
import { MODULES } from "../../server/routes/index.ts";
import { route } from "../../server/router.ts";

/**
 * The whole server in one function, except for logging in. Netlify starts every function separately, and a start takes
 * most of a second. With one function almost every question finds one that is already running.
 */
export default secured(route(MODULES));

export const config: Config = { path: "/api/*", excludedPath: "/api/login" };
