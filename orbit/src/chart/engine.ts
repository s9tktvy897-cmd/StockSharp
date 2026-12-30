import {
  AreaSeries, CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, type IChartApi, type ISeriesApi, LineSeries,
  LineStyle, type MouseEventParams, PriceScaleMode, type SeriesType, type Time, type UTCTimestamp, createChart,
  type SeriesMarker, type ISeriesMarkersPluginApi, createSeriesMarkers,
} from "lightweight-charts";
import { isIntraday } from "../../shared/market";
import { type Candle, type Trade, applyTrade, bucketStart, inRegularSession } from "../lib/candles";
import { type Anchor, type Drawing, type DrawingKind } from "../lib/drawings";
import { HOME_ZONE, compact, num, pct, price } from "../lib/format";
import { ema, macd, rsi } from "../lib/indicators";
import { type VwapPoint, anchoredVwap, distancePct, periodVwap, volumeProfile } from "../lib/vwap";
import type { ChartConfig } from "./config";
import { Overlay } from "./overlay";

const C = {
  up: "#3ad490", down: "#ff6b78", ink: "#a3b4c8", grid: "rgba(140,175,215,0.07)", edge: "rgba(140,175,215,0.22)",
  main: "#7fd4ff", compare: "#f5a524", ema: ["#f5a524", "#7fd4ff", "#c79bff"], vwap: "#ffffff", band: "rgba(223,233,245,0.42)",
  rsi: "#c79bff", clear: "rgba(0,0,0,0)",
};
const EMAS = [20, 50, 200] as const;
export type LegendItem = { label: string; value: string; color?: string; dir?: "up" | "down" };
export type Mark = { time: number; above: boolean; color: string; text?: string };
type Value = { time: number; value?: number; color?: string };
type Layer = {
  series: ISeriesApi<SeriesType>;
  points(candles: Candle[]): Value[];
  legend?(v: Value | undefined, c: Candle): LegendItem;
  latest: Value[];
};
type Events = {
  onLegend(items: LegendItem[]): void;
  onDraw(drawing: Drawing): void;
  onSelect(id: string | null): void;
  onNotice(text: string | null): void;
};

const sec = (ms: number) => (ms / 1000) as UTCTimestamp;
const formats = new Map<string, Intl.DateTimeFormat>();
/** Daily and longer candles stand for a date, so they must not shift with the time zone. */
function label(time: Time, daily: boolean, options: Intl.DateTimeFormatOptions): string {
  const key = `${daily}${JSON.stringify(options)}`;
  let f = formats.get(key);
  if (!f) formats.set(key, (f = new Intl.DateTimeFormat("nl-NL", { timeZone: daily ? "UTC" : HOME_ZONE, ...options })));
  return f.format((time as number) * 1000);
}
const TICKS: Intl.DateTimeFormatOptions[] = [
  { year: "numeric" }, { month: "short" }, { day: "numeric", month: "short" }, { hour: "2-digit", minute: "2-digit" }, { hour: "2-digit", minute: "2-digit", second: "2-digit" },
];

/** The live chart without React around it: prices arrive many times a second. */
export class ChartEngine {
  private readonly chart: IChartApi;
  private readonly main: ISeriesApi<SeriesType>;
  private readonly markers: ISeriesMarkersPluginApi<Time>;
  private compare: ISeriesApi<"Line"> | null = null;
  private layers: Layer[] = [];
  private anchors: Layer[] = [];
  private readonly overlay = new Overlay();
  private candles: Candle[] = [];
  private tool: DrawingKind | null = null;
  private frame = 0;
  private lastLayers = 0;
  private hover: number | null = null;
  private fitted = false;
  private readonly daily: boolean;
  private readonly config: ChartConfig;
  private readonly events: Events;

  constructor(element: HTMLElement, config: ChartConfig, comparing: boolean, events: Events) {
    this.config = config;
    this.events = events;
    this.daily = !isIntraday(config.tf);
    const touch = matchMedia("(pointer: coarse)").matches;
    this.chart = createChart(element, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "rgba(0,0,0,0)" }, textColor: C.ink, fontFamily: '"Iosevka", monospace', fontSize: 12,
        attributionLogo: false, panes: { separatorColor: C.edge, separatorHoverColor: "rgba(245,165,36,0.3)" },
      },
      grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: C.edge, labelBackgroundColor: "#22344b" }, horzLine: { color: C.edge, labelBackgroundColor: "#22344b" } },
      rightPriceScale: { borderColor: C.edge, mode: comparing ? PriceScaleMode.Percentage : PriceScaleMode.Normal, scaleMargins: { top: 0.12, bottom: config.volume ? 0.2 : 0.06 } },
      timeScale: {
        borderColor: C.edge, timeVisible: !this.daily, secondsVisible: false, rightOffset: 4, minBarSpacing: 0.6,
        tickMarkFormatter: (time: Time, type: number) => label(time, this.daily, TICKS[type] ?? TICKS[3]!),
      },
      localization: {
        locale: "nl-NL", percentageFormatter: (v: number) => pct(v),
        timeFormatter: (time: Time) => label(time, this.daily, this.daily ? { weekday: "short", day: "numeric", month: "short", year: "numeric" } : { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
      },
      // On a phone a vertical swipe scrolls the page.
      handleScroll: { vertTouchDrag: !touch },
    });
    const priceFormat = { type: "custom" as const, // The room for the volume under the prices would otherwise get negative prices on the scale.
      formatter: (v: number) => (v < 0 ? "" : price(v)), minMove: 0.01 };
    if (comparing || config.style === "lijn") this.main = this.chart.addSeries(LineSeries, { color: C.main, lineWidth: 2, priceFormat });
    else if (config.style === "vlak") this.main = this.chart.addSeries(AreaSeries, { lineColor: C.main, topColor: "rgba(127,212,255,0.26)", bottomColor: "rgba(127,212,255,0.01)", lineWidth: 2, priceFormat });
    else this.main = this.chart.addSeries(CandlestickSeries, { upColor: C.up, downColor: C.down, borderVisible: false, wickUpColor: C.up, wickDownColor: C.down, priceFormat });
    this.main.attachPrimitive(this.overlay);
    this.markers = createSeriesMarkers(this.main, []);
    if (comparing) this.compare = this.chart.addSeries(LineSeries, { color: C.compare, lineWidth: 2, priceFormat });
    this.build(comparing);
    this.chart.subscribeCrosshairMove(this.onMove);
    this.chart.subscribeClick(this.onClick);
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.chart.remove();
  }

  private line(options: object, pane: number, points: Layer["points"], legend?: Layer["legend"]): ISeriesApi<SeriesType> {
    const series = this.chart.addSeries(LineSeries, { lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...options }, pane) as ISeriesApi<SeriesType>;
    this.layers.push({ series, points, latest: [], ...(legend ? { legend } : {}) });
    return series;
  }

  private build(comparing: boolean): void {
    const { config } = this;
    const closes = (cs: Candle[]) => cs.map((c) => c.close);
    const join = (cs: Candle[], values: (number | null | undefined)[], color?: (i: number) => string): Value[] =>
      cs.map((c, i) => (values[i] == null ? { time: c.time } : { time: c.time, value: values[i]!, ...(color ? { color: color(i) } : {}) }));

    if (config.volume) {
      const series = this.chart.addSeries(HistogramSeries, { priceScaleId: "volume", priceLineVisible: false, lastValueVisible: false, priceFormat: { type: "custom", formatter: compact, minMove: 1 } });
      series.priceScale().applyOptions({ scaleMargins: { top: 0.83, bottom: 0 } });
      this.layers.push({
        series: series as ISeriesApi<SeriesType>, latest: [],
        points: (cs) => join(cs, cs.map((c) => c.volume), (i) => (cs[i]!.close >= cs[i]!.open ? "rgba(58,212,144,0.32)" : "rgba(255,107,120,0.32)")),
        legend: (v) => ({ label: "Vol", value: compact(v?.value) }),
      });
    }
    if (config.ema && !comparing)
      EMAS.forEach((length, i) =>
        this.line({ color: C.ema[i] }, 0, (cs) => join(cs, ema(closes(cs), length)), (v) => ({ label: `EMA ${length}`, value: price(v?.value), color: C.ema[i]! })));
    if (config.vwap !== "uit" && !this.daily && !comparing) {
      const period = config.vwap;
      const points = (cs: Candle[], offset: number, color: string): Value[] => {
        const list = periodVwap(cs, period);
        // The first period usually started before the history did, so its VWAP would be wrong.
        const starts = list.flatMap((_, i) => (i > 0 && isNewPeriod(list, i, period) ? [i] : []));
        const from = starts[0] ?? list.length;
        const fresh = new Set(starts);
        // A piece of line takes the colour of the point it leaves, so the jump to a new period stays hidden.
        return list.slice(from).map((p, i) => ({ time: p.time, value: p.vwap + offset * p.sd, color: fresh.has(i + from + 1) ? C.clear : color }));
      };
      const name = { day: "dag", week: "week", month: "maand" }[period];
      for (const offset of [1, -1, 2, -2])
        this.line({ lineStyle: Math.abs(offset) === 1 ? LineStyle.Dashed : LineStyle.Dotted }, 0, (cs) => points(cs, offset, C.band));
      this.line({ lineWidth: 2 }, 0, (cs) => {
        const result = points(cs, 0, C.vwap);
        this.events.onNotice(result.length === 0 && cs.length > 0 ? `De historie bij dit tijdvak is te kort voor de VWAP per ${name}. Kies een groter tijdvak.` : null);
        return result;
      }, (v, c) => ({ label: `VWAP ${name}`, value: v?.value ? `${price(v.value)} (${pct(distancePct(c.close, v.value))})` : "–" }));
    }
    let pane = 1;
    if (config.rsi) {
      const at = pane++;
      const series = this.line({ color: C.rsi, priceFormat: { type: "custom", formatter: (v: number) => num(v, 0), minMove: 1 }, autoscaleInfoProvider: () => ({ priceRange: { minValue: 10, maxValue: 90 } }) }, at,
        (cs) => join(cs, rsi(closes(cs))), (v) => ({ label: "RSI 14", value: num(v?.value, 1), color: C.rsi }));
      for (const level of [30, 70]) series.createPriceLine({ price: level, color: C.edge, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: "" });
    }
    if (config.macd) {
      const at = pane++;
      const small = { type: "custom" as const, formatter: (v: number) => num(v, 2), minMove: 0.01 };
      const bars = this.chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false, priceFormat: small }, at);
      this.layers.push({
        series: bars as ISeriesApi<SeriesType>, latest: [],
        points: (cs) => { const m = macd(closes(cs)); return join(cs, m.map((x) => x.histogram), (i) => ((m[i]!.histogram ?? 0) >= 0 ? "rgba(58,212,144,0.5)" : "rgba(255,107,120,0.5)")); },
      });
      this.line({ color: C.main, priceFormat: small }, at, (cs) => join(cs, macd(closes(cs)).map((m) => m.macd)), (v) => ({ label: "MACD", value: num(v?.value), color: C.main }));
      this.line({ color: C.compare, priceFormat: small }, at, (cs) => join(cs, macd(closes(cs)).map((m) => m.signal)), (v) => ({ label: "Signaal", value: num(v?.value), color: C.compare }));
    }
    this.chart.panes().forEach((p, i) => p.setStretchFactor(i === 0 ? 4 : 1));
  }

  /** Replaces the history. The view stays where it was, except the first time. */
  setCandles(candles: Candle[]): void {
    this.candles = candles;
    this.overlay.times = candles.map((c) => c.time);
    this.main.setData(candles.map((c) => this.bar(c)));
    this.drawLayers(true);
    this.setProfile();
    if (!this.fitted && candles.length > 0) {
      this.fitted = true;
      this.chart.timeScale().setVisibleLogicalRange({ from: candles.length - Math.min(140, candles.length), to: candles.length + 4 });
    }
    this.legend();
  }
  setCompare(symbolCandles: Candle[]): void {
    const known = new Set(this.overlay.times);
    this.compare?.setData(symbolCandles.filter((c) => known.has(c.time)).map((c) => ({ time: sec(c.time), value: c.close })));
  }
  get range() {
    return this.chart.timeScale().getVisibleLogicalRange();
  }
  set range(range) {
    if (!range || this.candles.length === 0) return;
    this.fitted = true;
    this.chart.timeScale().setVisibleLogicalRange(range);
  }

  private bar(c: Candle) {
    return this.main.seriesType() === "Candlestick" ? { time: sec(c.time), open: c.open, high: c.high, low: c.low, close: c.close } : { time: sec(c.time), value: c.close };
  }

  /** `today` supplies the real opening when the running day is not in the history yet. */
  addTrades(trades: readonly Trade[], today: { open: number | null; high: number | null; low: number | null } | undefined): void {
    if (this.candles.length === 0) return;
    let added = false;
    for (const trade of trades) {
      if ((this.daily || !this.config.extended) && !inRegularSession(trade.time)) continue;
      const count = this.candles.length;
      if (this.daily && bucketStart(trade.time, this.config.tf) > this.candles[count - 1]!.time && !today?.open) continue;
      const candle = applyTrade(this.candles, trade, this.config.tf);
      if (!candle || this.candles.length === count) continue;
      added = true;
      if (this.daily && today?.open) {
        candle.open = today.open;
        candle.high = Math.max(candle.high, today.high ?? 0);
        candle.low = Math.min(candle.low, today.low ?? Infinity);
      }
    }
    if (added) {
      this.overlay.times = this.candles.map((c) => c.time);
      this.main.setData(this.candles.map((c) => this.bar(c)));
      this.drawLayers(true);
    }
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const last = this.candles.at(-1)!;
      this.main.update(this.bar(last));
      if (Date.now() - this.lastLayers > 1000) this.drawLayers(false);
      this.legend();
    });
  }

  private drawLayers(all: boolean): void {
    this.lastLayers = Date.now();
    for (const layer of [...this.layers, ...this.anchors]) {
      layer.latest = layer.points(this.candles);
      const bars = (all ? layer.latest : layer.latest.slice(-1)).map((v) => ({ ...v, time: sec(v.time) }));
      if (all) layer.series.setData(bars as never);
      else if (bars[0]) layer.series.update(bars[0] as never);
    }
  }
  private setProfile(): void {
    // Of the latest 240 candles, which is about what fits on the screen.
    this.overlay.profile = this.config.profile ? volumeProfile(this.candles.slice(-240)) : [];
    this.overlay.redraw();
  }

  setMarks(marks: readonly Mark[]): void {
    const list: SeriesMarker<Time>[] = [];
    for (const m of marks) {
      const time = this.overlay.times.findLast((t) => t <= m.time);
      if (time === undefined || (time === this.overlay.times.at(-1) && m.time - time > 40 * 86_400_000)) continue;
      list.push({ time: sec(time), position: m.above ? "aboveBar" : "belowBar", shape: "circle", color: m.color, size: 0.8, ...(m.text ? { text: m.text } : {}) });
    }
    this.markers.setMarkers(list.sort((a, b) => (a.time as number) - (b.time as number)));
  }

  // --- Drawings
  setTool(tool: DrawingKind | null): void {
    this.tool = tool;
    this.overlay.draft = null;
    this.overlay.redraw();
  }
  setDrawings(drawings: Drawing[], selected: string | null): void {
    this.overlay.drawings = drawings;
    this.overlay.selected = selected;
    for (const layer of this.anchors) this.chart.removeSeries(layer.series);
    this.anchors = (this.daily && this.config.tf !== "1D" ? [] : drawings).filter((d) => d.kind === "anchor").map((d) => {
      const series = this.chart.addSeries(LineSeries, { color: C.compare, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      return {
        series: series as ISeriesApi<SeriesType>, latest: [],
        points: (cs) => (cs.length > 0 && d.points[0]!.time >= cs[0]!.time ? anchoredVwap(cs, d.points[0]!.time).map((p) => ({ time: p.time, value: p.vwap })) : []),
        legend: (v, c) => ({ label: "Verankerde VWAP", value: v?.value ? `${price(v.value)} (${pct(distancePct(c.close, v.value))})` : "–", color: C.compare }),
      } satisfies Layer;
    });
    if (this.candles.length > 0) this.drawLayers(true);
    this.overlay.redraw();
    this.legend();
  }

  private anchorAt(p: MouseEventParams): Anchor | null {
    if (!p.point || (p.paneIndex ?? 0) !== 0) return null;
    const value = this.main.coordinateToPrice(p.point.y);
    const index = this.chart.timeScale().coordinateToLogical(p.point.x);
    const times = this.overlay.times;
    if (value === null || index === null || times.length < 2) return null;
    const step = (times.at(-1)! - times[0]!) / (times.length - 1);
    const time = index < 0 ? times[0]! + index * step : index >= times.length ? times.at(-1)! + (index - times.length + 1) * step : times[index]!;
    return { time, price: value };
  }
  private readonly onClick = (p: MouseEventParams): void => {
    const at = this.anchorAt(p);
    if (!at) return;
    if (!this.tool) return this.events.onSelect(this.overlay.hit(p.point!.x, p.point!.y, this.chart.timeScale().width()));
    const draft = this.overlay.draft;
    const done = (points: Anchor[]) => {
      this.overlay.draft = null;
      this.events.onDraw({ id: crypto.randomUUID(), kind: this.tool!, points });
    };
    if (this.tool === "anchor") return done([{ ...at, time: Math.min(at.time, this.overlay.times.at(-1)!) }]);
    if (this.tool === "horizontal") return done([at]);
    if (draft) return done([draft.points[0]!, at]);
    this.overlay.draft = { id: "draft", kind: this.tool, points: [at, at] };
    this.overlay.redraw();
  };
  private readonly onMove = (p: MouseEventParams): void => {
    this.hover = typeof p.time === "number" ? p.time * 1000 : null;
    if (this.overlay.draft) {
      const at = this.anchorAt(p);
      if (at) this.overlay.draft = { ...this.overlay.draft, points: [this.overlay.draft.points[0]!, at] };
    }
    this.legend();
  };

  private legend(): void {
    const { candles, hover } = this;
    const at = hover === null ? candles.length - 1 : candles.findLastIndex((c) => c.time <= hover);
    const c = candles[at];
    if (!c) return this.events.onLegend([]);
    const before = candles[at - 1];
    const change = before ? (c.close / before.close - 1) * 100 : null;
    const items: LegendItem[] = [
      { label: "O", value: price(c.open) }, { label: "H", value: price(c.high) }, { label: "L", value: price(c.low) },
      { label: "S", value: `${price(c.close)} ${change === null ? "" : pct(change)}`.trim(), ...(change ? { dir: change > 0 ? "up" : "down" } : {}) },
    ];
    for (const layer of [...this.layers, ...this.anchors]) {
      if (!layer.legend) continue;
      const v = at === candles.length - 1 ? layer.latest.at(-1) : layer.latest.find((x) => x.time === c.time);
      items.push(layer.legend(v, c));
    }
    this.events.onLegend(items);
  }
}

const BUCKET = { day: "1D", week: "1W", month: "1M" } as const;
const isNewPeriod = (list: VwapPoint[], i: number, period: keyof typeof BUCKET): boolean =>
  bucketStart(list[i - 1]!.time, BUCKET[period]) !== bucketStart(list[i]!.time, BUCKET[period]);
