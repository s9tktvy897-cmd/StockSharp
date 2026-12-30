/** The flat map: positions from 0 to 1 over the whole world, as all maps with square tiles do it. */
export const TILE = 256;
export const NASA = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";

export const toX = (lon: number): number => (lon + 180) / 360;
export const toY = (lat: number): number => {
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
export const toLon = (x: number): number => (((x % 1) + 1) % 1) * 360 - 180;
export const toLat = (y: number): number => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

export type Camera = { x: number; y: number; zoom: number };
/** The view in which a box fills about 60% of the free part of the screen. `left` and `right` are covered by lists. */
export function fit([west, south, east, north]: readonly [number, number, number, number], width: number, height: number, left = 0, right = 0): Camera {
  const free = Math.max(120, width - left - right);
  const [w, h] = [toX(east) - toX(west), toY(south) - toY(north)];
  const zoom = Math.min(7.5, Math.max(1, Math.log2(Math.min((free * 0.6) / w, (height * 0.6) / h) / TILE)));
  const size = TILE * 2 ** zoom;
  return { x: toX(west) + w / 2 + (right - left) / 2 / size, y: toY(north) + h / 2, zoom };
}

export type Layer = { id: string; label: string; url(z: number, x: number, y: number): string; max: number };
const daysAgo = (now: number, n: number) => new Date(now - n * 86_400_000).toISOString().slice(0, 10);
const layer = (id: string, label: string, name: string, time: string, max: number, type: "png" | "jpg"): Layer =>
  ({ id, label, max, url: (z, x, y) => `${NASA}/${name}/default/${time}/GoogleMapsCompatible_Level${max}/${z}/${y}/${x}.${type}` });
export const NIGHT = "VIIRS_NOAA20_GapFilled_BRDF_Corrected_DayNightBand_Radiance";
/** The pictures of NASA. Those of the last days come in late, so each asks for a day that is surely complete. */
export const layers = (now: number): (Layer & { day: string })[] => [
  { ...layer("nacht", "Nacht", NIGHT, daysAgo(now, 3), 8, "png"), day: daysAgo(now, 3) },
  { ...layer("jaar", "Nacht, jaar eerder", NIGHT, daysAgo(now, 367), 8, "png"), day: daysAgo(now, 367) },
  { ...layer("dag", "Satelliet", "VIIRS_NOAA21_CorrectedReflectance_TrueColor", daysAgo(now, 1), 9, "jpg"), day: daysAgo(now, 1) },
];

/** 25°15'N 51°32'E */
export function coordinates(lat: number, lon: number): string {
  const part = (v: number, plus: string, minus: string) => {
    const minutes = Math.round(Math.abs(v) * 60);
    return `${Math.floor(minutes / 60)}°${String(minutes % 60).padStart(2, "0")}'${v < 0 ? minus : plus}`;
  };
  return `${part(lat, "N", "Z")} ${part(lon, "O", "W")}`;
}
