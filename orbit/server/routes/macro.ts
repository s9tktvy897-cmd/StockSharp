import type { Route } from "../router.ts";
import { json, secured } from "../http.ts";
import { macro } from "../sources/macro.ts";

export default secured(async () => json(await macro()));

export const config: Route = { path: "/api/macro", method: "GET" };
