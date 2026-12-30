import { type ComponentType, useEffect, useRef } from "react";
import { useNames } from "../api/market";
import type { Tab } from "../lib/commands";
import { dateTime, direction, pct, price, signed, time } from "../lib/format";
import { changeOf, changePctOf, useQuote } from "../state/quotes";
import { useUser } from "../state/user";
import { useView } from "../state/view";
import { StatusBadge } from "./StatusBadge";
import { useFeed } from "../state/feed";
import { AnalystTab, Figures, Overview, StockNews } from "./tabs";
import { LiveTab } from "./LiveTab";
import { WhyTab } from "./WhyTab";
import { DebtTab, OptionsTab, ReportTab } from "./research";
import { InsiderTab, ShortTab } from "./ownership";

export const TABS: readonly { id: Tab; label: string }[] = [
  { id: "overzicht", label: "Overzicht" },
  { id: "live", label: "Live" },
  { id: "nieuws", label: "Nieuws" },
  { id: "cijfers", label: "Cijfers" },
  { id: "analisten", label: "Analisten" },
  { id: "insiders", label: "Insiders en fondsen" },
  { id: "opties", label: "Opties" },
  { id: "short", label: "Short" },
  { id: "schuld", label: "Schuld" },
  { id: "jaarverslag", label: "Jaarverslag" },
  { id: "waarom", label: "Waarom" },
  { id: "notities", label: "Notities" },
];

function Notes({ symbol }: { symbol: string }) {
  const note = useUser((s) => s.data.notes[symbol]);
  const update = useUser((s) => s.update);
  return (
    <div className="notes">
      <label htmlFor="note">Notitie bij {symbol}</label>
      <textarea
        id="note"
        value={note?.text ?? ""}
        maxLength={20_000}
        placeholder="Waarom volg je dit aandeel? Wat zou je van mening doen veranderen?"
        onChange={(e) => {
          const text = e.target.value;
          update("notes", ({ [symbol]: _old, ...rest }) => (text === "" ? rest : { ...rest, [symbol]: { text, updatedAt: Date.now() } }));
        }}
      />
      {note && <p className="hint">Gewijzigd op {dateTime(note.updatedAt)}</p>}
    </div>
  );
}

export function QuoteHead({ symbol }: { symbol: string }) {
  const quote = useQuote(symbol);
  const name = useNames([symbol])[symbol];
  const problem = useFeed((s) => s.problem);
  const change = changeOf(quote);
  return (
    <div className="quote-head">
      <strong className="quote-symbol">{symbol}</strong>
      {name && <span className="quote-name">{name}</span>}
      {quote ? (
        <>
          <span className="quote-last">{price(quote.last)}</span>
          <span className="quote-change" data-dir={direction(change)}>{signed(change)} ({pct(changePctOf(quote))})</span>
          <StatusBadge symbol={symbol} quote={quote} />
          <span className="quote-time">{time(quote.time, true)}</span>
          <span className="quote-day">
            <span>Open <b>{price(quote.open)}</b></span><span>Hoog <b>{price(quote.high)}</b></span><span>Laag <b>{price(quote.low)}</b></span><span>Vorig slot <b>{price(quote.previousClose)}</b></span>
          </span>
        </>
      ) : (
        <>
          <StatusBadge symbol={symbol} quote={undefined} />
          <span className="quote-none">{problem ?? "Nog geen koers ontvangen"}</span>
        </>
      )}
    </div>
  );
}

const TAB_VIEWS: Record<Tab, ComponentType<{ symbol: string }>> = { overzicht: Overview, live: LiveTab, nieuws: StockNews, cijfers: Figures, analisten: AnalystTab, insiders: InsiderTab, opties: OptionsTab, short: ShortTab, schuld: DebtTab, jaarverslag: ReportTab, waarom: WhyTab, notities: Notes };
function TabView({ tab, symbol }: { tab: Tab; symbol: string }) {
  const View = TAB_VIEWS[tab];
  return <View symbol={symbol} />;
}

export function Detail() {
  const { symbol, tab, showTab } = useView();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showTab) return;
    useView.setState({ showTab: false });
    if (matchMedia("(max-width: 760px)").matches) box.current?.scrollIntoView();
  }, [showTab]);
  useEffect(() => {
    // On a phone the tabs are one row that slides; the chosen one has to be on the screen.
    const row = box.current?.querySelector<HTMLElement>(".watch-tabs");
    const active = row?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (row && active && row.scrollWidth > row.clientWidth) row.scrollTo({ left: active.offsetLeft - row.offsetLeft - (row.clientWidth - active.offsetWidth) / 2 });
  }, [tab]);
  return (
    <div className="detail" ref={box}>
      <div className="watch-tabs" role="tablist" aria-label={`Gegevens over ${symbol}`}>
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={t.id === tab} onClick={() => useView.setState({ tab: t.id })}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="detail-body" role="tabpanel" tabIndex={0}>
        <TabView key={`${tab}/${symbol}`} tab={tab} symbol={symbol} />
      </div>
    </div>
  );
}
