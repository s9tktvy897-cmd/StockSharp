import type { Config } from "@netlify/functions";
import { ApiError, json, secured } from "../../server/http.ts";
import { rate } from "../../server/sources/ecb.ts";

export default secured(async (request) => {
  const day = new URL(request.url).searchParams.get("date");
  if (day !== null && !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new ApiError(400, "BAD_DATE", "Deze datum klopt niet.");
  return json(await rate(day ?? undefined));
});

export const config: Config = { path: "/api/rate", method: "GET" };
