import { useMemo, useState } from "react";
import type { EarningsDate } from "../../shared/company";
import { useAgenda } from "../api/company";
import { useNames } from "../api/market";
import { useNow } from "../components/Clocks";
import { Panel } from "../components/Panel";
import { Certainty } from "../components/ReportDate";
import { Widget } from "../components/Widget";
import { Await, Source } from "../components/tabs";
import { compact, duration, num, time } from "../lib/format";
import { NEW_YORK, toUtc, wallClock } from "../lib/marketHours";
import { useUser } from "../state/user";
import { useView } from "../state/view";
import { Logo } from "../components/Logo";

const dayName = new Intl.DateTimeFormat("nl-NL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
/** Only the part of the day is known, so the clock counts down to the opening or the close of the exchange. */
const momentOf = (e: EarningsDate): number => toUtc(e.date, e.hour === "na" ? 960 : 570, NEW_YORK.zone);
const WHEN = { voor: "voor opening", na: "na sluiting", tijdens: "tijdens de beurs" } as const;

function Countdown({ next }: { next: EarningsDate }) {
  const at = momentOf(next);
  const left = at - useNow();
  return (
    <p className="countdown">
      <span>Eerstvolgende cijfers uit je lijsten</span>
      <button className="link" type="button" onClick={() => useView.getState().select(next.symbol, { screen: "terminal", tab: "analisten" })}>{next.symbol}</button>
      <b>{left > 0 ? duration(left) : "Vandaag verwacht"}</b>
      <span>{dayName.format(Date.parse(next.date))}{next.hour ? `, ${WHEN[next.hour]} van ${time(at)}` : ", tijd onbekend"}</span>
      <Certainty date={next} />
    </p>
  );
}

export default function Agenda() {
  const { watchlists, portfolio } = useUser((s) => s.data);
  const [only, setOnly] = useState(false);
  const [phoneView, setPhoneView] = useState<"filters" | "movers">("filters");
  const mine = useMemo(() => new Set([...Object.values(watchlists).flatMap((l) => l.symbols), ...Object.values(portfolio).map((t) => t.symbol)]), [watchlists, portfolio]);
  const today = wallClock(Date.now(), NEW_YORK.zone).day;
  const until = new Date(Date.parse(today) + 21 * 86_400_000).toISOString().slice(0, 10);
  const { calendar: query, dates: all, checking } = useAgenda(mine);
  const dates = all.filter((d) => d.date >= today && d.date <= until);
  const own = dates.filter((d) => mine.has(d.symbol));
  const days = new Map<string, EarningsDate[]>();
  for (const d of only ? own : dates) days.set(d.date, [...(days.get(d.date) ?? []), d]);
  // Per day the largest companies by expected revenue; my own shares always show.
  const rows = [...days].map(([day, list]) => ({ day, total: list.length, list: [...list.filter((d) => mine.has(d.symbol)), ...list.filter((d) => !mine.has(d.symbol))].slice(0, Math.max(12, list.filter((d) => mine.has(d.symbol)).length)) }));
  const names = useNames(rows.flatMap((r) => r.list.map((d) => d.symbol)));
  return (
    <div className="duo" data-view={phoneView}>
      <div className="toolbar phone-only">
        <span className="group">
          <button type="button" aria-pressed={phoneView === "filters"} onClick={() => setPhoneView("filters")}>Kwartaalcijfers</button>
          <button type="button" aria-pressed={phoneView === "movers"} onClick={() => setPhoneView("movers")}>Economie</button>
        </span>
      </div>
      <Panel id="cijfers" title="Kwartaalcijfers" meta="Komende drie weken">
        <Await query={query} title="De agenda kan niet laden">
          {(data) => (
            <>
              {checking > 0 && <p className="notice" role="status">Van {checking === 1 ? "1 aandeel" : `${checking} aandelen`} uit je lijsten zoek ik de echte datum nog op.</p>}
              {own[0] ? <Countdown next={own[0]} /> : <p className="countdown"><span>De komende drie weken staan er geen cijfers gepland voor aandelen in je lijsten.</span></p>}
              <div className="toolbar"><span className="group"><button type="button" aria-pressed={!only} onClick={() => setOnly(false)}>Alle bedrijven</button><button type="button" aria-pressed={only} onClick={() => setOnly(true)}>Alleen mijn aandelen ({own.length})</button></span></div>
              <div className="pad agenda">
                {rows.map(({ day, total, list }) => (
                  <section key={day}>
                    <h3>{dayName.format(Date.parse(day))}</h3>
                    <table className="data">
                      <thead><tr><th>Symbool</th><th>Bedrijf</th><th>Moment</th><th>Datum</th><th>Verwachte winst per aandeel</th><th>Verwachte omzet</th></tr></thead>
                      <tbody>{list.map((d) => (
                        <tr key={d.symbol + d.quarter} data-mine={mine.has(d.symbol) || undefined}>
                          <th scope="row"><button className="link with-logo" type="button" onClick={() => useView.getState().select(d.symbol, { screen: "terminal", tab: "analisten" })}><Logo symbol={d.symbol} />{d.symbol}</button></th>
                          <td>{names[d.symbol] ?? "–"}</td><td>{d.hour ? WHEN[d.hour] : "onbekend"}</td><td><Certainty date={d} /></td><td>{num(d.epsEstimate)}</td><td>{compact(d.revenueEstimate)}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                    {total > list.length && <p className="hint">En nog {total - list.length} kleinere bedrijven.</p>}
                  </section>
                ))}
                <Source name="Finnhub" at={data.fetchedAt}>Bij je eigen aandelen zoekt ORBIT de aangekondigde datum op in het nieuws. "Geschat" is een gok van de kalender en kan nog verschuiven.</Source>
              </div>
            </>
          )}
        </Await>
      </Panel>
      <Panel id="economie" title="Economische kalender" meta="Van TradingView">
        <Widget name="events" title="Economische kalender" settings={{ countryFilter: "us", importanceFilter: "0,1" }} />
      </Panel>
    </div>
  );
}
