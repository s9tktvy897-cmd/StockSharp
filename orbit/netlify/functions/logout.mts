import type { Config } from "@netlify/functions";
import { sessionCookie } from "../../server/auth.ts";
import { json, secured } from "../../server/http.ts";

export default secured(async () => json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) }));

export const config: Config = { path: "/api/logout", method: "POST" };
