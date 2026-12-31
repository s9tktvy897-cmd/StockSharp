import { useMemo } from "react";
import { useGeneralNews } from "../api/company";
import { direction, pct, price, time } from "../lib/format";
import { changePctOf, useQuote } from "../state/quotes";
import { useUser } from "../state/user";
import { External } from "./External";
import { useView } from "../state/view";
import { Logo } from "./Logo";

function Item({ symbol, hidden }: { symbol: string; hidden: boolean }) {
  const quote = useQuote(symbol);
  const change = changePctOf(quote);
  const arrow = { up: "▲", down: "▼", flat: "" }[direction(change)];
  return (
    <button type="button" tabIndex={hidden ? -1 : 0} onClick={() => useView.getState().select(symbol, { screen: "terminal" })}>
      <Logo symbol={symbol} /><b>{symbol}</b> {price(quote?.last)} <span data-dir={direction(change)}>{arrow} {pct(change)}</span>
    </button>
  );
}

/** The latest general headline. */
function Headline() {
  const { data, error } = useGeneralNews();
  const item = data?.items[0];
  if (!item) return error ? <p className="headline"><span>{error.message}</span></p> : null;
  return <p className="headline"><b>{time(item.time)}</b> <External href={item.url}>{item.title}</External> <span>{item.source}</span></p>;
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
    <div className="bottom">
      <Headline />
    <div className="tape" role="region" aria-label="Tickertape">
      <div className="tape-strip" style={{ animationDuration: `${symbols.length * 5}s` }}>{strip(false)}{strip(true)}</div>
    </div>
    </div>
  );
}
