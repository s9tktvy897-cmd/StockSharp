import type { Command } from "../lib/commands";
import { num, price } from "../lib/format";
import type { Alert } from "../lib/alerts";
import { newId, useUser } from "../state/user";
import { setTimeframe, showVwap } from "../state/charts";
import { useView } from "../state/view";

export function describeAlert(alert: Pick<Alert, "rule" | "level">): string {
  switch (alert.rule) {
    case "above": return `boven $ ${price(alert.level)}`;
    case "below": return `onder $ ${price(alert.level)}`;
    case "move": return `dagbeweging van ${num(alert.level, 1)}% of meer`;
    case "vwap": return "kruist de VWAP";
  }
}

export function addToList(symbol: string, listId = useView.getState().listId): void {
  const { data, update } = useUser.getState();
  const id = data.watchlists[listId] ? listId : Object.keys(data.watchlists)[0];
  const list = id === undefined ? undefined : data.watchlists[id];
  if (!id || !list) return useView.getState().toast("Maak eerst een lijst aan.", "error");
  if (list.symbols.includes(symbol)) return useView.getState().toast(`${symbol} staat al in ${list.name}.`);
  update("watchlists", (lists) => ({ ...lists, [id]: { ...list, symbols: [...list.symbols, symbol] } }));
  useView.getState().toast(`${symbol} toegevoegd aan ${list.name}.`);
}

export function addAlert(symbol: string, rule: Alert["rule"], level: number): void {
  const id = newId();
  useUser.getState().update("alerts", (alerts) => ({ ...alerts, [id]: { id, symbol, rule, level, createdAt: Date.now() } }));
  useView.getState().toast(`Alert gemaakt: ${symbol} ${describeAlert({ rule, level })}. Werkt zolang de app open is.`);
}

/** Carries out a command. Returns a message when the input was wrong. */
export function execute(command: Command): string | null {
  const view = useView.getState();
  // From a screen without a stock in it, a stock command leads back to the terminal.
  const screen = view.screen === "grafieken" || view.screen === "quant" ? view.screen : "terminal";
  const chart = screen === "quant" ? "terminal" : screen;
  switch (command.kind) {
    case "symbol": view.select(command.symbol, { screen }); break;
    case "timeframe": view.select(command.symbol, { screen: chart }); setTimeframe(command.timeframe); break;
    case "quant": view.select(command.symbol, { screen: "quant" }); break;
    case "tab": view.select(command.symbol, { tab: command.tab, screen: "terminal" }); break;
    case "vwap": view.select(command.symbol, { screen: chart }); showVwap(); break;
    case "compare":
      view.select(command.symbols[0], { screen: chart });
      view.setCompare(command.symbols[1]);
      break;
    case "add": addToList(command.symbol); break;
    case "alert": addAlert(command.symbol, command.rule, command.level); break;
    case "screen": view.go(command.screen); break;
    case "help": useView.setState({ helpOpen: true }); break;
    case "error": return command.message;
  }
  return null;
}
