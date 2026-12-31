/**
 * Holiday calendars, computed from the fixed rules of each exchange (Hong Kong: partly a list).
 * One-off closures (a day of mourning, a typhoon in Hong Kong) cannot be predicted.
 */
export type ExchangeId = "NYSE" | "LSE" | "AMS" | "TSE" | "HKEX";
export type YearCalendar = { closed: Map<string, string>; early: Map<string, string> };

const DAY = 86_400_000;
export const iso = (year: number, month: number, day: number): string =>
  new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
export const addDays = (day: string, count: number): string =>
  new Date(Date.parse(day) + count * DAY).toISOString().slice(0, 10);
/** 0 = Sunday */
export const weekday = (day: string): number => new Date(day).getUTCDay();
export const isWeekend = (day: string): boolean => weekday(day) % 6 === 0;

function nth(year: number, month: number, wanted: number, count: number): string {
  const first = iso(year, month, 1);
  return addDays(first, ((wanted - weekday(first) + 7) % 7) + (count - 1) * 7);
}
function last(year: number, month: number, wanted: number): string {
  const end = addDays(iso(year, month + 1, 1), -1);
  return addDays(end, -((weekday(end) - wanted + 7) % 7));
}

/** Easter Sunday, Gregorian calendar (Meeus/Jones/Butcher). */
export function easter(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  return iso(year, month, ((h + l - 7 * m + 114) % 31) + 1);
}

function newYork(year: number): YearCalendar {
  const closed = new Map<string, string>();
  const early = new Map<string, string>();
  const observed = (day: string, name: string) => {
    const w = weekday(day);
    closed.set(w === 6 ? addDays(day, -1) : w === 0 ? addDays(day, 1) : day, name);
  };
  const newYear = iso(year, 1, 1);
  // A New Year's Day on Saturday is not moved to the Friday: that would fall in the old year.
  if (weekday(newYear) !== 6) observed(newYear, "Nieuwjaarsdag");
  closed.set(nth(year, 1, 1, 3), "Martin Luther King Day");
  closed.set(nth(year, 2, 1, 3), "Presidents' Day");
  closed.set(addDays(easter(year), -2), "Goede Vrijdag");
  closed.set(last(year, 5, 1), "Memorial Day");
  observed(iso(year, 6, 19), "Juneteenth");
  observed(iso(year, 7, 4), "Independence Day");
  closed.set(nth(year, 9, 1, 1), "Labor Day");
  const thanksgiving = nth(year, 11, 4, 4);
  closed.set(thanksgiving, "Thanksgiving");
  observed(iso(year, 12, 25), "Eerste Kerstdag");

  early.set(addDays(thanksgiving, 1), "Dag na Thanksgiving");
  for (const [day, name] of [
    [iso(year, 7, 3), "Dag voor Independence Day"],
    [iso(year, 12, 24), "Kerstavond"],
  ] as const)
    if (!isWeekend(day) && !closed.has(day)) early.set(day, name);
  return { closed, early };
}

/** Moves holidays in a weekend to the next free weekday, as British bank holidays do. */
function british(days: [string, string][]): Map<string, string> {
  const closed = new Map<string, string>();
  const moved: [string, string][] = [];
  for (const [day, name] of days) (isWeekend(day) ? moved.push([day, name]) : closed.set(day, name));
  for (const [day, name] of moved) {
    let next = day;
    while (isWeekend(next) || closed.has(next)) next = addDays(next, 1);
    closed.set(next, name);
  }
  return closed;
}

function london(year: number): YearCalendar {
  const e = easter(year);
  const closed = british([
    [iso(year, 1, 1), "Nieuwjaarsdag"],
    [addDays(e, -2), "Goede Vrijdag"],
    [addDays(e, 1), "Tweede Paasdag"],
    [nth(year, 5, 1, 1), "Early May Bank Holiday"],
    [last(year, 5, 1), "Spring Bank Holiday"],
    [last(year, 8, 1), "Summer Bank Holiday"],
    [iso(year, 12, 25), "Eerste Kerstdag"],
    [iso(year, 12, 26), "Tweede Kerstdag"],
  ]);
  const early = new Map<string, string>();
  for (const [start, name] of [
    [iso(year, 12, 24), "Laatste handelsdag voor Kerst"],
    [iso(year, 12, 31), "Laatste handelsdag van het jaar"],
  ] as const) {
    let day = start;
    while (isWeekend(day) || closed.has(day)) day = addDays(day, -1);
    early.set(day, name);
  }
  return { closed, early };
}

function amsterdam(year: number): YearCalendar {
  const e = easter(year);
  const early = new Map<string, string>();
  for (const day of [24, 31]) {
    const d = iso(year, 12, day);
    if (!isWeekend(d)) early.set(d, day === 24 ? "Kerstavond" : "Oudejaarsdag");
  }
  return {
    closed: new Map([
      [iso(year, 1, 1), "Nieuwjaarsdag"],
      [addDays(e, -2), "Goede Vrijdag"],
      [addDays(e, 1), "Tweede Paasdag"],
      [iso(year, 5, 1), "Dag van de Arbeid"],
      [iso(year, 12, 25), "Eerste Kerstdag"],
      [iso(year, 12, 26), "Tweede Kerstdag"],
    ]),
    early,
  };
}

function tokyo(year: number): YearCalendar {
  const leaps = Math.floor((year - 1980) / 4);
  const equinox = (base: number) => Math.floor(base + 0.242194 * (year - 1980) - leaps);
  const national = new Map<string, string>([
    [iso(year, 1, 1), "Nieuwjaarsdag"],
    [nth(year, 1, 1, 2), "Dag van de Volwassenwording"],
    [iso(year, 2, 11), "Stichtingsdag"],
    [iso(year, 2, 23), "Verjaardag van de keizer"],
    [iso(year, 3, equinox(20.8431)), "Lente-equinox"],
    [iso(year, 4, 29), "Showadag"],
    [iso(year, 5, 3), "Dag van de Grondwet"],
    [iso(year, 5, 4), "Dag van het Groen"],
    [iso(year, 5, 5), "Kinderdag"],
    [nth(year, 7, 1, 3), "Dag van de Zee"],
    [iso(year, 8, 11), "Dag van de Berg"],
    [nth(year, 9, 1, 3), "Dag van Respect voor Ouderen"],
    [iso(year, 9, equinox(23.2488)), "Herfstequinox"],
    [nth(year, 10, 1, 2), "Sportdag"],
    [iso(year, 11, 3), "Dag van de Cultuur"],
    [iso(year, 11, 23), "Dag van de Arbeid"],
  ]);
  for (const day of [...national.keys()]) {
    if (weekday(day) === 0) {
      let next = addDays(day, 1);
      while (national.has(next)) next = addDays(next, 1);
      national.set(next, "Vervangende feestdag");
    }
    const between = addDays(day, 1);
    if (!national.has(between) && national.has(addDays(day, 2)) && weekday(between) !== 0)
      national.set(between, "Nationale feestdag");
  }
  national.set(iso(year, 1, 2), "Nieuwjaarsperiode");
  national.set(iso(year, 1, 3), "Nieuwjaarsperiode");
  national.set(iso(year, 12, 31), "Oudejaarsdag");
  return { closed: national, early: new Map() };
}

/**
 * Lunar holidays that fall on a weekday, including substitute days, from the gazetted lists.
 * They are not computed: browsers disagree by a day on the Chinese calendar (2027 is such a year).
 * Add a line every year, once Hong Kong publishes its holidays.
 */
const HONG_KONG_LUNAR: Record<number, { eve: string; closed: [string, string][] }> = {
  2027: {
    eve: "2027-02-05",
    closed: [
      ["2027-02-08", "Chinees Nieuwjaar"],
      ["2027-02-09", "Chinees Nieuwjaar"],
      ["2027-04-05", "Ching Ming"],
      ["2027-05-13", "Boeddha's verjaardag"],
      ["2027-06-09", "Drakenbootfeest"],
      ["2027-09-16", "Dag na het Midherfstfeest"],
      ["2027-10-08", "Chung Yeung"],
    ],
  },
};

function hongKong(year: number): YearCalendar {
  const e = easter(year);
  const closed = new Map<string, string>([
    [iso(year, 1, 1), "Nieuwjaarsdag"],
    [addDays(e, -2), "Goede Vrijdag"],
    [addDays(e, 1), "Tweede Paasdag"],
    [iso(year, 5, 1), "Dag van de Arbeid"],
    [iso(year, 7, 1), "Stichtingsdag Hongkong"],
    [iso(year, 10, 1), "Nationale feestdag"],
    [iso(year, 12, 25), "Eerste Kerstdag"],
    [iso(year, 12, 26), "Tweede Kerstdag"],
  ]);
  for (const day of [...closed.keys()]) {
    if (weekday(day) !== 0) continue;
    let next = addDays(day, 1);
    while (closed.has(next)) next = addDays(next, 1);
    closed.set(next, "Vervangende feestdag");
  }
  const listed = HONG_KONG_LUNAR[year];
  for (const [day, name] of listed?.closed ?? []) closed.set(day, name);
  const early = new Map<string, string>();
  for (const [day, name] of [
    [listed?.eve, "Avond voor Chinees Nieuwjaar"],
    [iso(year, 12, 24), "Kerstavond"],
    [iso(year, 12, 31), "Oudejaarsdag"],
  ] as const)
    if (day && !isWeekend(day) && !closed.has(day)) early.set(day, name);
  return { closed, early };
}

/** False when the list for this year is incomplete, so the clock can say so. */
export const calendarComplete = (exchange: ExchangeId, year: number): boolean =>
  exchange !== "HKEX" || year in HONG_KONG_LUNAR || year === 2026;

const RULES: Record<ExchangeId, (year: number) => YearCalendar> = {
  NYSE: newYork,
  LSE: london,
  AMS: amsterdam,
  TSE: tokyo,
  HKEX: hongKong,
};
const cache = new Map<string, YearCalendar>();

export function calendar(exchange: ExchangeId, year: number): YearCalendar {
  const key = `${exchange}${year}`;
  let found = cache.get(key);
  if (!found) {
    found = RULES[exchange](year);
    cache.set(key, found);
  }
  return found;
}

export const holidayName = (exchange: ExchangeId, day: string): string | undefined =>
  calendar(exchange, Number(day.slice(0, 4))).closed.get(day);
export const earlyCloseName = (exchange: ExchangeId, day: string): string | undefined =>
  calendar(exchange, Number(day.slice(0, 4))).early.get(day);
export const isTradingDay = (exchange: ExchangeId, day: string): boolean =>
  !isWeekend(day) && holidayName(exchange, day) === undefined;
