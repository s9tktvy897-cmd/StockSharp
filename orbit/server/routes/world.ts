import type { Route } from "../router.ts";
import { json, secured } from "../http.ts";
import { worldNews } from "../sources/gdelt.ts";

export default secured(async () => json(await worldNews()));

export const config: Route = { path: "/api/world", method: "GET" };
