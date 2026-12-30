/** Dollars for one euro, as published by the ECB on `date`. */
export type Rate = { date: string; usdPerEur: number };
/** What a report is mostly about; each has its own colour on the globe. */
export type NewsKind = "conflict" | "handel" | "energie" | "rente" | "beurs" | "economie" | "bedrijven";
export const PARTS = ["Amerika", "Europa", "Midden-Oosten", "Afrika", "Azië", "Oceanië"] as const;
export type Part = (typeof PARTS)[number];
export type WorldStory = {
  kind: NewsKind;
  id: string; title: string; url: string; source: string; time: number;
  /** Null when the report names no place: it is in the list, but not on the globe. */
  place: string | null; lat: number; lon: number; country: string | null; part: Part | null;
  /** How many sites brought it. */
  sites: number;
  /** False when the report names only a country or state; the dot is then in the middle of it. */
  exact: boolean;
};
export type WorldNews = { stories: WorldStory[]; fetchedAt: number };
