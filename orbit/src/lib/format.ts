const LOCALE = "nl-NL";
export const HOME_ZONE = "Europe/Amsterdam";
export const MISSING = "–";

const cache = new Map<string, Intl.NumberFormat>();
function formatter(min: number, max: number, extra: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
  const key = `${min}/${max}/${JSON.stringify(extra)}`;
  let found = cache.get(key);
  if (!found) {
    found = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: min, maximumFractionDigits: max, ...extra });
    cache.set(key, found);
  }
  return found;
}

type Maybe = number | null | undefined;
const usable = (value: Maybe): value is number => typeof value === "number" && Number.isFinite(value);
const MINUS = "\u2212";
const tidy = (text: string) => text.replace("-", MINUS);

export function num(value: Maybe, digits = 2): string {
  return usable(value) ? tidy(formatter(digits, digits).format(value)) : MISSING;
}

/** Prices below a dollar keep four digits, because a cent is a large step there. */
export function price(value: Maybe): string {
  return usable(value) ? num(value, Math.abs(value) < 1 && value !== 0 ? 4 : 2) : MISSING;
}

export function signed(value: Maybe, digits = 2): string {
  if (!usable(value)) return MISSING;
  const rounded = Number(value.toFixed(digits));
  if (rounded === 0) return num(0, digits);
  return (rounded > 0 ? "+" : "") + num(rounded, digits);
}

export const pct = (value: Maybe, digits = 2): string =>
  usable(value) ? `${signed(value, digits)}%` : MISSING;

export function money(value: Maybe, currency: "USD" | "EUR", digits = 2): string {
  if (!usable(value)) return MISSING;
  return `${currency === "USD" ? "$" : "€"}\u00a0${num(value, digits)}`;
}

export function compact(value: Maybe): string {
  return usable(value) ? tidy(formatter(0, 2, { notation: "compact" }).format(value)).replace(/\s?K$/, "\u00a0dzd.") : MISSING;
}

export function direction(value: Maybe): "up" | "down" | "flat" {
  if (!usable(value) || value === 0) return "flat";
  return value > 0 ? "up" : "down";
}

const times = new Map<string, Intl.DateTimeFormat>();
function dateFormatter(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = JSON.stringify(options);
  let found = times.get(key);
  if (!found) {
    found = new Intl.DateTimeFormat(LOCALE, { timeZone: HOME_ZONE, ...options });
    times.set(key, found);
  }
  return found;
}

export const time = (ms: number, seconds = false): string =>
  dateFormatter({ hour: "2-digit", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}) }).format(ms);
export const date = (ms: number): string =>
  dateFormatter({ day: "numeric", month: "short", year: "numeric" }).format(ms);
export const dateTime = (ms: number): string => `${date(ms)} ${time(ms)}`;

export function duration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const two = (n: number) => String(n).padStart(2, "0");
  if (days > 0) return `${days}d ${two(hours)}u ${two(minutes)}m`;
  return `${two(hours)}:${two(minutes)}:${two(total % 60)}`;
}

/** Reads "1.234,56", "1234,56" and "150.5". A lone dot before exactly three digits is a thousands mark. */
export function parseNumber(input: string): number | null {
  const text = input.trim().replace(/[\s\u00a0$€]/g, "");
  let plain: string;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(text)) plain = text.replaceAll(".", "").replace(",", ".");
  else if (/^\d+(,\d+)?$/.test(text)) plain = text.replace(",", ".");
  else if (/^\d+\.\d+$/.test(text)) plain = text;
  else return null;
  const value = Number(plain);
  return Number.isFinite(value) ? value : null;
}

/** A calendar day such as "2026-10-31". */
export const day = (iso: string): string => date(Date.parse(`${iso}T12:00:00Z`));
export const monthYear = (iso: string): string => dateFormatter({ month: "long", year: "numeric" }).format(Date.parse(`${iso}T12:00:00Z`));
export const shortDay = (iso: string): string => `${Number(iso.slice(8))}-${Number(iso.slice(5, 7))}`;
