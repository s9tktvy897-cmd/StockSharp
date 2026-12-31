import { useEffect, useRef } from "react";
import { useLogos, wantLogo } from "../state/logos";

const waiting = new WeakMap<Element, string>();
/** One watcher for all logos: a long list only asks for the ones near the screen. */
const watcher = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { wantLogo(waiting.get(e.target)!); watcher!.unobserve(e.target); }
}, { rootMargin: "300px" });

/** The company's logo, or its first letter when there is none (funds) or while it loads. The symbol itself always stands beside it. */
export function Logo({ symbol, large }: { symbol: string; large?: boolean }) {
  const image = useLogos((s) => s.logos[symbol]?.image);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || image !== undefined) return;
    if (!watcher) return wantLogo(symbol);
    waiting.set(el, symbol);
    watcher.observe(el);
    return () => watcher.unobserve(el);
  }, [symbol, image]);
  return <span ref={ref} className="logo" data-large={large || undefined} aria-hidden="true">{image ? <img src={image} alt="" /> : <i data-letter={symbol[0]} />}</span>;
}
