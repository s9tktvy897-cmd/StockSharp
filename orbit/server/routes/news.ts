import type { Route } from "../router.ts";
import { json, secured } from "../http.ts";
import { symbolFrom } from "../params.ts";
import { companyNews, generalNews } from "../sources/news.ts";

export default secured(async (_req, context) =>
  json(await (context.params.symbol ? companyNews(symbolFrom(context.params.symbol)) : generalNews())));

export const config: Route = { path: ["/api/news", "/api/news/:symbol"], method: "GET" };
