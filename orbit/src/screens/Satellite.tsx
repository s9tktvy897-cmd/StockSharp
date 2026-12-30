import { useEffect, useMemo, useRef, useState } from "react";
import { HEAT_REGIONS, type Heat, type HeatRegion } from "../../shared/signals";
import { useHeat } from "../api/company";
import { HeatMap } from "../components/HeatMap";
import { Loading, Message } from "../components/Panel";
import { dateTime, num, pct, shortDay } from "../lib/format";
import { coordinates, layers } from "../lib/tiles";
import { useView } from "../state/view";

const wide = () => matchMedia("(min-width: 1000px)").matches;

function Region({ region, heat, close }: { region: HeatRegion; heat: Heat; close(): void }) {
  const c = heat.regions.find((r) => r.id === region.id)!;
  const [w, s, e, n] = region.box;
  const change = c.normal ? (c.count / c.normal - 1) * 100 : null;
  return (
    <section className="over heat-detail" aria-label={region.name}>
      <button className="icon-btn" type="button" onClick={close} aria-label="Sluiten">×</button>
      <small>Hitte, laatste 24 uur</small>
      <h2>{region.name}</h2>
      <small>{coordinates((s + n) / 2, (w + e) / 2)}</small>
      <p className="heat-count"><b>{num(c.count, 0)}</b><span>metingen<br />{region.note}</span></p>
      <dl className="facts">
        <div><dt>Warmtekracht</dt><dd>{num(c.power, 0)} MW</dd></div>
        <div><dt>Deel van de wereld</dt><dd>{num((c.count / heat.total) * 100, 1)}%</dd></div>
        <div><dt>Tegenover normaal</dt><dd>{change === null ? "–" : pct(change, 0)}</dd></div>
      </dl>
      {c.top.length > 0 && (
        <>
          <h3>Felste plekken</h3>
          <ul className="heat-top">{c.top.map(([lat, lon, power], i) => <li key={i}><span>{coordinates(lat, lon)}</span><b>{num(power, 0)} MW</b></li>)}</ul>
        </>
      )}
      {region.symbols.length > 0 && <><h3>Aandelen en fondsen die hiermee te maken hebben</h3><p className="chips">{region.symbols.map((x) => <button key={x} type="button" onClick={() => useView.getState().select(x, { screen: "terminal" })}>{x}</button>)}</p></>}
      <p className="hint">Meer metingen kan meer affakkelen of meer brand betekenen, minder kan ook door wolken komen. Eén dag zegt weinig. Geteld wordt alles binnen het kader, dus ook een stukje van de buren.{c.normal === null && ` ORBIT schrijft het elke dag op en kent na een week wat hier normaal is. Nu ${c.days === 1 ? "is er 1 dag" : `zijn er ${c.days} dagen`}.`}</p>
    </section>
  );
}

export default function Satellite() {
  const query = useHeat();
  const { data } = query;
  const pictures = useMemo(() => layers(Date.now()), []);
  const [layerId, setLayer] = useState("nacht");
  const [showHeat, setShowHeat] = useState(true);
  const [chosen, choose] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  const region = HEAT_REGIONS.find((r) => r.id === chosen) ?? null;
  const layer = pictures.find((l) => l.id === layerId) ?? null;
  const counts = useMemo(() => new Map((data?.regions ?? []).map((r) => [r.id, r.count])), [data]);
  const rows = useMemo(() => [...(data?.regions ?? [])].sort((a, b) => b.power - a.power), [data]);
  const sides = useMemo((): [number, number] => (wide() ? [320, 300] : [0, 0]), []);
  const hottest = rows[0] && HEAT_REGIONS.find((r) => r.id === rows[0]!.id);
  const box = useRef<HTMLDivElement>(null);
  // On a phone the list is below the map, so the map would be out of sight.
  useEffect(() => { if (chosen && !wide()) box.current?.scrollTo({ top: 0, behavior: "smooth" }); }, [chosen]);
  return (
    <div className="satellite" ref={box}>
      <HeatMap points={data?.points ?? []} counts={counts} chosen={region} layer={layer} showHeat={showHeat} sides={sides} onChoose={choose} onLayerError={() => setBroken(true)} />
      <div className="over heat-bar">
        <span className="group" role="group" aria-label="Achtergrond">
          {pictures.map((l) => <button key={l.id} type="button" aria-pressed={layerId === l.id} onClick={() => { setBroken(false); setLayer(l.id); }}>{l.label}</button>)}
          <button type="button" aria-pressed={layerId === "kaart"} onClick={() => setLayer("kaart")}>Kaart</button>
        </span>
        <span className="group"><button type="button" aria-pressed={showHeat} onClick={() => setShowHeat(!showHeat)}>Hitte</button></span>
        {data && <dl><div><dt>Metingen, 24 uur</dt><dd>{num(data.total, 0)}</dd></div>{hottest && <div><dt>Meeste warmte</dt><dd>{hottest.name}</dd></div>}<div><dt>Laatste meting</dt><dd>{dateTime(data.until)}</dd></div></dl>}
      </div>
      <section className="over heat-list" aria-label="Gebieden">
        <p className="hint">Hitte die satellieten zagen: affakkelen bij olievelden, bosbranden en industrie. Kies een gebied om erheen te gaan.</p>
        {!data ? (query.error ? <Message title="De hitte kan niet laden" action={<button className="btn" type="button" onClick={() => void query.refetch()}>Opnieuw proberen</button>}>{query.error.message}</Message> : <Loading label="Satellietmetingen laden" />) : (
          <>
            {data.problems.map((p) => <p key={p} className="notice">{p}</p>)}
            <p className="heat-head"><span>Gebied</span><span>Metingen</span><span>MW</span></p>
            <ul>{rows.map((r) => {
              const info = HEAT_REGIONS.find((x) => x.id === r.id)!;
              return (
                <li key={r.id}><button type="button" aria-pressed={chosen === r.id} onClick={() => choose(chosen === r.id ? null : r.id)}>
                  <span><b>{info.name}</b><small>{info.note}</small></span><b>{num(r.count, 0)}</b><span>{num(r.power, 0)}</span>
                </button></li>
              );
            })}</ul>
          </>
        )}
        <p className="source">Bron: NASA FIRMS, VIIRS op {data?.satellites.join(" en ") ?? "NOAA-20 en NOAA-21"}. {data && `De kaart tekent de ${num(data.points.length, 0)} felste punten. Onzekere metingen tellen niet mee. `}{layer && (broken ? "NASA geeft deze foto nu niet." : `Foto: NASA GIBS, ${shortDay(layer.day)}${layer.id === "jaar" ? ` ${layer.day.slice(0, 4)}` : ""}.`)}</p>
      </section>
      {region && data && <Region region={region} heat={data} close={() => choose(null)} />}
    </div>
  );
}
