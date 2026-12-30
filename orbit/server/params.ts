import { FETCH_PLANS, type PlanKey, SYMBOL } from "../shared/market.ts";
import { ApiError } from "./http.ts";

export function symbolsFrom(req: Request, max: number): string[] {
  const list = (new URL(req.url).searchParams.get("symbols") ?? "").split(",").filter(Boolean);
  if (list.length === 0 || list.length > max || !list.every((s) => SYMBOL.test(s)))
    throw new ApiError(400, "BAD_SYMBOL", "Dit is geen geldige lijst met Amerikaanse symbolen.");
  return [...new Set(list)];
}
export const symbolFrom = (value: string | undefined): string => {
  if (!value || !SYMBOL.test(value)) throw new ApiError(400, "BAD_SYMBOL", "Dit is geen geldig Amerikaans symbool.");
  return value;
};
/** A moment in ms, or null when it is not asked for. */
export const momentFrom = (value: string | null): number | null => {
  if (value === null) return null;
  const at = Number(value);
  if (!/^\d{12,13}$/.test(value) || at > Date.now()) throw new ApiError(400, "BAD_MOMENT", "Dit tijdstip klopt niet.");
  return at;
};
export const planFrom = (value: string | null): PlanKey => {
  if (!value || !Object.hasOwn(FETCH_PLANS, value)) throw new ApiError(400, "BAD_TIMEFRAME", "Dit tijdvak bestaat niet.");
  return value as PlanKey;
};
