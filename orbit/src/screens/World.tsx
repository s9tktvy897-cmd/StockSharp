import { geoCircle, geoDistance, geoGraticule10, geoOrthographic, geoPath } from "d3-geo";
import type { GeometryCollection, Topology } from "topojson-specification";
import { useEffect, useRef, useState } from "react";
import { feature, mesh } from "topojson-client";
import atlas from "world-atlas/countries-110m.json";
import { useNow } from "../components/Clocks";
import { Panel } from "../components/Panel";
import { duration } from "../lib/format";
import { EXCHANGES, PHASE_LABEL, marketStatus } from "../lib/marketHours";
import { subsolarPoint } from "../lib/sun";

const world = atlas as unknown as Topology<{ countries: GeometryCollection; land: GeometryCollection }>;
const land = feature(world, world.objects.land);
const borders = mesh(world, world.objects.countries, (a, b) => a !== b);
const graticule = geoGraticule10();
const PHASE_COLOR: Record<string, string> = { open: "#f5a524", voorbeurs: "#7fd4ff", nabeurs: "#7fd4ff", nacht: "#7fd4ff", lunch: "#93a5bb", gesloten: "#5c6f86" };

type View = { lon: number; lat: number; zoom: number };

function draw(canvas: HTMLCanvasElement, view: View, now: number): void {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const { clientWidth: w, clientHeight: h } = canvas;
  if (w === 0 || h === 0) return;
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

  ctx.font = '500 13px "Saira Semi Condensed", sans-serif';
  ctx.textBaseline = "middle";
  for (const exchange of EXCHANGES) {
    if (geoDistance(exchange.at, [view.lon, view.lat]) > Math.PI / 2 - 0.05) continue;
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
}

function Globe() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ lon: -30, lat: 28, zoom: 1 });
  const [paused, setPaused] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const held = useRef(false);

  useEffect(() => {
    const el = canvas.current!;
    // Phones draw half as often: it saves the battery and still looks smooth at this speed.
    const interval = matchMedia("(max-width: 760px)").matches ? 33 : 0;
    let frame = 0;
    let last = 0;
    const loop = (t: number) => {
      if (t - last >= interval) {
        if (last && !held.current) view.current.lon += Math.min(t - last, 100) * 0.003;
        last = t;
        draw(el, view.current, Date.now());
      }
      frame = requestAnimationFrame(loop);
    };
    const redraw = () => draw(el, view.current, Date.now());
    if (!paused) frame = requestAnimationFrame(loop);
    else redraw();
    const observer = new ResizeObserver(redraw);
    observer.observe(el);
    void document.fonts.ready.then(redraw);

    const pointers = new Map<number, { x: number; y: number }>();
    const down = (e: PointerEvent) => { el.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); held.current = true; };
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
    const up = (e: PointerEvent) => { pointers.delete(e.pointerId); held.current = pointers.size > 0; };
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
      <canvas ref={canvas} role="img" aria-label="Wereldbol met beurzen en de grens tussen dag en nacht. De lijst ernaast bevat dezelfde beurzen." />
      <button className="btn" onClick={() => setPaused(!paused)}>{paused ? "Laten draaien" : "Stilzetten"}</button>
    </div>
  );
}

export default function World() {
  const now = useNow();
  return (
    <div className="world">
      <Panel id="wereld" title="Wereld"><Globe /></Panel>
      <Panel id="beurzen" title="Beurzen">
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
        <p className="hint pad">Eenmalige sluitingen, zoals een dag van rouw of een tyfoon, staan niet in deze berekening. Nieuws op locatie volgt zodra die bron is aangesloten.</p>
      </Panel>
    </div>
  );
}
