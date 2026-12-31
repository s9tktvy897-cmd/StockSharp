import { type ComponentType, Suspense, lazy, useEffect, useRef } from "react";
import { useNames } from "../api/market";
import type { Tab } from "../lib/commands";
import { dateTime, direction, pct, price, signed, time } from "../lib/format";
import { changeOf, changePctOf, useQuote } from "../state/quotes";
import { useUser } from "../state/user";
import { useView } from "../state/view";
import { StatusBadge } from "./StatusBadge";
import { useFeed } from "../state/feed";
import { AnalystTab, Figures, Overview, StockNews } from "./tabs";
import { TABS } from "./tabNames";
import { Loading } from "./Panel";
import { ahead } from "../lib/ahead";
import { Logo } from "./Logo";

// The first screen needs only the overview; the rest comes in by itself when the browser has nothing to do.
const [live, why, research, ownership, relations] = [
  ahead(() => import("./LiveTab")), ahead(() => import("./WhyTab")), ahead(() => import("./research")), ahead(() => import("./ownership")), ahead(() => import("./Relations")),
];
const LiveTab = lazy(() => live().then((m) => ({ default: m.LiveTab })));
const WhyTab = lazy(() => why().then((m) => ({ default: m.WhyTab })));
const DebtTab = lazy(() => research().then((m) => ({ default: m.DebtTab })));
const OptionsTab = lazy(() => research().then((m) => ({ default: m.OptionsTab })));
const ReportTab = lazy(() => research().then((m) => ({ default: m.ReportTab })));
const InsiderTab = lazy(() => ownership().then((m) => ({ default: m.InsiderTab })));
const ShortTab = lazy(() => ownership().then((m) => ({ default: m.ShortTab })));
const RelationsTab = lazy(() => relations().then((m) => ({ default: m.RelationsTab })));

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
      <Logo symbol={symbol} large />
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

const TAB_VIEWS: Record<Tab, ComponentType<{ symbol: string }>> = { overzicht: Overview, live: LiveTab, nieuws: StockNews, cijfers: Figures, analisten: AnalystTab, insiders: InsiderTab, opties: OptionsTab, short: ShortTab, schuld: DebtTab, jaarverslag: ReportTab, relaties: RelationsTab, waarom: WhyTab, notities: Notes };
function TabView({ tab, symbol }: { tab: Tab; symbol: string }) {
  const View = TAB_VIEWS[tab];
  return <Suspense fallback={<Loading />}><View symbol={symbol} /></Suspense>;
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
