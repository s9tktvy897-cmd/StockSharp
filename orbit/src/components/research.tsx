import { useMemo } from "react";
import type { Analysts } from "../../shared/company";
import type { Macro } from "../../shared/macro";
import { type Expiry, type Relation } from "../../shared/research";
import { earningsMove } from "../../shared/options";
import { useAnalysts, useBorrow, useCredit, useFilings, useOptions, useReport, useRevisions } from "../api/company";
import { type Day, mean, reactions } from "../lib/analysis";
import { compact, direction, num, pct, price, signed } from "../lib/format";
import { NEW_YORK, wallClock } from "../lib/marketHours";
import { useView } from "../state/view";
import { AmountBars, Bars } from "./Bars";
import { External } from "./External";
import { useCandles } from "./LiveChart";
import { Loading } from "./Panel";
import { day, short } from "./ownership";
import { Await, Source } from "./tabs";

const around = (move: number) => `±\u00a0${num(move, 1)}%`;

/** What the price did on the days after earlier results. */
function useReactions(symbol: string): number[] {
  const filings = useFilings(symbol);
  const daily = useCandles(symbol, "1D");
  const reports = (filings.data?.filings ?? []).filter((f) => f.items.includes("2.02")).map((f) => f.accepted).slice(0, 8);
  return useMemo(() => {
    const days = (daily.data?.candles ?? []).map((c): Day => ({ ...c, day: wallClock(c.time, NEW_YORK.zone).day, vwap: null }));
    return reactions(days, reports).map((r) => Math.abs(r.change));
  }, [daily.data, reports.join()]); // eslint-disable-line
}

/** The first expiries, and after that about one a month. */
function chosen(list: Expiry[]): Expiry[] {
  const out: Expiry[] = [];
  for (const e of list) if (out.length < 3 || e.days - out.at(-1)!.days > 20) out.push(e);
  return out.slice(0, 8);
}

export function OptionsTab({ symbol }: { symbol: string }) {
  const query = useOptions(symbol);
  const next = useAnalysts(symbol).data?.next;
  const past = useReactions(symbol);
  return (
    <div className="sheet">
      <Await query={query} title="De opties kunnen niet laden">
        {(o) => {
          const month = o.expiries.find((e) => e.days >= 20) ?? o.expiries.at(-1)!;
          const event = next ? earningsMove(o.expiries, next) : null;
          const lean = o.skew && o.skew.put - o.skew.call;
          const before = o.history.slice(0, -1);
          return (
            <>
              <section>
                <h3>Verwachte beweging</h3>
                <p className="lead">Tot {day(month.date)} rekent de optiemarkt op ongeveer <b>{around(month.move)}</b>. Vanaf {price(o.price)} is dat tussen {price(o.price * (1 - month.move / 100))} en {price(o.price * (1 + month.move / 100))}.</p>
                <div className="scroll-x" tabIndex={0}>
                  <table className="data">
                    <thead><tr><th>Tot en met</th><th>Beweging</th><th>Van</th><th>Tot</th></tr></thead>
                    <tbody>{chosen(o.expiries).map((e) => <tr key={e.date}><th scope="row">{day(e.date)}<small>{num(e.days, 0)} {Math.round(e.days) === 1 ? "dag" : "dagen"}</small></th><td>{around(e.move)}</td><td>{price(o.price * (1 - e.move / 100))}</td><td>{price(o.price * (1 + e.move / 100))}</td></tr>)}</tbody>
                  </table>
                </div>
                <p className="hint">Dit volgt uit de prijs van opties: hoe meer beweging handelaren verwachten, hoe duurder ze zijn. In theorie blijft de koers ongeveer twee van de drie keer binnen deze grenzen. Het zegt niets over de richting en het is geen voorspelling.</p>
              </section>
              <section>
                <h3>Rond de kwartaalcijfers</h3>
                {!next ? <p className="hint">De datum van de volgende cijfers is niet bekend.</p> : !event ? <p className="hint">De cijfers van {day(next.date)} vallen na de laatste optie die ik heb opgehaald.</p> : (
                  <>
                    <dl className="facts">
                      <div><dt>Volgende cijfers</dt><dd>{day(next.date)}</dd></div>
                      <div><dt>Verwacht op die dag</dt><dd>{event.day === null ? "–" : around(event.day)}</dd></div>
                      <div><dt>Eerdere keren gemiddeld</dt><dd>{past.length > 0 ? around(mean(past)) : "–"}</dd></div>
                    </dl>
                    <p className="hint">De verwachting voor die dag is berekend uit het verschil tussen opties die voor en na de cijfers aflopen{past.length > 0 && `. Het gemiddelde komt van de laatste ${past.length} keer`}. De datum kan nog wijzigen.</p>
                  </>
                )}
              </section>
              <section>
                <h3>Angst in de opties</h3>
                {o.skew && lean !== null ? (
                  <>
                    <dl className="facts">
                      <div><dt>Bescherming tegen dalen</dt><dd>{num(o.skew.put, 1)}%</dd></div>
                      <div><dt>Gokken op stijgen</dt><dd>{num(o.skew.call, 1)}%</dd></div>
                      <div><dt>Verschil, in punten</dt><dd>{signed(lean, 1)}</dd></div>
                    </dl>
                    <p>{Math.abs(lean) < 1 ? "Beide kanten zijn ongeveer even duur." : lean > 0 ? "Bescherming tegen een daling is duurder dan een gok op een stijging." : "Een gok op een stijging is duurder dan bescherming tegen een daling. Dat zie je vaak bij aandelen waar veel op wordt gespeculeerd."}</p>
                    <p className="hint">Vergeleken zijn een put en een call die even ver van de koers liggen (delta 0,25), tot {day(o.skew.date)}. De cijfers zijn de verwachte beweeglijkheid per jaar. Bij de meeste aandelen is een plus van een paar punten normaal. Pas een duidelijke verandering is interessant.</p>
                  </>
                ) : <p className="hint">Voor deze meting worden de opties op {symbol} te weinig verhandeld.</p>}
              </section>
              <section>
                <h3>Verwacht en echt</h3>
                <dl className="facts">
                  <div><dt>Verwacht, 30 dagen</dt><dd>{o.iv30 === null ? "–" : `${num(o.iv30, 1)}%`}</dd></div>
                  <div><dt>Echt, laatste maand</dt><dd>{o.realized === null ? "–" : `${num(o.realized, 1)}%`}</dd></div>
                  <div><dt>Eigen metingen</dt><dd>{o.history.length}</dd></div>
                </dl>
                {o.history.length > 1 && <Bars title="Verwachte beweeglijkheid per jaar, in procent" format={(v) => num(v, 0)} bars={o.history.slice(-10).map((h) => ({ key: h.day, label: short(h.day), value: h.iv, note: day(h.day) }))} />}
                <p className="hint">Beweeglijkheid per jaar, zodat je ze kunt vergelijken. {before.length >= 20 && o.iv30 !== null ? `Op ${num((before.filter((h) => h.iv < o.iv30!).length / before.length) * 100, 0)}% van mijn ${before.length} eerdere meetdagen was de verwachting lager dan nu.` : "Oude waarden zijn niet gratis te krijgen. Daarom meet ik elke beursdag zelf voor je lijsten en portefeuille. Na een maand zie je of het nu hoog of laag is."}</p>
              </section>
              <Source name="Alpaca, indicatieve optieprijzen" at={o.fetchedAt}>De gratis prijzen zijn vertraagd en wijken iets af van de beurs. Gerekend met de koers van {day(o.priceDay)}: {price(o.price)}.</Source>
            </>
          );
        }}
      </Await>
    </div>
  );
}

const Passages = ({ list, show = 6 }: { list: string[]; show?: number }) => (
  <>
    <ul className="passages" lang="en">{list.slice(0, show).map((s) => <li key={s}>{s}</li>)}</ul>
    {list.length > show && <details><summary>Nog {list.length - show} zinnen</summary><ul className="passages" lang="en">{list.slice(show, 120).map((s) => <li key={s}>{s}</li>)}</ul></details>}
  </>
);
const ROLES: [Relation["role"][], string][] = [[["leverancier"], "Leveranciers"], [["klant", "klant of leverancier"], "Klanten en partners"], [["concurrent"], "Concurrenten"]];

export function ReportTab({ symbol }: { symbol: string }) {
  const query = useReport(symbol);
  return (
    <div className="sheet">
      <Await query={query} title="Het jaarverslag kan niet laden">
        {(r) => (
          <>
            <section>
              <h3>Wat is er veranderd in de risico&apos;s</h3>
              {r.risks ? (
                <>
                  <dl className="facts">
                    <div><dt>Nieuwe zinnen</dt><dd>{r.risks.added.length}</dd></div>
                    <div><dt>Verdwenen zinnen</dt><dd>{r.risks.removed.length}</dd></div>
                    <div><dt>Lengte van dit deel</dt><dd>{pct((r.risks.words / r.risks.wordsBefore - 1) * 100, 0)}</dd></div>
                  </dl>
                  <p className="hint">Vergeleken: het verslag van {day(r.filed)} met dat van {day(r.beforeFiled!)}. Een zin is nieuw als er vorig jaar geen zin stond met grotendeels dezelfde woorden. Alleen andere getallen tellen niet mee. De tekst is Engels, letterlijk uit het verslag.</p>
                  <h4>Nieuw</h4>
                  {r.risks.added.length > 0 ? <Passages list={r.risks.added} /> : <p className="hint">Geen nieuwe zinnen gevonden.</p>}
                  <h4>Verdwenen</h4>
                  {r.risks.removed.length > 0 ? <Passages list={r.risks.removed} show={3} /> : <p className="hint">Geen verdwenen zinnen gevonden.</p>}
                </>
              ) : <p className="hint">{r.beforeUrl ? "De twee verslagen zijn te verschillend ingedeeld om eerlijk te vergelijken." : "Het verslag van een jaar eerder staat niet in de lijst met recente meldingen. Dat komt voor bij grote banken en bij nieuwe bedrijven."}</p>}
            </section>
            <section>
              <h3>Afhankelijk van klanten en leveranciers</h3>
              {r.dependence.length > 0 ? <Passages list={r.dependence} show={5} /> : <p className="hint">Hierover vond ik geen duidelijke zinnen in het verslag.</p>}
              <p className="hint">Een bedrijf moet het melden als een klant minstens 10% van de omzet levert. De naam van die klant staat er vaak niet bij.</p>
            </section>
            <section>
              <h3>Genoemde bedrijven</h3>
              {r.relations.length === 0 && <p className="hint">Er staan geen andere beursbedrijven als klant, leverancier of concurrent in het verslag.</p>}
              {ROLES.map(([roles, title]) => {
                const list = r.relations.filter((x) => roles.includes(x.role));
                return list.length > 0 && (
                  <div key={title}>
                    <h4>{title}</h4>
                    <ul className="relations">{list.map((x) => (
                      <li key={x.symbol}><button className="link" type="button" onClick={() => useView.getState().select(x.symbol)}>{x.symbol}</button> <span>{x.name}</span><details><summary>Zin uit het verslag</summary><p lang="en">{x.text}</p></details></li>
                    ))}</ul>
                  </div>
                );
              })}
              {r.relations.length > 0 && <p className="hint">Door de app ingedeeld op de woorden in de zin. Dat kan fout zijn, dus lees de zin erbij. Veel klanten en leveranciers noemt een bedrijf niet.</p>}
            </section>
            <Source name="SEC EDGAR" at={r.fetchedAt}>
              <External href={r.url}>Jaarverslag van {day(r.filed)} ({r.form})</External>{r.beforeUrl && <>, <External href={r.beforeUrl}>het verslag van {day(r.beforeFiled!)}</External></>}
            </Source>
          </>
        )}
      </Await>
    </div>
  );
}

export function DebtTab({ symbol }: { symbol: string }) {
  const query = useCredit(symbol);
  return (
    <div className="sheet">
      <Await query={query} title="De schulden kunnen niet laden">
        {(c) => (
          <>
            <section>
              <h3>Schulden van het bedrijf</h3>
              {c.debt === null ? <p className="hint">{symbol} meldt geen lange schuld bij de SEC in een vorm die ik kan lezen. Dat is zo bij bedrijven zonder leningen, bij banken en bij veel buitenlandse bedrijven.</p> : (
                <>
                  <dl className="facts">
                    <div><dt>Schuld</dt><dd>$ {compact(c.debt)}</dd></div>
                    <div><dt>Kas en beleggingen</dt><dd>{c.cash === null ? "–" : `$ ${compact(c.cash)}`}</dd></div>
                    <div><dt>Rente per jaar</dt><dd>{c.interest === null ? "–" : `$ ${compact(c.interest)}`}</dd></div>
                    <div><dt>Gemiddelde rente</dt><dd>{c.rate === null ? "–" : `${num(c.rate, 1)}%`}</dd></div>
                    <div><dt>Winst gedeeld door rente</dt><dd>{num(c.coverage, 1)}</dd></div>
                  </dl>
                  <p className="hint">Stand op {day(c.asOf!)}.{c.year && ` Rente over het boekjaar tot ${day(c.year)}.`} Hoe lager winst gedeeld door rente, hoe krapper. Onder 1 verdient het bedrijf zijn rente niet.{c.interest === null && " De rente noemt dit bedrijf niet apart."}</p>
                </>
              )}
            </section>
            {c.due.length > 1 && (
              <section>
                <h3>Wanneer moet het terug</h3>
                <AmountBars title="Af te lossen, dollar" bars={c.due.map((d) => ({ key: d.label, label: d.label, value: d.amount }))} />
                <p className="hint">Geteld vanaf {day(c.dueFrom!)}. Veel aflossing op korte termijn betekent opnieuw lenen tegen de rente van dat moment.{c.due.length < 6 && " Het bedrijf meldt niet alle jaren."}</p>
              </section>
            )}
            <section>
              <h3>Wat lenen nu extra kost</h3>
              {c.problems.map((p) => <p key={p} className="notice" data-tone="error">{p}</p>)}
              {c.spreads.length > 0 && (
                <table className="data">
                  <thead><tr><th>Kredietklasse</th><th>Opslag</th><th>Maand eerder</th></tr></thead>
                  <tbody>{c.spreads.map((s) => <tr key={s.label}><th scope="row">{s.label}<small>{day(s.date)}</small></th><td>{num(s.value)}%</td><td>{s.before === null ? "–" : `${num(s.before)}%`}</td></tr>)}</tbody>
                </table>
              )}
              <p className="hint">Dit betalen bedrijven boven op de rente van de Amerikaanse overheid. Een stijging betekent dat beleggers banger worden. Dit zijn gemiddelden van de hele markt, niet van {symbol}. De koers van de eigen obligaties en de kredietklasse van een bedrijf zitten alleen in betaalde bronnen.</p>
            </section>
            <Source name="SEC EDGAR en FRED (ICE BofA)" at={c.fetchedAt}><External href={c.url}>Verslagen bij de SEC</External></Source>
          </>
        )}
      </Await>
    </div>
  );
}

const LEND = { easy: "Makkelijk", hard: "Moeilijk", none: "Niet mogelijk" } as const;
export function BorrowPart({ symbol }: { symbol: string }) {
  const { data: b, error } = useBorrow(symbol);
  const last = b?.fails.at(-1);
  return (
    <section>
      <h3>Aandelen lenen</h3>
      {error ? <p className="hint">{error.message}</p> : !b ? <Loading /> : (
        <>
          {b.problem && <p className="hint">{b.problem}</p>}
          <dl className="facts">
            <div><dt>Lenen om short te gaan</dt><dd>{b.status ? LEND[b.status] : "–"}</dd></div>
            <div><dt>Niet op tijd geleverd</dt><dd>{last ? compact(last.shares) : "0"}</dd></div>
            <div><dt>Gemeten op</dt><dd>{last ? day(last.date) : b.failsUntil ? day(b.failsUntil) : "–"}</dd></div>
          </dl>
          {b.fails.length > 1 && <Bars title="Niet op tijd geleverde aandelen, in duizend" format={(v) => num(v, v >= 100 ? 0 : 1)} bars={b.fails.slice(-10).map((f) => ({ key: f.date, label: short(f.date), value: f.shares / 1000, note: day(f.date) }))} />}
          <p className="hint">Of lenen makkelijk is, zegt Alpaca over zijn eigen voorraad. De rente die je voor het lenen betaalt, zit alleen in betaalde bronnen. Een groot of oplopend aantal niet geleverde aandelen kan wijzen op schaarste, maar komt ook door gewone vertraging. Het is de stand per dag, dus tel de dagen niet op.</p>
          <p className="source">Bron: Alpaca en SEC (fails-to-deliver){b.failsUntil && `, bekend tot ${day(b.failsUntil)}`}. De SEC publiceert dit twee tot vier weken later.</p>
        </>
      )}
    </section>
  );
}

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

export function LiquidityPart({ points }: { points: Macro["liquidity"] }) {
  const last = points.at(-1);
  if (!last) return <p className="hint">FRED gaf deze cijfers nu niet.</p>;
  const [month, year] = [points.at(-5), points.at(-53)];
  const values = points.map((p) => p.net);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const line = points.map((p, i) => `${(i / Math.max(1, points.length - 1)) * 100},${4 + ((high - p.net) / (high - low || 1)) * 92}`).join(" ");
  const dollars = (billions: number) => `$ ${compact(billions * 1e9)}`;
  return (
    <>
      <dl className="facts">
        <div><dt>Netto</dt><dd>{dollars(last.net)}</dd></div>
        <div><dt>Verschil met 4 weken eerder</dt><dd data-dir={direction(month && last.net - month.net)}>{month ? `${signed(last.net - month.net, 0)} mld.` : "–"}</dd></div>
        <div><dt>Verschil met een jaar eerder</dt><dd data-dir={direction(year && last.net - year.net)}>{year ? `${signed(last.net - year.net, 0)} mld.` : "–"}</dd></div>
      </dl>
      <figure className="curve">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`Van ${dollars(points[0]!.net)} op ${day(points[0]!.date)} naar ${dollars(last.net)} op ${day(last.date)}`}><polyline points={line} /></svg>
        <dl><div><dt>{day(points[0]!.date)}</dt><dd>{dollars(points[0]!.net)}</dd></div><div><dt>{day(last.date)}</dt><dd>{dollars(last.net)}</dd></div></dl>
      </figure>
      <p>Balans van de centrale bank {dollars(last.balance)}, min de kas van de overheid {dollars(last.treasury)}, min wat banken en fondsen er &apos;s nachts parkeren {dollars(last.repo)}.</p>
      <p className="hint">Dit is een ruwe maat voor hoeveel geld er rondgaat. Sommige beleggers letten erop, omdat aandelen het vaak moeilijker hebben als dit daalt. Dat verband is niet vast.</p>
      <p className="source">Bron: FRED (WALCL, WTREGEN, RRPONTSYD), week tot {day(last.date)}. Per week bijgewerkt.</p>
    </>
  );
}
