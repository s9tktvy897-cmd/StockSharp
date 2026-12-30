import type { Route } from "../router.ts";
import { sessionCookie } from "../auth.ts";
import { json, secured } from "../http.ts";

export default secured(async () => json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) }));

export const config: Route = { path: "/api/logout", method: "POST" };
