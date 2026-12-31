import { type ReactNode, useMemo, useRef } from "react";
import { useInsiders } from "../api/company";
import { COLOR } from "../chart/colors";
import type { Mark } from "../chart/engine";
import { classify, perDay } from "../lib/insiders";
import { Detail, QuoteHead } from "../components/Detail";
import { LiveChart } from "../components/LiveChart";
import { Panel } from "../components/Panel";
import { Splitter } from "../components/Splitter";
import { Watchlist, stepWatchlist } from "../components/Watchlist";
import { patchTerminalChart, useTerminalChart } from "../state/charts";
import { useUser } from "../state/user";
import { useView } from "../state/view";

type PanelId = "watch" | "chart" | "detail";
/** The order is: top left, below it, right. Sizes are percentages, so they suit every screen. */
type Layout = { order: PanelId[]; top: number; side: number };
const DEFAULT: Layout = { order: ["watch", "chart", "detail"], top: 35, side: 44 };

function readLayout(value: unknown): Layout {
  const v = value as Partial<Layout> | undefined;
  const complete = Array.isArray(v?.order) && DEFAULT.order.every((id) => v.order!.includes(id)) && v.order.length === 3;
  return {
    order: complete ? v!.order! : DEFAULT.order,
    top: typeof v?.top === "number" ? v.top : DEFAULT.top,
    side: typeof v?.side === "number" ? v.side : DEFAULT.side,
  };
}

function Swipe({ children }: { children: ReactNode }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return (
    <div
      className="swipe"
      onTouchStart={(e) => (start.current = e.touches.length === 1 ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY } : null)}
      onTouchEnd={(e) => {
        const from = start.current;
        const to = e.changedTouches[0];
        start.current = null;
        if (!from || !to) return;
        const [dx, dy] = [to.clientX - from.x, to.clientY - from.y];
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) stepWatchlist(dx < 0 ? 1 : -1);
      }}
    >
      {children}
    </div>
  );
}

export function Terminal() {
  const saved = useUser((s) => s.data.layout.terminal);
  const update = useUser((s) => s.update);
  const { symbol, tab, compare, setCompare, mobileView } = useView();
  const chart = useTerminalChart();
  const layout = readLayout(saved);
  // Reading the SEC reports takes a few seconds, so it starts with the tab about insiders.
  const { data: insiders } = useInsiders(symbol, tab === "insiders");
  const marks = useMemo(() => perDay(insiders?.trades ?? []).flatMap((t, _i, all): Mark[] => {
    const kind = classify(t.code, t.planned);
    // One dot per day and side, however many people traded.
    if (all.find((o) => o.date === t.date && classify(o.code, o.planned) === kind) !== t) return [];
    return kind === "aankoop" || kind === "verkoop" ? [{ time: Date.parse(`${t.date}T16:00:00Z`), above: kind === "verkoop", color: kind === "aankoop" ? COLOR.accent : COLOR.gold }] : [];
  }), [insiders]);
  const change = (next: Partial<Layout>) => update("layout", (all) => ({ ...all, terminal: { ...layout, ...next } }));
  const swap = (a: string, b: string) =>
    change({ order: layout.order.map((id) => (id === a ? b : id === b ? a : id)) as PanelId[] });

  const panels: Record<PanelId, ReactNode> = {
    watch: <Panel key="watch" id="watch" title="Marktmonitor" onSwap={swap}><Watchlist /></Panel>,
    chart: (
      <Panel key="chart" id="chart" title={`Grafiek ${symbol}`} onSwap={swap}>
        <Swipe><QuoteHead symbol={symbol} /></Swipe>
        <LiveChart symbol={symbol} compare={compare} config={chart} onConfig={(patch) => patchTerminalChart(() => patch)} onCompareEnd={() => setCompare(null)} marks={marks} extra={marks.length > 0 && <span>Stip onder: bestuurder kocht. Stip boven: verkocht</span>} />
      </Panel>
    ),
    detail: <Panel key="detail" id="detail" title={symbol} onSwap={swap}><Detail /></Panel>,
  };

  return (
    <div
      className="terminal"
      data-mobile={mobileView}
      style={{ gridTemplateColumns: `minmax(0, 1fr) 6px ${layout.side}%`, gridTemplateRows: `${layout.top}% 6px minmax(0, 1fr)` }}
    >
      {panels[layout.order[0]!]}
      <Splitter label="Hoogte van het bovenste paneel" value={layout.top} min={20} max={70} direction={1} flat onChange={(top) => change({ top })} />
      {panels[layout.order[1]!]}
      <Splitter label="Breedte van het rechterpaneel" value={layout.side} min={25} max={65} direction={-1} onChange={(side) => change({ side })} />
      {panels[layout.order[2]!]}
    </div>
  );
}
