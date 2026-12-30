import { useMemo, useState } from "react";
import type { CurvePoint } from "../../shared/macro";
import { RequestError } from "../api/client";
import { useBreadth, useDaily, useEarnings, useMacro, useRecent } from "../api/company";
import { External } from "../components/External";
import { Loading, Message, Panel } from "../components/Panel";
import { describe8K } from "../components/WhyTab";
import { LiquidityPart } from "../components/research";
import { Source } from "../components/tabs";
import { day } from "../components/ownership";
import { type Signal, changeOver, daySignals } from "../lib/analysis";
import { classify } from "../lib/insiders";
import { compact, dateTime, direction, num, pct, signed } from "../lib/format";
import { NEW_YORK, wallClock } from "../lib/marketHours";
import { SECTORS } from "../lib/sectors";
import { useUser } from "../state/user";
import { useView } from "../state/view";

const MAX = 48;
const KINDS: [Signal["kind"], string][] = [["volume", "Volume"], ["hoog", "Top 52 weken"], ["laag", "Bodem 52 weken"], ["gat", "Koersgat"], ["vwap", "VWAP"], ["insider", "Bestuurders"], ["8-K", "SEC-melding"], ["cijfers", "Cijfers"]];
const ETFS = [...Object.keys(SECTORS), "SPY"];

/** The part of the regular session that had passed when the delayed data was made. */
function partOfDay(last: string, now: number): number {
  const { day: today, minutes } = wallClock(now, NEW_YORK.zone);
  return last < today ? 1 : Math.min(1, Math.max(0, (minutes - 16 - 570) / 390));
}

function Signals() {
  const { watchlists, portfolio } = useUser((s) => s.data);
  const symbols = useMemo(() => [...new Set([...Object.values(portfolio).map((t) => t.symbol), ...Object.values(watchlists).flatMap((l) => l.symbols)])].slice(0, MAX), [watchlists, portfolio]);
  const daily = useDaily(symbols);
  const recent = useRecent(symbols);
  const earnings = useEarnings();
  const [kind, setKind] = useState<Signal["kind"] | "">("");
  const now = Date.now();
  const signals = useMemo(() => {
    const out: Signal[] = [];
    for (const [symbol, days] of daily.data ?? []) out.push(...daySignals(symbol, days, partOfDay(days.at(-1)?.day ?? "", now)));
    recent.forEach((q, i) => {
      const symbol = symbols[i]!;
      const bought = (q.data?.trades ?? []).filter((t) => classify(t.code, t.planned) === "aankoop");
      const people = [...new Set(bought.map((t) => t.owner))];
      const total = bought.reduce((a, t) => a + t.shares * (t.price ?? 0), 0);
      if (bought[0]) out.push({ symbol, kind: "insider", text: people.length > 1 ? `${people.length} bestuurders kochten op de beurs` : `${people[0]} kocht op de beurs`, basis: `${num(bought.reduce((a, t) => a + t.shares, 0), 0)} aandelen${total ? ` voor $ ${compact(total)}` : ""} in de laatste 30 dagen: ${people.slice(0, 5).join(", ")}${people.length > 5 ? ` en ${people.length - 5} anderen` : ""}`, strength: 1 + people.length, day: bought[0].date, url: bought[0].url });
      for (const n of q.data?.notices ?? []) out.push({ symbol, kind: "8-K", text: `Melding aan de SEC: ${describe8K(n)}`, basis: `${n.form}, onderdeel ${n.items.join(" en ") || "onbekend"}, ingediend ${dateTime(n.accepted)}`, strength: 1, day: n.filed, url: n.url });
    });
    const soon = new Date(now + 7 * 86_400_000).toISOString().slice(0, 10);
    for (const e of earnings.data?.dates ?? [])
      if (symbols.includes(e.symbol) && e.date <= soon) out.push({ symbol: e.symbol, kind: "cijfers", text: "Kwartaalcijfers binnen een week", basis: `Verwacht op ${day(e.date)}, volgens Finnhub. De datum kan wijzigen`, strength: 1, day: e.date });
    return out.sort((a, b) => b.strength - a.strength || a.symbol.localeCompare(b.symbol));
  }, [daily.data, recent.map((r) => r.dataUpdatedAt).join(), earnings.data, symbols]); // eslint-disable-line
  // Funds do not report insiders; that is not a failure.
  const reading = recent.filter((r) => r.isPending).length;
  const failed = recent.find((r) => r.error && !(r.error instanceof RequestError && r.error.status === 404))?.error?.message;
  const shown = signals.filter((s) => !kind || s.kind === kind);
  const problems = [daily.error?.message, failed, earnings.error?.message].filter(Boolean);
  return (
    <>
      <div className="toolbar">
        <span className="group" role="group" aria-label="Soort signaal">
          <button type="button" aria-pressed={!kind} onClick={() => setKind("")}>Alles ({signals.length})</button>
          {KINDS.map(([id, label]) => {
            const n = signals.filter((s) => s.kind === id).length;
            return n > 0 && <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)}>{label} ({n})</button>;
          })}
        </span>
      </div>
      {[...new Set(problems)].map((p) => <p key={p} className="notice" data-tone="error">{p}</p>)}
      <ul className="signals">
        {shown.map((s, i) => (
          <li key={i}>
            <button type="button" onClick={() => useView.getState().select(s.symbol, { screen: "terminal", tab: s.kind === "insider" ? "insiders" : s.kind === "cijfers" ? "analisten" : "waarom" })}>
              <b>{s.symbol}</b><span data-kind={s.kind}>{KINDS.find(([k]) => k === s.kind)![1]}</span><strong>{s.text}</strong><small>{day(s.day)}</small>
            </button>
            <p>{s.basis}. {s.url && <External href={s.url}>Bekijk de melding</External>}</p>
          </li>
        ))}
      </ul>
      {shown.length === 0 && (daily.isPending && !daily.error || reading > 0 ? <Loading label="Signalen zoeken" /> : <Message title="Geen signalen">In je {symbols.length} aandelen valt nu niets op volgens de vaste grenzen.</Message>)}
      <p className="hint pad">Van {symbols.length} aandelen uit je portefeuille en lijsten{reading > 0 && `, nog ${reading} te lezen bij de SEC`}. Een signaal is een feit over de koers of een melding, geen advies. Koersen van alle beurzen, minstens 15 minuten oud.</p>
    </>
  );
}

function Curve({ now, before }: { now: CurvePoint[]; before: CurvePoint[] | null }) {
  const all = [...now, ...(before ?? [])].map((p) => p.value);
  const [low, high] = [Math.min(...all) - 0.1, Math.max(...all) + 0.1];
  // Equal steps for the maturities: on a real time scale the short ones would fall on top of each other.
  const line = (points: CurvePoint[]) => points.map((p) => `${(now.findIndex((n) => n.label === p.label) / (now.length - 1)) * 100},${((high - p.value) / (high - low)) * 100}`).join(" ");
  const label = ["3 mnd", "2 jr", "10 jr", "30 jr"];
  return (
    <figure className="curve">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`Rentecurve van ${num(now[0]!.value)}% tot ${num(now.at(-1)!.value)}%`}>
        {before && <polyline points={line(before)} data-old />}
        <polyline points={line(now)} />
      </svg>
      <dl>{now.filter((p) => label.includes(p.label)).map((p) => <div key={p.label}><dt>{p.label}</dt><dd>{num(p.value)}%</dd></div>)}</dl>
    </figure>
  );
}

function Market() {
  const breadth = useBreadth();
  const sectors = useDaily(ETFS);
  const macro = useMacro();
  const b = breadth.data;
  const m = macro.data;
  const spy = sectors.data?.get("SPY") ?? [];
  const rotation = [...Object.keys(SECTORS)].map((s) => {
    const days = sectors.data?.get(s) ?? [];
    const over = (n: number) => { const [x, y] = [changeOver(days, n), changeOver(spy, n)]; return x !== null && y !== null ? x - y : null; };
    return { s, week: over(5), month: over(21), quarter: over(63) };
  }).sort((x, y) => (y.month ?? -99) - (x.month ?? -99));
  const ten = m?.curve?.points.find((p) => p.label === "10 jr")?.value;
  const two = m?.curve?.points.find((p) => p.label === "2 jr")?.value;
  return (
    <div className="sheet">
      <section>
        <h3>Marktbreedte</h3>
        {b ? (
          <>
            <div className="breadth" role="img" aria-label={`${b.up} stijgers en ${b.down} dalers`}><i data-dir="up" style={{ flexGrow: b.up }} /><i style={{ flexGrow: b.flat }} /><i data-dir="down" style={{ flexGrow: b.down }} /></div>
            <p>{num(b.up, 0)} stijgers, {num(b.flat, 0)} gelijk en {num(b.down, 0)} dalers. {num((b.upVolume / (b.upVolume + b.downVolume)) * 100, 0)}% van het volume zat in stijgers.</p>
            <p className="source">Bron: Alpaca, {day(b.day)}. Alle aandelen op NYSE, Nasdaq en NYSE American, zonder fondsen.</p>
          </>
        ) : breadth.error ? <p className="hint">{breadth.error.message}</p> : <Loading />}
      </section>
      <section>
        <h3>Sectorrotatie</h3>
        {sectors.data ? (
          <table className="data left2">
            <thead><tr><th>Fonds</th><th>Sector</th><th>Week</th><th>Maand</th><th>Kwartaal</th></tr></thead>
            <tbody>{rotation.map((r) => <tr key={r.s}><th scope="row">{r.s}</th><td>{SECTORS[r.s]}</td>{[r.week, r.month, r.quarter].map((v, i) => <td key={i} data-dir={direction(v)}>{pct(v, 1)}</td>)}</tr>)}</tbody>
          </table>
        ) : sectors.error ? <p className="hint">{sectors.error.message}</p> : <Loading />}
        <p className="hint">Verschil met SPY in procentpunten, gesorteerd op de maand. Zo zie je waar het geld naartoe beweegt.</p>
      </section>
      <section>
        <h3>Geld in het systeem</h3>
        {macro.error ? <p className="hint">{macro.error.message}</p> : !m ? <Loading /> : <LiquidityPart points={m.liquidity} />}
      </section>
      <section>
        <h3>Rentecurve</h3>
        {macro.error ? <p className="hint">{macro.error.message}</p> : !m ? <Loading /> : (
          <>
            {m.problems.map((p) => <p key={p} className="hint">{p}</p>)}
            {m.curve && (
              <>
                <Curve now={m.curve.points} before={m.curve.monthAgo} />
                {ten !== undefined && two !== undefined && <p>De rente voor 10 jaar ligt {num(Math.abs(ten - two))} procentpunt {ten >= two ? "boven" : "onder"} die voor 2 jaar.{ten < two && " De curve is dus omgekeerd."}</p>}
                <p className="source">Bron: US Treasury, {day(m.curve.date)}. De stippellijn is een maand eerder.</p>
              </>
            )}
            <h3>Economie</h3>
            <table className="data"><tbody>{m.series.map((s) => <tr key={s.id}><th scope="row">{s.label}<small>{s.source}, {day(s.date)}</small></th><td>{num(s.value)}{s.unit === "%" ? "%" : ""}</td><td>{s.before === null ? "" : `was ${num(s.before)}${s.unit === "%" ? "%" : ""}`}</td></tr>)}</tbody></table>
            {m.futures && (
              <>
                <h3>Grote partijen in S&amp;P 500-futures</h3>
                <table className="data"><tbody>{m.futures.groups.map((g) => <tr key={g.name}><th scope="row">{g.name}</th><td>{signed(g.net, 0)}</td><td>{g.before === null ? "" : `was ${signed(g.before, 0)}`}</td></tr>)}</tbody></table>
                <p className="source">Bron: CFTC, stand op {day(m.futures.date)}. Contracten op een stijging min contracten op een daling (E-mini). Hedgefondsen dekken hiermee vaak andere posities af, dus een min is niet meteen een gok op een daling.</p>
              </>
            )}
            <Source name="US Treasury, FRED en CFTC" at={m.fetchedAt} />
          </>
        )}
      </section>
    </div>
  );
}

export default function Radar() {
  const [phoneView, setPhoneView] = useState<"filters" | "movers">("filters");
  return (
    <div className="duo" data-view={phoneView}>
      <div className="toolbar phone-only">
        <span className="group">
          <button type="button" aria-pressed={phoneView === "filters"} onClick={() => setPhoneView("filters")}>Mijn aandelen</button>
          <button type="button" aria-pressed={phoneView === "movers"} onClick={() => setPhoneView("movers")}>De markt</button>
        </span>
      </div>
      <Panel id="signalen" title="Wat valt op" meta="In je portefeuille en lijsten"><Signals /></Panel>
      <Panel id="markt" title="De markt"><Market /></Panel>
    </div>
  );
}
