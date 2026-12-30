import type { Route } from "../router.ts";
import { json, secured } from "../http.ts";
import { heat } from "../sources/heat.ts";

export default secured(async () => json(await heat()));

export const config: Route = { path: "/api/heat", method: "GET" };
