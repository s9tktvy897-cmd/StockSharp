import { parseNumber } from "./format";

export type Screen =
  | "terminal" | "grafieken" | "heatmap" | "sectoren" | "nieuws" | "wereld"
  | "agenda" | "screener" | "radar" | "kansen" | "quant" | "macro" | "fondsen" | "overnames" | "portefeuille" | "alerts" | "begrippen" | "instellingen";
export type Tab = "overzicht" | "live" | "nieuws" | "cijfers" | "analisten" | "insiders" | "opties" | "short" | "schuld" | "jaarverslag" | "relaties" | "notities" | "waarom";
export const TIMEFRAMES = ["1m", "5m", "15m", "30m", "1u", "4u", "1D", "1W", "1M"] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

export type Command =
  | { kind: "symbol"; symbol: string }
  | { kind: "timeframe"; symbol: string; timeframe: Timeframe }
  | { kind: "quant"; symbol: string }
  | { kind: "tab"; symbol: string; tab: Tab }
  | { kind: "vwap"; symbol: string }
  | { kind: "compare"; symbols: [string, string] }
  | { kind: "add"; symbol: string }
  | { kind: "alert"; symbol: string; rule: "above" | "below"; level: number }
  | { kind: "alert"; symbol: string; rule: "move"; level: number }
  | { kind: "screen"; screen: Screen }
  | { kind: "help" }
  | { kind: "error"; message: string };

export const SCREEN_WORDS: Record<string, Screen> = {
  TERMINAL: "terminal", GRAFIEK: "grafieken", HEAT: "heatmap", SECTOR: "sectoren", NIEUWS: "nieuws",
  WERELD: "wereld", AGENDA: "agenda", SCREEN: "screener", RADAR: "radar", PORT: "portefeuille",
  ALERTS: "alerts", INSTEL: "instellingen",
  QUANT: "quant", KANSEN: "kansen", STIJGERS: "kansen",
  MACRO: "macro", FONDSEN: "fondsen", OVERNAMES: "overnames", BEGRIPPEN: "begrippen",
  // The codes of a Bloomberg terminal, as far as they are not the ticker of a listed company (ECO, IP, SI, FA and OWN are).
  HFS: "fondsen", MARB: "overnames", ECTR: "macro", CCRV: "macro", DEBT: "macro", YAS: "macro", FLDS: "begrippen", BMAP: "wereld", SRCH: "screener",
  // The names on the tabs work too. They are too long to be tickers.
  GRAFIEKEN: "grafieken", HEATMAP: "heatmap", SECTOREN: "sectoren", SCREENER: "screener", PORTEFEUILLE: "portefeuille", INSTELLINGEN: "instellingen",
};
const TAB_WORDS: Record<string, Tab> = {
  OVERZICHT: "overzicht", NIEUWS: "nieuws", CIJFERS: "cijfers", RATINGS: "analisten", INSIDER: "insiders",
  RELATIES: "relaties",
  DES: "overzicht", CN: "nieuws", FA: "cijfers", ANR: "analisten", OWN: "insiders", IP: "insiders", SI: "short", RMAP: "relaties", MBTR: "live", AQR: "live",
  LIVE: "live", SHORT: "short", OPTIES: "opties", SCHULD: "schuld", JAARVERSLAG: "jaarverslag", VERSLAG: "jaarverslag", NOTITIES: "notities", WAAROM: "waarom",
};

export const HELP: readonly { input: string; result: string }[] = [
  { input: "NVDA", result: "Opent een aandeel of ETF" },
  { input: "NVDA 1D", result: "Tijdvak: 1m, 5m, 15m, 30m, 1u, 4u, 1D, 1W of 1M (kleine m is minuut, grote M is maand)" },
  { input: "NVDA NIEUWS", result: "Nieuws over het aandeel" },
  { input: "NVDA CIJFERS", result: "Bedrijfscijfers" },
  { input: "NVDA RATINGS", result: "Analisten" },
  { input: "NVDA VWAP", result: "Grafiek met VWAP en banden" },
  { input: "NVDA INSIDER", result: "Insiders en fondsen" },
  { input: "NVDA SHORT", result: "Shortgegevens" },
  { input: "NVDA LIVE", result: "Transacties, VWAP en volume per prijs van vandaag" },
  { input: "NVDA OPTIES", result: "Verwachte beweging en angst in de opties" },
  { input: "NVDA JAARVERSLAG", result: "Nieuwe risico's, klanten en leveranciers" },
  { input: "NVDA RELATIES", result: "Kaart van klanten, leveranciers en concurrenten" },
  { input: "NVDA SCHULD", result: "Schulden, rente en kredietopslag" },
  { input: "NVDA WAAROM", result: "Mogelijke oorzaken van de beweging" },
  { input: "NVDA QUANT", result: "Risico, kansen en geteste regels" },
  { input: "VS NVDA AMD", result: "Vergelijkt twee aandelen" },
  { input: "ADD AAPL", result: "Voegt toe aan de watchlist" },
  { input: "ALERT NVDA > 150", result: "Prijsalert boven (>) of onder (<) een niveau" },
  { input: "ALERT NVDA 5%", result: "Alert bij een dagbeweging groter dan 5%" },
  { input: "RADAR", result: "Opent de radar" },
  { input: "KANSEN", result: "Aandelen die op korte termijn hard kunnen bewegen" },
  { input: "MACRO, FONDSEN, OVERNAMES, BEGRIPPEN", result: "Opent dat scherm" },
  { input: "NVDA FA, OWN, SI, RMAP, MBTR", result: "Codes van Bloomberg werken ook, met een aandeel ervoor" },
  { input: "HFS, MARB, YAS, DEBT, ECTR, CCRV, FLDS", result: "Codes van Bloomberg die een scherm openen" },
  { input: "HEAT, SECTOR, NIEUWS, WERELD, AGENDA, SCREEN, PORT", result: "Opent dat scherm" },
  { input: "$PORT", result: "Dollarteken ervoor: altijd een ticker, ook als het woord een commando is" },
  { input: "HELP", result: "Toont deze lijst" },
];

/** US tickers: one to five letters, with an optional share class (BRK.B). */
export function parseSymbol(word: string | undefined): string | null {
  const symbol = word?.replace(/^\$/, "").toUpperCase().replace("-", ".") ?? "";
  return /^[A-Z]{1,5}(\.[A-Z]{1,2})?$/.test(symbol) ? symbol : null;
}

function parseTimeframe(word: string): Timeframe | null {
  if (word === "1m" || word === "1M") return word;
  const lower = word.toLowerCase().replace(/^(\d+)h$/, "$1u");
  return TIMEFRAMES.find((t) => t !== "1M" && t !== "1m" && t.toLowerCase() === lower) ?? null;
}

const error = (message: string): Command => ({ kind: "error", message });
const noTicker = (word: string) => error(`"${word}" is geen geldig Amerikaans symbool.`);

function parseAlert(rest: string): Command {
  const move = /^(\S+)\s+([\d.,]+)\s*%$/.exec(rest);
  const level = /^(\S+?)\s*([<>])\s*([$\d.,]+)$/.exec(rest);
  const match = move ?? level;
  if (!match) return error("Gebruik: ALERT NVDA > 150, ALERT NVDA < 120 of ALERT NVDA 5%.");
  const symbol = parseSymbol(match[1]);
  if (!symbol) return noTicker(match[1]!);
  const value = parseNumber(match[move ? 2 : 3]!);
  if (value === null || value <= 0) return error("Het niveau moet een getal boven nul zijn.");
  if (move) return { kind: "alert", symbol, rule: "move", level: value };
  return { kind: "alert", symbol, rule: match[2] === ">" ? "above" : "below", level: value };
}

export function parseCommand(input: string): Command {
  const words = input.trim().split(/\s+/).filter(Boolean);
  const [first, second, third] = words;
  if (!first) return error("Typ een symbool of een commando. HELP toont alles.");
  const head = first.toUpperCase();

  if (head === "HELP" && words.length === 1) return { kind: "help" };
  if (words.length === 1 && Object.hasOwn(SCREEN_WORDS, head)) return { kind: "screen", screen: SCREEN_WORDS[head]! };
  if (words.length === 1 && ["RMAP", "MBTR", "AQR"].includes(head)) return error(`Typ er een aandeel voor, zoals NVDA ${head}.`);
  if (head === "ALERT") return parseAlert(input.trim().slice(first.length).trim());
  if (head === "ADD" && second) {
    const symbol = words.length === 2 ? parseSymbol(second) : null;
    return symbol ? { kind: "add", symbol } : noTicker(words.slice(1).join(" "));
  }
  if (head === "VS" && second) {
    const [a, b] = [parseSymbol(second), parseSymbol(third)];
    if (!a || !b || words.length !== 3) return error("Gebruik: VS NVDA AMD.");
    return a === b ? error("Kies twee verschillende aandelen.") : { kind: "compare", symbols: [a, b] };
  }

  const symbol = parseSymbol(first);
  if (!symbol) return noTicker(first);
  if (!second) return { kind: "symbol", symbol };
  if (words.length > 2) return error("Dit commando ken ik niet. HELP toont alles.");
  const timeframe = parseTimeframe(second);
  if (timeframe) return { kind: "timeframe", symbol, timeframe };
  const word = second.toUpperCase();
  if (word === "QUANT") return { kind: "quant", symbol };
  if (word === "VWAP") return { kind: "vwap", symbol };
  if (Object.hasOwn(TAB_WORDS, word)) return { kind: "tab", symbol, tab: TAB_WORDS[word]! };
  return error(`"${second}" ken ik niet. HELP toont alles.`);
}
