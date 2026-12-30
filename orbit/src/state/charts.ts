import { useMemo } from "react";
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

/** Changes the chart that commands are about: the one in use on the charts screen, otherwise that of the terminal. */
function patchActive(change: (config: ChartConfig) => Partial<ChartConfig>): void {
  const { screen, activeChart } = useView.getState();
  if (screen === "grafieken") patchCell(activeChart, (cell) => ({ config: { ...cell.config, ...change(cell.config) } }));
  else patchTerminalChart(change);
}
export const setTimeframe = (tf: ChartConfig["tf"]): void => patchActive(() => ({ tf }));
export const showVwap = (): void => patchActive((config) => (config.vwap === "uit" ? withVwap(config, "day") : withVwap(config, config.vwap)));
