import { useState } from "react";
import type { Screen } from "../lib/commands";
import { SCREENS, useView } from "../state/view";
import { Dialog } from "./Dialog";
import { Glider } from "./Glider";

const ICONS: Record<string, string> = {
  markt: "M3 6h14M3 10h14M3 14h9",
  grafiek: "M5 3v14M5 6h0M10 5v12M15 3v11M3.5 6h3v7h-3zM8.500 8h3v6h-3zM13.500 5h3v6h-3z",
  nieuws: "M3 4h11v12H4.500A1.500 1.500 0 0 1 3 14.500zM14 8h3v6.500a1.500 1.500 0 0 1-3 0M6 7h5M6 10h5M6 13h3",
  portefeuille: "M10 3a7 7 0 1 0 7 7h-7zM12.500 2.500a6 6 0 0 1 5 5h-5z",
  meer: "M5 10h0M10 10h0M15 10h0",
};
const Icon = ({ name }: { name: string }) => (
  <svg viewBox="0 0 20 20" aria-hidden="true" data-icon={name}><path d={ICONS[name]} /></svg>
);

export function MobileNav() {
  const { screen, go, mobileView } = useView();
  const [more, setMore] = useState(false);
  const onTerminal = screen === "terminal";
  const item = (id: string, label: string, active: boolean, onClick: () => void) => (
    <button type="button" aria-current={active ? "page" : undefined} onClick={onClick}>
      <Icon name={id} />
      {label}
    </button>
  );
  const others: Screen[] = SCREENS.map((s) => s.id).filter((id) => !["terminal", "nieuws", "portefeuille"].includes(id));
  return (
    <nav className="mobile-nav" aria-label="Hoofdmenu">
      <Glider on={`${screen}/${mobileView}`} />
      {item("markt", "Markt", onTerminal && mobileView === "list", () => { useView.setState({ mobileView: "list" }); go("terminal"); })}
      {item("grafiek", "Aandeel", onTerminal && mobileView !== "list", () => { useView.setState({ mobileView: "chart" }); go("terminal"); })}
      {item("nieuws", "Nieuws", screen === "nieuws", () => go("nieuws"))}
      {item("portefeuille", "Bezit", screen === "portefeuille", () => go("portefeuille"))}
      {item("meer", "Meer", others.includes(screen), () => setMore(true))}
      {more && (
        <Dialog title="Alle schermen" onClose={() => setMore(false)}>
          <div className="more-grid">
            {others.map((id) => (
              <button key={id} className="btn" type="button" onClick={() => { go(id); setMore(false); }}>
                {SCREENS.find((s) => s.id === id)!.label}
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </nav>
  );
}
