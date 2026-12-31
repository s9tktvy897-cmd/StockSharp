import type { Route } from "../router.ts";
import { json, secured } from "../http.ts";
import { deals } from "../sources/deals.ts";

export default secured(async () => json(await deals()));

export const config: Route = { path: "/api/deals", method: "GET" };
