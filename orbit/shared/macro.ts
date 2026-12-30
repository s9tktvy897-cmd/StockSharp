export type CurvePoint = { label: string; years: number; value: number };
export type Macro = {
  curve: { date: string; points: CurvePoint[]; monthAgo: CurvePoint[] | null } | null;
  series: { id: string; label: string; value: number; before: number | null; date: string; unit: "%" | "punten"; source: string }[];
  futures: { date: string; groups: { name: string; net: number; before: number | null }[] } | null;
  /** Balance sheet of the central bank, minus the cash of the government and what is parked overnight. In billions of dollars. */
  liquidity: { date: string; net: number; balance: number; treasury: number; repo: number }[];
  problems: string[];
  fetchedAt: number;
};
export type Attention = {
  /** News reports per week, oldest first. The source stops at about 250 per question. */
  news: { until: string; count: number; capped: boolean }[] | null;
  /** Page views per day of the English Wikipedia, or the reason why they are missing. */
  views: { title: string; days: { date: string; views: number }[] } | null;
  problem: string | null;
};

export type DailyRow = [day: string, open: number, high: number, low: number, close: number, volume: number, vwap: number | null];
export type Breadth = { up: number; down: number; flat: number; day: string; upVolume: number; downVolume: number; fetchedAt: number };
