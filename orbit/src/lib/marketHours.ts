import { type ExchangeId, addDays, calendarComplete, earlyCloseName, holidayName, isTradingDay, isWeekend } from "./holidays.ts";

export type Phase = "open" | "voorbeurs" | "nabeurs" | "nacht" | "lunch" | "gesloten";
type Span = { phase: Exclude<Phase, "gesloten">; from: number; to: number };

export type Exchange = {
  id: ExchangeId;
  city: string;
  name: string;
  zone: string;
  /** Longitude and latitude, for the globe. */
  at: [number, number];
  spans(early: boolean): Span[];
};

const hm = (hours: number, minutes = 0) => hours * 60 + minutes;

export const EXCHANGES: readonly Exchange[] = [
  {
    id: "NYSE",
    city: "New York",
    name: "NYSE en Nasdaq",
    zone: "America/New_York",
    at: [-74.01, 40.71],
    spans: (early) => [
      { phase: "voorbeurs", from: hm(4), to: hm(9, 30) },
      { phase: "open", from: hm(9, 30), to: early ? hm(13) : hm(16) },
      { phase: "nabeurs", from: early ? hm(13) : hm(16), to: early ? hm(17) : hm(20) },
    ],
  },
  {
    id: "LSE",
    city: "Londen",
    name: "London Stock Exchange",
    zone: "Europe/London",
    at: [-0.1, 51.51],
    spans: (early) => [{ phase: "open", from: hm(8), to: early ? hm(12, 30) : hm(16, 30) }],
  },
  {
    id: "AMS",
    city: "Amsterdam",
    name: "Euronext Amsterdam",
    zone: "Europe/Amsterdam",
    at: [4.9, 52.37],
    spans: (early) => [{ phase: "open", from: hm(9), to: early ? hm(14, 5) : hm(17, 30) }],
  },
  {
    id: "TSE",
    city: "Tokio",
    name: "Tokyo Stock Exchange",
    zone: "Asia/Tokyo",
    at: [139.77, 35.68],
    spans: () => [
      { phase: "open", from: hm(9), to: hm(11, 30) },
      { phase: "lunch", from: hm(11, 30), to: hm(12, 30) },
      { phase: "open", from: hm(12, 30), to: hm(15, 30) },
    ],
  },
  {
    id: "HKEX",
    city: "Hongkong",
    name: "Hong Kong Exchanges",
    zone: "Asia/Hong_Kong",
    at: [114.16, 22.28],
    spans: (early) =>
      early
        ? [{ phase: "open", from: hm(9, 30), to: hm(12) }]
        : [
            { phase: "open", from: hm(9, 30), to: hm(12) },
            { phase: "lunch", from: hm(12), to: hm(13) },
            { phase: "open", from: hm(13), to: hm(16) },
          ],
  },
];

export const NEW_YORK = EXCHANGES[0]!;

const formatters = new Map<string, Intl.DateTimeFormat>();
const hours = new Map<string, { day: string; minutes: number }>();
/**
 * The wall clock in a time zone: the date, and the minutes since midnight. A chart asks this for tens of thousands of
 * candles. Clocks only change on a whole hour, so one answer of the slow formatter serves the hour.
 */
export function wallClock(ms: number, zone: string): { day: string; minutes: number } {
  const hour = Math.floor(ms / 3_600_000);
  const key = `${hour}${zone}`;
  let start = hours.get(key);
  if (!start) {
    if (hours.size > 50_000) hours.clear();
    hours.set(key, (start = readClock(hour * 3_600_000, zone)));
  }
  const minutes = start.minutes + Math.floor((ms - hour * 3_600_000) / 60_000);
  // Zones with a half hour can pass midnight within the hour.
  return minutes < 1440 ? { day: start.day, minutes } : readClock(ms, zone);
}
function readClock(ms: number, zone: string): { day: string; minutes: number } {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formatters.set(zone, f);
  }
  const p = Object.fromEntries(f.formatToParts(ms).map(({ type, value }) => [type, value]));
  return { day: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

/** The moment at which the wall clock in `zone` shows this date and time. */
export function toUtc(day: string, minutes: number, zone: string): number {
  const wanted = Date.parse(day) + minutes * 60_000;
  let guess = wanted;
  // The second pass corrects for a clock change between the first guess and the answer.
  for (let i = 0; i < 2; i++) {
    const seen = wallClock(guess, zone);
    guess += wanted - (Date.parse(seen.day) + seen.minutes * 60_000);
  }
  return guess;
}

/** Overnight trading on Nasdaq and NYSE Arca (since 6 December 2026): 21:00 to 04:00, for the next trading day. */
const NIGHT_START = hm(21);
const NIGHT_END = hm(4);
const NIGHT_SINCE = "2026-12-07";

function spansOn(exchange: Exchange, day: string): Span[] {
  const spans = isTradingDay(exchange.id, day)
    ? [...exchange.spans(earlyCloseName(exchange.id, day) !== undefined)]
    : [];
  if (exchange.id === "NYSE") {
    if (day >= NIGHT_SINCE && isTradingDay("NYSE", day)) spans.unshift({ phase: "nacht", from: 0, to: NIGHT_END });
    const next = addDays(day, 1);
    if (next >= NIGHT_SINCE && isTradingDay("NYSE", next))
      spans.push({ phase: "nacht", from: NIGHT_START, to: hm(24) });
  }
  return spans;
}

export type MarketStatus = {
  phase: Phase;
  /** Holiday or early close today, if any. */
  note?: string;
  /** The next opening or closing of the regular session. */
  next: { kind: "open" | "close"; at: number };
};

export function marketStatus(exchange: Exchange, now: number): MarketStatus {
  const { day, minutes } = wallClock(now, exchange.zone);
  const current = spansOn(exchange, day).find((s) => minutes >= s.from && minutes < s.to);
  const phase = current?.phase ?? "gesloten";
  const holiday = holidayName(exchange.id, day);
  const early = earlyCloseName(exchange.id, day);
  const note =
    holiday ??
    (early && !isWeekend(day) ? `Korte dag: ${early}` : undefined) ??
    (calendarComplete(exchange.id, Number(day.slice(0, 4))) ? undefined : "Feestdagen van dit jaar niet volledig");

  if (phase === "open" && current)
    return { phase, ...(note ? { note } : {}), next: { kind: "close", at: toUtc(day, current.to, exchange.zone) } };

  for (let i = 0, d = day; i < 15; i++, d = addDays(d, 1)) {
    const opening = spansOn(exchange, d).find((s) => s.phase === "open" && (i > 0 || s.from > minutes));
    if (opening)
      return {
        phase,
        ...(note ? { note } : {}),
        next: { kind: "open", at: toUtc(d, opening.from, exchange.zone) },
      };
  }
  throw new Error(`No opening found for ${exchange.id}`);
}

export const PHASE_LABEL: Record<Phase, string> = {
  open: "Open",
  voorbeurs: "Voorbeurs",
  nabeurs: "Nabeurs",
  nacht: "Nachthandel",
  lunch: "Lunchpauze",
  gesloten: "Gesloten",
};
