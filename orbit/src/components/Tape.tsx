import { useMemo } from "react";
import { direction, pct, price } from "../lib/format";
import { changePctOf, useQuote } from "../state/quotes";
import { useUser } from "../state/user";
import { useView } from "../state/view";

function Item({ symbol, hidden }: { symbol: string; hidden: boolean }) {
  const quote = useQuote(symbol);
  const change = changePctOf(quote);
  const arrow = { up: "▲", down: "▼", flat: "" }[direction(change)];
  return (
    <button type="button" tabIndex={hidden ? -1 : 0} onClick={() => useView.getState().select(symbol, { screen: "terminal" })}>
      <b>{symbol}</b> {price(quote?.last)} <span data-dir={direction(change)}>{arrow} {pct(change)}</span>
    </button>
  );
}

/** The user's own symbols, passing by at the bottom. Pauses under the mouse. */
export function Tape() {
  const lists = useUser((s) => s.data.watchlists);
  const listId = useView((s) => s.listId);
  // The chosen list first, then a few others, so the feed can keep them all up to date.
  const symbols = useMemo(() => [...new Set([listId, ...Object.keys(lists)].flatMap((id) => lists[id]?.symbols ?? []))].slice(0, 24), [lists, listId]);
  if (symbols.length === 0) return null;
  const strip = (hidden: boolean) => <div aria-hidden={hidden || undefined}>{symbols.map((s) => <Item key={s} symbol={s} hidden={hidden} />)}</div>;
  return (
    <div className="tape" role="region" aria-label="Tickertape">
      <div className="tape-strip" style={{ animationDuration: `${symbols.length * 5}s` }}>{strip(false)}{strip(true)}</div>
    </div>
  );
}
