import { useMemo, useState } from "react";
import type { NewsKind, Part, WorldStory } from "../../shared/world";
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
import { Logo } from "../components/Logo";

const REGIONS: readonly (Region & { part: Part | null })[] = [
  { name: "Wereld", at: null, part: null },
  ...([["Amerika", [-85, 25]], ["Europa", [12, 46]], ["Midden-Oosten", [45, 28]], ["Afrika", [20, 3]], ["Azië", [105, 25]], ["Oceanië", [140, -25]]] as [Part, [number, number]][]).map(([part, at]) => ({ name: part, at, part })),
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
                    <button className="link with-logo" type="button" onClick={() => useView.getState().select(d.symbol, { screen: "terminal", tab: "analisten" })}><Logo symbol={d.symbol} />{d.symbol}</button>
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

const FIRST = 60;
function News({ query, shown, spots, chosen, choose, clear }: { clear: (() => void) | null; query: ReturnType<typeof useWorldNews>; shown: WorldStory[]; spots: Spot[]; chosen: string | null; choose(key: string | null): void }) {
  const now = useNow();
  const spot = spots.find((s) => s.key === chosen);
  const [count, setCount] = useState(FIRST);
  const [big, setBig] = useState(false);
  const stories = useMemo(() => {
    const list = spot?.stories ?? shown;
    return big ? [...list].sort((a, b) => b.sites - a.sites || b.time - a.time) : list;
  }, [spot, shown, big]);
  if (!query.data) return query.error ? <p className="hint pad">Geen nieuws op de bol: {query.error.message} De rest van de app werkt gewoon.</p> : <Loading label="Wereldnieuws laden" />;
  return (
    <>
      {spot && <p className="spot"><b>{spot.place}</b> <button className="btn" type="button" onClick={() => choose(null)}>Alles tonen</button></p>}
      <p className="world-count">
        <span>{stories.length} berichten van {new Set(stories.map((s) => s.source)).size} sites</span>
        <button className="link" type="button" aria-pressed={big} onClick={() => setBig(!big)}>{big ? "Nieuwste eerst" : "Grootste eerst"}</button>
        {clear && <button className="link" type="button" onClick={clear}>Filters wissen</button>}
      </p>
      <ul className="world-news">
        {stories.slice(0, count).map((s) => (
          <li key={s.id} data-kind={s.kind}>
            <External href={s.url}>{s.title}</External>
            <p>{ago(s.time, now)} <span>{s.source}</span> {s.sites > 1 && <span className="sites">{s.sites} sites</span>} {s.place && <button className="link" type="button" onClick={() => choose(spotKey(s))}>{s.place}</button>}</p>
          </li>
        ))}
      </ul>
      {stories.length > count && <p className="pad"><button className="btn" type="button" onClick={() => setCount(count + FIRST)}>Meer berichten</button></p>}
      {stories.length === 0 && <p className="hint pad">Geen nieuws gevonden in de laatste 24 uur.</p>}
      <p className="source pad">Bron: GDELT, opgehaald {dateTime(query.data.fetchedAt)}. Alleen Engelstalige sites. Een computer kiest de berichten over economie en oorlog, de soort en de plaats. Dat gaat soms mis. Zonder publicatietijd staat er wanneer GDELT het bericht vond. Open rondje: alleen het land of de staat is bekend.</p>
    </>
  );
}
const spotKey = (s: WorldStory) => `${s.lat},${s.lon}`;

/** One dot per place, in the colour of the subject that is reported most there. */
export function toSpots(stories: readonly WorldStory[]): Spot[] {
  const map = new Map<string, Spot>();
  for (const s of stories) {
    if (s.place === null) continue;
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
  const [country, setCountry] = useState("");
  const [text, setText] = useState("");
  const all = query.data?.stories;
  const words = text.toLowerCase().split(/\s+/).filter(Boolean).join(" ");
  // Everything but the subject, so the numbers at the subjects fit the other choices.
  const near = useMemo(() => {
    const parts = words.split(" ").filter(Boolean);
    return (all ?? []).filter((s) => (region.part === null || s.part === region.part) && (country === "" || s.country === country)
      && parts.every((w) => `${s.title} ${s.place ?? ""} ${s.source}`.toLowerCase().includes(w)));
  }, [all, region, country, words]);
  const countries = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of all ?? []) if (s.country && (region.part === null || s.part === region.part)) map.set(s.country, (map.get(s.country) ?? 0) + 1);
    return [...map].sort((a, b) => a[0].localeCompare(b[0], "nl"));
  }, [all, region]);
  const shown = useMemo(() => near.filter((s) => only === null || s.kind === only), [near, only]);
  const filtered = region.part !== null || country !== "" || words !== "" || only !== null;
  const clear = () => { choose(null); setRegion(REGIONS[0]!); setCountry(""); setText(""); setOnly(null); };
  const spots = useMemo(() => toSpots(shown), [shown]);
  return (
    <div className="world">
      <Panel id="wereld" title="Wereld">
        <div className="toolbar world-bar"><span className="group">
          {REGIONS.map((r) => <button key={r.name} type="button" aria-pressed={r === region} onClick={() => { choose(null); setCountry(""); setRegion(r); }}>{r.name}</button>)}
        </span>
          <div className="kinds" role="group" aria-label="Soort nieuws">
            {(Object.keys(KINDS) as NewsKind[]).map((kind) => (
              <button key={kind} type="button" data-kind={kind} aria-pressed={only === kind} onClick={() => { choose(null); setOnly(only === kind ? null : kind); }}>
                {KINDS[kind].label} <b>{near.filter((s) => s.kind === kind).length}</b>
              </button>
            ))}
          </div>
        </div>
        <Globe spots={spots} chosen={chosen} region={region} now={now} onChoose={choose} />
      </Panel>
      <div className="world-lists">
        <Panel id="wereldnieuws" title="Wereldnieuws">
          <div className="world-find">
            <input type="search" aria-label="Zoeken in wereldnieuws" placeholder="Zoeken, zoals oil of Fed" value={text} onChange={(e) => { choose(null); setText(e.target.value); }} />
            <select aria-label="Land" value={country} onChange={(e) => { choose(null); setCountry(e.target.value); }}>
              <option value="">Alle landen</option>
              {countries.map(([name, n]) => <option key={name} value={name}>{name} ({n})</option>)}
            </select>
          </div>
          <News key={`${region.name}/${country}/${only}/${words}`} query={query} shown={shown} spots={spots} chosen={chosen} choose={choose} clear={filtered ? clear : null} />
        </Panel>
        <div className="world-under">
          <Panel id="komend" title="Komende cijfers"><Upcoming /></Panel>
          <Panel id="beurzen" title="Beurzen"><Exchanges /></Panel>
        </div>
      </div>
    </div>
  );
}
