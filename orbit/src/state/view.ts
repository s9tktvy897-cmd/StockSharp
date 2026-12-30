import { create } from "zustand";
import { type Screen, type Tab, parseSymbol } from "../lib/commands";

export type Toast = { id: number; text: string; tone: "info" | "error" | "alert" };
type View = {
  screen: Screen;
  symbol: string;
  compare: string | null;
  tab: Tab;
  /** Which chart on the charts screen follows the chosen stock. */
  activeChart: number;
  listId: string;
  commandOpen: boolean;
  helpOpen: boolean;
  /** Which part of the terminal fills the phone. */
  mobileView: "list" | "chart";
  toasts: Toast[];
  go(screen: Screen): void;
  /** Someone asked for a tab: on a phone the page scrolls to it once. */
  showTab: boolean;
  select(symbol: string, options?: { tab?: Tab; screen?: Screen }): void;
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
  { id: "kansen", label: "Kansen", key: "" },
  { id: "macro", label: "Macro", key: "" },
  { id: "satelliet", label: "Satelliet", key: "" },
  { id: "energie", label: "Energie", key: "" },
  { id: "fondsen", label: "Fondsen", key: "" },
  { id: "overnames", label: "Overnames", key: "" },
  { id: "alerts", label: "Alerts", key: "" },
  { id: "begrippen", label: "Begrippen", key: "" },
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
  showTab: false,
  compare: null,
  tab: "overzicht",
  activeChart: 0,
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
      ...(options.tab ? { tab: options.tab, showTab: true } : {}),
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
