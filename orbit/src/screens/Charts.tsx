import { useEffect } from "react";
import { QuoteHead } from "../components/Detail";
import { LiveChart } from "../components/LiveChart";
import { Message, Panel } from "../components/Panel";
import { patchCell, patchGrid, useChartGrid } from "../state/charts";
import { useView } from "../state/view";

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
        <span className="hint">{grid.count > 1 ? "Klik op een grafiek en kies een aandeel. Alleen die grafiek verandert." : "Kies een aandeel met de commandobalk."}</span>
      </div>
      <div className="charts-grid">
        {grid.cells.slice(0, grid.count).map((cell, i) => {
          const own = i === active ? symbol : cell.symbol;
          return (
            <div key={i} className="charts-cell" data-active={i === active || undefined} onPointerDownCapture={() => activate(i, cell.symbol)} onFocusCapture={() => activate(i, cell.symbol)}>
              <Panel id={i === active ? "chart" : `chart-${i}`} title={own ?? `Grafiek ${i + 1}`}>
                {own ? (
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
