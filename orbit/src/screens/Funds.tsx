import { useDeferredValue, useState } from "react";
import type { Fund, FundHit, Position } from "../../shared/markets";
import { useFund, useFundSearch } from "../api/company";
import { External } from "../components/External";
import { Loading, Message, Panel } from "../components/Panel";
import { Await } from "../components/tabs";
import { compact, day, direction, num, pct } from "../lib/format";
import { useView } from "../state/view";
import { Logo } from "../components/Logo";

/** Well-known funds, by their number at the SEC. The numbers come from the list of the SEC itself. */
const KNOWN: readonly [title: string, funds: FundHit[]][] = [
  ["Bekende beleggers", [[1067983, "Berkshire Hathaway"], [2026053, "Pershing Square"], [1536411, "Duquesne Family Office"], [1029160, "Soros Fund Management"], [921669, "Carl Icahn"], [1656456, "Appaloosa"], [1040273, "Third Point"], [1061768, "Baupost Group"], [1709323, "Himalaya Capital"]]],
  ["Hedgefondsen", [[1350694, "Bridgewater"], [1037389, "Renaissance Technologies"], [1423053, "Citadel Advisors"], [1273087, "Millennium"], [1009207, "D. E. Shaw"], [1179392, "Two Sigma"], [1603466, "Point72"], [1167557, "AQR Capital"], [1791786, "Elliott"], [1103804, "Viking Global"], [1061165, "Lone Pine"], [1647251, "TCI"], [1418814, "ValueAct"], [1517137, "Starboard Value"]]],
  ["Technologie en groei", [[1167483, "Tiger Global"], [1135730, "Coatue"], [1747057, "D1 Capital"], [1541617, "Altimeter"], [1387322, "Whale Rock"], [2045724, "Situational Awareness"], [1697748, "ARK Invest"]]],
].map(([title, list]) => [title as string, (list as [number, string][]).map(([cik, name]) => ({ cik, name }))]);

const FILTERS = [["all", "Grootste"], ["new", "Nieuw"], ["up", "Bijgekocht"], ["down", "Afgebouwd"], ["gone", "Verkocht"]] as const;
type Filter = (typeof FILTERS)[number][0];
const change = (p: Position): number | null => (p.before ? (p.shares / p.before - 1) * 100 : null);
/** What the change is worth at the price of the quarter end. */
const moved = (p: Position): number => (p.before === null ? 0 : Math.abs(p.shares - p.before) * (p.value / p.shares));
const FITS: Record<Exclude<Filter, "gone">, (p: Position) => boolean> = {
  all: () => true, new: (p) => p.before === 0, up: (p) => (change(p) ?? 0) > 0.05, down: (p) => (change(p) ?? 0) < -0.05,
};
const OPTION = { call: "Callopties", put: "Putopties" } as const;

const Share = ({ symbol, name, option }: Pick<Position, "symbol" | "name" | "option">) => (
  <th scope="row">{symbol ? <button className="link with-logo" type="button" onClick={() => useView.getState().select(symbol, { screen: "terminal", tab: "insiders" })}><Logo symbol={symbol} />{symbol}</button> : "–"}<small>{name}{option && `, ${OPTION[option]}`}</small></th>
);

function Holdings({ f }: { f: Fund }) {
  const [filter, setFilter] = useState<Filter>("all");
  const shown = filter === "gone" ? [] : f.positions.filter(FITS[filter]).sort((a, b) => (filter === "all" ? b.value - a.value : moved(b) - moved(a)));
  const top10 = f.positions.slice(0, 10).reduce((a, p) => a + p.weight, 0);
  const grown = f.totalBefore ? (f.total / f.totalBefore - 1) * 100 : null;
  const widest = Math.max(...f.positions.map((p) => p.weight), 1);
  const old = Date.now() - Date.parse(f.period) > 230 * 86_400_000;
  return (
    <>
      <div className="pad fund-head">
        {old && <p className="notice">Dit fonds meldde na {day(f.period)} niets meer. Dit is dus een oude stand.</p>}
        <dl className="facts">
          <div><dt>Gemelde waarde</dt><dd>$ {compact(f.total)}</dd></div>
          <div><dt>Verschil met een kwartaal eerder</dt><dd data-dir={direction(grown)}>{pct(grown, 1)}</dd></div>
          <div><dt>Posities</dt><dd>{num(f.count, 0)}</dd></div>
          <div><dt>Deel in de grootste 10</dt><dd>{num(top10, 0)}%</dd></div>
        </dl>
      </div>
      <div className="toolbar"><span className="group" role="group" aria-label="Welke posities">
        {FILTERS.map(([id, label]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}
      </span></div>
      <div className="grow-scroll">
        {filter === "gone" ? (
          f.sold.length === 0 ? <Message title="Niets helemaal verkocht">Alle posities van een kwartaal eerder zijn er nog.</Message> : (
            <table className="data fund-table"><thead><tr><th>Aandeel</th><th>Waarde een kwartaal eerder</th></tr></thead>
              <tbody>{f.sold.map((p, i) => <tr key={i}><Share {...p} /><td>$ {compact(p.value)}</td></tr>)}</tbody></table>
          )
        ) : shown.length === 0 ? <Message title="Geen posities">Bij de 100 grootste posities is dit niet gebeurd.</Message> : (
          <table className="data fund-table">
            <thead><tr><th>Aandeel</th><th>Weging</th><th>Waarde</th><th>Aantal</th><th>Verandering</th></tr></thead>
            <tbody>{shown.map((p, i) => (
              <tr key={i}>
                <Share {...p} />
                <td className="weight"><i style={{ width: `${(p.weight / widest) * 100}%` }} /><span>{num(p.weight, 1)}%</span></td>
                <td>$ {compact(p.value)}</td><td>{compact(p.shares)}</td>
                <td data-dir={p.before === 0 ? "up" : direction(change(p))}>{p.before === null ? "–" : p.before === 0 ? "Nieuw" : Math.abs(change(p)!) < 0.05 ? "Gelijk" : pct(change(p), 1)}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
        <p className="source pad">Bron: SEC, <External href={f.url}>Form 13F van {day(f.filed)}</External>. Stand op {day(f.period)}{f.before && `, vergeleken met ${day(f.before)}`}. {f.count > 100 && "De 100 grootste posities. "}Fondsen melden dit tot 45 dagen later. Shortposities, obligaties en aandelen buiten de VS staan er niet in, dus dit is niet de hele portefeuille.</p>
      </div>
    </>
  );
}

function List({ hits, chosen, onChoose }: { hits: readonly FundHit[]; chosen: number; onChoose(hit: FundHit): void }) {
  return <ul className="pick-list">{hits.map((h) => <li key={h.cik}><button type="button" aria-pressed={h.cik === chosen} onClick={() => onChoose(h)}>{h.name}</button></li>)}</ul>;
}

export default function Funds() {
  const [chosen, setChosen] = useState<FundHit>(KNOWN[0]![1][0]!);
  const [text, setText] = useState("");
  const [phoneView, setPhoneView] = useState<"filters" | "movers">("filters");
  const question = useDeferredValue(text.trim());
  const search = useFundSearch(question);
  const query = useFund(chosen.cik);
  const choose = (hit: FundHit) => { setChosen(hit); setPhoneView("movers"); };
  return (
    <div className="duo" data-slim data-view={phoneView}>
      <div className="toolbar phone-only"><span className="group">
        <button type="button" aria-pressed={phoneView === "filters"} onClick={() => setPhoneView("filters")}>Fonds kiezen</button>
        <button type="button" aria-pressed={phoneView === "movers"} onClick={() => setPhoneView("movers")}>Posities</button>
      </span></div>
      <Panel id="fondsen" title="Fondsen">
        <div className="toolbar"><input type="search" className="wide-search" aria-label="Zoek een fonds" placeholder="Zoek in alle fondsen bij de SEC" value={text} maxLength={60} onChange={(e) => setText(e.target.value)} /></div>
        <div className="grow-scroll">
          {question !== "" ? (search.data ? (search.data.funds.length > 0 ? <List hits={search.data.funds} chosen={chosen.cik} onChoose={choose} /> : <Message title="Geen fonds gevonden">Zoek op een deel van de Engelse naam.</Message>) : search.error ? <Message title="Zoeken lukt niet">{search.error.message}</Message> : <Loading label="Zoeken" />)
            : KNOWN.map(([title, funds]) => <section key={title}><h3 className="list-title">{title}</h3><List hits={funds} chosen={chosen.cik} onChoose={choose} /></section>)}
        </div>
      </Panel>
      <Panel id="posities" title={chosen.name} meta="Wat dit fonds in Amerikaanse aandelen heeft">
        <Await key={chosen.cik} query={query} title="Dit fonds kan niet laden">{(f) => <Holdings key={f.cik} f={f} />}</Await>
      </Panel>
    </div>
  );
}
