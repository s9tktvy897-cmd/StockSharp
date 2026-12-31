import type { ReactNode } from "react";

/** A link to another site. Anything but https is shown as plain text. */
export function External({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  if (!href.startsWith("https://")) return <span className={className}>{children}</span>;
  return <a className={className} href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}
export const forecastUrl = (symbol: string): string => `https://www.tradingview.com/symbols/${encodeURIComponent(symbol)}/forecast/`;
