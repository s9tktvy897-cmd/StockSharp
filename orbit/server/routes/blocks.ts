import type { Route } from "../router.ts";
import { json, secured } from "../http.ts";
import { symbolFrom } from "../params.ts";
import { blocks } from "../sources/blocks.ts";

export default secured(async (_req, context) => json(await blocks(symbolFrom(context.params.symbol))));

export const config: Route = { path: "/api/blocks/:symbol", method: "GET" };
