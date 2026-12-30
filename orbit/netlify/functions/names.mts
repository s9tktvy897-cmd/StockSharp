import type { Config } from "@netlify/functions";
import { json, secured } from "../../server/http.ts";
import { symbolsFrom } from "../../server/params.ts";
import { directory } from "../../server/sources/directory.ts";

/** GET /api/names?symbols=NVDA,SPY gives { names: { NVDA: "Nvidia Corp" } }. */
export default secured(async (req) => {
  const wanted = new Set(symbolsFrom(req, 200));
  const names = Object.fromEntries((await directory()).filter(([s]) => wanted.has(s)).map(([s, name]) => [s, name]));
  return json({ names });
});

export const config: Config = { path: "/api/names", method: "GET" };
