import { useQuery } from "@tanstack/react-query";
import { type ReactNode, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FETCH_PLANS, type PlanKey, isIntraday } from "../../shared/market";
import { candleKey, fetchCandles } from "../api/market";
import { type ChartConfig, withVwap } from "../chart/config";
import { ChartEngine, type LegendItem, type Mark } from "../chart/engine";
import { useHistory } from "../chart/useHistory";
import { type Trade, prepare } from "../lib/candles";
import { CLICKS, type Drawing, type DrawingKind, isDrawing } from "../lib/drawings";
import { num, time } from "../lib/format";
import { relativeVolume } from "../lib/vwap";
import { NEW_YORK, marketStatus } from "../lib/marketHours";
import { onTrades, watchSymbols } from "../state/feed";
import { takeLines, useShownConfig } from "../state/charts";
import { getQuote } from "../state/quotes";
import { useUser } from "../state/user";
import { DrawingCard } from "./DrawingCard";
import { Loading, Message } from "./Panel";

type SavedDrawing = Drawing & { symbol: string };
const TOOLS: { id: DrawingKind; label: string; path: string }[][] = [
  [
    { id: "trend", label: "Trendlijn", path: "M4.200 11.800 11.800 4.200M3 11.500a1.500 1.500 0 1 0 0 3a1.500 1.500 0 1 0 0-3M13 1.500a1.500 1.500 0 1 0 0 3a1.500 1.500 0 1 0 0-3" },
    { id: "ray", label: "Straal", path: "M4.200 11.800 14.500 1.500M3 11.500a1.500 1.500 0 1 0 0 3a1.500 1.500 0 1 0 0-3M8.500 6a1.500 1.500 0 1 0 0 3a1.500 1.500 0 1 0 0-3" },
    { id: "horizontal", label: "Horizontale lijn", path: "M1.500 8h4.700M9.800 8h4.700M8 6.200a1.800 1.800 0 1 0 0 3.600a1.800 1.800 0 1 0 0-3.600" },
    { id: "channel", label: "Kanaal", path: "M2 9.500 11 2M5 14l9-7.500" },
    { id: "fib", label: "Fibonacci", path: "M2 3h12M2 6.500h12M2 9.500h12M2 13h12" },
    { id: "rect", label: "Rechthoek", path: "M2.500 4h11v8h-11z" },
  ],
  [
    { id: "long", label: "Longpositie", path: "M2 2h12v7H2zM2 9h12v5H2zM8 7V4M6.500 5.300 8 3.800l1.500 1.500" },
    { id: "short", label: "Shortpositie", path: "M2 2h12v5H2zM2 7h12v7H2zM8 9v3M6.500 10.700 8 12.200l1.500-1.500" },
    { id: "forecast", label: "Prognose", path: "M2 12.500c5 0 4-7.500 9.500-8M9.500 2.500l2.700 2L10.500 7" },
    { id: "measure", label: "Meten", path: "M1.500 11 11 1.500 14.500 5 5 14.500zM4.500 8 6 9.500M7 5.500 8.500 7M9.500 3 11 4.500" },
    { id: "anchor", label: "VWAP vanaf een candle", path: "M8 4.500v9M8 13.500c-3 0-5-2-5-4M8 13.500c3 0 5-2 5-4M8 1.500a1.500 1.500 0 1 0 0 3a1.500 1.500 0 1 0 0-3" },
  ],
];
const STEPS = ["Klik het beginpunt en daarna het eindpunt.", "Klik twee punten voor de eerste lijn en daarna de afstand tot de tweede lijn."];
const hintFor = (tool: DrawingKind) =>
  tool === "long" || tool === "short" ? "Klik op je instapprijs. Daarna sleep je doel en stop naar hun plek." : CLICKS[tool] === 1 ? "Klik op de plek in de grafiek." : STEPS[CLICKS[tool] - 2]!;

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

type Toggle = "ema" | "bands" | "cone" | "rsi" | "macd" | "volume" | "profile" | "extended" | "log";
const INDICATORS: { key: Toggle; label: string; about: string; alone?: boolean }[] = [
  { key: "ema", label: "EMA", about: "Gemiddelden over 20, 50 en 200 candles", alone: true },
  { key: "bands", label: "Bollinger", about: "Gemiddelde over 20 candles met 2 standaarddeviaties", alone: true },
  { key: "cone", label: "Bandbreedte", about: "Waar de koers eerder in 68% en 95% van de gevallen bleef, tot 30 candles vooruit", alone: true },
  { key: "rsi", label: "RSI", about: "Relatieve sterkte over 14 candles" },
  { key: "macd", label: "MACD", about: "12, 26 en 9 candles" },
  { key: "volume", label: "Volume", about: "Aantal verhandelde aandelen" },
  { key: "profile", label: "Profiel", about: "Volume per prijs, laatste 240 candles" },
  { key: "extended", label: "Voor/na", about: "Handel voor opening en na sluiting" },
  { key: "log", label: "Log-schaal", about: "Gelijke procenten krijgen gelijke hoogte", alone: true },
];

function Indicators({ config, onConfig, comparing }: { config: ChartConfig; onConfig(patch: Partial<ChartConfig>): void; comparing: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("pointerdown", outside, true);
    return () => window.removeEventListener("pointerdown", outside, true);
  }, [open]);
  const off = (i: (typeof INDICATORS)[number]) => (i.alone && comparing) || (i.key === "extended" && !isIntraday(config.tf));
  const count = INDICATORS.filter((i) => config[i.key] && !off(i)).length;
  return (
    <span className="group" ref={box} onKeyDown={(e) => { if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); } }}>
      <button type="button" aria-expanded={open} aria-haspopup="true" onClick={(e) => {
        // The bar scrolls sideways on a phone, so the menu hangs on the chart and not on the button.
        const chart = e.currentTarget.closest(".chart")!.getBoundingClientRect();
        setLeft(Math.max(8, Math.min(e.currentTarget.getBoundingClientRect().left - chart.left, chart.width - 308)));
        setOpen(!open);
      }}>
        <span className="with-icon"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 13 6 7l3 3 5-7M2 3v0" /></svg>Indicatoren<em>{count}</em></span>
      </button>
      {open && (
        <div className="menu" role="group" aria-label="Indicatoren" style={{ left }}>
          {INDICATORS.map((i) => (
            <button key={i.key} type="button" role="switch" aria-checked={config[i.key] && !off(i)} disabled={off(i)} aria-label={i.label} onClick={() => onConfig({ [i.key]: !config[i.key] })}>
              <span><b>{i.label}</b><small>{i.about}</small></span><i aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

function Toolbar({ config, onConfig, comparing }: { config: ChartConfig; onConfig(patch: Partial<ChartConfig>): void; comparing: boolean }) {
  return (
    <div className="chart-tools" role="toolbar" aria-label="Grafiekinstellingen">
      <span className="group">
        {(Object.keys(FETCH_PLANS) as PlanKey[]).map((tf) => (
          <button key={tf} type="button" aria-pressed={tf === config.tf} onClick={() => onConfig({ tf })}>{tf}</button>
        ))}
      </span>
      <Indicators {...{ config, onConfig, comparing }} />
      <span className="group">
        <select aria-label="Weergave" value={config.style} disabled={comparing} onChange={(e) => onConfig({ style: e.target.value as ChartConfig["style"] })}>
          <option value="candles">Candles</option><option value="lijn">Lijn</option><option value="vlak">Vlak</option>
        </select>
        <select aria-label="VWAP" value={config.vwap} disabled={comparing} title="Gemiddelde prijs, gewogen naar volume, met banden van 1 en 2 standaarddeviaties" onChange={(e) => onConfig(withVwap(config, e.target.value as ChartConfig["vwap"]))}>
          <option value="uit">VWAP uit</option><option value="day">VWAP dag</option><option value="week">VWAP week</option><option value="month">VWAP maand</option>
        </select>
      </span>
    </div>
  );
}

function Rail({ tool, setTool, magnet, setMagnet, hidden, setHidden, count, clear }: {
  tool: DrawingKind | null; setTool(tool: DrawingKind | null): void; magnet: boolean; setMagnet(on: boolean): void;
  hidden: boolean; setHidden(hidden: boolean): void; count: number; clear(): void;
}) {
  // The bar can scroll, which would cut off a label inside it, so the label hangs beside it.
  const [tip, setTip] = useState<{ label: string; top: number } | null>(null);
  const show = (label: string) => (e: { currentTarget: HTMLElement }) => {
    const main = e.currentTarget.closest(".chart-main")!.getBoundingClientRect();
    const own = e.currentTarget.getBoundingClientRect();
    setTip({ label, top: own.top - main.top + own.height / 2 });
  };
  const button = (label: string, path: string, pressed: boolean | undefined, onClick: () => void) => (
    <button key={label} type="button" aria-label={label} aria-pressed={pressed} onClick={onClick} onPointerEnter={(e) => e.pointerType === "mouse" && show(label)(e)} onPointerLeave={() => setTip(null)} onFocus={(e) => e.currentTarget.matches(":focus-visible") && show(label)(e)} onBlur={() => setTip(null)}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d={path} /></svg>
    </button>
  );
  return (
    <>
    {tip && <span className="rail-tip" aria-hidden="true" style={{ top: tip.top }}>{tip.label}</span>}
    <div className="rail" role="toolbar" aria-label="Tekenhulpmiddelen">
      {button("Aanwijzen", "M8 1.500v5M8 9.500v5M1.500 8h5M9.500 8h5", tool === null, () => setTool(null))}
      {TOOLS.map((group, i) => (
        <span key={i}>{group.map((t) => button(t.label, t.path, tool === t.id, () => setTool(tool === t.id ? null : t.id)))}</span>
      ))}
      <span>
        {button("Magneet", "M3 2v6a5 5 0 0 0 10 0V2h-3v6a2 2 0 0 1-4 0V2zM3 5h3M10 5h3", magnet, () => setMagnet(!magnet))}
        {count > 0 && button("Tekeningen verbergen", hidden ? "M2 2l12 12M1.500 8C3 5 5.300 3.500 8 3.500S13 5 14.500 8C13 11 10.700 12.500 8 12.500S3 11 1.500 8" : "M1.500 8C3 5 5.300 3.500 8 3.500S13 5 14.500 8C13 11 10.700 12.500 8 12.500S3 11 1.500 8M8 6.200a1.800 1.800 0 1 0 0 3.600a1.800 1.800 0 1 0 0-3.600", hidden, () => setHidden(!hidden))}
        {count > 0 && button("Alles wissen", "M2.500 4.500h11M6 4.500v-2h4v2M4 4.500l.7 9h6.600l.7-9M6.700 7v4M9.300 7v4", undefined, clear)}
      </span>
    </div>
    </>
  );
}

const NO_MARKS: readonly Mark[] = [];

export const LiveChart = memo(function LiveChart({ symbol, compare = null, config: saved, onConfig: onSaved, onCompareEnd, marks = NO_MARKS, extra }: {
  symbol: string; compare?: string | null; config: ChartConfig; onConfig(patch: Partial<ChartConfig>): void; onCompareEnd?(): void; marks?: readonly Mark[]; extra?: ReactNode;
}) {
  const config = useShownConfig(saved);
  const onConfig = (patch: Partial<ChartConfig>) => {
    const rest = takeLines(patch);
    if (Object.keys(rest).length > 0) onSaved(rest);
  };
  const box = useRef<HTMLDivElement>(null);
  const engine = useRef<ChartEngine | null>(null);
  const kept = useRef<{ key: string; range: ChartEngine["range"] }>({ key: "", range: null });
  const recent = useRef<Trade[]>([]);
  const [legend, setLegend] = useState<LegendItem[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [tool, setTool] = useState<DrawingKind | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [magnet, setMagnet] = useState(false);
  const [hidden, setHidden] = useState(false);
  const update = useUser((s) => s.update);
  const all = useUser((s) => s.data.drawings) as Record<string, SavedDrawing>;
  const drawings = useMemo(() => Object.values(all).filter((d) => d?.symbol === symbol && isDrawing(d)), [all, symbol]);
  const main = useCandles(symbol, config.tf);
  const other = useCandles(compare, config.tf);
  const { tf, extended } = config;
  const mainPast = useHistory(symbol, tf, main.data?.candles);
  const otherPast = useHistory(compare, tf, other.data?.candles);
  const loadOlder = useRef(() => {});
  useEffect(() => { loadOlder.current = () => { void mainPast.older(); void otherPast.older(); }; }, [mainPast.older, otherPast.older]); // eslint-disable-line
  const key = `${symbol}/${tf}`;
  const candles = useMemo(() => prepare(mainPast.candles, tf, extended), [mainPast.candles, tf, extended]);
  const save = useCallback((drawing: Drawing) => update("drawings", (d) => ({ ...d, [drawing.id]: { ...drawing, symbol } })), [update, symbol]);
  const ready = (main.data?.candles.length ?? 0) > 0;

  useEffect(() => watchSymbols([symbol, ...(compare ? [compare] : [])]), [symbol, compare]);
  useEffect(() => { recent.current = []; setSelected(null); setTool(null); }, [symbol]);

  // A new chart for every choice: simpler than changing one, and it takes a few milliseconds.
  useEffect(() => {
    if (!box.current || !ready) return;
    const chart = new ChartEngine(box.current, config, compare !== null, {
      onLegend: setLegend, onNotice: setNotice, onSelect: setSelected,
      onDraw(drawing) {
        save(drawing);
        setTool(null);
        setHidden(false);
        setSelected(drawing.id);
      },
      onChange: save, onEdge: () => loadOlder.current(),
    });
    engine.current = chart;
    setNotice(null);
    return () => {
      kept.current = { key, range: chart.range };
      engine.current = null;
      chart.destroy();
    };
  }, [config, compare, key, ready, save]);

  useEffect(() => {
    if (!engine.current || !main.data) return;
    // Live prices change the last candles, so the engine gets its own copy.
    engine.current.setCandles(candles.map((c) => ({ ...c })));
    if (kept.current.key === key && kept.current.range) engine.current.range = kept.current.range;
    kept.current = { key: "", range: null };
    engine.current.addTrades(recent.current.filter((t) => t.time > main.data!.fetchedAt), getQuote(symbol));
  }, [main.data, candles, config, compare, key, symbol]);
  useEffect(() => {
    if (other.data && main.data) engine.current?.setCompare(prepare(otherPast.candles, tf, extended));
  }, [other.data, otherPast.candles, candles, main.data, config, compare, tf, extended]);
  useEffect(() => engine.current?.setMarks(marks), [marks, main.data, candles, config, compare, key]);
  useEffect(() => engine.current?.setDrawings(drawings, selected), [drawings, selected, main.data, candles, config, compare, key]);
  useEffect(() => engine.current?.setTool(tool), [tool, config, compare, key, ready]);
  useEffect(() => engine.current?.setMagnet(magnet), [magnet, config, compare, key, ready]);
  useEffect(() => engine.current?.setHidden(hidden), [hidden, config, compare, key, ready]);
  useEffect(() => onTrades(symbol, (trades) => {
    recent.current = [...recent.current, ...trades].slice(-3000);
    engine.current?.addTrades(trades, getQuote(symbol));
  }), [symbol]);

  const remove = () => {
    if (selected) update("drawings", ({ [selected]: _gone, ...rest }) => rest);
    setSelected(null);
  };
  const chosen = drawings.find((d) => d.id === selected);
  const iex = main.data?.iexFrom;
  // The last part comes from one exchange, so its volume cannot be compared.
  const busy = useMemo(() => (isIntraday(tf) && main.data ? relativeVolume(main.data.candles.filter((c) => !main.data!.iexFrom || c.time < main.data!.iexFrom)) : null), [main.data, tf]);
  const failure = main.error ?? other.error;
  return (
    <div className="chart" onKeyDown={(e) => {
      if (e.key === "Escape" && tool) { e.stopPropagation(); setTool(null); }
      if ((e.key === "Delete" || e.key === "Backspace") && selected && !(e.target as HTMLElement).closest("input, select")) remove();
    }}>
      <Toolbar {...{ config, onConfig }} comparing={compare !== null} />
      {compare && (
        <p className="chart-compare">
          <b data-series="a">{symbol}</b> tegenover <b data-series="b">{compare}</b>, in procenten vanaf de linkerrand
          <button className="btn" type="button" onClick={onCompareEnd}>Vergelijking sluiten</button>
        </p>
      )}
      <div className="chart-main">
      <Rail
        {...{ tool, setTool, magnet, setMagnet, hidden, setHidden }} count={drawings.length}
        clear={() => window.confirm(`Alle tekeningen van ${symbol} wissen?`) && update("drawings", (d) => Object.fromEntries(Object.entries(d).filter(([, v]) => (v as SavedDrawing).symbol !== symbol)))}
      />
      <div className="chart-box">
        {!ready && (main.isPending ? <Loading label="Koershistorie laden" /> : main.error ? (
          <Message title="De grafiek kan niet laden" action={<button className="btn" onClick={() => void main.refetch()}>Opnieuw proberen</button>}>{main.error.message} De Pro-grafiek van TradingView, op het scherm Grafieken, werkt wel.</Message>
        ) : (
          <Message title={`Geen koershistorie voor ${symbol}`}>De bron kent dit symbool niet, of heeft er voor dit tijdvak geen handel van.</Message>
        ))}
        {ready && <Legend items={legend} />}
        {ready && mainPast.loading && <p className="chart-past" role="status">Oudere koersen laden</p>}
        <div ref={box} className="chart-canvas" data-tool={tool ?? undefined} role="img" aria-label={`Koersgrafiek van ${symbol}, tijdvak ${tf}`} />
        {tool && <p className="chart-hint" role="status">{hintFor(tool)}</p>}
        {ready && chosen && !tool && !hidden && <DrawingCard key={chosen.id} drawing={chosen} candles={candles} onChange={save} onRemove={remove} onClose={() => setSelected(null)} />}
      </div>
      </div>
      <p className="chart-foot">
        {ready && !failure && mainPast.error && <span data-tone="error">Oudere koersen: {mainPast.error}</span>}
        {ready && failure && <span data-tone="error">{failure.message}</span>}
        {notice && <span data-tone="warn">{notice}</span>}
        {ready && (iex
          ? <span title="Het gratis pakket van Alpaca geeft data van alle beurzen pas na 15 minuten. Het volume en de VWAP zijn daardoor in dit laatste stuk een schatting."><b>IEX-SCHATTING</b> vanaf {time(iex)}: volume van één beurs</span>
          : <span>Alle beurzen, {isIntraday(tf) ? "15 minuten vertraagd, aangevuld met live koersen" : "gecorrigeerd voor splitsingen"}</span>)}
        {ready && busy && <span title="Het volume van vandaag tot nu toe, tegenover het gemiddelde van eerdere dagen tot hetzelfde tijdstip.">Volume {num(busy.ratio, 1)}× normaal op dit tijdstip ({busy.days} dagen)</span>}
        {ready && <span>Bron: {main.data!.source}, {time(main.data!.fetchedAt)}</span>}
        {extra}
        {config.cone && candles.length < 150 && ready && <span data-tone="warn">Te weinig koershistorie voor de bandbreedte.</span>}
        {config.cone && candles.length >= 150 && <span>Bandbreedte: geteld uit de laatste 500 candles, geen voorspelling</span>}
        <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">Grafiektechniek van TradingView</a>
      </p>
    </div>
  );
});
