import type { IPrimitivePaneRenderer, ISeriesPrimitive, SeriesAttachedParameter, Time } from "lightweight-charts";
import { type Anchor, type Drawing, distanceTo, fibPrices, isPosition, timeToIndex } from "../lib/drawings";
import { compact, num, pct, price, signed } from "../lib/format";
import { type ConePoint, planOf } from "../lib/position";
import type { ProfileRow } from "../lib/vwap";
import { COLOR, FONT, fade } from "./colors";

type Target = Parameters<IPrimitivePaneRenderer["draw"]>[0];
type Spot = [number, number];
type Line = { a: Spot; b: Spot; label?: string };
type Context = CanvasRenderingContext2D;
/** `point` -1 means the whole drawing. */
export type Grip = { id: string; point: number };

/** Draws the user's drawings, the volume profile and the band on top of the price, and tells what is under the pointer. */
export class Overlay implements ISeriesPrimitive<Time> {
  drawings: Drawing[] = [];
  draft: Drawing | null = null;
  selected: string | null = null;
  hidden = false;
  profile: ProfileRow[] = [];
  cone: ConePoint[] = [];
  times: readonly number[] = [];
  /** Volume traded between two moments, for the measuring tool. */
  volumeBetween: (from: number, to: number) => number = () => 0;
  private at: SeriesAttachedParameter<Time> | null = null;

  attached(parameter: SeriesAttachedParameter<Time>): void {
    this.at = parameter;
  }
  detached(): void {
    this.at = null;
  }
  redraw(): void {
    this.at?.requestUpdate();
  }
  paneViews() {
    return [{ zOrder: () => "top" as const, renderer: () => ({ draw: (target: Target) => this.draw(target) }) }];
  }

  private xOf(index: number): number | null {
    // The library only knows whole candles and answers 0 for a place in between.
    const whole = Math.floor(index);
    const scale = this.at?.chart.timeScale();
    const [a, b] = [scale?.logicalToCoordinate(whole as never) ?? null, scale?.logicalToCoordinate((whole + 1) as never) ?? null];
    return a === null || b === null ? null : a + (b - a) * (index - whole);
  }
  x(time: number): number | null {
    const index = timeToIndex(this.times, time);
    return index === null ? null : this.xOf(index);
  }
  private y(value: number): number | null {
    return this.at?.series.priceToCoordinate(value) ?? null;
  }
  private spot(a: Anchor): Spot | null {
    const [x, y] = [this.x(a.time), this.y(a.price)];
    return x === null || y === null ? null : [x, y];
  }
  private bars(d: Drawing): number {
    const [a, b] = [timeToIndex(this.times, d.points[0]!.time), timeToIndex(this.times, d.points[1]!.time)];
    return a === null || b === null ? 0 : Math.round(b - a);
  }

  /** Line pieces of a drawing on the screen, with their labels. */
  private lines(d: Drawing, width: number): Line[] {
    const [a, b, c] = d.points.map((p) => this.spot(p));
    if (!a) return [];
    if (d.kind === "horizontal") return [{ a: [0, a[1]], b: [width, a[1]], label: price(d.points[0]!.price) }];
    if (d.kind === "anchor") return [{ a: [a[0], a[1] - 9], b: [a[0], a[1] + 9], label: "VWAP vanaf hier" }];
    if (!b) return [];
    if (d.kind === "trend" || d.kind === "forecast") return [{ a, b }];
    if (d.kind === "ray") {
      const dx = b[0] - a[0];
      const far = dx === 0 ? 1 : Math.max(1, ((dx > 0 ? width : 0) - a[0]) / dx);
      return [{ a, b: dx === 0 ? [a[0], b[1] > a[1] ? 9999 : -9999] : [a[0] + dx * far, a[1] + (b[1] - a[1]) * far] }];
    }
    if (d.kind === "channel") {
      if (!c) return [{ a, b }];
      // The third point sets the height of the second line, measured straight below or above it.
      const share = b[0] === a[0] ? 0 : (c[0] - a[0]) / (b[0] - a[0]);
      const shift = c[1] - (a[1] + (b[1] - a[1]) * share);
      return [{ a, b }, { a: [a[0], a[1] + shift], b: [b[0], b[1] + shift] }];
    }
    if (d.kind === "fib") {
      const levels = fibPrices(d.points[0]!.price, d.points[1]!.price).flatMap(({ level, price: p }): Line[] => {
        const y = this.y(p);
        return y === null ? [] : [{ a: [Math.min(a[0], b[0]), y], b: [width, y], label: `${num(level * 100, 1)}%  ${price(p)}` }];
      });
      return [{ a, b }, ...levels];
    }
    if (isPosition(d.kind)) return c ? [a, b, c].map(([, y]): Line => ({ a: [a[0], y], b: [b[0], y] })) : [];
    // A rectangle, and the measured area.
    return [{ a, b: [b[0], a[1]] }, { a: [b[0], a[1]], b }, { a: b, b: [a[0], b[1]] }, { a: [a[0], b[1]], b: a }];
  }

  /** The places at which a drawing can be pulled, in the order of its points. */
  private grips(d: Drawing): (Spot | null)[] {
    return d.points.map((p) => this.spot(p));
  }
  private covers(d: Drawing, x: number, y: number): boolean {
    if (d.kind !== "rect" && d.kind !== "measure" && !isPosition(d.kind)) return false;
    const spots = this.grips(d).filter((s) => s !== null);
    const [xs, ys] = [spots.map((s) => s[0]), spots.map((s) => s[1])];
    return x >= Math.min(...xs) && x <= Math.max(...xs) && y >= Math.min(...ys) && y <= Math.max(...ys);
  }

  hit(x: number, y: number, width: number, reach = 9): string | null {
    if (this.hidden) return null;
    let best: { id: string; far: number } | null = null;
    for (const d of this.drawings) {
      if (this.covers(d, x, y) && (!best || best.far >= reach)) best = { id: d.id, far: reach };
      for (const { a, b } of this.lines(d, width)) {
        const far = distanceTo(x, y, a, b);
        if (far < reach && (!best || far < best.far)) best = { id: d.id, far };
      }
    }
    return best?.id ?? null;
  }
  /** What the pointer takes hold of: a point of the chosen drawing first, otherwise a whole drawing. */
  grip(x: number, y: number, width: number, touch: boolean): Grip | null {
    if (this.hidden) return null;
    const chosen = this.drawings.find((d) => d.id === this.selected);
    if (chosen) {
      const far = this.grips(chosen).map((s) => (s ? Math.hypot(s[0] - x, s[1] - y) : Infinity));
      const point = far.indexOf(Math.min(...far));
      if (far[point]! < (touch ? 26 : 11)) return { id: chosen.id, point };
    }
    const id = this.hit(x, y, width, touch ? 16 : 7);
    // On a touch screen a drawing must be chosen first, so that scrolling does not move it by accident.
    return id && (!touch || id === this.selected) ? { id, point: -1 } : null;
  }

  private draw(target: Target): void {
    target.useMediaCoordinateSpace(({ context, mediaSize: { width, height } }) => {
      const c = context as Context;
      c.lineJoin = c.lineCap = "round";
      this.drawProfile(c, width);
      this.drawCone(c, width, height);
      if (this.hidden) return;
      for (const d of [...this.drawings, ...(this.draft ? [this.draft] : [])]) {
        const chosen = d.id === this.selected || d === this.draft;
        c.lineWidth = chosen ? 2 : 1.5;
        c.strokeStyle = c.fillStyle = chosen ? COLOR.soft : COLOR.accent;
        c.font = `500 12px ${FONT}`;
        c.textAlign = "left";
        if (isPosition(d.kind)) this.drawPosition(c, d, width, height);
        else if (d.kind === "forecast") this.drawForecast(c, d, width, height);
        else this.drawLines(c, d, width, height);
        if (chosen) for (const s of this.grips(d)) if (s) dot(c, s);
      }
    });
  }

  private drawProfile(c: Context, width: number): void {
    const top = Math.max(0, ...this.profile.map((r) => r.volume));
    for (const row of top > 0 ? this.profile : []) {
      const [from, to] = [this.y(row.from), this.y(row.to)];
      if (from === null || to === null) continue;
      const size = (row.volume / top) * Math.min(160, width * 0.22);
      c.fillStyle = row.volume === top ? "rgba(255,194,102,0.4)" : fade("soft", 0.17);
      c.beginPath();
      c.roundRect(width - size, to, size, Math.max(1, from - to - 1), [3, 0, 0, 3]);
      c.fill();
    }
  }

  private drawCone(c: Context, width: number, height: number): void {
    const start = this.times.length - 1;
    const first = this.cone[0];
    if (!first || start < 0) return;
    const spots = (key: "low95" | "low68" | "high68" | "high95") => this.cone.flatMap((p): Spot[] => {
      const [x, y] = [this.xOf(start + p.bars), this.y(p[key])];
      return x === null || y === null ? [] : [[x, y]];
    });
    const [x0, tail] = [this.xOf(start), this.cone.at(-1)!];
    const labels: { text: string; y: number }[] = [];
    let right = 0;
    for (const [low, high, alpha, share] of [["low95", "high95", 0.1, "95%"], ["low68", "high68", 0.2, "68%"]] as const) {
      const [below, above] = [spots(low), spots(high)];
      if (x0 === null || below.length < 2 || above.length !== below.length) return;
      const end = above.at(-1)![0];
      const paint = c.createLinearGradient(x0, 0, end, 0);
      paint.addColorStop(0, fade("accent", alpha * 0.4));
      paint.addColorStop(1, fade("accent", alpha * 1.6));
      c.beginPath();
      trace(c, above);
      for (const s of below.reverse()) c.lineTo(...s);
      c.closePath();
      c.fillStyle = paint;
      c.fill();
      right = end;
      labels.push({ text: `${share}  ${price(tail[high])}`, y: above.at(-1)![1] - 5 }, { text: `${share}  ${price(tail[low])}`, y: below[0]![1] + 14 });
    }
    if (right > width + 40) return;
    c.font = `500 11.5px ${FONT}`;
    c.fillStyle = COLOR.soft;
    c.textAlign = "right";
    let previous = -Infinity;
    for (const { text, y } of labels.sort((a, b) => a.y - b.y)) {
      previous = Math.max(Math.min(Math.max(y, 14), height - 30), previous + 15);
      c.fillText(text, Math.min(right, width - 6), previous);
    }
  }

  private drawLines(c: Context, d: Drawing, width: number, height: number): void {
    const lines = this.lines(d, width);
    const [first, second] = lines;
    if (d.kind === "measure" || d.kind === "rect") {
      const [a, b] = [this.spot(d.points[0]!), this.spot(d.points[1]!)];
      if (!a || !b) return;
      const change = d.points[1]!.price - d.points[0]!.price;
      const tone = d.kind === "rect" ? "accent" : change >= 0 ? "up" : "down";
      const paint = c.createLinearGradient(0, a[1], 0, b[1]);
      paint.addColorStop(0, fade(tone, 0.07));
      paint.addColorStop(1, fade(tone, 0.24));
      c.fillStyle = paint;
      c.beginPath();
      c.roundRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), 4);
      c.fill();
      if (tone !== "accent") c.strokeStyle = COLOR[tone];
      c.stroke();
      if (d.kind === "rect") return;
      const bars = this.bars(d);
      const volume = this.volumeBetween(Math.min(d.points[0]!.time, d.points[1]!.time), Math.max(d.points[0]!.time, d.points[1]!.time));
      tag(c, [`${signed(change)} (${pct((change / d.points[0]!.price) * 100)})`, `${Math.abs(bars)} candles${volume > 0 ? `, volume ${compact(volume)}` : ""}`],
        (a[0] + b[0]) / 2, b[1], change >= 0 ? "above" : "below", COLOR[tone as "up"], width, height);
      return;
    }
    if (d.kind === "channel" && first && second) {
      c.beginPath();
      trace(c, [first.a, first.b, second.b, second.a]);
      c.closePath();
      c.save();
      c.fillStyle = fade("accent", 0.12);
      c.fill();
      c.restore();
    }
    let labelled = -Infinity;
    for (const { a, b, label } of lines) {
      c.beginPath();
      trace(c, [a, b]);
      c.stroke();
      // Levels close together share the space; the lines themselves stay.
      if (!label || Math.abs(a[1] - labelled) < 13) continue;
      labelled = a[1];
      c.fillText(label, d.kind === "horizontal" ? 8 : Math.max(6, a[0] + 5), a[1] - 5);
    }
  }

  private drawPosition(c: Context, d: Drawing, width: number, height: number): void {
    const [entry, target, stop] = this.grips(d);
    if (!entry || !target || !stop) return;
    const [left, right] = [entry[0], target[0]];
    const plan = planOf(d.points);
    const sign = d.kind === "long" ? 1 : -1;
    for (const [y, tone] of [[target[1], "up"], [stop[1], "down"]] as const) {
      const paint = c.createLinearGradient(0, entry[1], 0, y);
      paint.addColorStop(0, fade(tone, 0.08));
      paint.addColorStop(1, fade(tone, 0.32));
      c.fillStyle = paint;
      c.beginPath();
      c.roundRect(left, Math.min(entry[1], y), right - left, Math.abs(y - entry[1]), y < entry[1] ? [6, 6, 0, 0] : [0, 0, 6, 6]);
      c.fill();
      c.strokeStyle = COLOR[tone];
      c.beginPath();
      trace(c, [[left, y], [right, y]]);
      c.stroke();
    }
    c.strokeStyle = COLOR.bright;
    c.beginPath();
    trace(c, [[left, entry[1]], [right, entry[1]]]);
    c.stroke();
    const middle = (left + right) / 2;
    const up = target[1] < entry[1];
    tag(c, [`Doel ${price(d.points[1]!.price)} (${pct(sign * plan.rewardPct)})`], middle, target[1], up ? "above" : "below", COLOR.up, width, height);
    tag(c, [`Stop ${price(d.points[2]!.price)} (${pct(-sign * plan.riskPct)})`], middle, stop[1], up ? "below" : "above", COLOR.down, width, height);
    // Between the two zones only when there is room for it.
    if (Math.abs(target[1] - stop[1]) > 46) tag(c, [`${num(plan.ratio, 2)} : 1`], middle, entry[1], "on", COLOR.accent, width, height);
  }

  private drawForecast(c: Context, d: Drawing, width: number, height: number): void {
    const [a, b] = this.grips(d);
    if (!a || !b) return;
    const [from, to] = [d.points[0]!.price, d.points[1]!.price];
    const tone = to >= from ? "up" : "down";
    const bend = (b[0] - a[0]) * 0.5;
    const paint = c.createLinearGradient(a[0], 0, b[0], 0);
    paint.addColorStop(0, fade(tone, 0.25));
    paint.addColorStop(1, fade(tone, 1));
    c.save();
    c.strokeStyle = paint;
    c.lineWidth = 2.5;
    c.setLineDash([7, 6]);
    c.beginPath();
    c.moveTo(...a);
    c.bezierCurveTo(a[0] + bend, a[1], b[0] - bend, b[1], ...b);
    c.stroke();
    c.restore();
    c.fillStyle = fade(tone, 0.2);
    c.beginPath();
    c.arc(...b, 11, 0, Math.PI * 2);
    c.fill();
    dot(c, b, COLOR[tone]);
    tag(c, [`${price(to)} (${pct((to / from - 1) * 100)})`, `over ${Math.abs(this.bars(d))} candles`], b[0], b[1] + (to >= from ? -8 : 8), to >= from ? "above" : "below", COLOR[tone], width, height);
  }
}

function trace(c: Context, spots: Spot[]): void {
  spots.forEach((s, i) => (i === 0 ? c.moveTo(...s) : c.lineTo(...s)));
}
function dot(c: Context, [x, y]: Spot, color: string = COLOR.accent): void {
  c.save();
  c.beginPath();
  c.arc(x, y, 5, 0, Math.PI * 2);
  c.fillStyle = "#0b1230";
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = color;
  c.stroke();
  c.restore();
}
/** A label with a dark, rounded background, kept inside the chart. */
function tag(c: Context, lines: string[], x: number, y: number, place: "above" | "below" | "on", color: string, width: number, height: number): void {
  c.save();
  c.font = `500 12px ${FONT}`;
  const wide = Math.max(...lines.map((l) => c.measureText(l).width)) + 18;
  const high = lines.length * 16 + 7;
  const left = Math.max(4, Math.min(width - wide - 4, x - wide / 2));
  const top = Math.max(4, Math.min(height - high - 4, place === "above" ? y - high - 7 : place === "below" ? y + 7 : y - high / 2));
  c.beginPath();
  c.roundRect(left, top, wide, high, 7);
  c.fillStyle = "rgba(11,18,48,0.9)";
  c.fill();
  c.lineWidth = 1;
  c.strokeStyle = color;
  c.stroke();
  c.textAlign = "center";
  lines.forEach((l, i) => {
    c.fillStyle = i === 0 ? COLOR.bright : COLOR.ink;
    c.fillText(l, left + wide / 2, top + 15 + i * 16);
  });
  c.restore();
}
