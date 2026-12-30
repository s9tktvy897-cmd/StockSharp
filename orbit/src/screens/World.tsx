import { useMemo, useState } from "react";
import type { NewsKind, WorldStory } from "../../shared/world";
import { useAgenda, useWorldNews } from "../api/company";
import { useNow } from "../components/Clocks";
import { External } from "../components/External";
import { Globe, KINDS, type Region, type Spot } from "../components/Globe";
import { ago } from "../components/NewsList";
import { Loading, Panel } from "../components/Panel";
import { Await } from "../components/tabs";
import { dateTime, duration } from "../lib/format";
import { EXCHANGES, NEW_YORK, PHASE_LABEL, marketStatus, toUtc, wallClock } from "../lib/marketHours";
import { useUser } from "../state/user";
import { useView } from "../state/view";

const REGIONS: readonly Region[] = [
  { name: "Wereld", at: null }, { name: "Amerika", at: [-85, 25] }, { name: "Europa", at: [12, 46] }, { name: "Midden-Oosten", at: [45, 28] }, { name: "Azië", at: [112, 25] },
];

function Exchanges() {
  const now = useNow();
  return (
      <>
        <ul className="exchange-list">
          {EXCHANGES.map((exchange) => {
            const s = marketStatus(exchange, now);
            return (
              <li key={exchange.id} data-phase={s.phase}>
                <b>{exchange.city}</b>
                <span className="clock-phase">{PHASE_LABEL[s.phase]}</span>
                <small>{exchange.name}</small>
                <small className="count">{s.next.kind === "close" ? "sluit" : "opent"} over {duration(s.next.at - now)}</small>
                {s.note && <small className="exchange-note">{s.note}</small>}
              </li>
            );
          })}
        </ul>
        <p className="hint pad">Eenmalige sluitingen, zoals een dag van rouw of een tyfoon, staan niet in deze berekening.</p>
      </>
  );
}

const day = new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "short", timeZone: "UTC" });
/** Quarterly figures that come next: my own shares first, otherwise the largest companies. */
function Upcoming() {
  const now = useNow();
  const { watchlists, portfolio } = useUser((s) => s.data);
  const mine = useMemo(() => new Set([...Object.values(watchlists).flatMap((l) => l.symbols), ...Object.values(portfolio).map((t) => t.symbol)]), [watchlists, portfolio]);
  const { calendar: query, dates } = useAgenda(mine);
  return (
    <Await query={query} title="De agenda kan niet laden">
      {(data) => {
        const coming = dates.filter((d) => d.date >= wallClock(now, NEW_YORK.zone).day);
        const own = coming.filter((d) => mine.has(d.symbol));
        const list = own.length > 0 ? own.slice(0, 14) : [...coming].sort((a, b) => (b.revenueEstimate ?? 0) - (a.revenueEstimate ?? 0)).slice(0, 14).sort((a, b) => a.date.localeCompare(b.date));
        return (
          <>
            <ul className="coming">
              {list.map((d) => {
                const left = toUtc(d.date, d.hour === "na" ? 960 : 570, NEW_YORK.zone) - now;
                return (
                  <li key={d.symbol + d.date}>
                    <button className="link" type="button" onClick={() => useView.getState().select(d.symbol, { screen: "terminal", tab: "analisten" })}>{d.symbol}</button>
                    <span>{day.format(Date.parse(d.date))}{d.hour === "voor" ? ", voor opening" : d.hour === "na" ? ", na sluiting" : ""}{d.basis ? "" : ", geschat"}</span>
                    <b>{left > 0 ? `over ${duration(left)}` : "vandaag"}</b>
                  </li>
                );
              })}
            </ul>
            {list.length === 0 && <p className="hint pad">De komende drie weken staat er niets gepland.</p>}
            <p className="source pad">{own.length > 0 ? "Aandelen uit je lijsten." : "Grootste bedrijven op verwachte omzet."} Bron: Finnhub, opgehaald {dateTime(data.fetchedAt)}.</p>
          </>
        );
      }}
    </Await>
  );
}

function News({ query, shown, spots, chosen, choose }: { query: ReturnType<typeof useWorldNews>; shown: WorldStory[]; spots: Spot[]; chosen: string | null; choose(key: string | null): void }) {
  const now = useNow();
  const spot = spots.find((s) => s.key === chosen);
  const stories = spot?.stories ?? shown;
  if (!query.data) return query.error ? <p className="hint pad">Geen nieuws op de bol: {query.error.message} De rest van de app werkt gewoon.</p> : <Loading label="Wereldnieuws laden" />;
  return (
    <>
      {spot && <p className="spot"><b>{spot.place}</b> <button className="btn" type="button" onClick={() => choose(null)}>Alles tonen</button></p>}
      <ul className="world-news">
        {stories.map((s) => (
          <li key={s.id} data-kind={s.kind}>
            <External href={s.url}>{s.title}</External>
            <p>{ago(s.time, now)} <span>{s.source}</span> <button className="link" type="button" onClick={() => choose(spotKey(s))}>{s.place}</button></p>
          </li>
        ))}
      </ul>
      {stories.length === 0 && <p className="hint pad">Geen nieuws van deze soort in de laatste 12 uur.</p>}
      <p className="source pad">Bron: GDELT, opgehaald {dateTime(query.data.fetchedAt)}. Een computer kiest de berichten over economie en oorlog, de soort en de plaats. Dat gaat soms mis. Zonder publicatietijd staat er wanneer GDELT het bericht vond. Open rondje: alleen het land of de staat is bekend.</p>
    </>
  );
}
const spotKey = (s: WorldStory) => `${s.lat},${s.lon}`;

/** One dot per place, in the colour of the subject that is reported most there. */
export function toSpots(stories: readonly WorldStory[]): Spot[] {
  const map = new Map<string, Spot>();
  for (const s of stories) {
    const spot = map.get(spotKey(s)) ?? { key: spotKey(s), place: s.place, at: [s.lon, s.lat] as [number, number], exact: s.exact, kind: s.kind, stories: [] };
    spot.stories.push(s);
    map.set(spot.key, spot);
  }
  for (const spot of map.values()) {
    const count = (kind: NewsKind) => spot.stories.filter((s) => s.kind === kind).length;
    for (const { kind } of spot.stories) if (count(kind) > count(spot.kind)) spot.kind = kind;
  }
  return [...map.values()];
}

export default function World() {
  const query = useWorldNews();
  const now = useNow();
  const [chosen, choose] = useState<string | null>(null);
  const [region, setRegion] = useState(REGIONS[0]!);
  const [only, setOnly] = useState<NewsKind | null>(null);
  const all = query.data?.stories;
  const shown = useMemo(() => (all ?? []).filter((s) => only === null || s.kind === only), [all, only]);
  const spots = useMemo(() => toSpots(shown), [shown]);
  return (
    <div className="world">
      <Panel id="wereld" title="Wereld">
        <div className="toolbar world-bar"><span className="group">
          {REGIONS.map((r) => <button key={r.name} type="button" aria-pressed={r === region} onClick={() => { choose(null); setRegion(r); }}>{r.name}</button>)}
        </span>
          <div className="kinds" role="group" aria-label="Soort nieuws">
            {(Object.keys(KINDS) as NewsKind[]).map((kind) => (
              <button key={kind} type="button" data-kind={kind} aria-pressed={only === kind} onClick={() => { choose(null); setOnly(only === kind ? null : kind); }}>
                {KINDS[kind].label} <b>{(all ?? []).filter((s) => s.kind === kind).length}</b>
              </button>
            ))}
          </div>
        </div>
        <Globe spots={spots} chosen={chosen} region={region} now={now} onChoose={choose} />
      </Panel>
      <div className="world-lists">
        <Panel id="wereldnieuws" title="Nieuws op locatie"><News query={query} shown={shown} spots={spots} chosen={chosen} choose={choose} /></Panel>
        <Panel id="komend" title="Komende cijfers"><Upcoming /></Panel>
        <Panel id="beurzen" title="Beurzen"><Exchanges /></Panel>
      </div>
    </div>
  );
}
