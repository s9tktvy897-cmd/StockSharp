import type { Route } from "../router.ts";
import { LOGOS_AT_ONCE } from "../../shared/logos.ts";
import { json, secured } from "../http.ts";
import { symbolsFrom } from "../params.ts";
import { logos } from "../sources/logos.ts";

export default secured(async (req) => json(await logos(symbolsFrom(req, LOGOS_AT_ONCE))));

export const config: Route = { path: "/api/logos", method: "GET" };
