import { XMLParser } from "fast-xml-parser";
import type { NewsItem } from "../../shared/company.ts";
import { describe8K } from "../../shared/ownership.ts";
import { cached } from "../cache.ts";
import { decode, httpsUrl, plainText } from "../text.ts";
import { companyByCik, secText } from "./sec.ts";

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "", processEntities: false, isArray: (name) => name === "entry" });
type Entry = { title?: string; link?: { href?: string }; summary?: { "#text"?: string }; updated?: string; id?: string };
export type Notice = { cik: number; form: string; items: string[]; time: number; url: string; id: string; company: string };

/** The list of the SEC with what came in last, for all companies. */
export function parseNotices(xml: string): Notice[] {
  const feed = (parser.parse(xml) as { feed?: { entry?: Entry[] } }).feed;
  return (feed?.entry ?? []).flatMap((e) => {
    const m = /^(8-K|10-[QK])(?:\/A)?\s+-\s+(.+?)\s+\((\d{10})\)/.exec(decode(String(e.title ?? "")));
    const [url, time] = [httpsUrl(e.link?.href), Date.parse(String(e.updated))];
    if (!m || !url || !Number.isFinite(time)) return [];
    const items = [...decode(String(e.summary?.["#text"] ?? "")).matchAll(/Item (\d\.\d\d)/g)].map((x) => x[1]!);
    return [{ cik: Number(m[3]), form: m[1]!, items: [...new Set(items)], time, url, id: `sec-${/[\d-]{20}$/.exec(String(e.id))?.[0] ?? url}`, company: plainText(m[2], 80) }];
  });
}
const FORMS = { "10-Q": "kwartaalverslag", "10-K": "jaarverslag" } as Record<string, string>;
const list = () => cached("sec-current", 30_000, async () => (await Promise.all(["8-K", "10-Q", "10-K"].map((type) =>
  secText(`https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=${type}&company=&dateb=&owner=include&start=0&count=100&output=atom`)))).flatMap(parseNotices));

/** What these companies just sent to the SEC, often a few seconds after the press release and before any news site. */
export async function notices(symbols: readonly string[]): Promise<NewsItem[]> {
  const [all, byCik] = await Promise.all([list(), companyByCik()]);
  return all.flatMap((n) => {
    const known = byCik.get(n.cik);
    if (!known || !symbols.includes(known.symbol)) return [];
    const what = FORMS[n.form] ?? describe8K(n);
    return [{ id: n.id, time: n.time, title: `${n.company}: ${what}`, summary: `Melding ${n.form} aan de SEC, zojuist ingeleverd door het bedrijf zelf.`, source: "SEC", url: n.url, lang: "nl" as const, symbols: [known.symbol], ...(FORMS[n.form] || n.items.includes("2.02") ? { results: true as const } : {}) }];
  });
}
