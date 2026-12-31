import type { Route } from "../router.ts";
import { json, secured } from "../http.ts";
import { economy } from "../sources/economy.ts";

export default secured(async () => json(await economy()));

export const config: Route = { path: "/api/economy", method: "GET" };
