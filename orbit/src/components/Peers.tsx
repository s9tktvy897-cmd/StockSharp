import { useMemo } from "react";
import type { FigureKey } from "../../shared/company";
import { useCompanies, usePeers } from "../api/company";
import { compact, num } from "../lib/format";
import { useView } from "../state/view";
import { Loading } from "./Panel";
import { Logo } from "./Logo";

const COLUMNS: [FigureKey, string, "%" | "n"][] = [
  ["revenueGrowth", "Omzetgroei", "%"], ["netMargin", "Nettomarge", "%"], ["pe", "Koers/winst", "n"], ["ps", "Koers/omzet", "n"], ["debtToEquity", "Schuld/eigen verm.", "n"],
];
export function Peers({ symbol }: { symbol: string }) {
  const { data, error } = usePeers(symbol);
  const symbols = useMemo(() => (data ? [symbol, ...data.peers] : []), [data, symbol]);
  const companies = useCompanies(symbols);
  if (error) return <p className="hint">{error.message}</p>;
  if (!data) return <Loading />;
  if (data.peers.length === 0) return <p className="hint">Finnhub noemt geen vergelijkbare bedrijven.</p>;
  return (
    <div className="scroll-x" tabIndex={0}>
      <table className="data">
        <thead><tr><th>Bedrijf</th>{COLUMNS.map(([, label]) => <th key={label}>{label}</th>)}<th>Beurswaarde</th></tr></thead>
        <tbody>{symbols.map((s, i) => {
          const c = companies[i]?.data;
          return (
            <tr key={s} data-mine={s === symbol || undefined}>
              <th scope="row"><button className="link with-logo" type="button" title={c?.profile?.name} onClick={() => useView.getState().select(s)}><Logo symbol={s} />{s}</button></th>
              {COLUMNS.map(([key, label, kind]) => <td key={label}>{c?.figures[key] === undefined ? "–" : kind === "%" ? `${num(c.figures[key], 1)}%` : num(c.figures[key], 1)}</td>)}
              <td>{c?.profile?.marketCap ? compact(c.profile.marketCap) : "–"}</td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}
