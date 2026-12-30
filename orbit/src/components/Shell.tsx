import { Suspense, lazy, useEffect } from "react";
import { BRAND } from "../config/brand";
import { ahead } from "../lib/ahead";
import { HELP } from "../lib/commands";
import type { FeedState } from "../lib/liveSocket";
import { useFeed } from "../state/feed";
import { useUser } from "../state/user";
import { SCREENS, useView } from "../state/view";
import { ClockStrip } from "./Clocks";
import { CommandBar } from "./CommandBar";
import { Dialog } from "./Dialog";
import { Glider } from "./Glider";
import { Mark } from "./Mark";
import { MobileNav } from "./MobileNav";
import { Guard, Loading } from "./Panel";
import { Tape } from "./Tape";
import { stepWatchlist } from "./Watchlist";
import { Terminal } from "../screens/Terminal";

const Charts = lazy(ahead(() => import("../screens/Charts")));
const News = lazy(ahead(() => import("../screens/News")));
const Radar = lazy(ahead(() => import("../screens/Radar")));
const Movers = lazy(ahead(() => import("../screens/Movers")));
const Heatmap = lazy(ahead(() => import("../screens/Heatmap")));
const Sectors = lazy(ahead(() => import("../screens/Sectors")));
const Agenda = lazy(ahead(() => import("../screens/Agenda")));
const Screener = lazy(ahead(() => import("../screens/Screener")));
const Portfolio = lazy(ahead(() => import("../screens/Portfolio")));
const Alerts = lazy(ahead(() => import("../screens/Alerts")));
const World = lazy(ahead(() => import("../screens/World")));
const Macro = lazy(ahead(() => import("../screens/Macro")));
const Satellite = lazy(ahead(() => import("../screens/Satellite")));
const Energy = lazy(ahead(() => import("../screens/Energy")));
const Funds = lazy(ahead(() => import("../screens/Funds")));
const Deals = lazy(ahead(() => import("../screens/Deals")));
const Glossary = lazy(ahead(() => import("../screens/Glossary")));
const Settings = lazy(ahead(() => import("../screens/Settings")));

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const view = useView.getState();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        useView.setState({ commandOpen: true });
        return;
      }
      const target = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
      if (target.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "/") {
        e.preventDefault();
        useView.setState({ commandOpen: true });
      } else if (e.key === "Escape") {
        window.dispatchEvent(new CustomEvent("orbit:fullscreen", { detail: "escape" }));
      } else if (e.key.toLowerCase() === "f") {
        const inPanel = target.closest(".panel");
        window.dispatchEvent(new CustomEvent("orbit:fullscreen", { detail: inPanel ? "focus" : "main" }));
      } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !target.closest("[role=separator], [role=tablist], .scroll-keys")) {
        if (view.screen !== "terminal" && view.screen !== "grafieken") return;
        e.preventDefault();
        stepWatchlist(e.key === "ArrowDown" ? 1 : -1);
      } else {
        const screen = SCREENS.find((s) => s.key !== "" && s.key === e.key);
        if (screen) view.go(screen.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

const SYNC_TEXT = { laden: "Laden", bewaard: "Bewaard", bezig: "Bewaren", wacht: "Niet bewaard" } as const;

function SyncState() {
  const { sync, syncError } = useUser();
  return (
    <span className="sync" data-state={sync} title={syncError ?? "Je gegevens staan op de server"} role="status">
      {SYNC_TEXT[sync]}
    </span>
  );
}

const FEED_TEXT: Record<FeedState, string> = {
  uit: "Live uit", verbinden: "Verbinden", live: "Live", wacht: "Geen live koersen", geweigerd: "Geen live koersen",
};
function FeedStatus() {
  const { feed, quiet, refusal, perSecond, problem } = useFeed();
  const reason = problem ?? (refusal ? `Finnhub weigert een deel van de live koersen: ${refusal}` : null) ?? (quiet ? "De live verbinding staat open, maar er komt niets binnen. Ik vraag de koersen daarom steeds opnieuw op." : null) ?? {
    uit: "De live verbinding staat uit.", verbinden: "Bezig met verbinden.", live: "Koersen komen live binnen.",
    wacht: "Ik probeer het zo opnieuw. Tot die tijd vraag ik de koersen steeds opnieuw op.",
    geweigerd: "De verbinding wordt steeds verbroken. Waarschijnlijk is de app ook op een ander apparaat open: de gratis sleutel staat één live verbinding toe.",
  }[feed];
  return (
    <span className="sync feed" data-state={feed === "live" && !quiet && !refusal ? "bewaard" : feed === "verbinden" ? "laden" : "wacht"} title={reason} role="status">
      {quiet ? "Live is stil" : FEED_TEXT[feed]}{feed === "live" && !quiet && <small aria-hidden="true"> {perSecond}/s</small>}
    </span>
  );
}

function Screen({ onLogout }: { onLogout: () => Promise<void> }) {
  const screen = useView((s) => s.screen);
  switch (screen) {
    case "terminal": return <Terminal />;
    case "grafieken": return <Charts />;
    case "nieuws": return <News />;
    case "radar": return <Radar />;
    case "kansen": return <Movers />;
    case "heatmap": return <Heatmap />;
    case "sectoren": return <Sectors />;
    case "agenda": return <Agenda />;
    case "screener": return <Screener />;
    case "portefeuille": return <Portfolio />;
    case "alerts": return <Alerts />;
    case "wereld": return <World />;
    case "macro": return <Macro />;
    case "satelliet": return <Satellite />;
    case "energie": return <Energy />;
    case "fondsen": return <Funds />;
    case "overnames": return <Deals />;
    case "begrippen": return <Glossary />;
    case "instellingen": return <Settings onLogout={onLogout} />;
  }
}

export function Shell({ onLogout }: { onLogout: () => Promise<void> }) {
  useShortcuts();
  const { screen, go, helpOpen, toasts } = useView();
  const label = SCREENS.find((s) => s.id === screen)!.label;
  useEffect(() => {
    document.title = `${label} · ${BRAND.name}`;
  }, [label]);

  return (
    <div className="shell">
      <header className="top">
        <a className="brand" href="/" onClick={(e) => { e.preventDefault(); go("terminal"); }}>
          <Mark />
          {BRAND.name}
        </a>
        <CommandBar />
        <FeedStatus />
        <SyncState />
      </header>
      <ClockStrip />
      <nav className="tabs" aria-label="Schermen">
        <Glider on={screen} />
        {SCREENS.map((s) => (
          <button key={s.id} type="button" aria-current={s.id === screen ? "page" : undefined} onClick={() => go(s.id)}>
            {s.label}
          </button>
        ))}
      </nav>
      <main className="stage" key={screen}>
        <h1 className="sr-only">{label}</h1>
        <Guard>
          <Suspense fallback={<Loading />}>
            <Screen onLogout={onLogout} />
          </Suspense>
        </Guard>
      </main>
      <Tape />
      <MobileNav />
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <p key={t.id} data-tone={t.tone}>{t.text}</p>
        ))}
      </div>
      {helpOpen && (
        <Dialog title="Commando's en toetsen" onClose={() => useView.setState({ helpOpen: false })}>
          <dl className="help">
            {HELP.map((h) => (
              <div key={h.input}><dt>{h.input}</dt><dd>{h.result}</dd></div>
            ))}
            <div><dt>/ of Ctrl+K</dt><dd>Naar de commandobalk</dd></div>
            <div><dt>1 tot 9, en 0</dt><dd>Wisselt van scherm, in de volgorde van de knoppen bovenaan</dd></div>
            <div><dt>↑ en ↓</dt><dd>Loopt door de watchlist</dd></div>
            <div><dt>F en Esc</dt><dd>Paneel schermvullend, en terug</dd></div>
          </dl>
        </Dialog>
      )}
    </div>
  );
}
