import { useMemo } from "react";
import { create } from "zustand";
import { type ChartCell, type ChartConfig, type ChartGrid, readConfig, readGrid, withVwap } from "../chart/config";
import { useUser } from "./user";
import { useView } from "./view";

/** Saved under `layout`: `grafiek` for the terminal, `grafieken` for the screen with several charts. */
export function useTerminalChart(): ChartConfig {
  const saved = useUser((s) => s.data.layout.grafiek);
  return useMemo(() => readConfig(saved), [saved]);
}
export function useChartGrid(): ChartGrid {
  const saved = useUser((s) => s.data.layout.grafieken);
  return useMemo(() => readGrid(saved), [saved]);
}
export function patchGrid(change: (grid: ChartGrid) => Partial<ChartGrid>): void {
  useUser.getState().update("layout", (all) => {
    const grid = readGrid(all.grafieken);
    return { ...all, grafieken: { ...grid, ...change(grid) } };
  });
}
export const patchCell = (index: number, change: (cell: ChartCell) => Partial<ChartCell>): void =>
  patchGrid((grid) => ({ cells: grid.cells.map((cell, i) => (i === index ? { ...cell, ...change(cell) } : cell)) }));
export function patchTerminalChart(change: (config: ChartConfig) => Partial<ChartConfig>): void {
  useUser.getState().update("layout", (all) => {
    const config = readConfig(all.grafiek);
    return { ...all, grafiek: { ...config, ...change(config) } };
  });
}

type Lines = Pick<ChartConfig, "ema" | "rsi" | "macd" | "profile" | "bands" | "cone" | "vwap">;
const BARE: Lines = { ema: false, rsi: false, macd: false, profile: false, bands: false, cone: false, vwap: "uit" };
const LINES_KEY = "orbit-phone-lines";
const small = () => matchMedia("(max-width: 760px)").matches;
function savedLines(): Lines {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(LINES_KEY) ?? "null");
    const all = readConfig({ ...BARE, ...(typeof saved === "object" ? saved : {}) });
    return Object.fromEntries(Object.keys(BARE).map((k) => [k, all[k as keyof Lines]])) as Lines;
  } catch {
    return BARE;
  }
}
/** A phone is too small for the lines of a large screen, so it starts with the bare price and keeps its own choice. */
const usePhoneLines = create(savedLines);
export function useShownConfig(config: ChartConfig): ChartConfig {
  const lines = usePhoneLines();
  return useMemo(() => (small() ? { ...config, ...lines } : config), [config, lines]);
}
/** Keeps the choice of lines on the phone itself, and gives back the rest of the change. */
export function takeLines(patch: Partial<ChartConfig>): Partial<ChartConfig> {
  if (!small()) return patch;
  const own = Object.entries(patch).filter(([k]) => k in BARE);
  if (own.length > 0) {
    usePhoneLines.setState(Object.fromEntries(own));
    try { localStorage.setItem(LINES_KEY, JSON.stringify(usePhoneLines.getState())); } catch { /* Private mode: the choice lasts until the app closes. */ }
  }
  return Object.fromEntries(Object.entries(patch).filter(([k]) => !(k in BARE)));
}

/** Changes the chart that commands are about: the one in use on the charts screen, otherwise that of the terminal. */
function patchActive(change: (config: ChartConfig) => Partial<ChartConfig>): void {
  const { screen, activeChart } = useView.getState();
  if (screen === "grafieken") patchCell(activeChart, (cell) => ({ config: { ...cell.config, ...change(cell.config) } }));
  else patchTerminalChart(change);
}
export const setTimeframe = (tf: ChartConfig["tf"]): void => patchActive(() => ({ tf }));
export const showVwap = (): void => patchActive((config) => takeLines(withVwap(config, config.vwap === "uit" ? "day" : config.vwap)));
