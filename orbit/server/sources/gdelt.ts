import { getStore } from "@netlify/blobs";
import type { NewsKind, Part, WorldNews, WorldStory } from "../../shared/world.ts";
import { cached } from "../cache.ts";
import { ApiError } from "../http.ts";
import { countryName } from "../countries.ts";
import { plainText } from "../text.ts";
import { unzipText } from "../unzip.ts";
import { getBytes, getText } from "./upstream.ts";

/**
 * GDELT publishes a file every quarter of an hour with every article it read: title, subjects and places. Its public
 * folder has no certificate of its own, so the same folder is read through the address of the storage service.
 */
const BASE = "https://storage.googleapis.com/data.gdeltproject.org/gdeltv2/";
const QUARTER = 15 * 60_000;
const KEEP = 24 * 3_600_000;
const MAX = 500;
/** Files of a quarter of an hour that one visit may catch up; four at a time, for the memory of the server. */
const CATCH_UP = 16;
/** Reports on war move markets too. The subject "armed conflict" alone also covers ordinary crime. */
const FIGHTING = /^(ARMEDCONFLICT|MILITARY|TERROR|BLOCKADE|CEASEFIRE|WB_2462_POLITICAL_VIOLENCE_AND_WAR|WB_2470_PEACE)/;
const FIGHTS = /\b(war|wars|wartime|missiles?|(air|drone|us|israeli|russian|military)[ -]?strikes?|strikes on|troops|military|army|navy|ceasefire|truce|drones?|warships?|airstrikes?|invasion|invade\w*|offensive|nuclear|blockade|shelling|rebels?|militants?|houthis?|hezbollah|hamas|nato|coup|pentagon|peace (deal|talks|plan)|bomb(s|ed|ing)?|attacks? on|armed forces|border clash\w*|martial law)\b/i;
const WAR = /^(MILITARY|BLOCKADE|CEASEFIRE|SANCTIONS|WB_2462_POLITICAL_VIOLENCE_AND_WAR)/;
const CRIME = /^(CRIME_COMMON_ROBBERY|TRIAL|ARREST)$/;
const MONEY = /^(ECON_|EPU_(ECONOMY|CATS_(TRADE_POLICY|MONETARY|FINANCIAL))|WB_(332|336|318|471|698|775|1104|1234|1235|1920|439)_)/;
/** What a headline says is worth more than the many subjects that the computer finds in the text. The first that fits counts. */
const HEADLINES: readonly [NewsKind, RegExp][] = [
  ["rente", /\b(fed|fomc|ecb|boe|boj|pboc|rbi|central banks?|rate (hikes?|cuts?|increase|decision)|interest rates?|inflation|cpi|yields?|treasur(y|ies)|gilts?|bonds?|monetary|deflation|rupee|yen|yuan|renminbi|lira|naira|peso|forex|currency|currencies)\b/i],
  ["energie", /\b(oil (price|output|field|export|tanker|sale|stock|demand|suppl)\w*|crude|brent|wti|opec\+?|lng|natural gas|gas (price|pipeline|export|suppl|field)\w*|refiner(y|ies)|petrol|diesel|uranium|power grid|electricity)\b/i],
  ["handel", /\b(tariffs?|sanctions?|trade (war|deal|talks|deficit|surplus|agreement|pact|dispute|gap)|exports?|imports?|export (ban|control|curb)s?|customs dut(y|ies)|embargo|supply chains?|shipping (rates?|lanes?|costs?))\b/i],
  ["beurs", /\b(stocks|stock (market|exchange)|shares (rise|fall|jump|drop|slide|surge|gain|slip|tumble|soar|plunge|climb|close|open|end)\w*|equities|wall street|nasdaq|dow( jones)?|s&p 500|sensex|nifty|nikkei|kospi|hang seng|ftse|dax|cac 40|stoxx|asx|bull market|bear market|sell-?off|futures|gold (price|hit|rise|fall)\w*|copper|bitcoin|crypto\w*|etfs?|commodit(y|ies))\b/i],
  ["bedrijven", /\b(ipo|merger|acquir\w+|acquisition|takeover|buyout|bankruptc\w+|insolven\w+|layoffs?|job cuts|(quarterly|annual) (results|profit|earnings|loss)|earnings|profits?|revenue|antitrust|chipmakers?|semiconductors?|automakers?|billion (deal|investment|plant|bid)|stake in)\b/i],
  ["economie", /\b(gdp|econom(y|ies|ic|ist|ists)|recession|unemployment|jobless|jobs report|payrolls?|labou?r market|budget deficit|public debt|national debt|imf|world bank|minimum wage|wages|manufacturing (sector|output|activity|slump|growth|index)|factory (output|activity|orders)|industrial (output|production)|pmi|retail sales|housing market|home (prices|sales)|consumer (confidence|spending|prices)|austerity|bailout|foreign investment|fiscal|stimulus)\b/i],
];
/** What a report is about; null for one that says little about economy or war. */
function kindOf(title: string, themes: string[]): NewsKind | null {
  const count = (pattern: RegExp) => themes.filter((t) => pattern.test(t)).length;
  const said = HEADLINES.find(([, pattern]) => pattern.test(title))?.[0];
  if (said && count(MONEY) >= 1) return said;
  // One word that returns often is not enough: the Salvation Army is no army.
  return FIGHTS.test(title) && count(WAR) >= 3 && new Set(themes.filter((t) => FIGHTING.test(t) || WAR.test(t))).size >= 2 && count(CRIME) < 2 ? "conflict" : null;
}

/** Law firms looking for clients, advice and notices of exchanges fill a large part of the financial press. */
/** Sites that mostly bring advertisements, press releases or share tips. */
const SPAM = /(^|\.)(fool|openpr|pr-inside|prnewswire|prnewsonline|globenewswire|businesswire|accesswire|einpresswire|newswire|finanznachrichten|newsbtc|digg|equitybulls|cantechletter|aol|thebull|stocktwits|marketscreener|247wallst|insidermonkey|zacks|simplywall|tipranks|marketbeat|kalkinemedia|bitcoinist|dailystar|foreignpolicyjournal|gurufocus|ghanamma)\.[a-z.]+$/;
const NOISE = /\bcounty\b|council(man|woman|lor)?\b|car park|lorr(y|ies)|blue jays|no bond|black wall street|person of the year|obituar\w+|\bwine\b|class action|shareholders? (alert|rights)|investor alert|investigat\w+ on behalf|lost money|lead plaintiff|for sale|coupon|best deals|horoscope|(stocks?|etfs?|shares|crypto\w*) (to|i'm|i'd) (buy|still buying)|motley fool|if you'd invested|retire(ment|d|es)?\b|avengers|box office|trad(e|ing) (halt|resumption)|conference call|to (announce|report|host|present) .*(results|earnings|conference|quarter)|distributions?\b|social security|lottery|lotto|powerball|what's open|bond (denied|set|hearing)|on bond\b|murder|celebrit\w+|should (investors|you) |better .*stock|price target|passive income|\$1,000|warren buffett|recipe|new year's (eve|day|resolution)/i;
/** Papers with their own correspondents: their version is shown when several sites bring the same report. */
const PRESS = /(^|\.)(reuters|apnews|bloomberg|cnbc|ft|wsj|bbc|theguardian|nytimes|washingtonpost|economist|marketwatch|barrons|axios|politico|aljazeera|dw|france24|euronews|scmp|straitstimes|channelnewsasia|asia\.nikkei|japantimes|koreaherald|economictimes|livemint|business-standard|thehindu|arabnews|thenationalnews|timesofisrael|kyivindependent|themoscowtimes|smh|afr|abc\.net|cbc|theglobeandmail|riotimesonline|mercopress|businessday|news24|allafrica|semafor|cnn|npr|investing|rttnews|maritime-executive|oilprice)\.[a-z.]+$/;

/** A rough division of the world, enough for a filter. */
export function partOf(lat: number, lon: number): Part {
  if (lon < -30) return "Amerika";
  if (lat < 0 && lon > 110 && !(lat > -11 && lon < 141)) return "Oceanië";
  if (lat > 12 && lat < 42 && lon >= 34.2 && lon < 63 && !(lat < 18 && lon < 42)) return "Midden-Oosten";
  if (lat > 35.8 && lon < 60) return "Europa";
  return lon < 52 ? "Afrika" : "Azië";
}

const stamp = (s: string): number => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12));
const fileName = (ms: number): string => new Date(ms).toISOString().replace(/\D/g, "").slice(0, 12) + "00";

/** Many sites put their own name or section behind the headline. */
export function headline(title: string, site: string): string {
  const bare = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (let t = title; ; ) {
    const [, rest, mark, end] = /^(.{20,})\s([|·–—-])\s([^|·–—]{2,45})$/.exec(t) ?? [];
    if (!rest || !mark || !end) return t;
    if (!"|·".includes(mark) && !(bare(end).length > 2 && (bare(site).includes(bare(end)) || bare(end).includes(bare(site.split(".").at(-2) ?? "?"))))) return t;
    t = rest.trim();
  }
}

export function parseGkg(text: string): WorldStory[] {
  return text.split("\n").flatMap((line): WorldStory[] => {
    const c = line.split("\t");
    const [url, extras] = [c[4] ?? "", c[26] ?? ""];
    if (!url.startsWith("https://") || /brand-stor|sponsored|press-release/i.test(url) || SPAM.test(c[3] ?? "")) return [];
    const title = headline(plainText(/<PAGE_TITLE>(.*?)<\/PAGE_TITLE>/.exec(extras)?.[1] ?? ""), c[3] ?? "");
    if (title.length < 20 || title.length > 220 || NOISE.test(title) || title === title.toUpperCase()) return [];
    const kind = kindOf(title, (c[8] ?? "").split(";").map((t) => t.split(",")[0]!));
    if (!kind) return [];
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
    // Without a place a report on war says too little; one on money often is about the whole market.
    if (!best && kind === "conflict") return [];
    const seen = stamp(c[1] ?? "");
    const published = /<PAGE_PRECISEPUBTIMESTAMP>(\d{12})/.exec(extras)?.[1];
    // Some sites give a time in the future or an old one; then the moment GDELT found it is used.
    const at = published ? stamp(published) : seen;
    const story = { id: url, kind, title, url, source: c[3] ?? "", time: at <= seen && at > seen - 86_400_000 ? at : seen, sites: 1 };
    if (!best) return [{ ...story, place: null, lat: 0, lon: 0, country: null, part: null, exact: false }];
    const [type, name = "", code = ""] = best.cell;
    // Local papers in America fill the list with town news; Washington and New York are for everyone.
    if (code === "US" && type !== "1" && (kind === "economie" || kind === "bedrijven" || kind === "energie" || kind === "conflict") && !PRESS.test(c[3] ?? "") && !/washington|white house|new york|wall street/i.test(name)) return [];
    const parts = name.split(", ");
    // For a whole country GDELT may write "Turkish" or "Libyans", whatever the report said.
    const country = countryName(code);
    const place = type === "1" ? (country ?? name) : parts.length > 1 ? `${parts[0]}, ${country ?? parts.at(-1)}` : name;
    const [lat, lon] = [Number(best.cell[5]), Number(best.cell[6])];
    return [{ ...story, place, lat, lon, country: country ?? (type === "1" ? name : parts.at(-1)!), part: partOf(lat, lon), exact: type === "3" || type === "4" }];
  });
}

const HOUR = 3_600_000;
/** How old a report feels: one that many sites or a known paper brought stays on top longer. */
const age = (s: WorldStory, now: number) => (now - s.time) / HOUR - 3 * Math.log2(s.sites) - (PRESS.test(s.source) ? 3 : 0);
const LIMITS: { of(s: WorldStory): string; most: number }[] = [
  { of: (s) => s.source, most: 12 }, { of: (s) => s.place ?? "", most: 40 }, { of: (s) => s.country ?? "", most: 170 }, { of: (s) => s.kind, most: 120 },
];
/** The same headline once, with the number of sites that brought it, and not too much of one site, place, country or subject. */
export function mergeStories(list: WorldStory[], now: number): WorldStory[] {
  const same = new Map<string, WorldStory[]>();
  for (const s of new Map(list.filter((x) => now - x.time <= KEEP).map((x) => [x.id, x])).values()) {
    const title = s.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 60);
    same.set(title, [...(same.get(title) ?? []), s]);
  }
  const counts = LIMITS.map(() => new Map<string, number>());
  return [...same.values()].map((group): WorldStory => {
    const best = group.reduce((a, b) => (Number(PRESS.test(b.source)) - Number(PRESS.test(a.source)) || b.sites - a.sites || a.time - b.time) > 0 ? b : a);
    // A kept report already counts its earlier sites; the same site twice is one.
    const per = new Map<string, number>();
    for (const s of group) per.set(s.source, Math.max(per.get(s.source) ?? 0, s.sites));
    const sites = [...per.values()].reduce((sum, n) => sum + n, 0);
    return { ...best, sites, time: Math.min(...group.map((s) => s.time)) };
  }).sort((a, b) => age(a, now) - age(b, now)).filter((s) => {
    const full = LIMITS.some((l, i) => (counts[i]!.get(l.of(s)) ?? 0) >= l.most && l.of(s) !== "");
    if (!full) LIMITS.forEach((l, i) => counts[i]!.set(l.of(s), (counts[i]!.get(l.of(s)) ?? 0) + 1));
    return !full;
  }).slice(0, MAX).sort((a, b) => b.time - a.time);
}

type Saved = { last: number; stories: WorldStory[]; at: number };
export const worldNews = (): Promise<WorldNews> => cached("gdelt", 5 * 60_000, async () => {
  const store = getStore({ name: "orbit-cache" });
  const saved = (await store.get("gdelt-v4", { type: "json" }).catch(() => null)) as Saved | null;
  const answer = (s: Saved): WorldNews => ({ stories: s.stories, fetchedAt: s.at });
  if (saved && Date.now() - saved.at < 4 * 60_000) return answer(saved);
  try {
    const name = /(\d{14})\.gkg/.exec(await getText("GDELT", `${BASE}lastupdate.txt`))?.[1];
    if (!name) throw new Error("No file in the list");
    const last = stamp(name);
    const count = Math.min(CATCH_UP, saved ? Math.round((last - saved.last) / QUARTER) : 8);
    let stories = saved?.stories ?? [];
    const names = Array.from({ length: count }, (_, i) => fileName(last - (count - 1 - i) * QUARTER));
    for (let i = 0; i < names.length; i += 4) {
      const parts = await Promise.all(names.slice(i, i + 4).map(async (n) => {
        try {
          return parseGkg(unzipText(await getBytes("GDELT", `${BASE}${n}.gkg.csv.zip`), ".csv"));
        } catch (error) {
          // A missing quarter is no reason to show nothing.
          if (names.length === 1 && stories.length === 0) throw error;
          return [];
        }
      }));
      stories = [...stories, ...parts.flat()];
    }
    if (stories.length === 0) throw new ApiError(502, "SOURCE_DOWN", "GDELT gaf geen berichten.");
    const next: Saved = { last, at: Date.now(), stories: mergeStories(stories, Date.now()) };
    await store.setJSON("gdelt-v4", next).catch(() => {});
    return answer(next);
  } catch (error) {
    if (saved && Date.now() - saved.at < KEEP) return answer(saved);
    throw error;
  }
});
