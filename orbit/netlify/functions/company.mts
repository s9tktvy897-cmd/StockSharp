import type { Config } from "@netlify/functions";
import { ApiError, json, secured } from "../../server/http.ts";
import { symbolFrom } from "../../server/params.ts";
import { analysts, company, peers } from "../../server/sources/company.ts";
import { statements } from "../../server/sources/sec.ts";
import { attention } from "../../server/sources/wikipedia.ts";

const PARTS: Record<string, (symbol: string) => Promise<unknown>> = {
  profile: company, analysts, statements, attention,
  peers: async (symbol) => ({ peers: await peers(symbol) }),
};

export default secured(async (_req, context) => {
  const part = context.params.part ?? "";
  if (!Object.hasOwn(PARTS, part)) throw new ApiError(404, "UNKNOWN", "Dit onderdeel bestaat niet.");
  return json(await PARTS[part]!(symbolFrom(context.params.symbol)));
});

export const config: Config = { path: "/api/company/:symbol/:part", method: "GET" };
