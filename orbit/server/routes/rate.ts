import type { Route } from "../router.ts";
import { ApiError, json, secured } from "../http.ts";
import { rate } from "../sources/ecb.ts";

export default secured(async (request) => {
  const day = new URL(request.url).searchParams.get("date");
  if (day !== null && !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new ApiError(400, "BAD_DATE", "Deze datum klopt niet.");
  return json(await rate(day ?? undefined));
});

export const config: Route = { path: "/api/rate", method: "GET" };
