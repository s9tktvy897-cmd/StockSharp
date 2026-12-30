import type { Route } from "../router.ts";
import { ApiError, json, secured } from "../http.ts";
import { symbolsFrom } from "../params.ts";
import { quote } from "../sources/finnhub.ts";

/** GET /api/quotes?symbols=NVDA,AAPL. Unknown symbols come back in `unknown`. */
export default secured(async (req) => {
  const symbols = symbolsFrom(req, 10);
  const results = await Promise.allSettled(symbols.map(quote));
  const quotes = results.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value] : []));
  const failure = results.find((r) => r.status === "rejected");
  if (quotes.length === 0 && failure) throw failure.reason instanceof ApiError ? failure.reason : new Error("quote failed");
  return json({ quotes, unknown: symbols.filter((_, i) => results[i]!.status === "fulfilled" && (results[i] as PromiseFulfilledResult<unknown>).value === null) });
});

export const config: Route = { path: "/api/quotes", method: "GET" };
