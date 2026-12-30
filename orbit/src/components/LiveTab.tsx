import { useEffect, useMemo, useState } from "react";
import { inRegularSession } from "../lib/candles";
import { compact, dateTime, direction, num, pct, price, time } from "../lib/format";
import { NEW_YORK, marketStatus, wallClock } from "../lib/marketHours";
import { EMPTY, type Tape, type TapeTrade, addToTape, periods } from "../lib/tape";
import { type ProfileRow, distancePct, volumeProfile } from "../lib/vwap";
import type { Trade } from "../lib/candles";
import { onTrades } from "../state/feed";
import { useQuote } from "../state/quotes";
import { useCandles } from "./LiveChart";
import { Await } from "./tabs";

/** Trades come in many times a second; four pictures a second is as much as an eye can follow. */
function useTape(symbol: string): Tape {
  const [tape, setTape] = useState(EMPTY);
  useEffect(() => {
    let waiting: Trade[] = [];
    const stop = onTrades(symbol, (trades) => { waiting.push(...trades); });
    const timer = setInterval(() => {
      if (waiting.length === 0) return;
      const list = waiting;
      waiting = [];
      setTape((t) => addToTape(t, list));
    }, 250);
    return () => { stop(); clearInterval(timer); };
  }, [symbol]);
  return tape;
}

function Trades({ title, list, hint }: { title: string; list: TapeTrade[]; hint: string }) {
  return (
    <section>
      <h3>{title}</h3>
      {list.length === 0 ? <p className="hint">{hint}</p> : (
        <table className="data tape-table">
          <thead><tr><th>Tijd</th><th>Prijs</th><th>Aantal</th><th>Bedrag</th></tr></thead>
          <tbody>{list.map((t) => <tr key={t.id}><td>{time(t.time, true)}</td><td data-dir={t.dir}>{price(t.price)}</td><td>{num(t.volume, 0)}</td><td>$ {compact(t.price * t.volume)}</td></tr>)}</tbody>
        </table>
      )}
    </section>
  );
}

function Profile({ rows, last }: { rows: ProfileRow[]; last: number | undefined }) {
  const top = Math.max(...rows.map((r) => r.volume));
  const [low, high] = [rows[0]!.from, rows.at(-1)!.to];
  const at = last !== undefined && high > low && last >= low && last <= high ? ((last - low) / (high - low)) * 100 : null;
  const busiest = rows.find((r) => r.volume === top)!;
  return (
    <figure className="profile">
      <div className="profile-bars" role="img" aria-label={`Volume per prijs van ${price(low)} tot ${price(high)}, het meeste tussen ${price(busiest.from)} en ${price(busiest.to)}`}>
        {rows.map((r) => <i key={r.from} data-top={r === busiest || undefined} title={`${price(r.from)} tot ${price(r.to)}: ${compact(r.volume)}`} style={{ height: `${Math.max(1, (r.volume / top) * 100).toFixed(1)}%` }} />)}
        {at !== null && <u style={{ left: `${at.toFixed(1)}%` }} />}
      </div>
      <figcaption><span>{price(low)}</span><span>Meeste volume: {price(busiest.from)} tot {price(busiest.to)}</span><span>{price(high)}</span></figcaption>
    </figure>
  );
}

export function LiveTab({ symbol }: { symbol: string }) {
  const query = useCandles(symbol, "1m");
  const quote = useQuote(symbol);
  const tape = useTape(symbol);
  const session = useMemo(() => {
    const regular = (query.data?.candles ?? []).filter((c) => inRegularSession(c.time));
    const day = regular.length > 0 ? wallClock(regular.at(-1)!.time, NEW_YORK.zone).day : "";
    return regular.filter((c) => wallClock(c.time, NEW_YORK.zone).day === day);
  }, [query.data]);
  const rows = useMemo(() => periods(session, [["Hele beursdag", 24 * 60], ["Laatste uur", 60], ["Laatste kwartier", 15]]), [session]);
  const profile = useMemo(() => volumeProfile(session, 28), [session]);
  const open = marketStatus(NEW_YORK, Date.now()).phase !== "gesloten";
  const wait = open ? "Wachten op de volgende transactie." : "De beurs is dicht. Tijdens de handel verschijnen de transacties hier vanzelf.";
  return (
    <div className="sheet live-tab">
      <Await query={query} title="De koersen van vandaag kunnen niet laden">
        {(data) => session.length === 0 ? <p className="hint">Er is nog geen handel geweest om te tonen.</p> : (
          <>
            <section>
              <h3>VWAP en volume</h3>
              <table className="data">
                <thead><tr><th>Periode</th><th>VWAP</th><th>Koers erboven of eronder</th><th>Volume</th><th>Bedrag</th></tr></thead>
                <tbody>{rows.map((r) => {
                  const far = quote && r.vwap ? distancePct(quote.last, r.vwap) : null;
                  return <tr key={r.label}><th scope="row">{r.label}</th><td>{price(r.vwap)}</td><td data-dir={direction(far)}>{pct(far)}</td><td>{compact(r.volume)}</td><td>$ {compact(r.value)}</td></tr>;
                })}</tbody>
              </table>
            </section>
            <section>
              <h3>Volume per prijs</h3>
              <Profile rows={profile} last={quote?.last} />
              <p className="source">Beursdag tot {dateTime(session.at(-1)!.time)}. Bron: {data.source}.{data.iexFrom !== null && ` Volume vanaf ${time(data.iexFrom)} is van één beurs, dus te laag.`} De witte streep is de koers van nu.</p>
            </section>
          </>
        )}
      </Await>
      <div className="live-lists">
        <Trades title="Transacties" list={tape.latest} hint={wait} />
        <Trades title="Grootste transacties" list={tape.largest} hint={wait} />
      </div>
      {tape.count > 0 && <p className="source">Sinds je dit tabblad opende: {num(tape.count, 0)} transacties. Groen: hoger dan de vorige. Bron: Finnhub.</p>}
    </div>
  );
}
