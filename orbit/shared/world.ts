/** Dollars for one euro, as published by the ECB on `date`. */
export type Rate = { date: string; usdPerEur: number };
export type WorldStory = {
  id: string; title: string; url: string; source: string; time: number;
  place: string; lat: number; lon: number;
  /** False when the report names only a country or state; the dot is then in the middle of it. */
  exact: boolean;
};
export type WorldNews = { stories: WorldStory[]; fetchedAt: number };
