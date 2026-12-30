import { SYMBOL } from "../../shared/market.ts";
import type { Route } from "../router.ts";
import { json, secured } from "../http.ts";
import { live } from "../sources/news.ts";

/** GET /api/live?symbols=NVDA,APLD&tag=… gives the news of the last hours, or nothing when `tag` is still right. */
export default secured(async (req) => {
  const { searchParams } = new URL(req.url);
  const symbols = (searchParams.get("symbols") ?? "").split(",").filter((s) => SYMBOL.test(s)).slice(0, 80);
  return json(await live(symbols, (searchParams.get("tag") ?? "").slice(0, 40)));
});

export const config: Route = { path: "/api/live", method: "GET" };
