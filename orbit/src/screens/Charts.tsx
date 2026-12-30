import { useEffect, useState } from "react";
import { QuoteHead } from "../components/Detail";
import { LiveChart } from "../components/LiveChart";
import { External, forecastUrl } from "../components/External";
import { Message, Panel } from "../components/Panel";
import { Widget } from "../components/Widget";
import type { ChartConfig } from "../chart/config";
import { patchCell, patchGrid, useChartGrid } from "../state/charts";
import { useView } from "../state/view";

const INTERVAL: Record<ChartConfig["tf"], string> = { "1m": "1", "5m": "5", "15m": "15", "30m": "30", "1u": "60", "4u": "240", "1D": "D", "1W": "W", "1M": "M" };
const STYLE: Record<ChartConfig["style"], string> = { candles: "1", lijn: "2", vlak: "3" };

/** The chart of TradingView, opened with the choices of our own chart as far as the widget takes them. */
function ProChart({ symbol, config, targets }: { symbol: string; config: ChartConfig; targets: boolean }) {
  const studies = [...(targets ? ["STD;Price%1Target"] : []), ...(config.rsi ? ["STD;RSI"] : []), ...(config.macd ? ["STD;MACD"] : [])];
  return (
    <Widget
      name="advanced-chart" title={`TradingView-grafiek van ${symbol}`}
      settings={{ autosize: true, symbol, interval: INTERVAL[config.tf], style: STYLE[config.style], timezone: "Europe/Amsterdam", theme: "dark", backgroundColor: "#0e1638", hide_side_toolbar: false, withdateranges: true, allow_symbol_change: false, studies }}
    />
  );
}

export default function Charts() {
  const grid = useChartGrid();
  const { symbol, compare, setCompare, activeChart } = useView();
  const active = Math.min(activeChart, grid.count - 1);
  useEffect(() => {
    if (active !== activeChart) useView.setState({ activeChart: active });
  }, [active, activeChart]);
  // The chart in use follows the chosen stock; the others keep their own.
  useEffect(() => {
    patchCell(active, () => ({ symbol }));
  }, [active, symbol]);

  const pro = grid.mode === "pro";
  const [targets, setTargets] = useState(false);
  const activate = (index: number, own: string | null) => {
    if (index === active) return;
    useView.setState({ activeChart: index });
    if (own) useView.getState().select(own);
  };
  return (
    <div className="charts" data-count={grid.count}>
      <div className="charts-bar">
        <span className="group" role="group" aria-label="Aantal grafieken">
          {([1, 2, 4] as const).map((n) => <button key={n} type="button" aria-pressed={grid.count === n} onClick={() => patchGrid(() => ({ count: n }))}>{n}</button>)}
        </span>
        <span className="group" role="group" aria-label="Soort grafiek">
          <button type="button" aria-pressed={!pro} onClick={() => patchGrid(() => ({ mode: "live" }))}>Live</button>
          <button type="button" aria-pressed={pro} onClick={() => patchGrid(() => ({ mode: "pro" }))}>Pro</button>
        </span>
        {pro && <span className="group"><button type="button" aria-pressed={targets} onClick={() => setTargets(!targets)}>Koersdoelen</button></span>}
        {pro && <External href={forecastUrl(symbol)}>Koersdoelen bij TradingView</External>}
        <span className="hint">{pro ? "Vertraagd. TradingView onthoudt je tekeningen en eigen indicatoren niet: na het wisselen zijn ze weg. Tijdvak, stijl, RSI en MACD neemt de Pro-grafiek over van Live." : grid.count > 1 ? "Klik op een grafiek en kies een aandeel. Alleen die grafiek verandert." : "Kies een aandeel met de commandobalk."}</span>
      </div>
      <div className="charts-grid">
        {grid.cells.slice(0, grid.count).map((cell, i) => {
          const own = i === active ? symbol : cell.symbol;
          return (
            <div key={i} className="charts-cell" data-active={i === active || undefined} onPointerDownCapture={() => activate(i, cell.symbol)} onFocusCapture={() => activate(i, cell.symbol)}>
              <Panel id={i === active ? "chart" : `chart-${i}`} title={own ?? `Grafiek ${i + 1}`}>
                {own && pro ? <ProChart symbol={own} config={cell.config} targets={targets} /> : own ? (
                  <>
                    <QuoteHead symbol={own} />
                    <LiveChart
                      symbol={own} compare={i === active ? compare : null} config={cell.config}
                      onConfig={(patch) => patchCell(i, (c) => ({ config: { ...c.config, ...patch } }))} onCompareEnd={() => setCompare(null)}
                    />
                  </>
                ) : <Message title="Nog geen aandeel gekozen">Klik hier en typ een symbool in de commandobalk.</Message>}
              </Panel>
            </div>
          );
        })}
      </div>
    </div>
  );
}
