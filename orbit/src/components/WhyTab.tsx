import { type ReactNode, useEffect, useMemo } from "react";
import type { Filing } from "../../shared/ownership";
import { useAnalysts, useAttention, useCompany, useDaily, useFilings, useNewsOf } from "../api/company";
import { type Day, SPLIT_MIN_DAYS, changeOver, mean, reactions, seasonality, splitMove } from "../lib/analysis";
import { compact, date, day, direction, num, pct, time } from "../lib/format";
import { NEW_YORK, wallClock } from "../lib/marketHours";
import { mergeNews } from "../lib/news";
import { SECTORS, sectorOf } from "../lib/sectors";
import { watchSymbols } from "../state/feed";
import { changePctOf, useQuotes } from "../state/quotes";
import { Bars } from "./Bars";
import { External } from "./External";
import { useCandles } from "./LiveChart";
import { Loading } from "./Panel";

/** Items of an 8-K that a reader can use; the numbers are those of the SEC. */
export const ITEMS: Record<string, string> = {
  "1.01": "belangrijk contract", "1.02": "contract beëindigd", "1.03": "faillissement", "1.05": "cyberincident", "2.01": "overname of verkoop afgerond", "2.02": "resultaten", "2.03": "nieuwe schuld",
  "2.05": "kosten van een herstructurering", "2.06": "afwaardering", "3.01": "waarschuwing over de notering", "3.02": "verkoop van aandelen", "4.02": "eerdere cijfers onbetrouwbaar",
  "5.01": "andere eigenaar", "5.02": "wijziging in de leiding", "5.03": "wijziging van de statuten", "5.07": "uitslag aandeelhoudersvergadering", "7.01": "toelichting voor beleggers", "8.01": "overig nieuws",
};
export const describe8K = (f: Filing): string => f.items.flatMap((i) => ITEMS[i] ?? []).join(", ") || "melding";

const dayOf = (ms: number) => wallClock(ms, NEW_YORK.zone).day;
const Row = ({ label, value, scale, children }: { label: string; value: number; scale: number; children?: ReactNode }) => (
  <div className="split-row">
    <span>{label}</span>
    <span className="sector-bar" aria-hidden="true"><i data-dir={direction(value)} style={{ width: `${(Math.abs(value) / scale) * 50}%`, ...(value < 0 ? { right: "50%" } : { left: "50%" }) }} /></span>
    <b className="mono" data-dir={direction(value)}>{pct(value)}</b>
    <small>{children}</small>
  </div>
);

export function WhyTab({ symbol }: { symbol: string }) {
  const company = useCompany(symbol);
  const etf = sectorOf(company.data?.profile?.industry);
  const needed = useMemo(() => [symbol, "SPY", ...(etf ? [etf] : [])], [symbol, etf]);
  useEffect(() => watchSymbols(needed), [needed]);
  const quotes = useQuotes(needed);
  const daily = useDaily(company.isPending ? [] : needed);
  const months = useCandles(symbol, "1M");
  const [news] = useNewsOf([symbol]);
  const filings = useFilings(symbol);
  const analysts = useAnalysts(symbol);
  const attention = useAttention(symbol);
  const [move, market, sector] = [symbol, "SPY", etf ?? "SPY"].map((s) => changePctOf(quotes.get(s)));
  const series = (s: string): Day[] => daily.data?.get(s) ?? [];
  const at = quotes.get(symbol)?.time;
  const missing = needed.filter((s) => changePctOf(quotes.get(s)) === null);

  // --- Today, split over market, sector and the share itself
  const split = daily.data && move != null && market != null && sector != null && symbol !== "SPY" ? splitMove(series(symbol), series("SPY"), etf ? series(etf) : null, { share: move, market, sector }) : null;
  const scale = split ? Math.max(0.1, ...[move!, split.market, split.sector, split.own].map(Math.abs)) : 1;

  // --- Timeline of the last trading day and the evening before it
  const from = (at ?? Date.now()) - 36 * 3_600_000;
  const events = useMemo(() => [
    ...mergeNews(news?.data?.items ?? []).filter((s) => s.time >= from).slice(0, 12).map((s) => ({ at: s.time, kind: "Nieuws", text: s.title, url: s.url, source: s.source })),
    ...(filings.data?.filings ?? []).filter((f) => f.accepted >= from).map((f) => ({ at: f.accepted, kind: f.items.includes("2.02") ? "Cijfers" : "SEC", text: `${f.form}: ${describe8K(f)}`, url: f.url, source: "SEC" })),
  ].sort((a, b) => b.at - a.at), [news?.data, filings.data, from]);
  const next = analysts.data?.next;

  // --- Reaction to results
  const reports = (filings.data?.filings ?? []).filter((f) => f.items.includes("2.02")).map((f) => f.accepted).slice(0, 8);
  const sixYears = useCandles(symbol, "1D");
  const history = useMemo((): Day[] => (sixYears.data?.candles ?? []).map((c) => ({ ...c, day: dayOf(c.time), vwap: null })), [sixYears.data]);
  const reacted = useMemo(() => reactions(history, reports), [history, reports.join()]); // eslint-disable-line
  const stats = useMemo(() => (months.data ? seasonality(months.data.candles, Date.now()) : null), [months.data]);
  const years = stats ? Math.max(...stats.map((s) => s.years)) : 0;
  const noPrices = daily.error ?? sixYears.error ?? months.error;
  const chartMissing = noPrices ? <p className="hint">{noPrices.message}</p> : <Loading />;
  const weeks = attention.data?.news;
  const usualNews = weeks && weeks.length > 1 ? mean(weeks.slice(0, -1).map((w) => w.count)) : null;
  const views = attention.data?.views;
  const [recentViews, usualViews] = views && views.days.length > 40 ? [mean(views.days.slice(-7).map((d) => d.views)), mean(views.days.slice(0, -7).map((d) => d.views))] : [null, null];

  return (
    <div className="sheet">
      <section>
        <h3>Vandaag los van de markt</h3>
        {split ? (
          <>
            <Row label={symbol} value={move!} scale={scale}>de hele beweging</Row>
            <Row label="Markt" value={split.market} scale={scale}>{num(split.betaMarket)} × SPY {pct(market)}</Row>
            {etf && <Row label="Sector" value={split.sector} scale={scale}>{num(split.betaSector)} × ({etf} {pct(sector)} min SPY)</Row>}
            <Row label="Het aandeel zelf" value={split.own} scale={scale}>wat overblijft</Row>
            <p className="hint">Hoe sterk {symbol} meebeweegt is berekend over de laatste {split.days} handelsdagen. {etf ? `Als sector is ${SECTORS[etf]} (${etf}) gebruikt, gekozen op de bedrijfstak "${company.data?.profile?.industry}".` : "Van dit aandeel is de sector niet bekend."}</p>
          </>
        ) : daily.data && quotes.size > 0 ? <p className="hint">{missing.length > 0 ? `De koers van ${missing.join(" en ")} is er nog niet.` : symbol === "SPY" ? "SPY is zelf de maatstaf voor de markt." : `De geschiedenis is te kort: hiervoor zijn minstens ${SPLIT_MIN_DAYS} handelsdagen nodig.`}</p> : chartMissing}
      </section>

      <section>
        <h3>Wat er rond die beweging gebeurde</h3>
        <p className="hint">Mogelijke oorzaken, geen bewezen verklaring. Een bericht kan ook juist op de koers volgen.</p>
        <ol className="timeline">
          {events.map((e, i) => <li key={i}><time>{date(e.at).replace(/ \d{4}$/, "")} {time(e.at)}</time><span data-kind={e.kind}>{e.kind}</span><div><External href={e.url}>{e.text}</External></div><small>{e.source}</small></li>)}
        </ol>
        {events.length === 0 && (news?.isPending || filings.isPending ? <Loading /> : <p>Geen nieuws of SEC-meldingen in de anderhalve dag voor de laatste koers.</p>)}
        {filings.error && <p className="hint">{filings.error.message}</p>}
        {next && <p className="hint">Volgende kwartaalcijfers: {day(next.date)}{next.basis ? "" : ", geschat"}.</p>}
      </section>

      <section>
        <h3>Reactie op kwartaalcijfers</h3>
        {reacted.length > 0 ? (
          <>
            <Bars signed title="Koers op de eerste handelsdag erna, in procent" format={(v) => num(v, 1)} bars={[...reacted].reverse().map((r) => ({ key: r.day, label: r.day.slice(2, 7).split("-").reverse().join("-"), value: r.change, note: day(r.day) }))} />
            <p>Gemiddeld {num(mean(reacted.map((r) => Math.abs(r.change))), 1)}% op of neer over {reacted.length} keer. Na vijf dagen stond de koers {reacted.filter((r) => (r.after5 ?? 0) > 0).length} van de {reacted.filter((r) => r.after5 !== null).length} keer hoger dan voor de cijfers.</p>
            {reacted.length < 8 && <p className="hint">Van minder dan 8 kwartalen zijn een melding en koersen bekend.</p>}
          </>
        ) : history.length === 0 ? chartMissing : <p className="hint">{filings.error?.message ?? "De SEC heeft geen meldingen met kwartaalcijfers van dit symbool (8-K, onderdeel 2.02)."}</p>}
      </section>

      <section>
        <h3>Seizoenspatroon</h3>
        {!stats ? chartMissing : years < 5 ? <p className="hint">Er zijn maar {years} jaren bekend. Dat is te weinig voor een patroon.</p> : (
          <>
            <table className="data">
              <thead><tr><th>Maand</th><th>Gemiddeld</th><th>Spreiding</th><th>Hoger</th></tr></thead>
              <tbody>{stats.map((s) => <tr key={s.month}><th scope="row">{MONTHS[s.month]}</th><td data-dir={direction(s.mean)}>{pct(s.mean, 1)}</td><td>± {num(s.deviation, 1)}%</td><td>{s.up} van {s.years}</td></tr>)}</tbody>
            </table>
            <p className="hint">Hooguit {years} jaar per maand, zonder dividend. Dat is weinig: een gemiddelde dat kleiner is dan de spreiding kan toeval zijn. Het zegt niets over de volgende keer.</p>
          </>
        )}
      </section>

      <section>
        <h3>Relatieve kracht</h3>
        {daily.data ? (
          <table className="data">
            <thead><tr><th>Periode</th><th>{symbol}</th><th>S&amp;P 500</th>{etf && <th>{etf}</th>}<th title="Verschil met de S&amp;P 500">Verschil</th></tr></thead>
            <tbody>{([[5, "Week"], [21, "Maand"], [63, "Kwartaal"], [250, "Jaar"]] as const).map(([n, label]) => {
              const [a, b, c] = [changeOver(series(symbol), n), changeOver(series("SPY"), n), etf ? changeOver(series(etf), n) : null];
              const gap = a !== null && b !== null ? a - b : null;
              return <tr key={n}><th scope="row">{label}</th><td data-dir={direction(a)}>{pct(a, 1)}</td><td>{pct(b, 1)}</td>{etf && <td>{pct(c, 1)}</td>}<td data-dir={direction(gap)}>{pct(gap, 1)}</td></tr>;
            })}</tbody>
          </table>
        ) : chartMissing}
      </section>

      <section>
        <h3>Aandacht</h3>
        {attention.isPending ? <Loading /> : (
          <>
            {weeks && usualNews !== null && (
              <>
                <Bars title="Nieuwsberichten per week" format={(v) => num(v, 0)} bars={weeks.map((w, i) => ({ key: w.until, label: i === weeks.length - 1 ? "nu" : `-${weeks.length - 1 - i} wk`, value: w.count, note: `Week tot ${day(w.until)}` }))} />
                <p>{weeks.some((w) => w.capped) ? "De bron geeft hooguit zo'n 250 berichten per week. Bij dit aandeel is die grens bereikt, dus de vergelijking zegt niets." : `Deze week ${num(weeks.at(-1)!.count, 0)} berichten, tegen gemiddeld ${num(usualNews, 0)}.`}</p>
              </>
            )}
            {recentViews !== null && usualViews ? <p>De Wikipedia-pagina "{views!.title}" kreeg de laatste 7 dagen gemiddeld {compact(recentViews)} bezoeken per dag, tegen {compact(usualViews)} in de weken ervoor ({pct((recentViews / usualViews - 1) * 100, 0)}).</p>
              : <p className="hint">{attention.data?.problem ?? attention.error?.message ?? "Van Wikipedia zijn te weinig dagen bekend."}</p>}
          </>
        )}
      </section>
      <p className="source">Bronnen: Alpaca (koershistorie), Finnhub (koers en nieuws), SEC (meldingen), Wikimedia (bezoeken).</p>
    </div>
  );
}
const MONTHS = ["Januari", "Februari", "Maart", "April", "Mei", "Juni", "Juli", "Augustus", "September", "Oktober", "November", "December"];
