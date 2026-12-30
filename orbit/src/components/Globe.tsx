import { geoCircle, geoDistance, geoGraticule10, geoOrthographic, geoPath } from "d3-geo";
import type { GeometryCollection, Topology } from "topojson-specification";
import { useEffect, useRef, useState } from "react";
import { feature, mesh } from "topojson-client";
import atlas from "world-atlas/countries-110m.json";
import type { NewsKind, WorldStory } from "../../shared/world";
import { type Callout, type Placed, chooseCallouts } from "../lib/callouts";
import { Earth } from "../lib/earth";
import { EXCHANGES, marketStatus } from "../lib/marketHours";
import { subsolarPoint } from "../lib/sun";
import { ago } from "./NewsList";

const world = atlas as unknown as Topology<{ countries: GeometryCollection; land: GeometryCollection }>;
const land = feature(world, world.objects.land);
const borders = mesh(world, world.objects.countries, (a, b) => a !== b);
const graticule = geoGraticule10();
export const KINDS: Record<NewsKind, { label: string; color: string }> = {
  conflict: { label: "Conflict", color: "#ff5a4f" },
  handel: { label: "Handel en sancties", color: "#c99bff" },
  energie: { label: "Energie", color: "#ffb02e" },
  rente: { label: "Rente en inflatie", color: "#58b2ff" },
  economie: { label: "Economie", color: "#f58ec1" },
  beurs: { label: "Beurs", color: "#2fe0b5" },
  bedrijven: { label: "Bedrijven", color: "#b9d84a" },
};
const PHASE_COLOR: Record<string, string> = { open: "#59e08f", voorbeurs: "#f0b429", nabeurs: "#f0b429", nacht: "#f0b429", lunch: "#f0b429", gesloten: "#9a9a9a" };
/** Cards at one side: at most three, and only as many as fit. */
const seats = (height: number) => Math.min(3, Math.floor(height / 84));

type View = { lon: number; lat: number; zoom: number; goal?: [number, number] };
export type Spot = { key: string; place: string; at: [number, number]; exact: boolean; kind: NewsKind; stories: WorldStory[] };
/** `at` is where the globe turns to; without it the globe keeps turning. */
export type Region = { name: string; at: [number, number] | null };

/** Draws what belongs on top of the Earth and returns where the dots of the news ended up. */
function draw(canvas: HTMLCanvasElement, earth: Earth, view: View, now: number, spots: Spot[], chosen: string | null, still: boolean): Placed[] {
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
  const radius = (Math.min(w, h) / 2 - 14) * view.zoom;
  const projection = geoOrthographic().scale(radius).translate([w / 2, h / 2]).rotate([-view.lon, -view.lat]).clipAngle(90).precision(0.6);
  const path = geoPath(projection, ctx);
  const shape = (object: Parameters<typeof path>[0]) => { ctx.beginPath(); path(object); };
  const sun = subsolarPoint(now);
  earth.draw(w, h, ratio, radius, view.lon, view.lat, sun);
  if (earth.ready) {
    shape(borders);
    ctx.strokeStyle = "rgba(255,255,255,.2)";
    ctx.lineWidth = 0.6;
    ctx.stroke();
  } else {
    // Until the pictures are there, or without a graphics chip: a plain map.
    shape({ type: "Sphere" });
    ctx.fillStyle = "#0b1a2b";
    ctx.fill();
    shape(graticule);
    ctx.strokeStyle = "rgba(255,255,255,.07)";
    ctx.lineWidth = 0.6;
    ctx.stroke();
    shape(land);
    ctx.fillStyle = "#39503a";
    ctx.fill();
    shape(borders);
    ctx.strokeStyle = "rgba(0,0,0,.6)";
    ctx.lineWidth = 0.7;
    ctx.stroke();
    for (let angle = 90; angle >= 72; angle -= 2) {
      shape(geoCircle().center([sun[0] + 180, -sun[1]]).radius(angle).precision(5)());
      ctx.fillStyle = "rgba(0,0,0,.12)";
      ctx.fill();
    }
  }

  const depth = (at: [number, number]) => 1 - geoDistance(at, [view.lon, view.lat]) / (Math.PI / 2);
  ctx.textBaseline = "middle";
  ctx.font = '500 12px "Libre Franklin Variable", sans-serif';
  for (const exchange of EXCHANGES) {
    if (depth(exchange.at) < 0.04) continue;
    const [x, y] = projection(exchange.at)!;
    // Exchanges are small squares and news is round, so the two never get mixed up.
    ctx.fillStyle = PHASE_COLOR[marketStatus(exchange, now).phase]!;
    ctx.strokeStyle = "rgba(0,0,0,.8)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.rect(x - 3.5, y - 3.5, 7, 7);
    ctx.stroke();
    ctx.fill();
    // London and Amsterdam are close together, so one label goes to the left.
    const left = exchange.id === "LSE";
    ctx.textAlign = left ? "right" : "left";
    ctx.lineWidth = 3;
    ctx.strokeText(exchange.city, x + (left ? -9 : 9), y);
    ctx.fillStyle = "#fff";
    ctx.fillText(exchange.city, x + (left ? -9 : 9), y);
  }

  const placed: Placed[] = [];
  for (const spot of spots) {
    const deep = depth(spot.at);
    if (deep < 0.04) continue;
    const [x, y] = projection(spot.at)!;
    const { color } = KINDS[spot.kind];
    const size = 3.2 + Math.min(4.5, Math.sqrt(spot.stories.length) * 1.4);
    placed.push({ key: spot.key, x, y, depth: deep, weight: spot.stories.length });
    // The newest and the chosen places send out a slow ring.
    if (!still && (spot.key === chosen || now - spot.stories[0]!.time < 3_600_000)) {
      const wave = ((now + spot.at[0] * 60) % 2600) / 2600;
      ctx.globalAlpha = 0.55 * (1 - wave);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, size + wave * 15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    // An open circle: the report names only the country.
    if (spot.exact || spot.key === chosen) {
      ctx.strokeStyle = "rgba(0,0,0,.7)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fill();
    } else {
      ctx.fillStyle = "rgba(0,0,0,.45)";
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (spot.key === chosen) {
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, size + 3.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  return placed;
}

export function Globe({ spots, chosen, region, now, onChoose }: { spots: Spot[]; chosen: string | null; region: Region; now: number; onChoose(key: string | null): void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const earthCanvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ lon: -30, lat: 28, zoom: 1 });
  const [paused, setPaused] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [cards, setCards] = useState<Callout[]>([]);
  const cardBoxes = useRef(new Map<string, HTMLElement>());
  const held = useRef(false);
  const latest = useRef({ spots, chosen, region, cards, onChoose });
  const placed = useRef<Placed[]>([]);
  const redrawNow = useRef(() => {});
  latest.current = { spots, chosen, region, cards, onChoose };
  useEffect(() => {
    const spot = latest.current.spots.find((s) => s.key === chosen);
    if (spot) view.current.goal = spot.at;
    redrawNow.current();
  }, [spots, chosen]);
  useEffect(() => {
    if (!region.at) return;
    view.current.goal = region.at;
    redrawNow.current();
  }, [region]);
  // New cards still have to be put in their place when the globe stands still.
  useEffect(() => redrawNow.current(), [cards]);

  useEffect(() => {
    const el = canvas.current!;
    const phone = matchMedia("(max-width: 760px)").matches;
    // Phones draw half as often: it saves the battery and still looks smooth at this speed.
    const interval = phone ? 33 : 0;
    let frame = 0;
    let last = 0;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const earth = new Earth(earthCanvas.current!, phone, () => redrawNow.current());
    const heights = new Map<string, number>();

    /** Puts the cards beside the globe and draws a line from each card to its place. */
    const connect = () => {
      const { cards: shown, spots: all } = latest.current;
      const ctx = el.getContext("2d")!;
      for (const side of ["left", "right"] as const) {
        const own = shown.filter((c) => c.side === side);
        own.forEach((card, i) => {
          const box = cardBoxes.current.get(card.key);
          const place = placed.current.find((p) => p.key === card.key);
          const spot = all.find((s) => s.key === card.key);
          if (!box || !place || !spot) return;
          const goal = (el.clientHeight * (i + 0.5)) / own.length - box.offsetHeight / 2;
          const from = heights.get(card.key) ?? goal;
          const top = still || paused ? goal : from + (goal - from) * 0.12;
          heights.set(card.key, top);
          box.style.transform = `translateY(${top.toFixed(1)}px)`;
          const x = side === "left" ? box.offsetLeft + box.offsetWidth : box.offsetLeft;
          ctx.strokeStyle = KINDS[spot.kind].color;
          ctx.globalAlpha = Math.min(0.75, place.depth * 2);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, top + box.offsetHeight / 2);
          ctx.lineTo(place.x, place.y);
          ctx.stroke();
          ctx.globalAlpha = 1;
        });
      }
    };
    const paint = () => {
      const l = latest.current;
      placed.current = draw(el, earth, view.current, Date.now(), l.spots, l.chosen, still || paused);
      const next = el.clientWidth < 860 ? [] : chooseCallouts(l.cards, placed.current, el.clientWidth / 2, seats(el.clientHeight));
      if (next.map((c) => c.side + c.key).join() !== l.cards.map((c) => c.side + c.key).join()) {
        for (const key of heights.keys()) if (!next.some((c) => c.key === key)) heights.delete(key);
        setCards(next);
      }
      connect();
    };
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
        if (last && !turn(passed) && !held.current && !paused && !latest.current.chosen && !latest.current.region.at) view.current.lon += passed * 0.0025;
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
      const near = placed.current.map(({ key, x, y }) => [key, Math.hypot(x - e.clientX + box.left, y - e.clientY + box.top)] as const).sort((a, b) => a[1] - b[1])[0];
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
      earth.stop();
      redrawNow.current = () => {};
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
    };
  }, [paused]);

  return (
    <div className="globe">
      <canvas ref={earthCanvas} aria-hidden="true" />
      <canvas ref={canvas} role="img" aria-label="Wereldbol met beurzen, nieuws en de grens tussen dag en nacht. De lijsten eronder bevatten hetzelfde." />
      {cards.map(({ key, side }) => {
        const spot = spots.find((s) => s.key === key);
        const story = spot?.stories[0];
        return spot && story && (
          <button key={key} ref={(box) => { if (box) cardBoxes.current.set(key, box); else cardBoxes.current.delete(key); }} type="button" className="callout" data-side={side} data-kind={spot.kind} onClick={() => onChoose(key)}>
            <small><b>{spot.place}</b> {ago(story.time, now)}</small>
            <span>{story.title}</span>
          </button>
        );
      })}
      <button className="btn globe-stop" onClick={() => setPaused(!paused)}>{paused ? "Laten draaien" : "Stilzetten"}</button>
    </div>
  );
}
