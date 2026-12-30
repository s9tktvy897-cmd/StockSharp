import type { Route } from "../router.ts";
import { json, secured } from "../http.ts";
import { breadth } from "../sources/alpaca.ts";

export default secured(async () => json(await breadth()));

export const config: Route = { path: "/api/breadth", method: "GET" };
