import { type KeyboardEvent, type PointerEvent, type ReactNode, useState } from "react";

export type PlotLine = { name: string; values: readonly number[]; quiet?: boolean };
type Props = {
  title: string;
  lines: readonly PlotLine[];
  /** Filled areas behind the lines, the outer one first. */
  areas?: readonly { low: readonly number[]; high: readonly number[] }[];
  format(value: number): string;
  /** What stands under the plot at a position, and in the line of text while pointing. */
  label(index: number): string;
  /** Values read out at a position. Without this the lines are read out. */
  read?(index: number): ReactNode;
  /** A line across the plot, such as zero or the starting value. */
  base?: number;
  ticks?: number;
};

/** Round steps for the scale. */
function scale(low: number, high: number, count: number): number[] {
  const rough = (high - low) / count || 1;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = size * ([1, 2, 5].find((s) => s * size >= rough) ?? 10);
  const first = Math.ceil(low / step);
  return Array.from({ length: Math.max(0, Math.floor(high / step + 1e-9) - first + 1) }, (_, i) => (first + i) * step);
}

/** Lines over time with one scale. Pointing, touching or the arrow keys read out a day. */
export function Plot({ title, lines, areas = [], format, label, read, base, ticks = 4 }: Props) {
  const [at, setAt] = useState<number | null>(null);
  const n = lines[0]!.values.length;
  const all = [...lines.flatMap((l) => l.values), ...areas.flatMap((a) => [...a.low, ...a.high]), ...(base === undefined ? [] : [base])];
  let [low, high] = [Infinity, -Infinity];
  for (const v of all) { low = Math.min(low, v); high = Math.max(high, v); }
  const room = (high - low || 1) * 0.04;
  [low, high] = [low - room, high + room];
  const x = (i: number) => (i / (n - 1)) * 100;
  const y = (v: number) => ((high - v) / (high - low)) * 100;
  const points = (values: readonly number[]) => values.map((v, i) => `${x(i).toFixed(3)},${y(v).toFixed(3)}`);
  const index = at === null ? null : Math.min(at, n - 1);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setAt(Math.round(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * (n - 1)));
  };
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const far = Math.max(1, Math.round(n / 60));
    setAt((i) => Math.min(n - 1, Math.max(0, (i ?? n - 1) + step * far)));
  };
  const shown = index ?? n - 1;
  return (
    <figure className="plot">
      <figcaption>
        <b>{title}</b>
        <span className="plot-read" aria-live="off"><time>{label(shown)}</time> {read ? read(shown) : lines.map((l) => <span key={l.name} data-quiet={l.quiet}><i />{l.name} <b>{format(l.values[shown]!)}</b></span>)}</span>
      </figcaption>
      <div className="plot-box">
        <div className="plot-scale" aria-hidden="true">{scale(low, high, ticks).map((v) => <span key={v} style={{ top: `${y(v)}%` }}>{format(v)}</span>)}</div>
        <div className="plot-area scroll-keys" role="img" tabIndex={0} aria-label={`${title}. ${lines.map((l) => `${l.name}: van ${format(l.values[0]!)} naar ${format(l.values.at(-1)!)}`).join(". ")}`}
          onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onKeyDown={keys} onBlur={() => setAt(null)}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {scale(low, high, ticks).map((v) => <line key={v} className="plot-grid" x1="0" x2="100" y1={y(v)} y2={y(v)} />)}
            {areas.map((a, i) => <polygon key={i} points={[...points(a.high), ...points(a.low).reverse()].join(" ")} />)}
            {base !== undefined && <line className="plot-base" x1="0" x2="100" y1={y(base)} y2={y(base)} />}
            {lines.map((l) => <polyline key={l.name} data-quiet={l.quiet} points={points(l.values).join(" ")} />)}
          </svg>
          {index !== null && <u style={{ left: `${x(index)}%` }} />}
          {index !== null && lines.map((l) => <s key={l.name} data-quiet={l.quiet} style={{ left: `${x(index)}%`, top: `${y(l.values[index]!)}%` }} />)}
        </div>
        <div className="plot-days" aria-hidden="true"><span>{label(0)}</span><span>{label(Math.floor((n - 1) / 2))}</span><span>{label(n - 1)}</span></div>
      </div>
    </figure>
  );
}
