import type { InsiderTrade } from "../src/lib/insiders.ts";

export type Holder = { name: string; shares: number; /** One quarter earlier; null when a stock split makes that useless. */ before: number | null };
export type Holders = { period: string; before: string; funds: number; shares: number; comparable: boolean; top: Holder[] };
/** A report of an owner of more than five percent (Schedule 13D or 13G). */
export type Stake = { name: string; percent: number | null; shares: number | null; form: "13D" | "13G"; amended: boolean; filed: string; url: string };
export type PoliticianTrade = {
  name: string; state: string; symbol: string; kind: "aankoop" | "verkoop" | "ruil"; date: string; filed: string; amount: string; url: string;
};
export type Politicians = { trades: PoliticianTrade[]; /** Reports on paper that a program cannot read. */ unreadable: number; pending: number; until: string };
export type Ownership = { trades: InsiderTrade[]; stakes: Stake[]; /** Reports not read yet, because there were too many at once. */ pending: number; since: string; fetchedAt: number };

export type ShortInterest = { date: string; shares: number; averageVolume: number; days: number };
export type ShortVolume = { date: string; short: number; total: number };
export type ShortData = { interest: ShortInterest[]; volume: ShortVolume[]; /** Reason why one of the two is missing. */ problems: string[]; fetchedAt: number };
export type Filing = { form: string; filed: string; accepted: number; items: string[]; url: string };

/** Items of an 8-K that a reader can use; the numbers are those of the SEC. */
export const ITEMS: Record<string, string> = {
  "1.01": "belangrijk contract", "1.02": "contract beëindigd", "1.03": "faillissement", "1.05": "cyberincident", "2.01": "overname of verkoop afgerond", "2.02": "resultaten", "2.03": "nieuwe schuld",
  "2.05": "kosten van een herstructurering", "2.06": "afwaardering", "3.01": "waarschuwing over de notering", "3.02": "verkoop van aandelen", "4.02": "eerdere cijfers onbetrouwbaar",
  "5.01": "andere eigenaar", "5.02": "wijziging in de leiding", "5.03": "wijziging van de statuten", "5.07": "uitslag aandeelhoudersvergadering", "7.01": "toelichting voor beleggers", "8.01": "overig nieuws",
};
export const describe8K = (f: Pick<Filing, "items">): string => f.items.flatMap((i) => ITEMS[i] ?? []).join(", ") || "melding";
