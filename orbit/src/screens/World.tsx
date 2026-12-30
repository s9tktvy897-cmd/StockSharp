import { geoCircle, geoDistance, geoGraticule10, geoOrthographic, geoPath } from "d3-geo";
import type { GeometryCollection, Topology } from "topojson-specification";
import { useEffect, useMemo, useRef, useState } from "react";
import { feature, mesh } from "topojson-client";
import atlas from "world-atlas/countries-110m.json";
import { useNow } from "../components/Clocks";
import type { WorldStory } from "../../shared/world";
import { useWorldNews } from "../api/company";
import { External } from "../components/External";
import { ago } from "../components/NewsList";
import { Loading, Panel } from "../components/Panel";
import { dateTime, duration } from "../lib/format";
import { EXCHANGES, PHASE_LABEL, marketStatus } from "../lib/marketHours";
import { subsolarPoint } from "../lib/sun";

const world = atlas as unknown as Topology<{ countries: GeometryCollection; land: GeometryCollection }>;
const land = feature(world, world.objects.land);
const borders = mesh(world, world.objects.countries, (a, b) => a !== b);
const graticule = geoGraticule10();
const PHASE_COLOR: Record<string, string> = { open: "#f5a524", voorbeurs: "#7fd4ff", nabeurs: "#7fd4ff", nacht: "#7fd4ff", lunch: "#93a5bb", gesloten: "#5c6f86" };

type View = { lon: number; lat: number; zoom: number; goal?: [number, number] };
export type Spot = { key: string; place: string; at: [number, number]; exact: boolean; stories: WorldStory[] };
const visible = (at: [number, number], view: View) => geoDistance(at, [view.lon, view.lat]) < Math.PI / 2 - 0.05;

/** Draws one picture and returns where the dots of the news ended up, for clicking on them. */
function draw(canvas: HTMLCanvasElement, view: View, now: number, spots: Spot[], chosen: string | null): [key: string, x: number, y: number][] {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const { clientWidth: w, clientHeight: h } = canvas;
  if (w === 0 || h === 0) return [];
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const radius = (Math.min(w, h) / 2 - 26) * view.zoom;
  const projection = geoOrthographic().scale(radius).translate([w / 2, h / 2]).rotate([-view.lon, -view.lat]).clipAngle(90).precision(0.6);
  const path = geoPath(projection, ctx);
  const shape = (object: Parameters<typeof path>[0]) => { ctx.beginPath(); path(object); };

  const glow = ctx.createRadialGradient(w / 2, h / 2, radius * 0.96, w / 2, h / 2, radius * 1.09);
  glow.addColorStop(0, "rgba(127,212,255,.26)");
  glow.addColorStop(1, "rgba(127,212,255,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, radius * 1.09, 0, Math.PI * 2);
  ctx.fill();

  shape({ type: "Sphere" });
  ctx.fillStyle = "#0a1626";
  ctx.fill();
  shape(graticule);
  ctx.strokeStyle = "rgba(127,212,255,.08)";
  ctx.lineWidth = 0.6;
  ctx.stroke();
  shape(land);
  ctx.fillStyle = "#23405f";
  ctx.fill();
  shape(borders);
  ctx.strokeStyle = "rgba(5,8,14,.75)";
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // Night: circles of shrinking size around the point opposite the sun give a soft twilight edge.
  const [sunLon, sunLat] = subsolarPoint(now);
  for (let angle = 90; angle >= 72; angle -= 2) {
    shape(geoCircle().center([sunLon + 180, -sunLat]).radius(angle).precision(5)());
    ctx.fillStyle = "rgba(2,4,9,.105)";
    ctx.fill();
  }
  shape({ type: "Sphere" });
  ctx.strokeStyle = "rgba(127,212,255,.45)";
  ctx.lineWidth = 1;
  ctx.stroke();

  const placed: [string, number, number][] = [];
  for (const spot of spots) {
    if (!visible(spot.at, view)) continue;
    const [x, y] = projection(spot.at)!;
    const size = 2.5 + Math.min(5, Math.sqrt(spot.stories.length) * 1.6);
    placed.push([spot.key, x, y]);
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fillStyle = spot.key === chosen ? "#f4f8fd" : "rgba(127,212,255,.8)";
    // An open circle: the report names only the country.
    if (spot.exact || spot.key === chosen) ctx.fill();
    else { ctx.strokeStyle = "rgba(127,212,255,.9)"; ctx.lineWidth = 1.5; ctx.stroke(); }
  }

  ctx.font = '500 13px "Saira Semi Condensed", sans-serif';
  ctx.textBaseline = "middle";
  for (const exchange of EXCHANGES) {
    if (!visible(exchange.at, view)) continue;
    const at = projection(exchange.at);
    if (!at) continue;
    const { phase } = marketStatus(exchange, now);
    const color = PHASE_COLOR[phase]!;
    if (phase === "open") {
      const halo = ctx.createRadialGradient(at[0], at[1], 0, at[0], at[1], 22);
      halo.addColorStop(0, "rgba(245,165,36,.75)");
      halo.addColorStop(1, "rgba(245,165,36,0)");
      ctx.fillStyle = halo;
      ctx.fillRect(at[0] - 22, at[1] - 22, 44, 44);
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(at[0], at[1], phase === "open" ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
    // London and Amsterdam are close together, so one label goes to the left.
    const left = exchange.id === "LSE";
    ctx.textAlign = left ? "right" : "left";
    ctx.strokeStyle = "rgba(5,8,14,.9)";
    ctx.lineWidth = 3;
    ctx.strokeText(exchange.city, at[0] + (left ? -9 : 9), at[1]);
    ctx.fillStyle = "#dfe9f5";
    ctx.fillText(exchange.city, at[0] + (left ? -9 : 9), at[1]);
  }
  return placed;
}

function Globe({ spots, chosen, onChoose }: { spots: Spot[]; chosen: string | null; onChoose(key: string | null): void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ lon: -30, lat: 28, zoom: 1 });
  const [paused, setPaused] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const held = useRef(false);
  const latest = useRef({ spots, chosen, onChoose });
  const placed = useRef<[string, number, number][]>([]);
  const redrawNow = useRef(() => {});
  latest.current = { spots, chosen, onChoose };
  useEffect(() => {
    const spot = latest.current.spots.find((s) => s.key === chosen);
    if (spot) view.current.goal = spot.at;
    redrawNow.current();
  }, [spots, chosen]);

  useEffect(() => {
    const el = canvas.current!;
    // Phones draw half as often: it saves the battery and still looks smooth at this speed.
    const interval = matchMedia("(max-width: 760px)").matches ? 33 : 0;
    let frame = 0;
    let last = 0;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const paint = () => { placed.current = draw(el, view.current, Date.now(), latest.current.spots, latest.current.chosen); };
    /** A step towards the chosen place; true while there is still a way to go. */
    const turn = (ms: number): boolean => {
      const v = view.current;
      if (!v.goal) return false;
      const lon = ((v.goal[0] - v.lon + 540) % 360 + 360) % 360 - 180;
      const lat = Math.max(-60, Math.min(60, v.goal[1])) - v.lat;
      const part = still ? 1 : 1 - Math.exp(-ms / 160);
      v.lon += lon * part;
      v.lat += lat * part;
      if (Math.abs(lon) + Math.abs(lat) < 0.2 || still) delete v.goal;
      return true;
    };
    const loop = (t: number) => {
      if (t - last >= interval) {
        const passed = Math.min(t - last, 100);
        // It stands still while a place is chosen, so that it can be read.
        if (last && !turn(passed) && !held.current && !paused && !latest.current.chosen) view.current.lon += passed * 0.003;
        last = t;
        paint();
      }
      frame = !paused || view.current.goal ? requestAnimationFrame(loop) : 0;
    };
    const redraw = () => { if (paused && view.current.goal && !frame) { last = 0; frame = requestAnimationFrame(loop); } else paint(); };
    redrawNow.current = redraw;
    if (!paused) frame = requestAnimationFrame(loop);
    else redraw();
    const observer = new ResizeObserver(redraw);
    observer.observe(el);
    void document.fonts.ready.then(redraw);

    const pointers = new Map<number, { x: number; y: number }>();
    let start = { x: 0, y: 0 };
    const down = (e: PointerEvent) => { delete view.current.goal; start = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); held.current = true; };
    const zoom = (factor: number) => { view.current.zoom = Math.min(4, Math.max(0.8, view.current.zoom * factor)); if (paused) redraw(); };
    const move = (e: PointerEvent) => {
      const old = pointers.get(e.pointerId);
      if (!old) return;
      const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
      if (other) zoom(Math.hypot(e.clientX - other.x, e.clientY - other.y) / Math.max(1, Math.hypot(old.x - other.x, old.y - other.y)));
      else {
        const speed = 0.28 / view.current.zoom;
        view.current.lon -= (e.clientX - old.x) * speed;
        view.current.lat = Math.max(-80, Math.min(80, view.current.lat + (e.clientY - old.y) * speed));
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (paused) redraw();
    };
    const pick = (e: PointerEvent) => {
      if (pointers.size > 1 || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) return;
      const box = el.getBoundingClientRect();
      const near = placed.current.map(([key, x, y]) => [key, Math.hypot(x - e.clientX + box.left, y - e.clientY + box.top)] as const).sort((a, b) => a[1] - b[1])[0];
      latest.current.onChoose(near && near[1] < 22 ? near[0] : null);
    };
    const up = (e: PointerEvent) => { if (e.type === "pointerup") pick(e); pointers.delete(e.pointerId); held.current = pointers.size > 0; };
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0015)); };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
    };
  }, [paused]);

  return (
    <div className="globe">
      <canvas ref={canvas} role="img" aria-label="Wereldbol met beurzen, nieuws en de grens tussen dag en nacht. De lijsten ernaast bevatten hetzelfde." />
      <button className="btn" onClick={() => setPaused(!paused)}>{paused ? "Laten draaien" : "Stilzetten"}</button>
    </div>
  );
}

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

function News({ query, spots, chosen, choose }: { query: ReturnType<typeof useWorldNews>; spots: Spot[]; chosen: string | null; choose(key: string | null): void }) {
  const now = useNow();
  const spot = spots.find((s) => s.key === chosen);
  const stories = spot?.stories ?? query.data?.stories ?? [];
  if (!query.data) return query.error ? <p className="hint pad">Geen nieuws op de bol: {query.error.message} De rest van de app werkt gewoon.</p> : <Loading label="Wereldnieuws laden" />;
  return (
    <>
      {spot && <p className="spot"><b>{spot.place}</b> <button className="btn" type="button" onClick={() => choose(null)}>Alles tonen</button></p>}
      <ul className="world-news">
        {stories.map((s) => (
          <li key={s.id}>
            <External href={s.url}>{s.title}</External>
            <p>{ago(s.time, now)} <span>{s.source}</span> <button className="link" type="button" onClick={() => choose(spotKey(s))}>{s.place}</button></p>
          </li>
        ))}
      </ul>
      {stories.length === 0 && <p className="hint pad">Geen economisch nieuws met een plaats in de laatste 12 uur.</p>}
      <p className="source pad">Bron: GDELT, opgehaald {dateTime(query.data.fetchedAt)}. Een computer kiest de berichten over economie en de plaats die er het vaakst in staat, dus dat gaat soms mis. Zonder publicatietijd staat er wanneer GDELT het bericht vond. Open rondje: alleen het land of de staat is bekend.</p>
    </>
  );
}
const spotKey = (s: WorldStory) => `${s.lat},${s.lon}`;

export default function World() {
  const query = useWorldNews();
  const [chosen, choose] = useState<string | null>(null);
  const [list, setList] = useState<"nieuws" | "beurzen">("nieuws");
  const spots = useMemo(() => {
    const map = new Map<string, Spot>();
    for (const s of query.data?.stories ?? []) {
      const spot = map.get(spotKey(s)) ?? { key: spotKey(s), place: s.place, at: [s.lon, s.lat] as [number, number], exact: s.exact, stories: [] };
      spot.stories.push(s);
      map.set(spot.key, spot);
    }
    return [...map.values()];
  }, [query.data]);
  const pick = (key: string | null) => { choose(key); if (key) setList("nieuws"); };
  return (
    <div className="world">
      <Panel id="wereld" title="Wereld"><Globe spots={spots} chosen={chosen} onChoose={pick} /></Panel>
      <Panel id="wereldlijst" title={list === "nieuws" ? "Nieuws op locatie" : "Beurzen"}>
        <div className="toolbar"><span className="group">
          <button type="button" aria-pressed={list === "nieuws"} onClick={() => setList("nieuws")}>Nieuws</button>
          <button type="button" aria-pressed={list === "beurzen"} onClick={() => setList("beurzen")}>Beurzen</button>
        </span></div>
        {list === "nieuws" ? <News query={query} spots={spots} chosen={chosen} choose={pick} /> : <Exchanges />}
      </Panel>
    </div>
  );
}
