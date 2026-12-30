import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Loading } from "./Panel";

export type WidgetName =
  | "advanced-chart" | "stock-heatmap" | "technical-analysis" | "financials" | "symbol-profile" | "timeline" | "events" | "screener" | "hotlists";
const BASE = { locale: "en", colorTheme: "dark", isTransparent: true, width: "100%", height: "100%" };

/** An official TradingView widget. It is loaded when it comes into view, and removed when its panel closes. */
export const Widget = memo(function Widget({ name, settings, title }: { name: WidgetName; settings: Record<string, unknown>; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const key = JSON.stringify({ ...BASE, ...settings });
  const src = useMemo(() => `/api/widget?w=${name}&c=${encodeURIComponent(key)}`, [name, key]);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      setVisible(true);
      observer.disconnect();
    });
    if (box.current) observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => setLoaded(false), [src]);
  return (
    <div className="widget" ref={box}>
      {!loaded && <Loading label="TradingView laden" />}
      {visible && <iframe key={src} src={src} title={title} data-loaded={loaded || undefined} onLoad={() => setLoaded(true)} allow="fullscreen; clipboard-write" />}
    </div>
  );
});
