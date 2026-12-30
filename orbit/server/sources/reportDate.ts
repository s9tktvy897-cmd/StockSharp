import type { EarningsDate, NewsItem } from "../../shared/company.ts";


const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "America/New_York" });
const DAY = 86_400_000;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DATE = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]{0,6}\.?\s+(\d{1,2})(?!\d|:)(?:st|nd|rd|th)?(?:,?\s+(20\d\d))?/gi;
const REPORT = /\b(earnings|results|conference call|quarterly report|q[1-4] (print|report))\b/i;
/** Words right before a date that make it another date: the end of the quarter, or something of the past. */
const OTHER = /\b(ended|ending|ends|since|until|through|from|dated|record|payable|dividend|expir\w*|founded|between|as of|deadline)\b[^.]{0,25}$/i;
/** These sites publish what companies themselves send in. */
export const WIRES = /globe ?newswire|pr ?newswire|business ?wire|accesswire|newsfile/i;

export type Announced = { date: string; hour: EarningsDate["hour"]; basis: NonNullable<EarningsDate["basis"]> };

/** "Applied Digital Corp." is called "Applied Digital" in the news. */
export function shortName(name: string): string {
  const plain = name.replace(/\b(incorporated|inc|corporation|corp|company|co|ltd|limited|plc|holdings?|group|sa|nv|se|ag|class [a-c]|the)\b\.?/gi, " ").replace(/[^\p{L}\p{N}&' -]/gu, " ").replace(/\s+/g, " ").trim();
  return plain.split(" ").slice(0, 2).join(" ");
}

function momentIn(text: string): EarningsDate["hour"] {
  if (/\bafter\b[^.]{0,25}\b(close|closes|bell|market|markets)\b|post-market/i.test(text)) return "na";
  if (/\bbefore\b[^.]{0,25}\b(open|opens|bell|market|markets)\b/i.test(text)) return "voor";
  const at = /\b(\d{1,2})(?::\d\d)?\s*([ap])\.?\s?m\b/i.exec(text);
  if (!at) return null;
  const hour = (Number(at[1]) % 12) + (at[2]!.toLowerCase() === "p" ? 12 : 0);
  return hour >= 16 ? "na" : hour <= 9 ? "voor" : null;
}

/**
 * Looks in recent news for the day on which a company says it reports. A press release of the company counts most,
 * after that the day that most articles name, and of equal days the one named last.
 */
export function announcedDate(items: readonly NewsItem[], name: string, symbol: string, today: string): Announced | null {
  const about = shortName(name).toLowerCase();
  const found = new Map<string, { score: number; last: NewsItem; hour: EarningsDate["hour"]; wire: boolean }>();
  for (const item of items) {
    const lines = [item.title, ...item.summary.split(/(?<=[a-z\d)]{2}[.;!?])\s+(?=[A-Z"“])/)];
    const seen = new Set<string>();
    for (const line of lines) {
      // An article can name several companies: this one has to be in the same line, or be the subject of the title.
      const mine = (t: string) => (about.length > 2 && t.toLowerCase().includes(about)) || new RegExp(`\\b${symbol.replace(/\W/g, "\\$&")}\\b`).test(t);
      if (!REPORT.test(line) || !(mine(line) || mine(item.title))) continue;
      for (const m of line.matchAll(DATE)) {
        if (OTHER.test(line.slice(0, m.index))) continue;
        const month = MONTHS.indexOf(m[1]!.toLowerCase());
        const written = new Date(item.time);
        // Without a year it is the first such day after the article was written.
        let year = m[3] ? Number(m[3]) : written.getUTCFullYear();
        if (!m[3] && Date.UTC(year, month, Number(m[2])) < item.time - 2 * DAY) year++;
        const at = new Date(Date.UTC(year, month, Number(m[2])));
        const date = at.toISOString().slice(0, 10);
        if (at.getUTCMonth() !== month || date < today || at.getTime() > item.time + 75 * DAY || seen.has(date)) continue;
        seen.add(date);
        const before = found.get(date);
        const wire = WIRES.test(item.source);
        const newest = !before || (wire && !before.wire) || (wire === before.wire && item.time > before.last.time);
        found.set(date, { score: (before?.score ?? 0) + 1, last: newest ? item : before.last, hour: before?.hour ?? momentIn(line), wire: wire || (before?.wire ?? false) });
      }
    }
  }
  const best = [...found].sort(([, a], [, b]) => Number(b.wire) - Number(a.wire) || (a.wire ? b.last.time - a.last.time : b.score - a.score) || b.last.time - a.last.time)[0];
  if (!best) return null;
  const [date, { last, hour, wire }] = best;
  return { date, hour, basis: { kind: wire ? "bedrijf" : "bericht", source: last.source, url: last.url, time: last.time } };
}

/** The usual part of the day, from the moments at which the SEC received the last results. The calendar is often wrong here. */
export function usualHour(accepted: readonly number[]): EarningsDate["hour"] {
  const votes = accepted.slice(0, 4).map((at) => {
    const [hour, minute] = clock.format(at).split(":").map(Number);
    const minutes = hour! * 60 + minute!;
    // Some companies send it in hours after the press release, so a moment during the day says nothing.
    return minutes < 570 ? "voor" : minutes >= 960 ? "na" : null;
  });
  const same = votes.filter((v) => v === votes[0]).length;
  return votes[0] && same >= Math.max(2, votes.length - 1) ? votes[0] : null;
}

/**
 * The calendar gives a date that it often only guesses. An announced day wins from it, and takes over the estimates.
 * For the part of the day counts what the company said, then what it usually does (`usual`), then the calendar.
 * A guess that passed without results means that the day is not known.
 */
export function settle(calendar: readonly (EarningsDate & { reported?: boolean })[], announced: Announced | null, symbol: string, today: string, usual: EarningsDate["hour"] = null): EarningsDate | null {
  const open = calendar.filter((d) => !d.reported);
  const clean = ({ reported: _, ...d }: EarningsDate & { reported?: boolean }): EarningsDate => d;
  if (announced) {
    const apart = (d: EarningsDate) => Math.abs(Date.parse(d.date) - Date.parse(announced.date)) / DAY;
    const same = [...open].sort((a, b) => apart(a) - apart(b))[0];
    const base = same && apart(same) <= 35 ? clean(same) : { symbol, epsEstimate: null, revenueEstimate: null, quarter: 0, year: 0, hour: null };
    return { ...base, date: announced.date, hour: announced.hour ?? usual ?? (same?.date === announced.date ? base.hour : null), basis: announced.basis, guessed: same && same.date !== announced.date && apart(same) <= 35 ? same.date : undefined };
  }
  const late = open.some((d) => d.date < today);
  const next = open.find((d) => d.date >= today);
  return next && !(late && Date.parse(next.date) - Date.parse(today) > 21 * DAY) ? { ...clean(next), hour: usual ?? next.hour } : null;
}
