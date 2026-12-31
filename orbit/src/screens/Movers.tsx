import { useMemo, useState } from "react";
import { LEAP, type Mover, type MoversAnswer, WITHIN } from "../../shared/movers";
import { useEarnings, useMovers } from "../api/company";
import { External } from "../components/External";
import { ago } from "../components/NewsList";
import { Panel } from "../components/Panel";
import { type Shown, useShownPrices } from "../components/prices";
import { Await, Source } from "../components/tabs";
import { dateTime, day, direction, num, pct, price } from "../lib/format";
import { reasons } from "../lib/movers";
import { NEW_YORK, wallClock } from "../lib/marketHours";
import { useView } from "../state/view";
import { Logo } from "../components/Logo";

const SORTS = [["rate", "Vaakst sterk gestegen"], ["volume", "Meeste volume"], ["change", "Vandaag hardst omhoog"]] as const;
type Sort = (typeof SORTS)[number][0];
const value = (m: Mover, sort: Sort) => (sort === "rate" ? m.rate.up : sort === "volume" ? (m.volume ?? 0) : m.change);
const open = (symbol: string) => useView.getState().select(symbol, { screen: "terminal", tab: "waarom" });

/** Falls to the left and rises to the right, on one scale, so neither can be missed. */
function Chances({ mover, top }: { mover: Mover; top: number }) {
  const { up, down } = mover.rate;
  return (
    <span className="chances" title={`Na ${num(mover.rate.days, 0)} dagen van het afgelopen jaar gekeken`}>
      <b data-dir="down">{num(down, 0)}%</b>
      <span aria-hidden="true"><i data-dir="down" style={{ width: `${(down / top) * 50}%` }} /><i data-dir="up" style={{ width: `${(up / top) * 50}%` }} /></span>
      <b data-dir="up">{num(up, 0)}%</b>
    </span>
  );
}

function Row({ mover: m, top, shown, results }: { mover: Mover; top: number; shown: Shown | undefined; results: string | undefined }) {
  const change = shown?.change ?? m.change;
  return (
    <li>
      <button type="button" className="mover" onClick={() => open(m.symbol)}><Logo symbol={m.symbol} large /><span><b>{m.symbol}</b><span>{m.name}</span></span></button>
      <span className="mover-price"><b>$ {price(shown?.last ?? m.price)}</b> <span data-dir={direction(change)}>{pct(change, 1)}</span><small>{shown?.label}</small></span>
      <Chances mover={m} top={top} />
      <span className="mover-why">
        <span className="tags">{reasons(m, results).map((r) => <i key={r}>{r}</i>)}</span>
        {m.news && <small>{ago(m.news.time, Date.now())} <External href={m.news.url}>{m.news.title}</External> {m.news.source}</small>}
      </span>
    </li>
  );
}

function Past({ results }: { results: MoversAnswer["results"] }) {
  const done = results.flatMap((r) => r.outcome ?? []);
  const sum = (pick: (o: (typeof done)[number]) => number) => done.reduce((a, o) => a + pick(o), 0);
  const n = sum((o) => o.n);
  if (done.length === 0) return <p className="hint">ORBIT schrijft deze lijst elke beursdag na sluiting op{results[0] ? ` (sinds ${day(results[0].day)})` : ""} en telt {WITHIN} beursdagen later hoe het afliep. De eerste uitslag komt dus over ongeveer een week.</p>;
  const mean = sum((o) => o.mean * o.n) / n;
  return (
    <>
      <dl className="facts">
        <div><dt>Steeg {LEAP}% of meer</dt><dd data-dir="up">{num((sum((o) => o.up) / n) * 100, 0)}%</dd></div>
        <div><dt>Daalde {LEAP}% of meer</dt><dd data-dir="down">{num((sum((o) => o.down) / n) * 100, 0)}%</dd></div>
        <div><dt>Gemiddeld na {WITHIN} dagen</dt><dd data-dir={direction(mean)}>{pct(mean, 1)}</dd></div>
      </dl>
      <table className="data"><thead><tr><th>Lijst van</th><th>+{LEAP}%</th><th>−{LEAP}%</th><th>Gemiddeld</th><th>SPY</th></tr></thead>
        <tbody>{done.toReversed().slice(0, 15).map((o) => <tr key={o.day}><th scope="row">{day(o.day)}</th><td>{o.up} van {o.n}</td><td>{o.down} van {o.n}</td><td data-dir={direction(o.mean)}>{pct(o.mean, 1)}</td><td>{pct(o.spy, 1)}</td></tr>)}</tbody></table>
      <p className="hint">Een aandeel kan binnen {WITHIN} dagen eerst {LEAP}% stijgen en daarna {LEAP}% dalen, en telt dan twee keer. Kosten zijn niet meegerekend.</p>
    </>
  );
}

function View({ data }: { data: MoversAnswer }) {
  const [sort, setSort] = useState<Sort>("rate");
  const list = useMemo(() => [...data.movers].sort((a, b) => value(b, sort) - value(a, sort)), [data, sort]);
  const symbols = useMemo(() => data.movers.map((m) => m.symbol), [data]);
  const closes = useMemo(() => new Map(data.movers.map((m) => [m.symbol, { day: m.day, close: m.price }])), [data]);
  const prices = useShownPrices(symbols, closes);
  const today = wallClock(Date.now(), NEW_YORK.zone).day;
  const soon = new Date(Date.parse(today) + 7 * 86_400_000).toISOString().slice(0, 10);
  const dates = useEarnings().data?.dates;
  const reports = useMemo(() => new Map((dates ?? []).filter((d) => d.date >= today && d.date <= soon).map((d) => [d.symbol, d.date])), [dates, today, soon]);
  const top = Math.max(1, ...data.movers.flatMap((m) => [m.rate.up, m.rate.down]));
  return (
    <div className="movers-page">
      <Panel id="kansen" title="Kan snel hard bewegen" meta={`Uit ${num(data.scanned, 0)} aandelen`}>
        <p className="lead pad">Deze aandelen kunnen op korte termijn hard stijgen, maar <b>ongeveer even vaak hard dalen</b>. Vooraf weet niemand welke kant het op gaat. Dit is geen koopadvies.</p>
        {data.problems.map((p) => <p key={p} className="notice">{p}</p>)}
        <div className="toolbar"><span className="group" role="group" aria-label="Volgorde">{SORTS.map(([id, label]) => <button key={id} type="button" aria-pressed={sort === id} onClick={() => setSort(id)}>{label}</button>)}</span></div>
        <div className="movers-head" aria-hidden="true"><span>Aandeel</span><span>Koers en vandaag</span><span>{LEAP}% omlaag of omhoog binnen {WITHIN} dagen</span><span>Wat er speelt</span></div>
        <ul className="movers">{list.map((m) => <Row key={m.symbol} mover={m} top={top} shown={prices.get(m.symbol)} results={reports.get(m.symbol)} />)}</ul>
        <div className="pad"><Source name="Alpaca en Finnhub" at={data.fetchedAt}>Koersen van alle beurzen, minstens 15 minuten oud. De eerste twaalf worden live bijgewerkt.</Source></div>
      </Panel>
      <Panel id="kansen-uitslag" title="Zo liep het af" meta="Eerdere lijsten">
        <div className="pad movers-past">
          <Past results={data.results} />
          <h3>Zo kiest ORBIT ze</h3>
          <p>Van alle gewone aandelen op NYSE, Nasdaq en NYSE American blijven die van $ 3 en hoger over met genoeg handel ($ 20 miljoen per dag). Daarvan zie je de {data.movers.length} met de grootste dagelijkse uitslag, extra volume en koersgaten.</p>
          <p>De percentages tellen het afgelopen jaar: na hoeveel dagen stond het aandeel binnen {WITHIN} beursdagen {LEAP}% hoger, en na hoeveel dagen {LEAP}% lager. Beide kan ook.</p>
          <h3>Eerlijk is eerlijk</h3>
          <p>In ons eigen onderzoek over negen jaar zijn 34 manieren getest om de stijgers er vooraf uit te halen. Geen enkele verdiende aantoonbaar geld na kosten. Volume en nieuws voorspelden wel dát een aandeel hard ging bewegen, niet welke kant op.</p>
          <p className="source">Lijst van {day(data.day)}, gemaakt {dateTime(data.fetchedAt)}.</p>
        </div>
      </Panel>
    </div>
  );
}

export default function MoversScreen() {
  const query = useMovers();
  if (query.data) return <View data={query.data} />;
  return <div className="single"><Panel id="kansen" title="Kan snel hard bewegen"><Await query={query} title="Deze lijst kan niet laden">{() => null}</Await></Panel></div>;
}
