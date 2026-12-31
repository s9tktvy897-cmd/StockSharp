import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useNames } from "../api/market";
import { parseSymbol } from "../lib/commands";
import { direction, pct, price, signed, time } from "../lib/format";
import { type Quote, changeOf, changePctOf, getQuote, useQuote } from "../state/quotes";
import { newId, useUser } from "../state/user";
import { useView } from "../state/view";
import { addToList } from "./actions";
import { Message } from "./Panel";
import { StatusBadge } from "./StatusBadge";
import { Logo } from "./Logo";

type SortKey = "symbol" | "last" | "change" | "pct";
const SORTERS: Record<SortKey, (symbol: string) => string | number | null> = {
  symbol: (s) => s,
  last: (s) => getQuote(s)?.last ?? null,
  change: (s) => changeOf(getQuote(s)),
  pct: (s) => changePctOf(getQuote(s)),
};

const useLists = () => {
  const lists = useUser((s) => s.data.watchlists);
  return useMemo(() => Object.entries(lists).sort(([, a], [, b]) => a.order - b.order), [lists]);
};

/** Moves the selection through the visible list, for the arrow keys and for swiping. */
export function stepWatchlist(step: number): void {
  const { listId, symbol, select, mobileView } = useView.getState();
  const symbols = useUser.getState().data.watchlists[listId]?.symbols ?? [];
  if (symbols.length === 0) return;
  const at = symbols.indexOf(symbol);
  const next = at < 0 ? 0 : (at + step + symbols.length) % symbols.length;
  select(symbols[next]!);
  useView.setState({ mobileView });
}

/** Colours a price for 600 ms after it changed. */
function useFlash(quote: Quote | undefined) {
  const ref = useRef<HTMLTableCellElement>(null);
  const previous = useRef(quote?.last);
  useEffect(() => {
    const old = previous.current;
    previous.current = quote?.last;
    if (old === undefined || quote === undefined || old === quote.last) return;
    ref.current?.animate(
      [{ backgroundColor: quote.last > old ? "var(--up-flash)" : "var(--down-flash)" }, { backgroundColor: "transparent" }],
      { duration: 600, easing: "ease-out" },
    );
  }, [quote]);
  return ref;
}

function Row({ symbol, name, selected, onSelect, onRemove, onDrop }: {
  symbol: string; name: string | undefined; selected: boolean; onSelect(): void; onRemove(): void; onDrop(from: string): void;
}) {
  const quote = useQuote(symbol);
  const flash = useFlash(quote);
  const change = changeOf(quote);
  const row = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  return (
    <tr
      ref={row}
      aria-selected={selected}
      draggable
      onClick={onSelect}
      onDragStart={(e) => e.dataTransfer.setData("orbit/symbol", symbol)}
      onDragOver={(e) => e.dataTransfer.types.includes("orbit/symbol") && e.preventDefault()}
      onDrop={(e) => {
        const from = e.dataTransfer.getData("orbit/symbol");
        if (from && from !== symbol) onDrop(from);
      }}
    >
      <th scope="row" title={name}><span className="with-logo"><Logo symbol={symbol} /><span><button type="button">{symbol}</button>{name && <small className="cell-under">{name}</small>}</span></span></th>
      <td className="wide cell-name">{name ?? "–"}</td>
      <td ref={flash}>{price(quote?.last)}</td>
      <td data-dir={direction(change)}>{signed(change)}</td>
      <td data-dir={direction(change)}>{pct(changePctOf(quote))}</td>
      <td className="wide">{price(quote?.high)}</td>
      <td className="wide">{price(quote?.low)}</td>
      <td className="wide">{quote ? time(quote.time, true) : "–"}</td>
      <td className="cell-status"><StatusBadge symbol={symbol} quote={quote} /></td>
      <td className="cell-remove">
        <button className="icon-btn" type="button" aria-label={`${symbol} verwijderen`} onClick={(e) => { e.stopPropagation(); onRemove(); }}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.500 4.500l7 7M11.500 4.500l-7 7" /></svg>
        </button>
      </td>
    </tr>
  );
}

export function Watchlist() {
  const lists = useLists();
  const { listId, symbol, select } = useView();
  const update = useUser((s) => s.update);
  const [sort, setSort] = useState<{ key: SortKey; down: boolean } | null>(null);
  const [adding, setAdding] = useState("");
  const [editing, setEditing] = useState(false);
  const names = useNames(lists.flatMap(([, l]) => l.symbols));
  const active = lists.find(([id]) => id === listId) ?? lists[0];

  useEffect(() => {
    if (active && active[0] !== listId) useView.setState({ listId: active[0] });
  }, [active, listId]);

  const createList = () => {
    const id = newId();
    update("watchlists", (all) => ({ ...all, [id]: { name: "Nieuwe lijst", order: 1 + Math.max(-1, ...Object.values(all).map((l) => l.order)), symbols: [] } }));
    useView.setState({ listId: id });
    setEditing(true);
  };
  if (!active)
    return <Message title="Je hebt nog geen lijst" action={<button className="btn" onClick={createList}>Lijst maken</button>} />;

  const [id, list] = active;
  const change = (symbols: string[]) => update("watchlists", (all) => ({ ...all, [id]: { ...list, symbols } }));
  const shown = sort
    ? [...list.symbols].sort((a, b) => {
        const [x, y] = [SORTERS[sort.key](a), SORTERS[sort.key](b)];
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
        return (x < y ? -1 : x > y ? 1 : 0) * (sort.down ? -1 : 1);
      })
    : list.symbols;

  const head = (key: SortKey, label: string) => (
    <th scope="col" aria-sort={sort?.key === key ? (sort.down ? "descending" : "ascending") : undefined}>
      <button
        type="button"
        onClick={() => setSort((s) => (s?.key !== key ? { key, down: key !== "symbol" } : s.down === (key !== "symbol") ? { key, down: !s.down } : null))}
      >
        {label}
      </button>
    </th>
  );
  const add = (e: FormEvent) => {
    e.preventDefault();
    const s = parseSymbol(adding.trim());
    if (!s) return useView.getState().toast("Dit is geen geldig Amerikaans symbool.", "error");
    addToList(s, id);
    setAdding("");
  };

  return (
    <div className="watch">
      <div className="watch-tabs">
        <span role="tablist" aria-label="Lijsten">
        {lists.map(([key, l]) => (
          <button key={key} type="button" role="tab" aria-selected={key === id} onClick={() => { useView.setState({ listId: key }); setEditing(false); }}>
            {l.name}
          </button>
        ))}
        </span>
        <button type="button" onClick={createList} aria-label="Nieuwe lijst" title="Nieuwe lijst">+</button>
      </div>
      {editing && (
        <form className="watch-edit" onSubmit={(e) => { e.preventDefault(); setEditing(false); }}>
          <input
            aria-label="Naam van de lijst"
            value={list.name}
            maxLength={40}
            autoFocus
            onFocus={(e) => e.target.select()}
            onChange={(e) => update("watchlists", (all) => ({ ...all, [id]: { ...list, name: e.target.value } }))}
          />
          <button className="btn" type="submit">Klaar</button>
          <button
            className="btn danger"
            type="button"
            onClick={() => {
              if (!window.confirm(`Lijst "${list.name}" verwijderen?`)) return;
              update("watchlists", ({ [id]: _gone, ...rest }) => rest);
              setEditing(false);
            }}
          >
            Verwijderen
          </button>
        </form>
      )}
      <div className="watch-scroll">
        <table>
          <thead>
            <tr>
              {head("symbol", "Symbool")}
              <th scope="col" className="wide cell-name">Naam</th>
              {head("last", "Laatste")}
              {head("change", "Verschil")}
              {head("pct", "%")}
              <th scope="col" className="wide">Hoog</th>
              <th scope="col" className="wide">Laag</th>
              <th scope="col" className="wide">Tijd</th>
              <th scope="col" className="cell-status">Status</th>
              <th scope="col" className="cell-remove"><span className="sr-only">Verwijderen</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((s) => (
              <Row
                key={s}
                symbol={s}
                name={names[s]}
                selected={s === symbol}
                onSelect={() => select(s)}
                onRemove={() => change(list.symbols.filter((x) => x !== s))}
                onDrop={(from) => {
                  setSort(null);
                  const rest = shown.filter((x) => x !== from);
                  rest.splice(rest.indexOf(s) + (shown.indexOf(from) < shown.indexOf(s) ? 1 : 0), 0, from);
                  change(rest);
                }}
              />
            ))}
          </tbody>
        </table>
        {list.symbols.length === 0 && <Message title="Deze lijst is leeg">Voeg hieronder een symbool toe, of typ ADD AAPL in de commandobalk.</Message>}
      </div>
      <form className="watch-add" onSubmit={add}>
        <input
          aria-label="Symbool toevoegen"
          placeholder="Symbool toevoegen"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
        />
        <button className="btn" type="submit">Toevoegen</button>
        <button className="btn" type="button" onClick={() => setEditing(!editing)}>Bewerken</button>
      </form>
    </div>
  );
}
