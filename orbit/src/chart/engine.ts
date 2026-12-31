import {
  AreaSeries, type AutoscaleInfo, CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, type IChartApi, type ISeriesApi, LastPriceAnimationMode, LineSeries,
  LineStyle, type MouseEventParams, PriceScaleMode, type SeriesType, type Time, type UTCTimestamp, createChart,
  type SeriesMarker, type ISeriesMarkersPluginApi, createSeriesMarkers,
} from "lightweight-charts";
import { isIntraday } from "../../shared/market";
import { type Candle, type Trade, applyTrade, bucketStart, inRegularSession } from "../lib/candles";
import { type Anchor, CLICKS, type Drawing, type DrawingKind, isPosition } from "../lib/drawings";
import { HOME_ZONE, compact, num, pct, price } from "../lib/format";
import { bollinger, ema, macd, rsi } from "../lib/indicators";
import { coneOf, keepOrder, snap, startPosition } from "../lib/position";
import { type VwapPoint, anchoredVwap, distancePct, periodVwap, volumeProfile } from "../lib/vwap";
import { COLOR, FONT, fade } from "./colors";
import type { ChartConfig } from "./config";
import { type Grip, Overlay } from "./overlay";

const C = {
  ...COLOR, main: "#f7f7f7", compare: COLOR.gold, ema: [COLOR.gold, "#7fa3b8", COLOR.violet], vwap: "#4da3ff", band: "rgba(77,163,255,0.4)", rsi: COLOR.violet,
};
/** Room to the right of the last candle: enough for the band when it is shown. */
const ROOM = { normal: 6, cone: 34 };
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
  onChange(drawing: Drawing): void;
  onNotice(text: string | null): void;
  /** The left edge comes near: time to fetch older candles. */
  onEdge(): void;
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
  /** The close as it is drawn; it glides to the real one. */
  private shown: number | null = null;
  private readonly seen = new ResizeObserver(() => this.fit());
  private readonly calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private lastLayers = 0;
  private hover: number | null = null;
  private fitted = false;
  private magnet = false;
  private grab: { grip: Grip; from: { index: number; price: number }; start: Drawing; moved: boolean; touch: boolean } | null = null;
  /** The click that ends a drag must not choose something else. */
  private skipClick = false;
  private readonly element: HTMLElement;
  private readonly touch = matchMedia("(pointer: coarse)").matches;
  private readonly daily: boolean;
  private readonly config: ChartConfig;
  private readonly events: Events;

  constructor(element: HTMLElement, config: ChartConfig, comparing: boolean, events: Events) {
    this.element = element;
    this.config = config;
    this.events = events;
    this.daily = !isIntraday(config.tf);
    this.chart = createChart(element, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "rgba(0,0,0,0)" }, textColor: C.ink, fontFamily: FONT, fontSize: 12,
        attributionLogo: false, panes: { separatorColor: C.edge, separatorHoverColor: fade("accent", 0.4) },
      },
      grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: C.edge, labelBackgroundColor: C.label }, horzLine: { color: C.edge, labelBackgroundColor: C.label } },
      rightPriceScale: { borderColor: C.edge, mode: comparing ? PriceScaleMode.Percentage : config.log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal, scaleMargins: { top: 0.12, bottom: config.volume ? 0.2 : 0.06 } },
      timeScale: {
        borderColor: C.edge, timeVisible: !this.daily, secondsVisible: false, rightOffset: this.room, minBarSpacing: 0.6,
        tickMarkFormatter: (time: Time, type: number) => label(time, this.daily, TICKS[type] ?? TICKS[3]!),
      },
      localization: {
        locale: "nl-NL", percentageFormatter: (v: number) => pct(v),
        timeFormatter: (time: Time) => label(time, this.daily, this.daily ? { weekday: "short", day: "numeric", month: "short", year: "numeric" } : { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
      },
      // On a phone a vertical swipe scrolls the page.
      ...this.handling(true),
      kineticScroll: { mouse: true, touch: true },
    });
    const priceFormat = { type: "custom" as const, // The room for the volume under the prices would otherwise get negative prices on the scale.
      formatter: (v: number) => (v < 0 ? "" : price(v)), minMove: 0.01 };
    // A soft light around the last point, each time a price arrives.
    const lastPriceAnimation = this.calm ? LastPriceAnimationMode.Disabled : LastPriceAnimationMode.OnDataUpdate;
    if (comparing || config.style === "lijn") this.main = this.chart.addSeries(LineSeries, { color: C.main, lineWidth: 2, priceFormat, lastPriceAnimation });
    else if (config.style === "vlak") this.main = this.chart.addSeries(AreaSeries, { lineColor: C.main, topColor: fade("accent", 0.2), bottomColor: fade("accent", 0), lineWidth: 2, priceFormat, lastPriceAnimation });
    else this.main = this.chart.addSeries(CandlestickSeries, { upColor: C.up, downColor: C.down, borderVisible: false, wickUpColor: C.up, wickDownColor: C.down, priceFormat });
    this.main.attachPrimitive(this.overlay);
    if (config.cone && !comparing) this.main.applyOptions({
      // The scale makes room for the band, which is not a series of its own.
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
        const own = original();
        const edges = this.overlay.cone.flatMap((c) => [c.low95, c.high95]);
        if (!own?.priceRange || edges.length === 0) return own;
        return { ...own, priceRange: { minValue: Math.min(own.priceRange.minValue, ...edges), maxValue: Math.max(own.priceRange.maxValue, ...edges) } };
      },
    });
    this.markers = createSeriesMarkers(this.main, []);
    if (comparing) this.compare = this.chart.addSeries(LineSeries, { color: C.compare, lineWidth: 2, priceFormat });
    this.build(comparing);
    this.seen.observe(element);
    this.chart.subscribeCrosshairMove(this.onMove);
    this.chart.subscribeClick(this.onClick);
    this.chart.timeScale().subscribeVisibleLogicalRangeChange(this.checkEdge);
    this.overlay.volumeBetween = (from, to) => this.candles.reduce((sum, c) => (c.time >= from && c.time <= to ? sum + c.volume : sum), 0);
    element.addEventListener("pointerdown", this.onDown, true);
    element.addEventListener("touchstart", this.onTouch, { capture: true, passive: false });
    element.addEventListener("pointermove", this.onHover);
  }
  private get room(): number {
    return this.config.cone ? ROOM.cone : ROOM.normal;
  }
  private handling(on: boolean) {
    return {
      // On a phone a vertical swipe scrolls the page.
      handleScroll: { mouseWheel: on, pressedMouseMove: on, horzTouchDrag: on, vertTouchDrag: on && !this.touch },
      handleScale: { mouseWheel: on, pinch: on, axisPressedMouseMove: { time: on, price: on }, axisDoubleClickReset: { time: on, price: on } },
    };
  }

  destroy(): void {
    this.seen.disconnect();
    cancelAnimationFrame(this.frame);
    this.element.removeEventListener("pointerdown", this.onDown, true);
    this.element.removeEventListener("touchstart", this.onTouch, true);
    this.element.removeEventListener("pointermove", this.onHover);
    this.release();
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
        points: (cs) => join(cs, cs.map((c) => c.volume), (i) => (cs[i]!.close >= cs[i]!.open ? fade("up", 0.3) : fade("down", 0.3))),
        legend: (v) => ({ label: "Vol", value: compact(v?.value) }),
      });
    }
    if (config.ema && !comparing)
      EMAS.forEach((length, i) =>
        this.line({ color: C.ema[i] }, 0, (cs) => join(cs, ema(closes(cs), length)), (v) => ({ label: `EMA ${length}`, value: price(v?.value), color: C.ema[i]! })));
    if (config.bands && !comparing) {
      const side = (key: "upper" | "middle" | "lower", options: object, legend?: Layer["legend"]) =>
        this.line({ color: fade("soft", 0.75), ...options }, 0, (cs) => join(cs, bollinger(closes(cs)).map((b) => b?.[key])), legend);
      side("upper", {}, (v) => ({ label: "Bollinger boven", value: price(v?.value), color: COLOR.soft }));
      side("middle", { lineStyle: LineStyle.Dotted });
      side("lower", {}, (v) => ({ label: "onder", value: price(v?.value), color: COLOR.soft }));
    }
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
      }, (v, c) => ({ label: `VWAP ${name}`, value: v?.value ? `${price(v.value)} (${pct(distancePct(c.close, v.value))})` : "–", color: C.vwap }));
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
        points: (cs) => { const m = macd(closes(cs)); return join(cs, m.map((x) => x.histogram), (i) => ((m[i]!.histogram ?? 0) >= 0 ? fade("up", 0.55) : fade("down", 0.55))); },
      });
      this.line({ color: C.main, priceFormat: small }, at, (cs) => join(cs, macd(closes(cs)).map((m) => m.macd)), (v) => ({ label: "MACD", value: num(v?.value), color: C.main }));
      this.line({ color: C.compare, priceFormat: small }, at, (cs) => join(cs, macd(closes(cs)).map((m) => m.signal)), (v) => ({ label: "Signaal", value: num(v?.value), color: C.compare }));
    }
    this.chart.panes().forEach((p, i) => p.setStretchFactor(i === 0 ? 4 : 1));
  }

  /** Half a screen early, so the past is there before someone reaches it. */
  private readonly checkEdge = (): void => {
    const { range } = this;
    if (this.fitted && range && range.from < (range.to - range.from) / 2) this.events.onEdge();
  };

  /** Replaces the history. The view stays where it was, except the first time. */
  setCandles(candles: Candle[]): void {
    // An older piece moves every candle to a higher number; the same prices stay on the screen.
    const first = this.candles[0]?.time;
    const moved = first === undefined ? 0 : Math.max(0, candles.findIndex((c) => c.time >= first));
    const { range } = this;
    this.candles = candles;
    this.shown = null;
    this.overlay.times = candles.map((c) => c.time);
    this.overlay.cone = this.config.cone ? coneOf(candles) : [];
    this.main.setData(candles.map((c) => this.bar(c)));
    this.drawLayers(true);
    this.setProfile();
    if (moved > 0 && range && this.fitted && this.element.clientWidth > 0) this.chart.timeScale().setVisibleLogicalRange({ from: range.from + moved, to: range.to + moved });
    this.fit();
    this.legend();
    this.checkEdge();
  }
  /** Shows the latest candles once. A chart without width, on a hidden part of the phone, would forget the choice, so it waits. */
  private readonly fit = (): void => {
    const count = this.candles.length;
    if (this.fitted || count === 0 || this.element.clientWidth === 0) return;
    this.fitted = true;
    this.chart.timeScale().setVisibleLogicalRange({ from: count - Math.min(this.element.clientWidth < 500 ? 70 : 140, count), to: count + this.room });
  };
  setCompare(symbolCandles: Candle[]): void {
    const known = new Set(this.overlay.times);
    this.compare?.setData(symbolCandles.filter((c) => known.has(c.time)).map((c) => ({ time: sec(c.time), value: c.close })));
  }
  get range() {
    return this.chart.timeScale().getVisibleLogicalRange();
  }
  set range(range) {
    if (!range || this.candles.length === 0 || this.element.clientWidth === 0) return;
    this.fitted = true;
    const end = this.candles.length;
    // Makes room for the band when it was just switched on while looking at the latest candles.
    const more = this.config.cone && range.to >= end - 3 && range.to < end + ROOM.cone - 2 ? end + ROOM.cone - range.to : 0;
    this.chart.timeScale().setVisibleLogicalRange({ from: range.from + more, to: range.to + more });
  }

  private bar(c: Candle) {
    return this.main.seriesType() === "Candlestick" ? { time: sec(c.time), open: c.open, high: c.high, low: c.low, close: c.close } : { time: sec(c.time), value: c.close };
  }

  /** `today` supplies the real opening when the running day is not in the history yet. */
  addTrades(trades: readonly Trade[], today: { open: number | null; high: number | null; low: number | null } | undefined): void {
    if (this.candles.length === 0) return;
    this.shown ??= this.candles.at(-1)!.close;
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
    if (added) this.shown = null;
    if (!this.frame) this.frame = requestAnimationFrame(this.glide);
  }
  /** Moves the drawn price a part of the way each frame, so a trade slides in instead of jumping. */
  private readonly glide = (): void => {
    this.frame = 0;
    const last = this.candles.at(-1)!;
    const from = this.shown ?? last.close;
    const gap = last.close - from;
    const arrived = this.calm || Math.abs(gap) < Math.max(0.002, last.close * 1e-5);
    this.shown = arrived ? last.close : from + gap * 0.22;
    this.main.update(this.bar({ ...last, close: this.shown }));
    if (arrived || Date.now() - this.lastLayers > 1000) {
      if (Date.now() - this.lastLayers > 1000) this.drawLayers(false);
      this.legend();
    }
    if (!arrived) this.frame = requestAnimationFrame(this.glide);
  };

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
  setMagnet(on: boolean): void {
    this.magnet = on;
  }
  setHidden(hidden: boolean): void {
    this.overlay.hidden = hidden;
    this.overlay.redraw();
  }
  setDrawings(drawings: Drawing[], selected: string | null): void {
    // New prices may arrive while a drawing is being moved; the hand goes first.
    if (!this.grab) this.overlay.drawings = drawings;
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

  private get step(): number {
    const { times } = this.overlay;
    return times.length < 2 ? 0 : (times.at(-1)! - times[0]!) / (times.length - 1);
  }
  private timeAt(index: number): number {
    const { times } = this.overlay;
    const last = times.length - 1;
    return index < 0 ? times[0]! + index * this.step : index > last ? times[last]! + (index - last) * this.step : times[Math.round(index)]!;
  }
  private indexAt(x: number): number | null {
    return this.chart.timeScale().coordinateToLogical(x);
  }
  private anchorAt(point: { x: number; y: number } | undefined, pane = 0): Anchor | null {
    if (!point || pane !== 0) return null;
    const value = this.main.coordinateToPrice(point.y);
    const index = this.indexAt(point.x);
    if (value === null || index === null || this.overlay.times.length < 2) return null;
    const near = this.main.coordinateToPrice(point.y + 14);
    const reach = this.magnet && near !== null ? Math.abs(near - value) : 0;
    return { time: this.timeAt(index), price: reach > 0 ? snap(value, this.candles[Math.round(index)], reach) : value };
  }
  private readonly onClick = (p: MouseEventParams): void => {
    if (this.skipClick) return;
    const at = this.anchorAt(p.point, p.paneIndex);
    if (!at) return;
    const { tool } = this;
    if (!tool) return this.events.onSelect(this.overlay.hit(p.point!.x, p.point!.y, this.chart.timeScale().width(), this.touch ? 16 : 9));
    const finish = (points: Anchor[]) => {
      this.overlay.draft = null;
      this.events.onDraw({ id: crypto.randomUUID(), kind: tool, points });
    };
    if (tool === "anchor") return finish([{ ...at, time: Math.min(at.time, this.overlay.times.at(-1)!) }]);
    if (isPosition(tool)) return finish(startPosition(tool, at, this.candles, this.step));
    const placed = [...(this.overlay.draft?.points.slice(0, -1) ?? []), at];
    if (placed.length === CLICKS[tool]) return finish(placed);
    this.overlay.draft = { id: "draft", kind: tool, points: [...placed, at] };
    this.overlay.redraw();
  };
  private readonly onMove = (p: MouseEventParams): void => {
    this.hover = typeof p.time === "number" ? p.time * 1000 : null;
    const { draft } = this.overlay;
    if (draft) {
      const at = this.anchorAt(p.point, p.paneIndex);
      if (at) this.overlay.draft = { ...draft, points: [...draft.points.slice(0, -1), at] };
    }
    this.legend();
  };

  // --- Moving a drawing with the mouse or a finger
  private gripAt(e: PointerEvent): { grip: Grip | null; x: number; y: number } {
    const box = this.element.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top];
    const inside = x < this.chart.timeScale().width() && y < this.chart.panes()[0]!.getHeight();
    return { x, y, grip: inside && !this.tool ? this.overlay.grip(x, y, this.chart.timeScale().width(), e.pointerType !== "mouse") : null };
  }
  private readonly onHover = (e: PointerEvent): void => {
    if (e.pointerType === "mouse" && !this.grab) this.element.toggleAttribute("data-grip", this.gripAt(e).grip !== null);
  };
  private readonly onDown = (e: PointerEvent): void => {
    if (e.button !== 0 || this.grab) return;
    const { grip, x, y } = this.gripAt(e);
    const start = grip && this.overlay.drawings.find((d) => d.id === grip.id);
    const [index, value] = [this.indexAt(x), this.main.coordinateToPrice(y)];
    if (!grip || !start || index === null || value === null) return;
    this.grab = { grip, start, from: { index, price: value }, moved: false, touch: e.pointerType !== "mouse" };
    this.chart.applyOptions(this.handling(false));
    window.addEventListener("pointermove", this.onDrag);
    window.addEventListener("pointerup", this.onDrop);
    window.addEventListener("pointercancel", this.onDrop);
  };
  /** Keeps the page from scrolling along with the drawing. */
  private readonly onTouch = (e: TouchEvent): void => {
    if (this.grab?.touch) e.preventDefault();
  };
  private readonly onDrag = (e: PointerEvent): void => {
    if (!this.grab) return;
    const { grip, start, from } = this.grab;
    const box = this.element.getBoundingClientRect();
    const point = { x: e.clientX - box.left, y: e.clientY - box.top };
    const [index, value, at] = [this.indexAt(point.x), this.main.coordinateToPrice(point.y), this.anchorAt(point)];
    if (index === null || value === null || !at) return;
    if (index === from.index && Math.abs(value - from.price) < 1e-9) return;
    this.grab.moved = true;
    const shift = Math.round(index - from.index) * this.step;
    let points = start.points.map((p, i) =>
      grip.point === -1 ? { time: p.time + shift, price: p.price + value - from.price } : i === grip.point ? at : p);
    // The left side of a position belongs to its entry, so the stop only moves up and down.
    if (isPosition(start.kind)) points = keepOrder(start.kind, points, this.step);
    if (start.kind === "anchor") points = points.map((p) => ({ ...p, time: Math.min(p.time, this.overlay.times.at(-1)!) }));
    if (points.some((p) => p.price <= 0)) return;
    const moved = { ...start, points };
    this.overlay.drawings = this.overlay.drawings.map((d) => (d.id === start.id ? moved : d));
    this.overlay.selected = start.id;
    this.overlay.redraw();
  };
  private readonly onDrop = (): void => {
    const { grab } = this;
    this.release();
    if (!grab?.moved) return;
    this.skipClick = true;
    setTimeout(() => (this.skipClick = false), 60);
    const drawing = this.overlay.drawings.find((d) => d.id === grab.start.id);
    this.events.onSelect(grab.start.id);
    if (drawing) this.events.onChange(drawing);
  };
  private release(): void {
    window.removeEventListener("pointermove", this.onDrag);
    window.removeEventListener("pointerup", this.onDrop);
    window.removeEventListener("pointercancel", this.onDrop);
    if (this.grab) this.chart.applyOptions(this.handling(true));
    this.grab = null;
  }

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
