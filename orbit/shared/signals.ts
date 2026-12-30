/** A sign of the real economy: electricity. */
export type SeriesInfo = { id: string; name: string; symbols: string[] };
/** The networks of the lower 48 states that report to the energy department. */
export const GRIDS: readonly SeriesInfo[] = [
  { id: "US48", name: "Heel de VS", symbols: ["XLU"] },
  { id: "PJM", name: "Oosten (PJM)", symbols: ["CEG", "VST", "TLN"] },
  { id: "ERCO", name: "Texas (ERCOT)", symbols: ["VST", "NRG"] },
  { id: "MISO", name: "Middenwesten (MISO)", symbols: ["ETR", "AEE"] },
  { id: "CISO", name: "Californië", symbols: ["EIX", "PCG"] },
  { id: "SWPP", name: "Grote Vlakten (SPP)", symbols: ["OGE", "EVRG"] },
  { id: "NYIS", name: "New York", symbols: ["ED"] },
  { id: "ISNE", name: "New England", symbols: ["ES"] },
  { id: "SOCO", name: "Zuiden (Southern)", symbols: ["SO"] },
  { id: "TVA", name: "Tennessee Valley", symbols: [] },
];
/** One value per day from `start` on. In megawatt hours. */
export type Energy = { start: string; series: { id: string; values: (number | null)[] }[]; problems: string[]; fetchedAt: number };
export type Hours = { id: string; hours: { time: number; value: number }[]; fetchedAt: number };
