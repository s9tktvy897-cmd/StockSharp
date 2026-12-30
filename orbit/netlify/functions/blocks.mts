import type { Config } from "@netlify/functions";
import { json, secured } from "../../server/http.ts";
import { symbolFrom } from "../../server/params.ts";
import { blocks } from "../../server/sources/blocks.ts";

export default secured(async (_req, context) => json(await blocks(symbolFrom(context.params.symbol))));

export const config: Config = { path: "/api/blocks/:symbol", method: "GET" };
