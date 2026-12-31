import type { Route } from "../router.ts";
import { json, secured } from "../http.ts";
import { earningsCalendar } from "../sources/company.ts";

export default secured(async () => json(await earningsCalendar()));

export const config: Route = { path: "/api/earnings", method: "GET" };
