import { useRef } from "react";

/** A bar between two panels: drag it, or use the arrow keys. The value is a percentage of the whole. */
export function Splitter({ label, value, min, max, direction, onChange, flat = false }: {
  label: string; value: number; min: number; max: number; direction: 1 | -1; onChange(value: number): void;
  /** Lies between two rows instead of standing between two columns. */
  flat?: boolean;
}) {
  const start = useRef<{ at: number; whole: number; value: number } | null>(null);
  const clamp = (v: number) => Math.round(Math.min(max, Math.max(min, v)) * 10) / 10;
  return (
    <div
      className="splitter"
      role="separator"
      aria-orientation={flat ? "horizontal" : "vertical"}
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        const box = e.currentTarget.parentElement!.getBoundingClientRect();
        start.current = { at: flat ? e.clientY : e.clientX, whole: flat ? box.height : box.width, value };
      }}
      onPointerMove={(e) => start.current && onChange(clamp(start.current.value + (((flat ? e.clientY : e.clientX) - start.current.at) / start.current.whole) * 100 * direction))}
      onPointerUp={() => (start.current = null)}
      onPointerCancel={() => (start.current = null)}
      onKeyDown={(e) => {
        const step = e.key === (flat ? "ArrowDown" : "ArrowRight") ? 2 : e.key === (flat ? "ArrowUp" : "ArrowLeft") ? -2 : 0;
        if (step) {
          e.preventDefault();
          onChange(clamp(value + step * direction));
        }
      }}
    />
  );
}
