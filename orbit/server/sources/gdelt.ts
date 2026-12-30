import { getStore } from "@netlify/blobs";
import type { WorldNews, WorldStory } from "../../shared/world.ts";
import { cached } from "../cache.ts";
import { plainText } from "../text.ts";
import { unzipText } from "../unzip.ts";
import { getBytes, getText } from "./upstream.ts";

/**
 * GDELT publishes a file every quarter of an hour with every article it read: title, subjects and places. Its public
 * folder has no certificate of its own, so the same folder is read through the address of the storage service.
 */
const BASE = "https://storage.googleapis.com/data.gdeltproject.org/gdeltv2/";
const QUARTER = 15 * 60_000;
const KEEP = 12 * 3_600_000;
const MAX = 160;
const SUBJECT = /ECON_(STOCKMARKET|INTEREST_RATES|CENTRALBANK|INFLATION|OILPRICE|TRADE_DISPUTE|CURRENCY|BANKRUPTCY)|EPU_CATS_TRADE_POLICY|WB_(332_CAPITAL_MARKETS|775_TRADE_POLICY)/;
/** Law firms looking for clients fill a large part of the American press releases. */
const NOISE = /class action|shareholder|investor alert|investigat\w+ on behalf|lost money|lead plaintiff|for sale|coupon|best deals|horoscope/i;

const stamp = (s: string): number => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12));
const fileName = (ms: number): string => new Date(ms).toISOString().replace(/\D/g, "").slice(0, 12) + "00";

export function parseGkg(text: string): WorldStory[] {
  return text.split("\n").flatMap((line): WorldStory[] => {
    const c = line.split("\t");
    const [url, extras] = [c[4] ?? "", c[26] ?? ""];
    if (!url.startsWith("https://") || /brand-stor|sponsored|press-release/i.test(url) || (c[8] ?? "").split(";").filter((t) => SUBJECT.test(t)).length < 3) return [];
    const title = plainText(/<PAGE_TITLE>(.*?)<\/PAGE_TITLE>/.exec(extras)?.[1] ?? "");
    if (title.length < 20 || title.length > 220 || NOISE.test(title)) return [];
    // Type#name#country#region#subregion#latitude#longitude#id#position, one per time the place is named.
    const places = new Map<string, { n: number; cell: string[] }>();
    for (const p of (c[10] ?? "").split(";")) {
      const cell = p.split("#");
      const [lat, lon] = [Number.parseFloat(cell[5] ?? ""), Number.parseFloat(cell[6] ?? "")];
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
      const key = `${cell[5]},${cell[6]}`;
      places.set(key, { n: (places.get(key)?.n ?? 0) + 1, cell });
    }
    const best = [...places.values()].sort((a, b) => b.n - a.n || Number(b.cell[0]) - Number(a.cell[0]))[0];
    if (!best) return [];
    const seen = stamp(c[1] ?? "");
    const published = /<PAGE_PRECISEPUBTIMESTAMP>(\d{12})/.exec(extras)?.[1];
    // Some sites give a time in the future or an old one; then the moment GDELT found it is used.
    const at = published ? stamp(published) : seen;
    const [type, name = ""] = best.cell;
    const parts = name.split(", ");
    return [{
      id: url, title, url, source: c[3] ?? "", time: at <= seen && at > seen - 86_400_000 ? at : seen,
      place: parts.length > 2 ? `${parts[0]}, ${parts.at(-1)}` : name, lat: Number(best.cell[5]), lon: Number(best.cell[6]), exact: type === "3" || type === "4",
    }];
  });
}

/** Newest first, the same headline once, and no more than a few from one site or one place. */
export function mergeStories(list: WorldStory[], now: number): WorldStory[] {
  const [titles, sites, spots] = [new Set<string>(), new Map<string, number>(), new Map<string, number>()];
  return [...list].sort((a, b) => b.time - a.time).filter((s) => {
    const title = s.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 60);
    const [site, spot] = [sites.get(s.source) ?? 0, spots.get(s.place) ?? 0];
    if (now - s.time > KEEP || titles.has(title) || site >= 6 || spot >= 10) return false;
    titles.add(title);
    sites.set(s.source, site + 1);
    spots.set(s.place, spot + 1);
    return true;
  }).slice(0, MAX);
}

type Saved = { last: number; stories: WorldStory[]; at: number };
export const worldNews = (): Promise<WorldNews> => cached("gdelt", 5 * 60_000, async () => {
  const store = getStore({ name: "orbit-cache" });
  const saved = (await store.get("gdelt-v1", { type: "json" }).catch(() => null)) as Saved | null;
  const answer = (s: Saved): WorldNews => ({ stories: s.stories, fetchedAt: s.at });
  if (saved && Date.now() - saved.at < QUARTER) return answer(saved);
  try {
    const name = /(\d{14})\.gkg/.exec(await getText("GDELT", `${BASE}lastupdate.txt`))?.[1];
    if (!name) throw new Error("No file in the list");
    const last = stamp(name);
    // The first time an hour is enough; after that only what is new.
    const count = Math.min(4, saved ? Math.round((last - saved.last) / QUARTER) : 4);
    let stories = saved?.stories ?? [];
    for (let i = count - 1; i >= 0; i--) {
      const zip = await getBytes("GDELT", `${BASE}${fileName(last - i * QUARTER)}.gkg.csv.zip`).catch((e: unknown) => { if (i === 0 && stories.length === 0) throw e; return null; });
      if (zip) stories = [...stories, ...parseGkg(unzipText(zip, ".csv"))];
    }
    const next: Saved = { last, at: Date.now(), stories: mergeStories(stories, Date.now()) };
    await store.setJSON("gdelt-v1", next).catch(() => {});
    return answer(next);
  } catch (error) {
    if (saved && Date.now() - saved.at < KEEP) return answer(saved);
    throw error;
  }
});
