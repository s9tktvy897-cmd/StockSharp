import { useLayoutEffect, useRef, useState } from "react";

/** The light behind the chosen button. It glides to the next one; place it first inside a positioned bar. */
export function Glider({ on }: { on: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const bar = ref.current?.parentElement;
    if (!bar) return;
    const measure = () => {
      const chosen = bar.querySelector<HTMLElement>("[aria-current]");
      setBox(chosen && chosen.offsetWidth > 0 ? { x: chosen.offsetLeft, y: chosen.offsetTop, width: chosen.offsetWidth, height: chosen.offsetHeight } : null);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    for (const child of bar.children) if (child !== ref.current) observer.observe(child);
    const chosen = bar.querySelector<HTMLElement>("[aria-current]");
    if (chosen) bar.scrollTo?.({ left: chosen.offsetLeft - (bar.clientWidth - chosen.offsetWidth) / 2, behavior: "smooth" });
    return () => observer.disconnect();
  }, [on]);
  return <span ref={ref} className="glider" aria-hidden="true" hidden={!box} style={box ? { transform: `translate(${box.x}px, ${box.y}px)`, width: box.width, height: box.height } : undefined} />;
}
