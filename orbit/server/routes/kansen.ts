import type { Route } from "../router.ts";
import { json, secured } from "../http.ts";
import { movers } from "../sources/movers.ts";
import { record } from "../sources/moversLog.ts";

export default secured(async () => {
  const [list, results] = await Promise.all([movers(), record().catch(() => [])]);
  return json({ ...list, results });
});

export const config: Route = { path: "/api/kansen", method: "GET" };
