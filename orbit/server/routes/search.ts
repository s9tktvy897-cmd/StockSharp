import type { Route } from "../router.ts";
import { json, secured } from "../http.ts";
import { directory, searchListings } from "../sources/directory.ts";

export default secured(async (req) => {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 40);
  return json({ hits: q === "" ? [] : searchListings(await directory(), q) });
});

export const config: Route = { path: "/api/search", method: "GET" };
