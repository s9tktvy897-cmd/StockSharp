import { useState } from "react";
import { Panel } from "../components/Panel";
import { Widget } from "../components/Widget";

export default function Screener() {
  const [phoneView, setPhoneView] = useState<"filters" | "movers">("filters");
  return (
    <div className="duo" data-view={phoneView}>
      <div className="toolbar phone-only">
        <span className="group">
          <button type="button" aria-pressed={phoneView === "filters"} onClick={() => setPhoneView("filters")}>Filteren</button>
          <button type="button" aria-pressed={phoneView === "movers"} onClick={() => setPhoneView("movers")}>Stijgers en dalers</button>
        </span>
      </div>
      <Panel id="screener" title="Screener" meta="Vertraagd, van TradingView">
        <Widget name="screener" title="Aandelen filteren" settings={{ market: "america", defaultScreen: "most_capitalized", defaultColumn: "overview", showToolbar: true }} />
      </Panel>
      <Panel id="movers" title="Stijgers, dalers en meest verhandeld" meta="Vertraagd, van TradingView">
        <Widget name="hotlists" title="Stijgers en dalers" settings={{ exchange: "US", dateRange: "1D", showChart: false, showSymbolLogo: false }} />
      </Panel>
    </div>
  );
}
