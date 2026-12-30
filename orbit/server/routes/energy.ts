import type { Route } from "../router.ts";
import { json, secured } from "../http.ts";
import { energy, hours } from "../sources/energy.ts";

export default secured(async (_req, context) => json(await (context.params.grid ? hours(context.params.grid) : energy())));

export const config: Route = { path: ["/api/energy", "/api/energy/:grid"], method: "GET" };
