import type { Deal } from "../../shared/markets";

/** Room between the offer and the price. Not for an offer with shares, because their value moves. */
export const room = (d: Pick<Deal, "cash" | "extra">, last: number | undefined): number | null => (d.cash !== null && d.extra !== "aandelen" && last ? (d.cash / last - 1) * 100 : null);
