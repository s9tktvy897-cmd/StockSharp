import { geoMercator, geoPath } from "d3-geo";
import { useEffect, useRef } from "react";
import { feature, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import atlas from "world-atlas/countries-110m.json";
import { HEAT_REGIONS, type HeatRegion, type Hot } from "../../shared/signals";
import { type Camera, type Layer, TILE, fit, toLat, toLon, toX, toY } from "../lib/tiles";

const world = atlas as unknown as Topology<{ countries: GeometryCollection; land: GeometryCollection }>;
const land = feature(world, world.objects.land);
const borders = mesh(world, world.objects.countries);
const CITIES: readonly [name: string, lat: number, lon: number, from: number][] = [
  ["Houston", 29.76, -95.37, 3], ["Midland", 32, -102.08, 5], ["Dallas", 32.78, -96.8, 4.5], ["New York", 40.71, -74, 2], ["Los Angeles", 34.05, -118.24, 2], ["San Francisco", 37.77, -122.42, 4], ["Chicago", 41.88, -87.63, 3],
  ["Fort McMurray", 56.73, -111.38, 4], ["Calgary", 51.05, -114.07, 4], ["Bismarck", 46.81, -100.78, 5], ["Caracas", 10.49, -66.88, 3], ["Maracaibo", 10.65, -71.65, 4.5], ["São Paulo", -23.55, -46.63, 2], ["Manaus", -3.12, -60.02, 3], ["Buenos Aires", -34.6, -58.38, 3], ["Neuquén", -38.95, -68.06, 5],
  ["Lagos", 6.52, 3.38, 3], ["Port Harcourt", 4.82, 7.03, 5], ["Abidjan", 5.35, -4, 4], ["Accra", 5.6, -0.19, 4], ["Tripoli", 32.89, 13.19, 3.5], ["Benghazi", 32.12, 20.09, 4], ["Caïro", 30.04, 31.24, 3],
  ["Bagdad", 33.31, 44.36, 3], ["Basra", 30.51, 47.78, 4.5], ["Koeweit", 29.38, 47.98, 4.5], ["Riyad", 24.71, 46.68, 3], ["Doha", 25.29, 51.53, 4.5], ["Abu Dhabi", 24.45, 54.38, 4.5], ["Dubai", 25.2, 55.27, 4], ["Shiraz", 29.59, 52.58, 5], ["Teheran", 35.69, 51.39, 3],
  ["Kyiv", 50.45, 30.52, 3], ["Odesa", 46.48, 30.72, 4.5], ["Charkiv", 49.99, 36.23, 4.5], ["Moskou", 55.76, 37.62, 2], ["Samara", 53.2, 50.15, 4], ["Volgograd", 48.71, 44.51, 4], ["Soergoet", 61.25, 73.4, 3.5], ["Amsterdam", 52.37, 4.9, 3], ["Londen", 51.51, -0.13, 2],
  ["Mumbai", 19.08, 72.88, 2], ["Singapore", 1.35, 103.82, 2], ["Jakarta", -6.2, 106.85, 3], ["Kuala Lumpur", 3.14, 101.69, 4.5], ["Shanghai", 31.23, 121.47, 2], ["Tokio", 35.68, 139.69, 2], ["Sydney", -33.87, 151.21, 2], ["Perth", -31.95, 115.86, 3], ["Brisbane", -27.47, 153.03, 3.5], ["Darwin", -12.46, 130.84, 3.5],
];

/** One soft glow, drawn many times: that is far cheaper than a new gradient for every point. */
function glow(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, "rgba(255,240,200,1)");
  g.addColorStop(0.2, "rgba(255,176,60,.85)");
  g.addColorStop(1, "rgba(255,90,20,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return c;
}

type Props = { points: readonly Hot[]; counts: ReadonlyMap<string, number>; chosen: HeatRegion | null; layer: Layer | null; showHeat: boolean; sides: readonly [number, number]; onChoose(id: string): void; onLayerError(): void };

/** A map that can be dragged and zoomed. It only draws when something changes, so it costs nothing at rest. */
export function HeatMap(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const camera = useRef<Camera>({ x: 0.5, y: 0.42, zoom: 1.6 });
  const goal = useRef<Camera | null>(null);
  const wake = useRef(() => {});
  const zoomBy = useRef((_: number) => {});
  const { chosen, points, counts, layer, showHeat, sides } = props;
  const [left, right] = sides;

  useEffect(() => {
    const el = canvas.current!;
    goal.current = chosen ? fit(chosen.box, el.clientWidth, el.clientHeight, left, right) : { x: 0.5, y: 0.42, zoom: Math.max(1.4, Math.log2(el.clientWidth / TILE) - 0.35) };
    wake.current();
  }, [chosen, left, right]);
  useEffect(() => wake.current(), [points, counts, layer, showHeat]);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const sprite = glow();
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pictures = new Map<string, HTMLImageElement>();
    let frame = 0;
    let last = 0;
    let speed = { x: 0, y: 0 };
    let failed = 0;

    const picture = (url: string, ask: boolean): HTMLImageElement | null => {
      let img = pictures.get(url);
      if (!img && ask) {
        img = new Image();
        img.decoding = "async";
        img.onload = () => { failed = 0; wake.current(); };
        img.onerror = () => { if (++failed === 6) latest.current.onLayerError(); };
        img.src = url;
        pictures.set(url, img);
        if (pictures.size > 400) pictures.delete(pictures.keys().next().value!);
      }
      return img?.complete && img.naturalWidth > 0 ? img : null;
    };

    const draw = () => {
      const l = latest.current;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const { clientWidth: w, clientHeight: h } = el;
      if (w === 0 || h === 0) return;
      if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
        el.width = Math.round(w * ratio);
        el.height = Math.round(h * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, h);
      const cam = camera.current;
      const size = TILE * 2 ** cam.zoom;
      const [ox, oy] = [w / 2 - cam.x * size, h / 2 - cam.y * size];
      const projection = geoMercator().scale(size / (2 * Math.PI)).translate([ox + size / 2, oy + size / 2]).precision(0.5).clipExtent([[-2, -2], [w + 2, h + 2]]);
      const path = geoPath(projection, ctx);
      if (l.layer) {
        const z = Math.max(0, Math.min(l.layer.max, Math.round(cam.zoom + (ratio > 1 ? 0.6 : 0.1))));
        const n = 2 ** z;
        const s = size / n;
        for (let y = Math.max(0, Math.floor(-oy / s)); y <= Math.min(n - 1, Math.floor((h - oy) / s)); y++)
          for (let x = Math.floor(-ox / s); x <= Math.floor((w - ox) / s); x++) {
            const col = ((x % n) + n) % n;
            const [px, py] = [ox + x * s, oy + y * s];
            const own = picture(l.layer.url(z, col, y), true);
            if (own) { ctx.drawImage(own, px, py, s + 0.6, s + 0.6); continue; }
            // Until the sharp picture is there, a part of a coarser one that was already loaded.
            for (let up = 1; up <= Math.min(5, z); up++) {
              const k = 2 ** up;
              const rough = picture(l.layer.url(z - up, Math.floor(col / k), Math.floor(y / k)), up === 2);
              if (!rough) continue;
              const part = rough.naturalWidth / k;
              ctx.drawImage(rough, (col % k) * part, (y % k) * part, part, part, px, py, s + 0.6, s + 0.6);
              break;
            }
          }
      } else {
        ctx.beginPath();
        path(land);
        ctx.fillStyle = "#191919";
        ctx.fill();
      }
      ctx.beginPath();
      path(borders);
      ctx.strokeStyle = l.layer ? "rgba(255,255,255,.3)" : "rgba(255,255,255,.22)";
      ctx.lineWidth = 0.8;
      ctx.stroke();

      if (l.showHeat) {
        ctx.globalCompositeOperation = "lighter";
        const grow = Math.max(0.5, Math.min(2.4, cam.zoom / 3.2));
        for (const [lat, lon, power] of l.points) {
          let x = ox + toX(lon) * size;
          if (x < -20) x += size; else if (x > w + 20) x -= size;
          const y = oy + toY(lat) * size;
          if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
          // Far away, thousands of points would run together into one white spot.
          ctx.globalAlpha = Math.min(1, 0.14 * cam.zoom + power / 260);
          const r = (2.2 + Math.log10(1 + power) * 2.4) * grow;
          ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      }

      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.font = '500 11.5px "Libre Franklin Variable", sans-serif';
      ctx.textAlign = "left";
      for (const [name, lat, lon, from] of CITIES) {
        if (cam.zoom < from) continue;
        const [x, y] = [ox + toX(lon) * size, oy + toY(lat) * size];
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(0,0,0,.85)";
        ctx.strokeText(name, x + 5, y);
        ctx.fillStyle = "#d8d8d8";
        ctx.fillText(name, x + 5, y);
        ctx.beginPath();
        ctx.arc(x, y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      const region = l.chosen;
      if (region) {
        const [west, south, east, north] = region.box;
        const [x1, y1, x2, y2] = [ox + toX(west) * size, oy + toY(north) * size, ox + toX(east) * size, oy + toY(south) * size];
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
        ctx.setLineDash([]);
        const text = `${region.name}  ${(l.counts.get(region.id) ?? 0).toLocaleString("nl-NL")}`;
        ctx.font = '600 12px "Libre Franklin Variable", sans-serif';
        const wide = ctx.measureText(text).width + 16;
        const [bx, by] = [Math.max(4, Math.min(w - wide - 4, (x1 + x2) / 2 - wide / 2)), Math.max(4, y1 - 30)];
        ctx.fillStyle = "#f7f7f7";
        ctx.beginPath();
        ctx.roundRect(bx, by, wide, 23, 8);
        ctx.fill();
        ctx.fillStyle = "#0a0a0a";
        ctx.fillText(text, bx + 8, by + 12);
      }
    };

    const step = (t: number) => {
      const passed = Math.min(t - last || 16, 60);
      last = t;
      frame = 0;
      const cam = camera.current;
      let busy = false;
      if (goal.current) {
        const part = still ? 1 : 1 - Math.exp(-passed / 190);
        const g = goal.current;
        cam.zoom += (g.zoom - cam.zoom) * part;
        cam.x += (g.x - cam.x) * part;
        cam.y += (g.y - cam.y) * part;
        const far = (Math.abs(g.x - cam.x) + Math.abs(g.y - cam.y)) * 2 ** cam.zoom * TILE + Math.abs(g.zoom - cam.zoom) * 100;
        if (far < 0.5) { Object.assign(cam, g); goal.current = null; }
        busy = true;
      } else if (pointers.size === 0 && Math.hypot(speed.x, speed.y) > 0.02) {
        // It glides on after a throw.
        const size = TILE * 2 ** cam.zoom;
        cam.x -= (speed.x * passed) / size;
        cam.y -= (speed.y * passed) / size;
        const less = Math.exp(-passed / 180);
        speed = { x: speed.x * less, y: speed.y * less };
        busy = true;
      }
      limit(cam);
      draw();
      if (busy) wake.current();
      else last = 0;
    };
    const limit = (cam: Camera) => {
      cam.zoom = Math.max(1, Math.min(8.5, cam.zoom));
      const half = el.clientHeight / 2 / (TILE * 2 ** cam.zoom);
      cam.y = half >= 0.5 ? 0.5 : Math.max(half, Math.min(1 - half, cam.y));
      if (!goal.current) cam.x = ((cam.x % 1) + 1) % 1;
    };
    wake.current = () => { if (!frame) frame = requestAnimationFrame(step); };
    /** The place under the finger or the mouse stays where it is. */
    const zoomAt = (factor: number, px: number, py: number) => {
      goal.current = null;
      const cam = camera.current;
      const [dx, dy] = [px - el.clientWidth / 2, py - el.clientHeight / 2];
      const before = TILE * 2 ** cam.zoom;
      cam.zoom = Math.max(1, Math.min(8.5, cam.zoom + Math.log2(factor)));
      const after = TILE * 2 ** cam.zoom;
      cam.x += dx / before - dx / after;
      cam.y += dy / before - dy / after;
      wake.current();
    };
    zoomBy.current = (steps) => { const cam = camera.current; goal.current = { ...cam, zoom: Math.max(1, Math.min(8.5, cam.zoom + steps)) }; wake.current(); };

    const pointers = new Map<number, { x: number; y: number }>();
    let start = { x: 0, y: 0 };
    let moved = 0;
    const down = (e: PointerEvent) => { goal.current = null; speed = { x: 0, y: 0 }; start = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = e.timeStamp; };
    const move = (e: PointerEvent) => {
      const old = pointers.get(e.pointerId);
      if (!old) return;
      const box = el.getBoundingClientRect();
      const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
      if (other) zoomAt(Math.hypot(e.clientX - other.x, e.clientY - other.y) / Math.max(1, Math.hypot(old.x - other.x, old.y - other.y)), (e.clientX + other.x) / 2 - box.left, (e.clientY + other.y) / 2 - box.top);
      else {
        const [dx, dy] = [e.clientX - old.x, e.clientY - old.y];
        const size = TILE * 2 ** camera.current.zoom;
        camera.current.x -= dx / size;
        camera.current.y -= dy / size;
        const time = Math.max(4, e.timeStamp - moved);
        speed = { x: speed.x * 0.6 + (dx / time) * 0.4, y: speed.y * 0.6 + (dy / time) * 0.4 };
        moved = e.timeStamp;
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      wake.current();
    };
    const up = (e: PointerEvent) => {
      const click = e.type === "pointerup" && pointers.size === 1 && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6;
      pointers.delete(e.pointerId);
      if (e.timeStamp - moved > 80 || still) speed = { x: 0, y: 0 };
      if (click) {
        const box = el.getBoundingClientRect();
        const cam = camera.current;
        const size = TILE * 2 ** cam.zoom;
        const [lon, lat] = [toLon(cam.x + (e.clientX - box.left - el.clientWidth / 2) / size), toLat(cam.y + (e.clientY - box.top - el.clientHeight / 2) / size)];
        // The smallest area counts when two lie on top of each other.
        const area = ({ box: [w, s, x, n] }: HeatRegion) => (x - w) * (n - s);
        const hit = HEAT_REGIONS.filter(({ box: [w, s, x, n] }) => lon >= w && lon <= x && lat >= s && lat <= n).sort((a, b) => area(a) - area(b))[0];
        if (hit) latest.current.onChoose(hit.id);
      }
      wake.current();
    };
    const wheel = (e: WheelEvent) => { e.preventDefault(); const box = el.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * 0.0018), e.clientX - box.left, e.clientY - box.top); };
    const observer = new ResizeObserver(() => wake.current());
    observer.observe(el);
    void document.fonts.ready.then(() => wake.current());
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      wake.current = () => {};
      for (const img of pictures.values()) { img.onload = null; img.onerror = null; }
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
    };
  }, []);

  return (
    <div className="heat-map">
      <canvas ref={canvas} role="img" aria-label="Kaart met plekken waar satellieten hitte zagen. De lijst bevat dezelfde gebieden." />
      <div className="map-zoom">
        <button type="button" aria-label="Inzoomen" onClick={() => zoomBy.current(1)}>+</button>
        <button type="button" aria-label="Uitzoomen" onClick={() => zoomBy.current(-1)}>−</button>
      </div>
    </div>
  );
}
