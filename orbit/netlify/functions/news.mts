import type { Config } from "@netlify/functions";
import { json, secured } from "../../server/http.ts";
import { symbolFrom } from "../../server/params.ts";
import { companyNews, generalNews } from "../../server/sources/news.ts";

export default secured(async (_req, context) =>
  json(await (context.params.symbol ? companyNews(symbolFrom(context.params.symbol)) : generalNews())));

export const config: Config = { path: ["/api/news", "/api/news/:symbol"], method: "GET" };
