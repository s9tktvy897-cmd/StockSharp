import { useMemo } from "react";
import { useDaily } from "../api/company";
import { aligned, correlation, effectivePositions } from "../lib/analysis";
import { num } from "../lib/format";
import { Loading, Message } from "./Panel";

const MIN_DAYS = 60;
/** Which shares move together, and how many separate positions that leaves. */
export function Cohesion({ holdings }: { holdings: { symbol: string; value: number }[] }) {
  const top = useMemo(() => [...holdings].sort((a, b) => b.value - a.value).slice(0, 12), [holdings]);
  const { data, error } = useDaily(top.map((h) => h.symbol));
  const result = useMemo(() => {
    if (!data) return null;
    const used = top.filter((h) => (data.get(h.symbol)?.length ?? 0) > MIN_DAYS);
    const moves = aligned(used.map((h) => data.get(h.symbol)!), 250);
    const matrix = moves.map((a) => moves.map((b) => correlation(a, b)));
    const total = used.reduce((a, h) => a + h.value, 0);
    return { used, matrix, days: moves[0]?.length ?? 0, effective: total ? effectivePositions(used.map((h) => h.value / total), matrix) : 0 };
  }, [data, top]);
  if (top.length < 2) return <Message title="Nog niets te vergelijken">Hiervoor zijn minstens twee aandelen met een koers nodig.</Message>;
  if (error) return <Message title="De koershistorie kan niet laden">{error.message}</Message>;
  if (!result) return <Loading />;
  if (result.used.length < 2 || result.days < MIN_DAYS) return <Message title="De geschiedenis is te kort">Hiervoor zijn van minstens twee aandelen {MIN_DAYS} gezamenlijke handelsdagen nodig.</Message>;
  const pairs = result.used.flatMap((a, i) => result.used.slice(i + 1).map((b, j) => ({ a: a.symbol, b: b.symbol, r: result.matrix[i]![i + 1 + j]! }))).sort((x, y) => y.r - x.r);
  return (
    <div className="pad">
      <p className="lead">Je {result.used.length} aandelen zijn samen zo gespreid als <b>{num(result.effective, 1)}</b> aandelen die niets met elkaar te maken hebben. Het sterkst samen bewegen {pairs[0]!.a} en {pairs[0]!.b} ({num(pairs[0]!.r)}).</p>
      <div className="scroll-x" tabIndex={0}>
        <table className="matrix">
          <thead><tr><th />{result.used.map((h) => <th key={h.symbol}>{h.symbol}</th>)}</tr></thead>
          <tbody>{result.used.map((h, i) => (
            <tr key={h.symbol}><th scope="row">{h.symbol}</th>{result.matrix[i]!.map((r, j) => <td key={j} style={{ background: i === j ? undefined : `rgb(${r > 0 ? "245 165 36" : "127 212 255"} / ${(Math.abs(r) * 0.6).toFixed(2)})` }}>{i === j ? "" : num(r)}</td>)}</tr>
          ))}</tbody>
        </table>
      </div>
      <p className="hint">1 betekent dat twee aandelen altijd samen bewegen, 0 dat er geen verband is, en onder 0 dat ze tegen elkaar in gaan. Gemeten over de laatste {result.days} gezamenlijke handelsdagen, in dollars, met data van Alpaca. Berekening van de spreiding: 1 gedeeld door de som van gewicht × gewicht × samenhang over alle paren. In een beurskrach bewegen aandelen meestal sterker samen.</p>
    </div>
  );
}
