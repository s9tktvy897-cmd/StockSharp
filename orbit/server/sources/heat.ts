import { getStore } from "@netlify/blobs";
import { HEAT_REGIONS, type Heat, type HeatCount, type Hot } from "../../shared/signals.ts";
import { blobCached } from "../blobcache.ts";
import { ApiError } from "../http.ts";
import { getText } from "./upstream.ts";

const BASE = "https://firms.modaps.eosdis.nasa.gov/data/active_fire";
const SATELLITES = [
  { name: "NOAA-20", url: `${BASE}/noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_24h.csv` },
  { name: "NOAA-21", url: `${BASE}/noaa-21-viirs-c2/csv/J2_VIIRS_C2_Global_24h.csv` },
];
const DAY = 86_400_000;
/** The map gets the strongest points of the world, and of each area as many as fit in a small answer. */
const [DRAWN, PER_REGION] = [3000, 350];

/** Reads a file of NASA FIRMS. Uncertain detections, often sunlight on water or roofs, are left out. */
export function parseHeat(csv: string, from = 0): { points: Hot[]; until: number } {
  const [head = "", ...lines] = csv.trim().split("\n");
  const names = head.split(",");
  const [lat, lon, power, day, time, sure] = ["latitude", "longitude", "frp", "acq_date", "acq_time", "confidence"].map((n) => names.indexOf(n)) as [number, number, number, number, number, number];
  if ([lat, lon, power, day, time, sure].includes(-1)) throw new ApiError(502, "SOURCE_ERROR", "NASA gaf een onleesbaar bestand.");
  const points: Hot[] = [];
  let until = 0;
  for (const line of lines) {
    const f = line.split(",");
    if (f[sure] === "low" || f[sure] === "l") continue;
    const clock = f[time]!.padStart(4, "0");
    const at = Date.parse(`${f[day]}T${clock.slice(0, 2)}:${clock.slice(2)}:00Z`);
    const point: Hot = [Number(f[lat]), Number(f[lon]), Number(f[power])];
    if (!(at >= from) || !point.every(Number.isFinite)) continue;
    points.push(point);
    if (at > until) until = at;
  }
  return { points, until };
}

export function countHeat(points: readonly Hot[]): Omit<HeatCount, "normal" | "days">[] {
  return HEAT_REGIONS.map(({ id, box: [w, s, e, n] }) => {
    const inside = points.filter(([lat, lon]) => lon >= w && lon < e && lat >= s && lat < n);
    // Two satellites pass over the same flame, so a second point beside a stronger one is not a new place.
    const top: Hot[] = [];
    for (const p of [...inside].sort((a, b) => b[2] - a[2])) {
      if (top.length === 8) break;
      if (!top.some((t) => Math.abs(t[0] - p[0]) < 0.03 && Math.abs(t[1] - p[1]) < 0.03)) top.push(p);
    }
    return { id, count: inside.length, power: Math.round(inside.reduce((a, p) => a + p[2], 0)), top };
  });
}

/** The strongest first, so that the map can leave out the weak ones when it shows the whole world. */
export function pointsToDraw(points: readonly Hot[], drawn = DRAWN, perRegion = PER_REGION): Hot[] {
  const sorted = [...points].sort((a, b) => b[2] - a[2]);
  const chosen = new Set(sorted.slice(0, drawn));
  for (const { box: [w, s, e, n] } of HEAT_REGIONS) {
    let left = perRegion;
    for (const p of sorted) {
      if (left === 0) break;
      if (p[1] >= w && p[1] < e && p[0] >= s && p[0] < n) { chosen.add(p); left--; }
    }
  }
  return [...chosen].sort((a, b) => b[2] - a[2]).map(([a, b, c]): Hot => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000, Math.round(c)]);
}

/** Counts per day and region, written down by ORBIT itself: NASA only gives the last days for free without a key. */
type History = Record<string, Record<string, number>>;
export function normalOf(history: History, id: string, today: string): { normal: number | null; days: number } {
  const values = Object.entries(history).filter(([day]) => day < today).map(([, counts]) => counts[id]).filter((v): v is number => typeof v === "number").sort((a, b) => a - b);
  // The middle value: one day of clouds or a large fire does not change what is normal.
  return { normal: values.length >= 7 ? values[Math.floor(values.length / 2)]! : null, days: values.length };
}

export const heat = (): Promise<Heat> => blobCached("heat-v2", 3 * 3_600_000, async () => {
  const now = Date.now();
  const files = await Promise.allSettled(SATELLITES.map(async ({ url }) => parseHeat(await getText("NASA FIRMS", url, {}, 20_000), now - DAY)));
  const read = files.flatMap((f) => (f.status === "fulfilled" && f.value.points.length > 0 ? [f.value] : []));
  if (read.length === 0) throw files[0]!.status === "rejected" ? files[0]!.reason : new ApiError(502, "SOURCE_EMPTY", "NASA gaf nu geen metingen.");
  const points = read.flatMap((r) => r.points);
  const counts = countHeat(points);
  const today = new Date(now).toISOString().slice(0, 10);
  const store = getStore({ name: "orbit-cache" });
  const history = ((await store.get("heat-days-v1", { type: "json" }).catch(() => null)) as History | null) ?? {};
  // Half of the satellites would look like half of the heat, so such a day is not written down.
  if (read.length === SATELLITES.length) {
    const next = Object.fromEntries([...Object.entries(history), [today, Object.fromEntries(counts.map((c) => [c.id, c.count]))]].slice(-120));
    await store.setJSON("heat-days-v1", next).catch(() => {});
  }
  return {
    regions: counts.map((c) => ({ ...c, ...normalOf(history, c.id, today) })), total: points.length,
    points: pointsToDraw(points),
    until: Math.max(...read.map((r) => r.until)),
    satellites: SATELLITES.filter((_, i) => { const f = files[i]!; return f.status === "fulfilled" && f.value.points.length > 0; }).map((s) => s.name),
    problems: read.length < SATELLITES.length ? ["Eén van de twee satellieten gaf nu geen metingen. De aantallen zijn daardoor te laag."] : [],
    fetchedAt: now,
  };
});
