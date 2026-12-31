import type { Analysts } from "../../shared/company";
import { useRevisions } from "../api/company";
import { compact, day, direction, num, pct } from "../lib/format";
import { Loading } from "./Panel";

const positive = (r: Analysts["ratings"][number]) => ((r.strongBuy + r.buy) / (r.strongBuy + r.buy + r.hold + r.sell + r.strongSell)) * 100;
export function RevisionsPart({ symbol, ratings }: { symbol: string; ratings: Analysts["ratings"] }) {
  const { data, error } = useRevisions(symbol);
  const current = data?.estimates.at(-1);
  const [first, last] = [current?.points[0], current?.points.at(-1)];
  const change = (a: number | null | undefined, b: number | null | undefined) => (typeof a === "number" && typeof b === "number" && a !== 0 ? ((b - a) / Math.abs(a)) * 100 : null);
  const [old, now] = [ratings[0], ratings.at(-1)];
  return (
    <section>
      <h3>Bijgestelde verwachtingen</h3>
      {error ? <p className="hint">{error.message}</p> : !data ? <Loading /> : !current || !first || !last ? <p className="hint">Finnhub heeft nog geen verwachting voor de volgende cijfers van {symbol}.</p> : (
        <>
          <div className="scroll-x" tabIndex={0}>
            <table className="data">
              <thead><tr><th>K{current.quarter} {current.year}</th><th>Eerst</th><th>Nu</th><th>Verschil</th></tr></thead>
              <tbody>
                <tr><th scope="row">Winst/aandeel</th><td>{num(first.eps)}</td><td>{num(last.eps)}</td><td data-dir={direction(change(first.eps, last.eps))}>{pct(change(first.eps, last.eps), 1)}</td></tr>
                <tr><th scope="row">Omzet</th><td>{compact(first.revenue)}</td><td>{compact(last.revenue)}</td><td data-dir={direction(change(first.revenue, last.revenue))}>{pct(change(first.revenue, last.revenue), 1)}</td></tr>
              </tbody>
            </table>
          </div>
          <p className="hint">{current.points.length > 1 ? `Eerste meting op ${day(first.day)}, laatste wijziging op ${day(last.day)}, ${current.points.length - 1} keer bijgesteld.` : `Sinds ${day(first.day)} niet gewijzigd.`} Oude verwachtingen zijn niet gratis te krijgen. Daarom noteer ik ze elke beursdag zelf voor je lijsten en portefeuille.</p>
        </>
      )}
      {old && now && old !== now && <p>Koopadviezen: {num(positive(old), 0)}% in {old.period.slice(0, 7).split("-").reverse().join("-")}, nu {num(positive(now), 0)}%.</p>}
    </section>
  );
}
