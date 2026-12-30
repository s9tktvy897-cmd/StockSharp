import type { Config } from "@netlify/functions";
import { ApiError, json, secured } from "../../server/http.ts";
import { fund, searchFunds } from "../../server/sources/funds.ts";

/** `/api/funds?q=` finds a fund by name, `/api/funds?cik=` gives what it holds. */
export default secured(async (req) => {
  const { searchParams } = new URL(req.url);
  const [question, cik] = [searchParams.get("q"), searchParams.get("cik")];
  if (question !== null) return json({ funds: await searchFunds(question.slice(0, 60)) });
  if (!cik || !/^\d{1,10}$/.test(cik)) throw new ApiError(400, "BAD_FUND", "Dit is geen geldig fondsnummer.");
  return json(await fund(Number(cik)));
});

export const config: Config = { path: "/api/funds", method: "GET" };
