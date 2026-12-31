import { direction, num } from "../lib/format";

export type Bar = { key: string; label: string; value: number | null; note?: string };

const UNITS = [[1e12, "biljoen"], [1e9, "miljard"], [1e6, "miljoen"], [1e3, "duizend"]] as const;
/** Large amounts in one shared unit, so the short number above a bar fits and compares. */
export function AmountBars({ bars, title }: { bars: Bar[]; title: string }) {
  const top = Math.max(...bars.map((b) => Math.abs(b.value ?? 0)));
  const [size, name] = UNITS.find(([n]) => top >= n) ?? [1, ""];
  const digits = top / size >= 100 ? 0 : 1;
  return <Bars title={name ? `${title}, in ${name}` : title} bars={bars} format={(v) => num(v / size, digits)} />;
}

/** Upright bars around a zero line, one per period, with the value under each bar. */
export function Bars({ bars, format, title, signed = false }: { bars: Bar[]; format(value: number): string; title: string; signed?: boolean }) {
  const values = bars.map((b) => b.value ?? 0);
  const [top, bottom] = [Math.max(0, ...values), Math.min(0, ...values)];
  const span = top - bottom || 1;
  return (
    <figure className="bars">
      <figcaption>{title}</figcaption>
      <div className="bars-row">
        {bars.map((b) => (
          <div key={b.key} title={`${b.note ?? b.label}: ${b.value === null ? "geen cijfer" : format(b.value)}`}>
            <span className="bars-box">
              <u style={{ bottom: `${((-bottom / span) * 100).toFixed(2)}%` }} />
              {b.value !== null && (
                <i data-dir={signed || b.value < 0 ? direction(b.value) : undefined} style={{ bottom: `${(((Math.min(b.value, 0) - bottom) / span) * 100).toFixed(2)}%`, height: `${((Math.abs(b.value) / span) * 100).toFixed(2)}%` }} />
              )}
            </span>
            <b>{b.value === null ? "–" : format(b.value)}</b>
            <small>{b.label}</small>
          </div>
        ))}
      </div>
    </figure>
  );
}
