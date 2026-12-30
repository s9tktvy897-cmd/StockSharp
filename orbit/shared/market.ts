/** Types used by both the server and the browser. No source-specific names in here. */
export type QuoteDto = {
  symbol: string;
  last: number;
  time: number;
  previousClose: number | null;
  high: number | null;
  low: number | null;
  open: number | null;
  source: string;
};
export type SearchHit = { symbol: string; name: string; type: string };

/** `time` is the start of the candle, in ms UTC. */
export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };

export type CandleSet = {
  symbol: string;
  candles: Candle[];
  source: string;
  /** From this moment on the candles come from one exchange (IEX) only, so their volume is too low. */
  iexFrom: number | null;
  fetchedAt: number;
};

/** One more piece of the past. The next question goes on before `start`; `done` when the source has nothing older. */
export type OlderCandles = { candles: Candle[]; start: number; done: boolean };

/** What the server fetches for each time frame. Hours are built in the browser from half hours, starting at 9:30. */
export const FETCH_PLANS = {
  "1m": { bar: "1Min", days: 5 },
  "5m": { bar: "5Min", days: 21 },
  "15m": { bar: "15Min", days: 60 },
  "30m": { bar: "30Min", days: 120 },
  "1u": { bar: "30Min", days: 180 },
  "4u": { bar: "30Min", days: 365 },
  "1D": { bar: "1Day", days: 365 * 6 },
  "1W": { bar: "1Week", days: 365 * 11 },
  "1M": { bar: "1Month", days: 365 * 11 },
} as const;
export type PlanKey = keyof typeof FETCH_PLANS;
export const isIntraday = (key: PlanKey): boolean => key !== "1D" && key !== "1W" && key !== "1M";

export const SYMBOL = /^[A-Z]{1,5}(\.[A-Z]{1,2})?$/;
