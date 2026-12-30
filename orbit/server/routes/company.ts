import type { Route } from "../router.ts";
import { ApiError, json, secured } from "../http.ts";
import { symbolFrom } from "../params.ts";
import { analysts, company, nextEarnings, peers } from "../sources/company.ts";
import { credit } from "../sources/credit.ts";
import { options } from "../sources/options.ts";
import { report } from "../sources/report.ts";
import { revisions } from "../sources/revisions.ts";
import { statements } from "../sources/sec.ts";
import { attention } from "../sources/wikipedia.ts";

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

export const config: Route = { path: "/api/company/:symbol/:part", method: "GET" };
