import type { Attention } from "../../shared/macro.ts";
import { blobCached } from "../blobcache.ts";
import { ApiError } from "../http.ts";
import { company } from "./company.ts";
import { finnhub } from "./finnhub.ts";
import { getJson } from "./upstream.ts";

const headers = { "User-Agent": "orbit-terminal/0.1 (personal dashboard, a few requests a day)" };
/** "Nvidia Corp" is found as "Nvidia". Legal forms at the end only confuse the search. */
export const searchName = (name: string): string => name.replace(/[,.]/g, "").replace(/\s+(Inc|Corp|Corporation|Co|Company|Companies|Ltd|PLC|NV|SA|AG|Holdings?|Group|Cl [A-C]|Class [A-C])\b.*$/i, "").trim();

/** Five weeks, one question per week, because the source cuts off long lists. */
const newsWeeks = (symbol: string): Promise<NonNullable<Attention["news"]>> => blobCached(`newsweeks-v1/${symbol}`, 6 * 3_600_000, async () => {
  const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
  return Promise.all([4, 3, 2, 1, 0].map(async (w) => {
    const list = await finnhub<unknown[]>("/company-news", { symbol, from: day(w * 7 + 6), to: day(w * 7) });
    return { until: day(w * 7), count: list.length, capped: list.length >= 240 };
  }));
});

export const attention = async (symbol: string): Promise<Attention> => {
  const [news, wiki] = await Promise.all([newsWeeks(symbol).catch(() => null), views(symbol)]);
  return { news, ...wiki };
};

const views = async (symbol: string): Promise<Omit<Attention, "news">> => {
  try {
    return await blobCached(`wiki-v1/${symbol}`, 12 * 3_600_000, async () => {
      const name = (await company(symbol)).profile?.name;
      if (!name) return { views: null, problem: "Zonder bedrijfsnaam is er geen Wikipedia-pagina te vinden." };
      const found = await getJson<{ pages?: { key: string; title: string; description?: string | null }[] }>("Wikipedia", `https://en.wikipedia.org/w/rest.php/v1/search/page?limit=5&q=${encodeURIComponent(`${searchName(name)} company`)}`, headers);
      // Only a page that is described as a company, and that carries the first word of the name.
      const first = searchName(name).split(" ")[0]!.toLowerCase();
      const page = found.pages?.find((p) => p.title.toLowerCase().includes(first) && /compan|corporation|conglomerate|bank|manufacturer|retail|airline|maker|provider|business|firm/i.test(p.description ?? ""));
      if (!page) return { views: null, problem: `Geen Wikipedia-pagina gevonden die zeker bij ${name} hoort.` };
      const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10).replaceAll("-", "");
      const raw = await getJson<{ items?: { timestamp: string; views: number }[] }>("Wikimedia", `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(page.key)}/daily/${day(62)}/${day(1)}`, headers);
      return { views: { title: page.title, days: (raw.items ?? []).map((i) => ({ date: `${i.timestamp.slice(0, 4)}-${i.timestamp.slice(4, 6)}-${i.timestamp.slice(6, 8)}`, views: i.views })) }, problem: null };
    });
  } catch (error) {
    return { views: null, problem: error instanceof ApiError ? error.message : "Wikipedia antwoordt niet." };
  }
};
