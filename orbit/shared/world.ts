/** Dollars for one euro, as published by the ECB on `date`. */
export type Rate = { date: string; usdPerEur: number };
/** What a report is mostly about; each has its own colour on the globe. */
export type NewsKind = "conflict" | "handel" | "energie" | "rente" | "beurs";
export type WorldStory = {
  kind: NewsKind;
  id: string; title: string; url: string; source: string; time: number;
  place: string; lat: number; lon: number;
  /** False when the report names only a country or state; the dot is then in the middle of it. */
  exact: boolean;
};
export type WorldNews = { stories: WorldStory[]; fetchedAt: number };
