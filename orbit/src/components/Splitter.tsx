import { useRef } from "react";

/** A bar between two columns: drag it, or use the arrow keys. */
export function Splitter({ label, value, min, max, direction, onChange }: {
  label: string; value: number; min: number; max: number; direction: 1 | -1; onChange(value: number): void;
}) {
  const start = useRef<{ x: number; value: number } | null>(null);
  const clamp = (v: number) => Math.round(Math.min(max, Math.max(min, v)));
  return (
    <div
      className="splitter"
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, value };
      }}
      onPointerMove={(e) => start.current && onChange(clamp(start.current.value + (e.clientX - start.current.x) * direction))}
      onPointerUp={() => (start.current = null)}
      onPointerCancel={() => (start.current = null)}
      onKeyDown={(e) => {
        const step = e.key === "ArrowRight" ? 16 : e.key === "ArrowLeft" ? -16 : 0;
        if (step) {
          e.preventDefault();
          onChange(clamp(value + step * direction));
        }
      }}
    />
  );
}
