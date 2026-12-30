import { useEffect, useMemo, useState } from "react";
import type { Deal } from "../../shared/markets";
import { useDaily, useDeals } from "../api/company";
import { External } from "../components/External";
import { Panel } from "../components/Panel";
import { Await } from "../components/tabs";
import { dateTime, day, num, pct, price } from "../lib/format";
import { room } from "../lib/deals";
import { NEW_YORK, marketStatus, wallClock } from "../lib/marketHours";
import { quoteStatus } from "../lib/quoteStatus";
import { isStreaming, watchSymbols } from "../state/feed";
import { useQuotes } from "../state/quotes";
import { useView } from "../state/view";

const EXTRA = { aandelen: "plus aandelen", recht: "plus recht op latere betaling" } as const;
const FORM: Record<string, string> = { "SC 14D9": "Reactie op het bod", DEFM14A: "Oproep tot stemmen", PREM14A: "Voorlopige oproep", DEFM14C: "Bericht aan aandeelhouders", PREM14C: "Voorlopig bericht" };
const open = (symbol: string) => useView.getState().select(symbol, { screen: "terminal", tab: "waarom" });

type Price = { last: number; label: string };
function Table({ deals, prices }: { deals: Deal[]; prices: Map<string, Price> }) {
  const [sort, setSort] = useState<"filed" | "room">("filed");
  const list = sort === "filed" ? deals : [...deals].sort((a, b) => (room(b, prices.get(b.symbol)?.last) ?? -999) - (room(a, prices.get(a.symbol)?.last) ?? -999));
  return (
    <>
      <div className="toolbar"><span className="group" role="group" aria-label="Volgorde">
        <button type="button" aria-pressed={sort === "filed"} onClick={() => setSort("filed")}>Nieuwste eerst</button>
        <button type="button" aria-pressed={sort === "room"} onClick={() => setSort("room")}>Meeste ruimte eerst</button>
      </span></div>
      <table className="data deals">
        <thead><tr><th>Bedrijf</th><th>Bod per aandeel</th><th>Koers</th><th>Ruimte</th><th>Verwacht klaar</th><th>Document</th></tr></thead>
        <tbody>{list.map((d) => {
          const now = prices.get(d.symbol);
          const gap = room(d, now?.last);
          return (
            <tr key={d.symbol}>
              <th scope="row"><button className="link" type="button" onClick={() => open(d.symbol)}>{d.symbol}</button><small>{d.name}</small></th>
              <td><External href={d.url}>$ {price(d.cash)}</External>{d.extra && <small>{EXTRA[d.extra]}</small>}</td>
              <td>{now ? `$ ${price(now.last)}` : "–"}<small>{now?.label}</small></td>
              <td><b>{gap === null ? "–" : pct(gap, 1)}</b>{gap !== null && (gap > 60 || gap < -30) && <small>controleer het bod</small>}</td>
              <td>{d.expected ?? "–"}</td>
              <td><External href={d.url}>{FORM[d.form] ?? d.form}</External><small>{day(d.filed)}</small></td>
            </tr>
          );
        })}</tbody>
      </table>
    </>
  );
}

export default function DealsScreen() {
  const query = useDeals();
  const [cash, other] = useMemo(() => {
    const all = query.data?.deals ?? [];
    return [all.filter((d) => d.cash !== null), all.filter((d) => d.cash === null)];
  }, [query.data]);
  const symbols = useMemo(() => cash.map((d) => d.symbol), [cash]);
  const key = symbols.join();
  // One question gives the prices of all exchanges, fifteen minutes old. The newest offers also get a live price.
  const daily = useDaily(symbols);
  useEffect(() => watchSymbols(symbols.slice(0, 12)), [key]); // eslint-disable-line
  const quotes = useQuotes(symbols);
  const { phase } = marketStatus(NEW_YORK, Date.now());
  const prices = useMemo(() => new Map(symbols.flatMap((s): [string, Price][] => {
    const quote = quotes.get(s);
    const row = daily.data?.get(s)?.at(-1);
    if (quote && (!row || wallClock(quote.time, NEW_YORK.zone).day >= row.day)) return [[s, { last: quote.last, label: `${quoteStatus({ ...quote, streaming: isStreaming(s) }, phase, Date.now())}, ${dateTime(quote.time)}` }]];
    return row ? [[s, { last: row.close, label: `${phase === "open" ? "VERTRAAGD" : "SLOTKOERS"}, ${day(row.day)}` }]] : [];
  })), [quotes, daily.data, key, phase]); // eslint-disable-line
  return (
    <div className="single">
      <Panel id="overnames" title="Overnames" meta="Bod tegenover de koers van nu">
        <Await query={query} title="De overnames kunnen niet laden">
          {(d) => (
            <div className="pad deals-page">
              <p className="lead">{cash.length === 1 ? "Eén bedrijf" : `${cash.length} bedrijven`} met een bod in geld. Ligt de koers onder het bod, dan twijfelen beleggers of de overname doorgaat, of duurt het nog lang. Gaat de overname niet door, dan valt de koers vaak hard terug.</p>
              {d.pending > 0 && <p className="notice" role="status">Nog {num(d.pending, 0)} documenten te lezen. De lijst vult zichzelf aan.</p>}
              {cash.length > 0 && <Table deals={cash} prices={prices} />}
              {other.length > 0 && (
                <section>
                  <h3>Zonder vast bedrag in geld</h3>
                  <p className="hint">Hier betaalt de koper met aandelen, gaat het om een fusie, of staat het bedrag niet duidelijk in het document.</p>
                  <ul className="chips">{other.map((x) => <li key={x.symbol}><button type="button" onClick={() => open(x.symbol)}><b>{x.symbol}</b><span>{x.name}</span></button></li>)}</ul>
                </section>
              )}
              <p className="source">Bron: SEC EDGAR, documenten voor aandeelhouders sinds {day(d.since)}, gelezen {dateTime(d.fetchedAt)}. Het bod is door de app uit de tekst gehaald. Dat kan fout zijn, dus open het document als het belangrijk is. Een nieuw bod komt pas in de lijst als het bedrijf dit document heeft ingeleverd, vaak enkele weken na het nieuws.</p>
            </div>
          )}
        </Await>
      </Panel>
    </div>
  );
}
