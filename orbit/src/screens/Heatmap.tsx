import { useState } from "react";
import { Panel } from "../components/Panel";
import { Widget } from "../components/Widget";

const GROUPS = [["SPX500", "S&P 500"], ["NASDAQ100", "Nasdaq 100"], ["DJDJI", "Dow Jones"], ["AllUSA", "Alle Amerikaanse"]] as const;
const PERIODS = [["change", "Dag"], ["Perf.W", "Week"], ["Perf.1M", "Maand"], ["Perf.Y", "Jaar"], ["Perf.YTD", "Dit jaar"]] as const;

export default function Heatmap() {
  const [group, setGroup] = useState<string>("SPX500");
  const [period, setPeriod] = useState<string>("change");
  const choice = (list: readonly (readonly [string, string])[], value: string, set: (v: string) => void, label: string) => (
    <span className="group" role="group" aria-label={label}>
      {list.map(([id, text]) => <button key={id} type="button" aria-pressed={id === value} onClick={() => set(id)}>{text}</button>)}
    </span>
  );
  return (
    <div className="single">
      <Panel id="heatmap" title="Heatmap" meta="Vertraagd, van TradingView">
        <div className="toolbar">
          {choice(GROUPS, group, setGroup, "Groep")}
          {choice(PERIODS, period, setPeriod, "Periode")}
        </div>
        <Widget
          name="stock-heatmap" title="Heatmap van Amerikaanse aandelen"
          settings={{ dataSource: group, blockColor: period, blockSize: "market_cap_basic", grouping: "sector", exchanges: [], hasTopBar: false, isDataSetEnabled: false, isZoomEnabled: true, hasSymbolTooltip: true, isMonoSize: false }}
        />
      </Panel>
    </div>
  );
}
