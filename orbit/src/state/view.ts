import { create } from "zustand";
import { type Screen, type Tab, type Timeframe, parseSymbol } from "../lib/commands";

export type Toast = { id: number; text: string; tone: "info" | "error" | "alert" };
type View = {
  screen: Screen;
  symbol: string;
  compare: string | null;
  tab: Tab;
  timeframe: Timeframe;
  vwap: boolean;
  listId: string;
  commandOpen: boolean;
  helpOpen: boolean;
  /** Which part of the terminal fills the phone. */
  mobileView: "list" | "chart";
  toasts: Toast[];
  go(screen: Screen): void;
  select(symbol: string, options?: { tab?: Tab; timeframe?: Timeframe; vwap?: boolean; screen?: Screen }): void;
  setCompare(symbol: string | null): void;
  toast(text: string, tone?: Toast["tone"]): void;
};

export const SCREENS: readonly { id: Screen; label: string; key: string }[] = [
  { id: "terminal", label: "Terminal", key: "1" },
  { id: "grafieken", label: "Grafieken", key: "2" },
  { id: "heatmap", label: "Heatmap", key: "3" },
  { id: "sectoren", label: "Sectoren", key: "4" },
  { id: "nieuws", label: "Nieuws", key: "5" },
  { id: "wereld", label: "Wereld", key: "6" },
  { id: "agenda", label: "Agenda", key: "7" },
  { id: "screener", label: "Screener", key: "8" },
  { id: "portefeuille", label: "Portefeuille", key: "9" },
  { id: "radar", label: "Radar", key: "0" },
  { id: "alerts", label: "Alerts", key: "" },
  { id: "instellingen", label: "Instellingen", key: "" },
];

function fromUrl(): { screen: Screen; symbol: string } {
  const url = new URL(location.href);
  const screen = SCREENS.find((s) => s.id === url.pathname.slice(1))?.id ?? "terminal";
  return { screen, symbol: parseSymbol(url.searchParams.get("s") ?? "") ?? "NVDA" };
}
function toUrl(screen: Screen, symbol: string): void {
  const next = `/${screen === "terminal" ? "" : screen}?s=${encodeURIComponent(symbol)}`;
  if (next !== location.pathname + location.search) history.pushState(null, "", next);
}

let toastId = 0;
export const useView = create<View>((set, get) => ({
  ...fromUrl(),
  compare: null,
  tab: "overzicht",
  timeframe: "1D",
  vwap: false,
  listId: "mijn",
  commandOpen: false,
  helpOpen: false,
  mobileView: "list",
  toasts: [],
  go(screen) {
    set({ screen });
    toUrl(screen, get().symbol);
  },
  select(symbol, options = {}) {
    const screen = options.screen ?? get().screen;
    set({
      symbol,
      screen,
      mobileView: "chart",
      ...(symbol !== get().symbol ? { compare: null } : {}),
      ...(options.tab ? { tab: options.tab } : {}),
      ...(options.timeframe ? { timeframe: options.timeframe } : {}),
      ...(options.vwap === undefined ? {} : { vwap: options.vwap }),
    });
    toUrl(screen, symbol);
  },
  setCompare: (compare) => set({ compare }),
  toast(text, tone = "info") {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), tone === "alert" ? 15_000 : 4_500);
  },
}));

window.addEventListener("popstate", () => useView.setState(fromUrl()));
