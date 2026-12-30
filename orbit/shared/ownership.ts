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
