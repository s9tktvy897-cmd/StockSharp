/** Signs of the real economy: heat seen by satellites, electricity and air passengers. */
export type HeatRegion = { id: string; name: string; note: string; box: [west: number, south: number, east: number, north: number]; symbols: string[] };
/** Areas where fire or flaring says something about a market. `symbols`: shares and funds that have to do with it. */
export const HEAT_REGIONS: readonly HeatRegion[] = [
  { id: "golf", name: "Perzische Golf", note: "Olie en gas in de Golf", box: [48, 23.5, 56.5, 30.5], symbols: ["BNO", "XLE"] },
  { id: "irak", name: "Irak", note: "Olievelden", box: [42, 29.8, 48, 37], symbols: ["BNO"] },
  { id: "permian", name: "Permian", note: "Schalieolie in Texas", box: [-104.6, 30.5, -100.8, 33.6], symbols: ["FANG", "OXY", "PR"] },
  { id: "bakken", name: "Bakken", note: "Schalieolie in North Dakota", box: [-104.8, 46.8, -101.5, 49], symbols: ["CHRD"] },
  { id: "alberta", name: "Oliezanden Alberta", note: "Zware olie uit Canada", box: [-113, 55.3, -110, 58.5], symbols: ["SU", "CNQ", "IMO"] },
  { id: "venezuela", name: "Venezuela", note: "Olie en branden", box: [-73, 6, -60, 12.5], symbols: ["CVX"] },
  { id: "vaca", name: "Vaca Muerta", note: "Olie en gas, Argentinië", box: [-70.5, -39.5, -67.5, -36.5], symbols: ["YPF", "VIST"] },
  { id: "libie", name: "Libië", note: "Olievelden", box: [10, 25, 25, 33], symbols: ["BNO"] },
  { id: "niger", name: "Nigerdelta", note: "Affakkelen in Nigeria", box: [4, 3.8, 9, 6.8], symbols: ["SHEL"] },
  { id: "siberie", name: "West-Siberië", note: "Russische olie en gas", box: [65, 58, 82, 70], symbols: [] },
  { id: "rusland", name: "Europees Rusland", note: "Raffinaderijen", box: [40.2, 47, 60, 62], symbols: ["BNO"] },
  { id: "oekraine", name: "Oekraïne", note: "Oorlogsschade en graanvelden", box: [22, 44.5, 40.2, 52.4], symbols: ["WEAT", "CORN"] },
  { id: "cacao", name: "Ivoorkust en Ghana", note: "De meeste cacao", box: [-8.6, 4.3, 1.2, 8.5], symbols: ["HSY", "MDLZ"] },
  { id: "amazone", name: "Amazone", note: "Ontbossing, soja en vee", box: [-74, -16, -46, 2], symbols: ["SOYB"] },
  { id: "indonesie", name: "Indonesië, Maleisië", note: "Land voor palmolie", box: [95, -9, 120, 7], symbols: [] },
  { id: "australie", name: "Australië", note: "Bosbranden", box: [112, -44, 154, -10], symbols: [] },
  { id: "californie", name: "Californië", note: "Natuurbranden", box: [-124.5, 32.7, -114.1, 42], symbols: ["EIX", "PCG"] },
];
export type Hot = [lat: number, lon: number, power: number];
export type HeatCount = {
  id: string; count: number; power: number; top: Hot[];
  /** What was normal on the earlier days that ORBIT wrote down, and how many days those are. */
  normal: number | null; days: number;
};
export type Heat = { regions: HeatCount[]; total: number; points: Hot[]; until: number; satellites: string[]; problems: string[]; fetchedAt: number };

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
export const PASSENGERS: SeriesInfo = { id: "TSA", name: "Vliegpassagiers", symbols: ["DAL", "UAL", "AAL", "LUV"] };
/** One value per day from `start` on. Electricity in megawatt hours, passengers in people. */
export type Energy = { start: string; series: { id: string; values: (number | null)[] }[]; problems: string[]; fetchedAt: number };
export type Hours = { id: string; hours: { time: number; value: number }[]; fetchedAt: number };
