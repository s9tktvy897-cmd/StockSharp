import { useQuery } from "@tanstack/react-query";
import { type ReactNode, memo, useEffect, useMemo, useRef, useState } from "react";
import { FETCH_PLANS, type PlanKey, isIntraday } from "../../shared/market";
import { candleKey, fetchCandles } from "../api/market";
import { type ChartConfig, withVwap } from "../chart/config";
import { ChartEngine, type LegendItem, type Mark } from "../chart/engine";
import { type Trade, prepare } from "../lib/candles";
import type { Drawing, DrawingKind } from "../lib/drawings";
import { num, time } from "../lib/format";
import { relativeVolume } from "../lib/vwap";
import { NEW_YORK, marketStatus } from "../lib/marketHours";
import { onTrades, watchSymbols } from "../state/feed";
import { getQuote } from "../state/quotes";
import { useUser } from "../state/user";
import { Loading, Message } from "./Panel";

type SavedDrawing = Drawing & { symbol: string };
const TOOLS: { id: DrawingKind; label: string; path: string }[] = [
  { id: "horizontal", label: "Horizontale lijn", path: "M2 8h12" },
  { id: "trend", label: "Trendlijn (twee keer klikken)", path: "M3 12.500 13 3.500M2 13.500h.1M14 2.500h.1" },
  { id: "fib", label: "Fibonacci (twee keer klikken)", path: "M2 3h12M2 6.500h12M2 9.500h12M2 13h12" },
  { id: "anchor", label: "VWAP vanaf een candle", path: "M8 2.500v11M8 13.500c-3 0-5-2-5-4M8 13.500c3 0 5-2 5-4M5.500 5h5" },
];

export function useCandles(symbol: string | null, tf: PlanKey) {
  return useQuery({
    queryKey: candleKey(symbol ?? "", tf),
    queryFn: () => fetchCandles(symbol!, tf),
    enabled: symbol !== null,
    refetchInterval: () => (marketStatus(NEW_YORK, Date.now()).phase === "gesloten" ? false : isIntraday(tf) ? 60_000 : 600_000),
  });
}

function Legend({ items }: { items: LegendItem[] }) {
  return (
    <div className="chart-legend" aria-hidden="true">
      {items.map((i) => (
        <span key={i.label} style={i.color ? { color: i.color } : undefined}>
          <small>{i.label}</small> <b data-dir={i.dir}>{i.value}</b>
        </span>
      ))}
    </div>
  );
}

function Toolbar({ config, onConfig, comparing, tool, setTool, selected, remove, count, clear }: {
  config: ChartConfig; onConfig(patch: Partial<ChartConfig>): void; comparing: boolean; tool: DrawingKind | null;
  setTool(tool: DrawingKind | null): void; selected: boolean; remove(): void; count: number; clear(): void;
}) {
  const toggle = (key: "ema" | "rsi" | "macd" | "volume" | "profile" | "extended", label: string, title: string, disabled = false) => (
    <button type="button" aria-pressed={config[key] && !disabled} disabled={disabled} title={title} onClick={() => onConfig({ [key]: !config[key] })}>{label}</button>
  );
  return (
    <div className="chart-tools" role="toolbar" aria-label="Grafiekinstellingen">
      <span className="group">
        {(Object.keys(FETCH_PLANS) as PlanKey[]).map((tf) => (
          <button key={tf} type="button" aria-pressed={tf === config.tf} onClick={() => onConfig({ tf })}>{tf}</button>
        ))}
      </span>
      <span className="group">
        <select aria-label="Weergave" value={config.style} disabled={comparing} onChange={(e) => onConfig({ style: e.target.value as ChartConfig["style"] })}>
          <option value="candles">Candles</option><option value="lijn">Lijn</option><option value="vlak">Vlak</option>
        </select>
        <select aria-label="VWAP" value={config.vwap} disabled={comparing} title="Gemiddelde prijs, gewogen naar volume, met banden van 1 en 2 standaarddeviaties" onChange={(e) => onConfig(withVwap(config, e.target.value as ChartConfig["vwap"]))}>
          <option value="uit">VWAP uit</option><option value="day">VWAP dag</option><option value="week">VWAP week</option><option value="month">VWAP maand</option>
        </select>
        {toggle("ema", "EMA", "Voortschrijdende gemiddelden over 20, 50 en 200 candles", comparing)}
        {toggle("rsi", "RSI", "Relatieve sterkte over 14 candles")}
        {toggle("macd", "MACD", "MACD 12, 26, 9")}
        {toggle("volume", "Volume", "Aantal verhandelde aandelen")}
        {toggle("profile", "Profiel", "Volume per prijsniveau van de laatste 240 candles")}
        {toggle("extended", "Voor/na", "Ook handel voor opening en na sluiting", !isIntraday(config.tf))}
      </span>
      <span className="group">
        {TOOLS.map((t) => (
          <button key={t.id} type="button" aria-pressed={tool === t.id} aria-label={t.label} title={t.label} onClick={() => setTool(tool === t.id ? null : t.id)}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d={t.path} /></svg>
          </button>
        ))}
        {selected && <button type="button" onClick={remove}>Lijn wissen</button>}
        {!selected && count > 0 && <button type="button" onClick={clear}>Alles wissen</button>}
      </span>
    </div>
  );
}

const NO_MARKS: readonly Mark[] = [];

export const LiveChart = memo(function LiveChart({ symbol, compare = null, config, onConfig, onCompareEnd, marks = NO_MARKS, extra }: {
  symbol: string; compare?: string | null; config: ChartConfig; onConfig(patch: Partial<ChartConfig>): void; onCompareEnd?(): void; marks?: readonly Mark[]; extra?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const engine = useRef<ChartEngine | null>(null);
  const kept = useRef<{ key: string; range: ChartEngine["range"] }>({ key: "", range: null });
  const recent = useRef<Trade[]>([]);
  const [legend, setLegend] = useState<LegendItem[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [tool, setTool] = useState<DrawingKind | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const update = useUser((s) => s.update);
  const all = useUser((s) => s.data.drawings) as Record<string, SavedDrawing>;
  const drawings = useMemo(() => Object.values(all).filter((d) => d?.symbol === symbol && Array.isArray(d.points)), [all, symbol]);
  const main = useCandles(symbol, config.tf);
  const other = useCandles(compare, config.tf);
  const { tf, extended } = config;
  const key = `${symbol}/${tf}`;
  const ready = (main.data?.candles.length ?? 0) > 0;

  useEffect(() => watchSymbols([symbol, ...(compare ? [compare] : [])]), [symbol, compare]);
  useEffect(() => { recent.current = []; setSelected(null); setTool(null); }, [symbol]);

  // A new chart for every choice: simpler than changing one, and it takes a few milliseconds.
  useEffect(() => {
    if (!box.current || !ready) return;
    const chart = new ChartEngine(box.current, config, compare !== null, {
      onLegend: setLegend, onNotice: setNotice, onSelect: setSelected,
      onDraw(drawing) {
        update("drawings", (d) => ({ ...d, [drawing.id]: { ...drawing, symbol } }));
        setTool(null);
      },
    });
    engine.current = chart;
    setNotice(null);
    return () => {
      kept.current = { key, range: chart.range };
      engine.current = null;
      chart.destroy();
    };
  }, [config, compare, key, ready, symbol, update]);

  useEffect(() => {
    if (!engine.current || !main.data) return;
    engine.current.setCandles(prepare(main.data.candles, tf, extended));
    if (kept.current.key === key && kept.current.range) engine.current.range = kept.current.range;
    kept.current = { key: "", range: null };
    engine.current.addTrades(recent.current.filter((t) => t.time > main.data!.fetchedAt), getQuote(symbol));
  }, [main.data, config, compare, key, symbol, tf, extended]);
  useEffect(() => {
    if (other.data && main.data) engine.current?.setCompare(prepare(other.data.candles, tf, extended));
  }, [other.data, main.data, config, compare, tf, extended]);
  useEffect(() => engine.current?.setMarks(marks), [marks, main.data, config, compare, key]);
  useEffect(() => engine.current?.setDrawings(drawings, selected), [drawings, selected, main.data, config, compare, key]);
  useEffect(() => engine.current?.setTool(tool), [tool, config, compare, key]);
  useEffect(() => onTrades(symbol, (trades) => {
    recent.current = [...recent.current, ...trades].slice(-3000);
    engine.current?.addTrades(trades, getQuote(symbol));
  }), [symbol]);

  const remove = () => {
    if (selected) update("drawings", ({ [selected]: _gone, ...rest }) => rest);
    setSelected(null);
  };
  const iex = main.data?.iexFrom;
  // The last part comes from one exchange, so its volume cannot be compared.
  const busy = useMemo(() => (isIntraday(tf) && main.data ? relativeVolume(main.data.candles.filter((c) => !main.data!.iexFrom || c.time < main.data!.iexFrom)) : null), [main.data, tf]);
  const failure = main.error ?? other.error;
  return (
    <div className="chart" onKeyDown={(e) => {
      if (e.key === "Escape" && tool) { e.stopPropagation(); setTool(null); }
      if ((e.key === "Delete" || e.key === "Backspace") && selected && !(e.target as HTMLElement).closest("input, select")) remove();
    }}>
      <Toolbar
        {...{ config, onConfig, tool, setTool, remove }} comparing={compare !== null} selected={selected !== null} count={drawings.length}
        clear={() => window.confirm(`Alle lijnen van ${symbol} wissen?`) && update("drawings", (d) => Object.fromEntries(Object.entries(d).filter(([, v]) => (v as SavedDrawing).symbol !== symbol)))}
      />
      {compare && (
        <p className="chart-compare">
          <b data-series="a">{symbol}</b> tegenover <b data-series="b">{compare}</b>, in procenten vanaf de linkerrand
          <button className="btn" type="button" onClick={onCompareEnd}>Vergelijking sluiten</button>
        </p>
      )}
      <div className="chart-box">
        {!ready && (main.isPending ? <Loading label="Koershistorie laden" /> : main.error ? (
          <Message title="De grafiek kan niet laden" action={<button className="btn" onClick={() => void main.refetch()}>Opnieuw proberen</button>}>{main.error.message} De Pro-grafiek van TradingView, op het scherm Grafieken, werkt wel.</Message>
        ) : (
          <Message title={`Geen koershistorie voor ${symbol}`}>De bron kent dit symbool niet, of heeft er voor dit tijdvak geen handel van.</Message>
        ))}
        {ready && <Legend items={legend} />}
        <div ref={box} className="chart-canvas" data-tool={tool ?? undefined} role="img" aria-label={`Koersgrafiek van ${symbol}, tijdvak ${tf}`} />
      </div>
      <p className="chart-foot">
        {ready && failure && <span data-tone="error">{failure.message}</span>}
        {notice && <span data-tone="warn">{notice}</span>}
        {tool && <span data-tone="warn">{tool === "trend" || tool === "fib" ? "Klik het beginpunt en daarna het eindpunt." : "Klik op de plek in de grafiek."}</span>}
        {ready && (iex
          ? <span title="Het gratis pakket van Alpaca geeft data van alle beurzen pas na 15 minuten. Het volume en de VWAP zijn daardoor in dit laatste stuk een schatting."><b>IEX-SCHATTING</b> vanaf {time(iex)}: volume van één beurs</span>
          : <span>Alle beurzen, {isIntraday(tf) ? "15 minuten vertraagd, aangevuld met live koersen" : "gecorrigeerd voor splitsingen"}</span>)}
        {ready && busy && <span title="Het volume van vandaag tot nu toe, tegenover het gemiddelde van eerdere dagen tot hetzelfde tijdstip.">Volume {num(busy.ratio, 1)}× normaal op dit tijdstip ({busy.days} dagen)</span>}
        {ready && <span>Bron: {main.data!.source}, {time(main.data!.fetchedAt)}</span>}
        {extra}
        <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">Grafiektechniek van TradingView</a>
      </p>
    </div>
  );
});
