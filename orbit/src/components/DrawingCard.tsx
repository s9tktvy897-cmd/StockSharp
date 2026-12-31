import { type PointerEvent as Press, type ReactNode, useMemo, useState } from "react";
import type { Candle } from "../lib/candles";
import { type Drawing, isPosition, timeToIndex } from "../lib/drawings";
import { dateTime, num, parseNumber, pct, price } from "../lib/format";
import { type Outcome, type Side, historyOf, keepOrder, outcomeOf, planOf, sharesFor } from "../lib/position";
import { useUser } from "../state/user";

const NAMES: Record<Drawing["kind"], string> = {
  horizontal: "Horizontale lijn", trend: "Trendlijn", ray: "Straal", channel: "Kanaal", rect: "Rechthoek", fib: "Fibonacci",
  measure: "Meting", long: "Longpositie", short: "Shortpositie", forecast: "Prognose", anchor: "VWAP vanaf een candle",
};
const OUTCOMES: Record<Outcome["state"], string> = {
  wacht: "De koers heeft je instap nog niet geraakt", loopt: "Loopt nog", doel: "Doel geraakt", stop: "Stop geraakt",
  onbekend: "Doel en stop in dezelfde candle, volgorde onbekend", verlopen: "Verlopen zonder doel of stop",
};

function NumberField({ label, value, unit, plain = false, onChange }: { label: string; value: number | null; unit: string; plain?: boolean; onChange(value: number): void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const finish = () => {
    const next = typed === null ? null : parseNumber(typed);
    setTyped(null);
    if (next !== null && next > 0) onChange(next);
  };
  return (
    <label className="field">
      <span>{label}</span>
      <input
        inputMode="decimal" value={typed ?? (value === null ? "" : plain ? num(value, value % 1 === 0 ? 0 : 2) : price(value))} placeholder="0"
        onChange={(e) => setTyped(e.target.value)} onBlur={finish} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
      <i aria-hidden="true">{unit}</i>
    </label>
  );
}
const Fact = ({ label, children, dir }: { label: string; children: ReactNode; dir?: "up" | "down" }) => (
  <div><dt>{label}</dt><dd data-dir={dir}>{children}</dd></div>
);

function useRisk() {
  const saved = useUser((s) => s.data.layout.risico) as { account?: unknown; pct?: unknown } | undefined;
  const update = useUser((s) => s.update);
  const positive = (v: unknown) => (typeof v === "number" && v > 0 && Number.isFinite(v) ? v : null);
  const risk = { account: positive(saved?.account), pct: Math.min(100, positive(saved?.pct) ?? 1) };
  return { ...risk, set: (patch: { account?: number; pct?: number }) => update("layout", (all) => ({ ...all, risico: { account: risk.account, pct: risk.pct, ...patch } })) };
}

/** How earlier candles did over the same distances, as a bar with its explanation. */
function Past({ candles, target, stop, bars }: { candles: readonly Candle[]; target: number; stop: number | null; bars: number }) {
  const past = useMemo(() => historyOf(candles, target, stop, bars), [candles, target, stop, bars]);
  if (!past) return <p className="hint">Te weinig koershistorie bij dit tijdvak om met het verleden te vergelijken.</p>;
  return (
    <div className="past">
      <h4>Hoe vaak lukte dit eerder?</h4>
      <div className="past-bar" aria-hidden="true">
        <i data-dir="up" style={{ flexGrow: past.target }} /><i style={{ flexGrow: past.neither }} /><i data-dir="down" style={{ flexGrow: past.stop }} />
      </div>
      <p>
        <b data-dir="up">{num(past.target, 0)}% {stop === null ? "haalde dit" : "doel eerst"}</b>
        {stop !== null && <b data-dir="down">{num(past.stop, 0)}% stop eerst</b>}
        <span>{num(past.neither, 0)}% {stop === null ? "niet" : "geen van beide"}</span>
      </p>
      <p className="hint">Geteld vanaf {num(past.count, 0)} eerdere candles, steeds {bars} candles vooruit. Dit is het verleden, geen voorspelling.</p>
    </div>
  );
}

function PositionForm({ drawing, side, candles, bars, onChange }: { drawing: Drawing; side: Side; candles: readonly Candle[]; bars: number; onChange(d: Drawing): void }) {
  const risk = useRisk();
  const plan = planOf(drawing.points);
  const sign = side === "long" ? 1 : -1;
  const shares = risk.account === null ? 0 : sharesFor(risk.account, risk.pct, plan.risk);
  const outcome = useMemo(() => outcomeOf(side, drawing.points, candles), [side, drawing.points, candles]);
  const step = candles.length > 1 ? (candles.at(-1)!.time - candles[0]!.time) / (candles.length - 1) : 1;
  const setPrice = (at: number) => (value: number) => onChange({ ...drawing, points: keepOrder(side, drawing.points.map((p, i) => (i === at ? { ...p, price: value } : p)), step) });
  return (
    <>
      <div className="fields">
        <NumberField label="Instap" unit="$" value={drawing.points[0]!.price} onChange={setPrice(0)} />
        <NumberField label="Doel" unit="$" value={drawing.points[1]!.price} onChange={setPrice(1)} />
        <NumberField label="Stop" unit="$" value={drawing.points[2]!.price} onChange={setPrice(2)} />
      </div>
      <dl className="card-facts">
        <Fact label="Winst bij doel" dir="up">{pct(plan.rewardPct)}</Fact>
        <Fact label="Verlies bij stop" dir="down">{pct(-plan.riskPct)}</Fact>
        <Fact label="Winst : verlies">{num(plan.ratio, 2)} : 1</Fact>
        <Fact label="Nodig om quitte te spelen">{num(plan.breakEven, 0)}% raak</Fact>
      </dl>
      <p className="outcome" data-state={outcome.state}>{OUTCOMES[outcome.state]}{outcome.time ? `, ${dateTime(outcome.time)}` : ""}</p>
      <div className="fields">
        <NumberField label="Rekening" unit="$" plain value={risk.account} onChange={(account) => risk.set({ account })} />
        <NumberField label="Risico" unit="%" plain value={risk.pct} onChange={(value) => risk.set({ pct: Math.min(100, value) })} />
      </div>
      {risk.account === null ? <p className="hint">Vul je rekening in om te zien hoeveel aandelen bij je risico passen.</p> : (
        <dl className="card-facts">
          <Fact label="Aantal aandelen">{num(shares, 0)}</Fact>
          <Fact label="Inleg">$ {price(shares * drawing.points[0]!.price)}</Fact>
          <Fact label="Winst bij doel" dir="up">$ {price(shares * plan.reward)}</Fact>
          <Fact label="Verlies bij stop" dir="down">$ {price(shares * plan.risk)}</Fact>
        </dl>
      )}
      <Past candles={candles} target={sign * plan.rewardPct} stop={-sign * plan.riskPct} bars={bars} />
      <p className="hint">Zonder kosten. Een stop kan slechter uitvallen als de koers eroverheen springt. ORBIT plaatst geen orders.</p>
    </>
  );
}

/** Floats over the chart while a drawing is chosen. */
export function DrawingCard({ drawing, candles, onChange, onRemove, onClose }: {
  drawing: Drawing; candles: readonly Candle[]; onChange(d: Drawing): void; onRemove(): void; onClose(): void;
}) {
  const [place, setPlace] = useState({ x: 0, y: 0 });
  const times = useMemo(() => candles.map((c) => c.time), [candles]);
  const [a, b] = drawing.points;
  const bars = b ? Math.abs(Math.round((timeToIndex(times, b.time) ?? 0) - (timeToIndex(times, a!.time) ?? 0))) : 0;
  const rich = isPosition(drawing.kind) || drawing.kind === "forecast";
  const move = (e: Press<HTMLElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const from = { x: e.clientX - place.x, y: e.clientY - place.y };
    const bar = e.currentTarget;
    const [card, box] = [bar.parentElement!.getBoundingClientRect(), bar.closest(".chart-box")!.getBoundingClientRect()];
    // Stays inside the chart, however far it is pulled.
    const limit = (value: number, low: number, high: number) => Math.max(Math.min(low, 0), Math.min(Math.max(high, 0), value));
    bar.setPointerCapture(e.pointerId);
    bar.onpointermove = (m) => setPlace({
      x: place.x + limit(m.clientX - from.x - place.x, box.left - card.left, box.right - card.right),
      y: place.y + limit(m.clientY - from.y - place.y, box.top - card.top, box.bottom - card.bottom),
    });
    bar.onpointerup = bar.onpointercancel = () => (bar.onpointermove = null);
  };
  return (
    <section className="draw-card" data-rich={rich || undefined} aria-label={NAMES[drawing.kind]} style={{ translate: `${place.x}px ${place.y}px` }}>
      <header onPointerDown={move}>
        <h3>{NAMES[drawing.kind]}</h3>
        <button className="icon-btn" type="button" aria-label="Tekening wissen" title="Wissen (Delete)" onClick={onRemove}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.500 4.500h11M6 4.500v-2h4v2M4 4.500l.7 9h6.600l.7-9M6.700 7v4M9.300 7v4" /></svg>
        </button>
        <button className="icon-btn" type="button" aria-label="Kaart sluiten" onClick={onClose}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
        </button>
      </header>
      {rich && (
        <div className="draw-card-body" tabIndex={0}>
          {isPosition(drawing.kind) ? <PositionForm {...{ drawing, candles, bars, onChange }} side={drawing.kind} /> : (
            <>
              <div className="fields">
                <NumberField label="Vanaf" unit="$" value={a!.price} onChange={(value) => onChange({ ...drawing, points: [{ ...a!, price: value }, b!] })} />
                <NumberField label="Naar" unit="$" value={b!.price} onChange={(value) => onChange({ ...drawing, points: [a!, { ...b!, price: value }] })} />
              </div>
              <dl className="card-facts">
                <Fact label="Beweging" dir={b!.price >= a!.price ? "up" : "down"}>{pct((b!.price / a!.price - 1) * 100)}</Fact>
                <Fact label="Looptijd">{bars} candles</Fact>
              </dl>
              <Past candles={candles} target={(b!.price / a!.price - 1) * 100} stop={null} bars={bars} />
            </>
          )}
        </div>
      )}
    </section>
  );
}
