import { type ReactNode, useMemo, useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { type FigureKey, LINES, type Line, type Statement } from "../../shared/company";
import { useAnalysts, useCompany, useNewsOf, useStatements } from "../api/company";
import { compact, dateTime, day, direction, num, pct, price, signed } from "../lib/format";
import { mergeNews, newest } from "../lib/news";
import { useQuote } from "../state/quotes";
import { useView } from "../state/view";
import { AmountBars } from "./Bars";
import { Dialog } from "./Dialog";
import { External, forecastUrl } from "./External";
import { NewsList } from "./NewsList";
import { Certainty } from "./ReportDate";
import { Peers } from "./Peers";
import { Loading, Message } from "./Panel";
import { RevisionsPart } from "./Revisions";
import { Widget } from "./Widget";

/** Loading, failure with the reason, or the content. */
export function Await<T>({ query, children, title }: { query: UseQueryResult<T, Error>; children: (data: T) => ReactNode; title: string }) {
  if (query.data) return <>{children(query.data)}</>;
  if (query.isPending) return <Loading />;
  return <Message title={title} action={<button className="btn" onClick={() => void query.refetch()}>Opnieuw proberen</button>}>{query.error?.message}</Message>;
}
export const Source = ({ name, at, children }: { name: string; at: number; children?: ReactNode }) => (
  <p className="source">Bron: {name}, opgehaald {dateTime(at)}. {children}</p>
);

const HOUR_TEXT = { voor: ", voor opening", na: ", na sluiting", tijdens: ", tijdens de beurs" } as const;

const countries = new Intl.DisplayNames("nl", { type: "region" });
const country = (code: string) => (/^[A-Z]{2}$/.test(code) ? (countries.of(code) ?? code) : code);
const exchange = (name: string) => (/nasdaq/i.test(name) ? "Nasdaq" : /new york/i.test(name) ? "New York Stock Exchange" : name);

type Group = [title: string, rows: [key: FigureKey, label: string, kind: "x" | "%" | "$" | "n"][]];
const GROUPS: Group[] = [
  ["Waardering", [["pe", "Koers/winst", "n"], ["forwardPe", "Koers/winst, verwacht", "n"], ["ps", "Koers/omzet", "n"], ["pb", "Koers/boekwaarde", "n"], ["evEbitda", "EV/EBITDA", "n"], ["pfcf", "Koers/vrije kasstroom", "n"]]],
  ["Winstgevendheid", [["grossMargin", "Brutomarge", "%"], ["operatingMargin", "Operationele marge", "%"], ["netMargin", "Nettomarge", "%"], ["roe", "Rendement eigen vermogen", "%"]]],
  ["Groei", [["revenueGrowth", "Omzet, 12 maanden", "%"], ["epsGrowth", "Winst per aandeel, 12 maanden", "%"], ["revenueGrowth5", "Omzet per jaar, 5 jaar", "%"]]],
  ["Balans en dividend", [["debtToEquity", "Schuld/eigen vermogen", "n"], ["currentRatio", "Current ratio", "n"], ["interestCover", "Rentedekking", "n"], ["dividendYield", "Dividendrendement", "%"], ["payout", "Uitkering van de winst", "%"]]],
];

export function Overview({ symbol }: { symbol: string }) {
  const query = useCompany(symbol);
  const quote = useQuote(symbol);
  return (
    <Await query={query} title="Het profiel kan niet laden">
      {({ profile, figures, high52Date, low52Date, source, fetchedAt }) => {
        const { high52, low52 } = figures;
        const place = quote && high52 && low52 && high52 > low52 ? Math.min(100, Math.max(0, ((quote.last - low52) / (high52 - low52)) * 100)) : null;
        return (
          <div className="sheet">
            {profile ? (
              <>
                <p className="lead">{profile.industry}. {profile.country && `Land: ${country(profile.country)}. `}Beurs: {exchange(profile.exchange)}{profile.ipo && `, sinds ${profile.ipo.slice(0, 4)}`}.</p>
                <dl className="facts">
                  <div><dt>Beurswaarde</dt><dd>{profile.marketCap ? `$ ${compact(profile.marketCap)}` : "–"}</dd></div>
                  <div><dt>Aantal aandelen</dt><dd>{compact(profile.shares)}</dd></div>
                  <div><dt>Koers/winst</dt><dd>{num(figures.pe, 1)}</dd></div>
                  <div><dt>Bèta</dt><dd>{num(figures.beta)}</dd></div>
                </dl>
              </>
            ) : <p className="lead">De gratis bron heeft geen bedrijfsprofiel van {symbol}. Dat is normaal voor een ETF.</p>}
            {high52 !== undefined && low52 !== undefined && (
              <div className="range">
                <span>Laagste in 52 weken<b>{price(low52)}</b>{low52Date && <small>{day(low52Date)}</small>}</span>
                <span className="range-line">{place !== null && <i style={{ left: `${place}%` }} title={`Koers ${price(quote!.last)}`} />}</span>
                <span>Hoogste in 52 weken<b>{price(high52)}</b>{high52Date && <small>{day(high52Date)}</small>}</span>
              </div>
            )}
            {GROUPS.map(([title, rows]) => {
              const known = rows.filter(([key]) => figures[key] !== undefined);
              return known.length > 0 && (
                <section key={title}>
                  <h3>{title}</h3>
                  <dl className="pairs">{known.map(([key, label, kind]) => <div key={key}><dt>{label}</dt><dd>{kind === "%" ? `${num(figures[key], 1)}%` : num(figures[key], 1)}</dd></div>)}</dl>
                </section>
              );
            })}
            {profile && <section><h3>Vergeleken met soortgelijke bedrijven</h3><Peers symbol={symbol} /></section>}
            <Source name={source} at={fetchedAt}>De cijfers gaan over de laatste twaalf maanden of het laatste kwartaal.</Source>
            {profile?.website && <p className="source"><External href={profile.website}>Website van {profile.name}</External></p>}
          </div>
        );
      }}
    </Await>
  );
}

export function StockNews({ symbol }: { symbol: string }) {
  const [query] = useNewsOf([symbol]);
  const stories = useMemo(() => mergeNews(query?.data?.items ?? []), [query?.data]);
  const [all, setAll] = useState(false);
  const fresh = newest(stories, Date.now());
  const older = stories.length - fresh.length;
  return (
    <Await query={query!} title="Het nieuws kan niet laden">
      {() => (
        <>
          <NewsList stories={all ? stories : fresh} empty={`De afgelopen 7 dagen vond Finnhub geen nieuws over ${symbol}.`} />
          {older > 0 && !all && <div className="pad"><button className="btn" type="button" onClick={() => setAll(true)}>Toon ook {older} oudere berichten</button></div>}
        </>
      )}
    </Await>
  );
}

const LINE_TEXT: Record<Line, string> = {
  revenue: "Omzet", grossProfit: "Brutowinst", operatingIncome: "Bedrijfsresultaat", netIncome: "Nettowinst", eps: "Winst per aandeel", operatingCashFlow: "Operationele kasstroom", capex: "Investeringen",
};
const monthYear = new Intl.DateTimeFormat("nl-NL", { month: "short", year: "2-digit", timeZone: "UTC" });

export function Figures({ symbol }: { symbol: string }) {
  const query = useStatements(symbol);
  const [wanted, setKind] = useState<"quarters" | "years">("quarters");
  // Many foreign companies only send yearly figures to the SEC.
  const onlyYears = query.data?.quarters.length === 0;
  const kind = onlyYears ? "years" : wanted;
  const [widget, setWidget] = useState(false);
  if (widget) return (
    <div className="fill">
      <button className="btn" type="button" onClick={() => setWidget(false)}>Terug naar de cijfers van de SEC</button>
      <Widget name="financials" settings={{ symbol, displayMode: "regular" }} title={`Cijfers van ${symbol} bij TradingView`} />
    </div>
  );
  const other = <button className="btn" type="button" onClick={() => setWidget(true)}>Cijfers van TradingView</button>;
  if (query.isError && !query.data) return <Message title="Geen cijfers bij de SEC" action={other}>{query.error.message}</Message>;
  return (
    <Await query={query} title="De cijfers kunnen niet laden">
      {(s) => {
        const rows = s[kind].slice(-8);
        const back = kind === "quarters" ? 4 : 1;
        const at = (r: Statement) => (kind === "quarters" ? monthYear.format(Date.parse(r.end)) : r.end.slice(0, 4));
        const growth = (i: number): number | null => {
          const all = s[kind];
          const [now, then] = [all[all.length - rows.length + i]?.revenue, all[all.length - rows.length + i - back]?.revenue];
          return now !== undefined && then ? (now / then - 1) * 100 : null;
        };
        if (rows.length === 0) return <Message title="Geen cijfers gevonden" action={other}>De SEC heeft van {symbol} geen cijfers die ik kan lezen.</Message>;
        return (
          <div className="sheet">
            <div className="row-between">
              <span className="group" role="group" aria-label="Periode">
                <button type="button" disabled={onlyYears} aria-pressed={kind === "quarters"} onClick={() => setKind("quarters")}>Per kwartaal</button>
                <button type="button" aria-pressed={kind === "years"} onClick={() => setKind("years")}>Per jaar</button>
              </span>
              {other}
            </div>
            <AmountBars title={`Omzet in ${s.currency}`} bars={rows.map((r) => ({ key: r.end, label: at(r), value: r.revenue ?? null }))} />
            <AmountBars title={`Nettowinst in ${s.currency}`} bars={rows.map((r) => ({ key: r.end, label: at(r), value: r.netIncome ?? null }))} />
            <div className="scroll-x" tabIndex={0}>
              <table className="data">
                <thead><tr><th>Periode t/m</th>{rows.map((r) => <th key={r.end}>{at(r)}</th>).reverse()}</tr></thead>
                <tbody>
                  {LINES.filter((l) => rows.some((r) => r[l] !== undefined)).map((l) => (
                    <tr key={l}><th scope="row">{LINE_TEXT[l]}</th>{rows.map((r) => <td key={r.end}>{l === "eps" ? num(r.eps) : compact(r[l])}</td>).reverse()}</tr>
                  ))}
                  <tr><th scope="row">Omzetgroei op een jaar</th>{rows.map((r, i) => <td key={r.end} data-dir={direction(growth(i))}>{pct(growth(i), 1)}</td>).reverse()}</tr>
                  <tr><th scope="row">Nettomarge</th>{rows.map((r) => <td key={r.end}>{r.revenue && r.netIncome !== undefined ? `${num((r.netIncome / r.revenue) * 100, 1)}%` : "–"}</td>).reverse()}</tr>
                </tbody>
              </table>
            </div>
            <Source name={s.source} at={s.fetchedAt}>Laatste melding op {day(s.quarters.at(-1)?.filed ?? s.years.at(-1)!.filed)}. Het vierde kwartaal is het jaar min de eerste drie; de winst per aandeel is dan niet te berekenen. De winst per aandeel van oude periodes is niet altijd gecorrigeerd voor splitsingen. <External href={s.url}>Meldingen bij de SEC</External></Source>
          </div>
        );
      }}
    </Await>
  );
}

const RATINGS = [["strongBuy", "Sterk kopen"], ["buy", "Kopen"], ["hold", "Houden"], ["sell", "Verkopen"], ["strongSell", "Sterk verkopen"]] as const;

export function AnalystTab({ symbol }: { symbol: string }) {
  const query = useAnalysts(symbol);
  const [targets, setTargets] = useState(false);
  return (
    <div className="sheet">
      <section>
        <h3>Koersdoelen</h3>
        <p className="hint">TradingView laat ze zien in de Pro-grafiek: het hoogste, het gemiddelde en het laagste doel. Ik kan ze daar niet uitlezen. Een lijst met de doelen en wijzigingen per bank vraagt een betaalde bron.</p>
        <p className="actions">
          <button className="btn" type="button" onClick={() => setTargets(true)}>Koersdoelen in de grafiek</button>
          <External className="btn" href={forecastUrl(symbol)}>Pagina bij TradingView</External>
        </p>
        {targets && (
          <Dialog title={`Koersdoelen ${symbol}`} wide onClose={() => setTargets(false)}>
            <div className="dialog-chart"><Widget name="advanced-chart" title={`Koersdoelen van ${symbol}`} settings={{ autosize: true, symbol, interval: "D", timezone: "Europe/Amsterdam", theme: "dark", style: "1", backgroundColor: "#0c0c0c", studies: ["STD;Price%1Target"], hide_top_toolbar: true, save_image: false }} /></div>
          </Dialog>
        )}
      </section>
      <Await query={query} title="De adviezen kunnen niet laden">
        {(a) => (
          <>
            <section>
              <h3>Adviezen van analisten</h3>
              {a.ratings.length === 0 ? <p className="hint">Finnhub heeft geen adviezen over {symbol}.</p> : (
                <>
                  <ul className="rating-key">{RATINGS.map(([key, label]) => <li key={key} data-rating={key}>{label}</li>)}</ul>
                  {[...a.ratings].reverse().map((r) => {
                    const total = RATINGS.reduce((sum, [k]) => sum + r[k], 0);
                    return (
                      <div className="rating" key={r.period}>
                        <span>{monthYear.format(Date.parse(r.period))}</span>
                        <div role="img" aria-label={RATINGS.map(([k, l]) => `${l} ${r[k]}`).join(", ")}>
                          {RATINGS.map(([k, l]) => r[k] > 0 && <i key={k} data-rating={k} style={{ flexGrow: r[k] }} title={`${l}: ${r[k]}`}>{r[k]}</i>)}
                        </div>
                        <span>{total}</span>
                      </div>
                    );
                  })}
                </>
              )}
            </section>
            <RevisionsPart symbol={symbol} ratings={a.ratings} />
            <section>
              <h3>Winst per aandeel: verwacht en echt</h3>
              {a.earnings.length === 0 ? <p className="hint">Geen kwartalen bekend.</p> : (
                <table className="data">
                  <thead><tr><th>Boekkwartaal</th><th>Verwacht</th><th>Echt</th><th>Verschil</th><th>Verrassing</th></tr></thead>
                  <tbody>{a.earnings.map((e) => {
                    const gap = e.actual !== null && e.estimate !== null ? e.actual - e.estimate : null;
                    return <tr key={`${e.year}${e.quarter}`}><th scope="row">K{e.quarter} {e.year}</th><td>{num(e.estimate)}</td><td>{num(e.actual)}</td><td data-dir={direction(gap)}>{signed(gap)}</td><td data-dir={direction(gap)}>{pct(gap !== null && e.estimate ? (gap / Math.abs(e.estimate)) * 100 : null, 1)}</td></tr>;
                  })}</tbody>
                </table>
              )}
              <p className="lead">{a.next ? <>Volgende cijfers: <b>{day(a.next.date)}{a.next.hour && HOUR_TEXT[a.next.hour]}</b>. Analisten verwachten {compact(a.next.revenueEstimate)} omzet en een winst per aandeel van {num(a.next.epsEstimate)}. <Certainty date={a.next} /></> : "De datum van de volgende cijfers is nog niet bekend."}</p>
            </section>
            <Source name={a.source} at={a.fetchedAt}>De verwachte en echte winst zijn aangepast voor eenmalige posten en wijken daarom af van de cijfers bij de SEC. Adviezen van analisten zijn meningen.</Source>
          </>
        )}
      </Await>
      <button className="link" type="button" onClick={() => useView.getState().go("agenda")}>Naar de agenda</button>
    </div>
  );
}
