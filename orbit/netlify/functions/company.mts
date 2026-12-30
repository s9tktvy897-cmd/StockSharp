import type { Config } from "@netlify/functions";
import { ApiError, json, secured } from "../../server/http.ts";
import { symbolFrom } from "../../server/params.ts";
import { analysts, company, nextEarnings, peers } from "../../server/sources/company.ts";
import { credit } from "../../server/sources/credit.ts";
import { options } from "../../server/sources/options.ts";
import { report } from "../../server/sources/report.ts";
import { revisions } from "../../server/sources/revisions.ts";
import { statements } from "../../server/sources/sec.ts";
import { attention } from "../../server/sources/wikipedia.ts";

const PARTS: Record<string, (symbol: string) => Promise<unknown>> = {
  profile: company, analysts, statements, attention, options, report, credit, revisions,
  next: async (symbol) => ({ next: await nextEarnings(symbol) }),
  peers: async (symbol) => ({ peers: await peers(symbol) }),
};

export default secured(async (_req, context) => {
  const part = context.params.part ?? "";
  if (!Object.hasOwn(PARTS, part)) throw new ApiError(404, "UNKNOWN", "Dit onderdeel bestaat niet.");
  return json(await PARTS[part]!(symbolFrom(context.params.symbol)));
});

export const config: Config = { path: "/api/company/:symbol/:part", method: "GET" };
