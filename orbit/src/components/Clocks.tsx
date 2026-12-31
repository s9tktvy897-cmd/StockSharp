import { useSyncExternalStore } from "react";
import { duration, time } from "../lib/format";
import { EXCHANGES, type Exchange, NEW_YORK, PHASE_LABEL, marketStatus, wallClock } from "../lib/marketHours";

const clock = () => Math.floor(Date.now() / 1000) * 1000;
/** The current time, rounded to a second. */
export const useNow = (): number =>
  useSyncExternalStore((listener) => {
    const timer = setInterval(listener, 1000);
    return () => clearInterval(timer);
  }, clock);

const clockFormat = new Map<string, Intl.DateTimeFormat>();
function localTime(now: number, zone: string, seconds: boolean): string {
  const key = zone + seconds;
  let f = clockFormat.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("nl-NL", {
      timeZone: zone, hour: "2-digit", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}),
    });
    clockFormat.set(key, f);
  }
  return f.format(now);
}

function Clock({ exchange, now }: { exchange: Exchange; now: number }) {
  const status = marketStatus(exchange, now);
  return (
    <div className="clock" data-phase={status.phase} title={status.note ?? exchange.name}>
      <span className="clock-city">{exchange.city}</span>
      <span className="clock-time">{localTime(now, exchange.zone, false)}</span>
      <span className="clock-phase">{PHASE_LABEL[status.phase]}</span>
    </div>
  );
}

const DAY_MINUTES = 1440;
/** A bar of the New York day, from midnight to midnight, with every session at its real length. */
function SessionBar({ now }: { now: number }) {
  const { minutes } = wallClock(now, NEW_YORK.zone);
  // Sampled per half hour from the same function that drives the clock, so holidays and short days show too.
  const start = now - minutes * 60_000;
  const cells = Array.from({ length: 48 }, (_, i) => marketStatus(NEW_YORK, start + i * 1_800_000 + 1000).phase);
  const runs: { phase: string; from: number; length: number }[] = [];
  for (const [i, phase] of cells.entries()) {
    const last = runs.at(-1);
    if (last?.phase === phase) last.length++;
    else runs.push({ phase, from: i, length: 1 });
  }
  return (
    <svg className="session-bar" viewBox="0 0 480 12" preserveAspectRatio="none" aria-hidden="true">
      {runs.map((r) => (
        <rect key={r.from} data-phase={r.phase} x={r.from * 10 + 0.75} width={r.length * 10 - 1.5} y="4" height="4" />
      ))}
      <rect className="session-now" x={(minutes / DAY_MINUTES) * 480 - 1} width="2" y="0" height="12" />
    </svg>
  );
}

export function NewYorkClock() {
  const now = useNow();
  const status = marketStatus(NEW_YORK, now);
  const left = duration(status.next.at - now);
  return (
    <div className="clock-main" data-phase={status.phase}>
      <div className="clock-main-row">
        <span className="clock-city">New York</span>
        <span className="clock-time">{localTime(now, NEW_YORK.zone, true)}</span>
        <span className="clock-phase">{PHASE_LABEL[status.phase]}</span>
        <span className="clock-next" title={status.note}>
          {status.next.kind === "close" ? "sluit over" : "opent over"} <b>{left}</b>
          <span className="clock-note"> · {time(status.next.at)} in Amsterdam{status.note ? ` · ${status.note}` : ""}</span>
        </span>
      </div>
      <SessionBar now={now} />
    </div>
  );
}

export function ClockStrip() {
  const now = useNow();
  return (
    <section className="clocks" aria-label="Beurstijden">
      <NewYorkClock />
      {EXCHANGES.slice(1).map((exchange) => (
        <Clock key={exchange.id} exchange={exchange} now={now} />
      ))}
    </section>
  );
}
