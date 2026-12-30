import type { IPrimitivePaneRenderer, ISeriesPrimitive, SeriesAttachedParameter, Time } from "lightweight-charts";
import { type Anchor, type Drawing, distanceTo, fibPrices, timeToIndex } from "../lib/drawings";
import { num, price } from "../lib/format";
import type { ProfileRow } from "../lib/vwap";

const FONT = '12px "Iosevka", monospace';
type Target = Parameters<IPrimitivePaneRenderer["draw"]>[0];

/** Draws the user's lines and the volume profile on top of the price, and tells which line was clicked. */
export class Overlay implements ISeriesPrimitive<Time> {
  drawings: Drawing[] = [];
  draft: Drawing | null = null;
  selected: string | null = null;
  profile: ProfileRow[] = [];
  times: readonly number[] = [];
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

  x(time: number): number | null {
    const index = timeToIndex(this.times, time);
    return index === null ? null : (this.at?.chart.timeScale().logicalToCoordinate(index as never) ?? null);
  }
  private spot(a: Anchor): [number, number] | null {
    const [x, y] = [this.x(a.time), this.at?.series.priceToCoordinate(a.price) ?? null];
    return x === null || y === null ? null : [x, y];
  }

  /** Line pieces of a drawing on the screen, with their labels. */
  private lines(d: Drawing, width: number): { a: [number, number]; b: [number, number]; label?: string }[] {
    const points = d.points.map((p) => this.spot(p));
    const [a, b] = points;
    if (d.kind === "horizontal") return a ? [{ a: [0, a[1]], b: [width, a[1]], label: price(d.points[0]!.price) }] : [];
    if (d.kind === "anchor") return a ? [{ a: [a[0], a[1] - 9], b: [a[0], a[1] + 9], label: "VWAP vanaf hier" }] : [];
    if (!a || !b) return [];
    if (d.kind === "trend") return [{ a, b }];
    const levels = fibPrices(d.points[0]!.price, d.points[1]!.price).flatMap(({ level, price: p }) => {
      const y = this.at?.series.priceToCoordinate(p);
      return y == null ? [] : [{ a: [Math.min(a[0], b[0]), y] as [number, number], b: [width, y] as [number, number], label: `${num(level * 100, 1)}%  ${price(p)}` }];
    });
    return [{ a, b }, ...levels];
  }

  hit(x: number, y: number, width: number): string | null {
    let best: { id: string; far: number } | null = null;
    for (const d of this.drawings)
      for (const { a, b } of this.lines(d, width)) {
        const far = distanceTo(x, y, a, b);
        if (far < 9 && (!best || far < best.far)) best = { id: d.id, far };
      }
    return best?.id ?? null;
  }

  private draw(target: Target): void {
    target.useMediaCoordinateSpace(({ context: c, mediaSize: { width } }) => {
      const top = Math.max(0, ...this.profile.map((r) => r.volume));
      for (const row of top > 0 ? this.profile : []) {
        const [from, to] = [this.at?.series.priceToCoordinate(row.from), this.at?.series.priceToCoordinate(row.to)];
        if (from == null || to == null) continue;
        const size = (row.volume / top) * Math.min(160, width * 0.22);
        c.fillStyle = row.volume === top ? "rgba(245,165,36,0.42)" : "rgba(127,212,255,0.2)";
        c.fillRect(width - size, to, size, Math.max(1, from - to - 1));
      }
      c.font = FONT;
      for (const d of [...this.drawings, ...(this.draft ? [this.draft] : [])]) {
        const chosen = d.id === this.selected;
        c.strokeStyle = c.fillStyle = chosen ? "#ffd48a" : "#f5a524";
        c.lineWidth = chosen ? 2 : 1;
        let labelled = -Infinity;
        for (const { a, b, label } of this.lines(d, width)) {
          c.beginPath();
          c.moveTo(...a);
          c.lineTo(...b);
          c.stroke();
          // Levels close together share the space; the lines themselves stay.
          if (!label || Math.abs(a[1] - labelled) < 13) continue;
          labelled = a[1];
          c.fillText(label, Math.max(6, d.kind === "horizontal" ? 6 : a[0] + 5), a[1] - 4);
        }
        if (chosen || d === this.draft)
          for (const p of d.points) {
            const spot = this.spot(p);
            if (spot) c.fillRect(spot[0] - 3, spot[1] - 3, 6, 6);
          }
      }
    });
  }
}
