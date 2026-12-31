import type { NewsItem } from "../../shared/company";

export type Story = NewsItem & { also: { source: string; url: string }[] };

const words = (title: string): Set<string> => new Set(title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9$%. ]+/g, " ").split(/\s+/).filter((w) => w.length > 2));
const alike = (a: Set<string>, b: Set<string>): boolean => {
  const small = Math.min(a.size, b.size);
  if (small < 3) return false;
  let same = 0;
  for (const w of a) if (b.has(w)) same++;
  return same / (a.size + b.size - same) >= 0.6;
};

/** Joins the same news from several sources. The earliest report stays; the others are named under it. Newest first. */
export function mergeNews(items: readonly NewsItem[]): Story[] {
  const seen = new Set<string>();
  const stories: { story: Story; words: Set<string> }[] = [];
  for (const item of [...items].sort((a, b) => a.time - b.time)) {
    if (seen.has(item.id)) {
      // The same report can come in under several companies.
      const known = stories.find((s) => s.story.id === item.id)?.story;
      if (known) known.symbols = [...new Set([...known.symbols, ...item.symbols])];
      continue;
    }
    seen.add(item.id);
    const w = words(item.title);
    const match = stories.findLast((s) => item.time - s.story.time < 36 * 3_600_000 && alike(s.words, w))?.story;
    if (!match) {
      stories.push({ story: { ...item, also: [] }, words: w });
      continue;
    }
    match.symbols = [...new Set([...match.symbols, ...item.symbols])];
    if (item.source !== match.source && !match.also.some((a) => a.source === item.source)) match.also.push({ source: item.source, url: item.url });
  }
  return stories.map((s) => s.story).sort((a, b) => b.time - a.time);
}

export type NewsFilter = { source: string; lang: string; hours: number; text: string };
export function filterNews(stories: readonly Story[], f: NewsFilter, now: number): Story[] {
  const text = f.text.trim().toLowerCase();
  return stories.filter((s) =>
    (!f.source || s.source === f.source || s.also.some((a) => a.source === f.source)) &&
    (!f.lang || s.lang === f.lang) &&
    (!f.hours || now - s.time <= f.hours * 3_600_000) &&
    (!text || `${s.title} ${s.summary} ${s.symbols.join(" ")}`.toLowerCase().includes(text)));
}

/** Only the latest news: of the last day, or of a longer time when little happened. */
export function newest(stories: readonly Story[], now: number, least = 5): Story[] {
  for (const hours of [24, 72]) {
    const fresh = stories.filter((s) => now - s.time <= hours * 3_600_000);
    if (fresh.length >= least) return fresh;
  }
  return [...stories];
}
