import { useEffect, useMemo } from "react";
import type { Relation } from "../../shared/research";
import { usePeers, useReport } from "../api/company";
import { useNames } from "../api/market";
import { direction, pct } from "../lib/format";
import { type Side, places } from "../lib/relationMap";
import { watchSymbols } from "../state/feed";
import { changePctOf, useQuotes } from "../state/quotes";
import { useView } from "../state/view";
import { Loading, Message } from "./Panel";
import { Logo } from "./Logo";

type Node = { symbol: string; name: string; note?: string };
const TITLES: Record<Side, string> = { left: "Leveranciers", right: "Klanten", top: "Vergelijkbaar volgens Finnhub", bottom: "Concurrenten volgens het bedrijf" };
const open = (symbol: string) => useView.getState().select(symbol);
const node = (r: Relation): Node => ({ symbol: r.symbol, name: r.name, note: r.text });

export function RelationsTab({ symbol }: { symbol: string }) {
  const report = useReport(symbol);
  const peers = usePeers(symbol);
  const groups = useMemo(() => {
    const all = report.data?.relations ?? [];
    const named = new Set(all.map((r) => r.symbol));
    const role = (...roles: Relation["role"][]) => all.filter((r) => roles.includes(r.role)).slice(0, 6).map(node);
    return {
      left: role("leverancier"), right: role("klant", "klant of leverancier"), bottom: role("concurrent"),
      top: (peers.data?.peers ?? []).filter((p) => p !== symbol && !named.has(p)).slice(0, 6).map((p): Node => ({ symbol: p, name: "" })),
    } satisfies Record<Side, Node[]>;
  }, [report.data, peers.data, symbol]);
  const symbols = [symbol, ...Object.values(groups).flat().map((n) => n.symbol)];
  const key = symbols.join();
  useEffect(() => watchSymbols(key.split(",")), [key]);
  const quotes = useQuotes(symbols);
  const names = useNames(symbols);
  if (report.isPending && peers.isPending) return <Loading label="Verbanden zoeken" />;
  const count = symbols.length - 1;
  if (count === 0 && !report.isPending) return <Message title="Geen verbanden gevonden">{report.error?.message ?? `${symbol} noemt in het jaarverslag geen andere beursbedrijven.`}</Message>;
  const sides = (Object.keys(groups) as Side[]).map((side) => ({ side, nodes: groups[side].map((n, i) => ({ ...n, at: places(groups[side].length, side)[i]! })) }));
  const change = (s: string) => changePctOf(quotes.get(s));
  return (
    <div className="sheet">
      <div className="relation-map" role="group" aria-label={`Verbanden van ${symbol}`}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {sides.flatMap(({ side, nodes }) => nodes.map(({ symbol: s, at: [x, y] }) => (
            <path key={side + s} data-side={side} d={side === "left" || side === "right" ? `M50 50 C ${(50 + x) / 2} 50 ${(50 + x) / 2} ${y} ${x} ${y}` : `M50 50 C 50 ${(50 + y) / 2} ${x} ${(50 + y) / 2} ${x} ${y}`} />
          )))}
        </svg>
        <div className="relation-node" data-own style={{ left: "50%", top: "50%" }}><Logo symbol={symbol} /><b>{symbol}</b><small>{names[symbol] ?? ""}</small></div>
        {sides.flatMap(({ side, nodes }) => nodes.map(({ symbol: s, name, note, at: [x, y] }) => (
          <button key={side + s} type="button" className="relation-node" data-side={side} style={{ left: `${x}%`, top: `${y}%` }} title={note ?? names[s]} aria-label={`${s}, ${TITLES[side].toLowerCase()}`} onClick={() => open(s)}>
            <b>{s}</b><i data-dir={direction(change(s))}>{pct(change(s), 1)}</i><small>{names[s] ?? name}</small>
          </button>
        )))}
      </div>
      <ul className="relation-key">{sides.filter((x) => x.nodes.length > 0).map(({ side }) => <li key={side} data-side={side}>{TITLES[side]}</li>)}</ul>
      {report.isPending && <p className="hint" role="status">Het jaarverslag wordt gelezen. Klanten en leveranciers verschijnen zo.</p>}
      {report.error && <p className="hint">{report.error.message}</p>}
      <p className="source">Klik op een bedrijf om van daaruit verder te kijken. Bron: het jaarverslag bij de SEC en de groep van Finnhub. De app deelt de namen in op de woorden in de zin, dus dat kan fout zijn. De zinnen zelf staan bij Jaarverslag. Veel klanten en leveranciers noemt een bedrijf niet.</p>
    </div>
  );
}
