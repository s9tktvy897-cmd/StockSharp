import type { Config } from "@netlify/functions";
import { json, secured } from "../../server/http.ts";
import { earningsCalendar } from "../../server/sources/company.ts";

export default secured(async () => json(await earningsCalendar()));

export const config: Config = { path: "/api/earnings", method: "GET" };
