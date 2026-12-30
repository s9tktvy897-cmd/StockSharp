export type DrawingKind = "horizontal" | "trend" | "ray" | "channel" | "rect" | "fib" | "measure" | "long" | "short" | "forecast" | "anchor";
export type Anchor = { time: number; price: number };
export type Drawing = { id: string; kind: DrawingKind; points: Anchor[] };

/** How many places the user clicks, and how many points are kept. A position keeps its entry, target and stop. */
export const CLICKS: Record<DrawingKind, number> = { horizontal: 1, anchor: 1, long: 1, short: 1, trend: 2, ray: 2, rect: 2, fib: 2, measure: 2, forecast: 2, channel: 3 };
export const pointCount = (kind: DrawingKind): number => (isPosition(kind) ? 3 : CLICKS[kind]);
export const isPosition = (kind: DrawingKind): kind is "long" | "short" => kind === "long" || kind === "short";

/** Saved drawings come from the server or a backup file, so every field is checked. */
export function isDrawing(value: unknown): value is Drawing {
  const d = value as Partial<Drawing> | null;
  return (
    typeof d === "object" && d !== null && typeof d.id === "string" && typeof d.kind === "string" && Object.hasOwn(CLICKS, d.kind) &&
    Array.isArray(d.points) && d.points.length === pointCount(d.kind) && d.points.every((p) => Number.isFinite(p?.time) && Number.isFinite(p?.price))
  );
}
export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;

/** Prices of the retracement levels: 0 at the end of the move, 1 at its start. */
export const fibPrices = (from: number, to: number): { level: number; price: number }[] =>
  FIB_LEVELS.map((level) => ({ level, price: to + (from - to) * level }));

/**
 * Position of a moment on a scale that only knows candles: the candle itself, a place in between,
 * or an estimate before the first and after the last one. Drawings thus stay put in every time frame.
 */
export function timeToIndex(times: readonly number[], time: number): number | null {
  if (times.length < 2) return times.length === 1 ? 0 : null;
  const first = times[0]!;
  const last = times.at(-1)!;
  const step = (last - first) / (times.length - 1);
  if (time <= first) return (time - first) / step;
  if (time >= last) return times.length - 1 + (time - last) / step;
  let low = 0;
  let high = times.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (times[middle]! <= time) low = middle;
    else high = middle;
  }
  return low + (time - times[low]!) / (times[high]! - times[low]!);
}

/** Distance in pixels from a point to a line segment. */
export function distanceTo(x: number, y: number, a: [number, number], b: [number, number]): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / length));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}
