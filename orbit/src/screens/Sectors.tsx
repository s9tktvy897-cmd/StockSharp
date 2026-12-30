import { useEffect } from "react";
import { Panel } from "../components/Panel";
import { StatusBadge } from "../components/StatusBadge";
import { direction, pct, price } from "../lib/format";
import { useFeed, watchSymbols } from "../state/feed";
import { changePctOf, useQuotes } from "../state/quotes";
import { useView } from "../state/view";

export const SECTORS: Record<string, string> = {
  XLK: "Technologie", XLF: "Financieel", XLV: "Gezondheidszorg", XLE: "Energie", XLY: "Luxe consumptie", XLP: "Dagelijkse consumptie",
  XLI: "Industrie", XLB: "Grondstoffen", XLU: "Nutsbedrijven", XLRE: "Vastgoed", XLC: "Communicatie",
};
const SYMBOLS = Object.keys(SECTORS);
const WITH_MARKET = [...SYMBOLS, "SPY"];

export default function Sectors() {
  useEffect(() => watchSymbols(WITH_MARKET), []);
  const quotes = useQuotes(WITH_MARKET);
  const problem = useFeed((s) => s.problem);
  const { select } = useView();
  const rows = SYMBOLS.map((s) => ({ symbol: s, quote: quotes.get(s), change: changePctOf(quotes.get(s)) }))
    .sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity));
  const scale = Math.max(1, ...rows.map((r) => Math.abs(r.change ?? 0)));
  const market = changePctOf(quotes.get("SPY"));
  const up = rows.filter((r) => (r.change ?? 0) > 0).length;
  const complete = rows.every((r) => r.change !== null);
  return (
    <div className="single">
      <Panel id="sectoren" title="Sectoren" meta="Dagprestatie van de 11 sector-ETF's">
        <div className="pad">
          <p className="lead">{complete ? <>{up} van de 11 sectoren stijgen. De S&amp;P 500 (SPY) staat op <b data-dir={direction(market)}>{pct(market)}</b>.</> : (problem ?? "De koersen laden.")}</p>
          <ol className="sectors">
            {rows.map(({ symbol, quote, change }) => (
              <li key={symbol}>
                <button type="button" onClick={() => select(symbol, { screen: "terminal" })}>
                  <b>{symbol}</b>
                  <span className="sector-name">{SECTORS[symbol]}</span>
                  <span className="sector-bar" aria-hidden="true">
                    {change !== null && <i data-dir={direction(change)} style={{ width: `${(Math.abs(change) / scale) * 50}%`, ...(change < 0 ? { right: "50%" } : { left: "50%" }) }} />}
                  </span>
                  <span className="mono" data-dir={direction(change)}>{pct(change)}</span>
                  <span className="mono sector-price">{price(quote?.last)}</span>
                  <StatusBadge symbol={symbol} quote={quote} />
                </button>
              </li>
            ))}
          </ol>
          <p className="hint">De verandering is tegenover het vorige slot, volgens Finnhub.</p>
        </div>
      </Panel>
    </div>
  );
}
