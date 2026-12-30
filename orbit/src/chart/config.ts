import { FETCH_PLANS, type PlanKey, isIntraday } from "../../shared/market";
import type { VwapPeriod } from "../lib/vwap";

export type ChartStyle = "candles" | "lijn" | "vlak";
export type ChartConfig = {
  tf: PlanKey;
  style: ChartStyle;
  ema: boolean;
  rsi: boolean;
  macd: boolean;
  volume: boolean;
  profile: boolean;
  vwap: VwapPeriod | "uit";
  /** Shows trading before the opening and after the close. */
  extended: boolean;
  /** Bollinger bands. */
  bands: boolean;
  /** The area in which the price usually stayed over the next 30 candles. */
  cone: boolean;
  /** Equal percentages get equal height. */
  log: boolean;
};
export const DEFAULT_CHART: ChartConfig = {
  tf: "1D", style: "candles", ema: true, rsi: false, macd: false, volume: true, profile: false, vwap: "uit", extended: false, bands: false, cone: false, log: false,
};

export type ChartCell = { symbol: string | null; config: ChartConfig };
export type ChartGrid = { count: 1 | 2 | 4; mode: "live" | "pro"; cells: ChartCell[] };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const flag = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);

/** Saved choices come from the server or a backup file, so every field is checked. */
export function readConfig(value: unknown): ChartConfig {
  const v = isObject(value) ? value : {};
  const d = DEFAULT_CHART;
  return {
    tf: typeof v.tf === "string" && Object.hasOwn(FETCH_PLANS, v.tf) ? (v.tf as PlanKey) : d.tf,
    style: v.style === "lijn" || v.style === "vlak" ? v.style : d.style,
    vwap: v.vwap === "day" || v.vwap === "week" || v.vwap === "month" ? v.vwap : d.vwap,
    ema: flag(v.ema, d.ema),
    rsi: flag(v.rsi, d.rsi),
    macd: flag(v.macd, d.macd),
    volume: flag(v.volume, d.volume),
    profile: flag(v.profile, d.profile),
    extended: flag(v.extended, d.extended),
    bands: flag(v.bands, d.bands),
    cone: flag(v.cone, d.cone),
    log: flag(v.log, d.log),
  };
}

export function readGrid(value: unknown): ChartGrid {
  const v = isObject(value) ? value : {};
  const cells = Array.isArray(v.cells) ? v.cells : [];
  return {
    count: v.count === 2 || v.count === 4 ? v.count : 1,
    mode: v.mode === "pro" ? "pro" : "live",
    cells: Array.from({ length: 4 }, (_, i) => {
      const cell = isObject(cells[i]) ? cells[i] : {};
      return { symbol: typeof cell.symbol === "string" ? cell.symbol : null, config: readConfig(cell.config) };
    }),
  };
}

/** Switching the VWAP on also picks a time frame in which it can be calculated. */
export const withVwap = (config: ChartConfig, vwap: ChartConfig["vwap"]): Partial<ChartConfig> => ({
  vwap,
  ...(vwap === "uit" || isIntraday(config.tf) ? {} : { tf: vwap === "day" ? "5m" : vwap === "week" ? "15m" : "30m" }),
});
