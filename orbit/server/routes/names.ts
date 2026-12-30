import type { Route } from "../router.ts";
import { json, secured } from "../http.ts";
import { symbolsFrom } from "../params.ts";
import { directory } from "../sources/directory.ts";

/** GET /api/names?symbols=NVDA,SPY gives { names: { NVDA: "Nvidia Corp" } }. */
export default secured(async (req) => {
  const wanted = new Set(symbolsFrom(req, 200));
  const names = Object.fromEntries((await directory()).filter(([s]) => wanted.has(s)).map(([s, name]) => [s, name]));
  return json({ names });
});

export const config: Route = { path: "/api/names", method: "GET" };
