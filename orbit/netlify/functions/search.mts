import type { Config } from "@netlify/functions";
import { json, secured } from "../../server/http.ts";
import { directory, searchListings } from "../../server/sources/directory.ts";

export default secured(async (req) => {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 40);
  return json({ hits: q === "" ? [] : searchListings(await directory(), q) });
});

export const config: Config = { path: "/api/search", method: "GET" };
