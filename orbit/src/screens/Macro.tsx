import { useState } from "react";
import type { Economy, TradeRow } from "../../shared/markets";
import type { CurvePoint, Macro as MacroData } from "../../shared/macro";
import { useDaily, useEconomy, useMacro } from "../api/company";
import { Panel } from "../components/Panel";
import { Await, Source } from "../components/tabs";
import { changeOver } from "../lib/analysis";
import { type Bond, accrued, duration, onCurve, yearsOf, yieldOf } from "../lib/bond";
import { compact, day, direction, monthYear, num, parseNumber, pct, signed } from "../lib/format";
import { useView } from "../state/view";

const dollars = (billions: number) => `$ ${compact(billions * 1e9)}`;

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

function Rates({ m }: { m: MacroData }) {
  const at = (label: string) => m.curve?.points.find((p) => p.label === label)?.value;
  const [ten, two] = [at("10 jr"), at("2 jr")];
  return (
    <div className="sheet">
      {m.problems.map((p) => <p key={p} className="hint">{p}</p>)}
      {m.curve && (
        <section>
          <Curve now={m.curve.points} before={m.curve.monthAgo} />
          {ten !== undefined && two !== undefined && <p>De rente voor 10 jaar ligt {num(Math.abs(ten - two))} procentpunt {ten >= two ? "boven" : "onder"} die voor 2 jaar.{ten < two && " De curve is dus omgekeerd."}</p>}
          <p className="source">US Treasury, {day(m.curve.date)}. De stippellijn is een maand eerder.</p>
        </section>
      )}
      <section>
        <h3>Economie</h3>
        <table className="data"><tbody>{m.series.map((s) => <tr key={s.id}><th scope="row">{s.label}<small>{day(s.date)}</small></th><td>{num(s.value)}{s.unit === "%" ? "%" : ""}{s.before !== null && <small>was {num(s.before)}{s.unit === "%" ? "%" : ""}</small>}</td></tr>)}</tbody></table>
      </section>
      <Source name="US Treasury en FRED" at={m.fetchedAt} />
    </div>
  );
}

const DAY = 86_400_000;
const isoIn = (years: number) => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear() + years, d.getUTCMonth(), d.getUTCDate())).toISOString().slice(0, 10); };
function BondCalculator({ curve }: { curve: CurvePoint[] | null }) {
  const [text, setText] = useState({ price: "98,50", coupon: "5", maturity: isoIn(7) });
  const [price, coupon] = [parseNumber(text.price), parseNumber(text.coupon)];
  const bond: Bond | null = coupon !== null && /^\d{4}-\d{2}-\d{2}$/.test(text.maturity) ? { settle: new Date(Date.now() + DAY).toISOString().slice(0, 10), maturity: text.maturity, coupon } : null;
  const result = bond && price !== null ? yieldOf(bond, price) : null;
  const years = bond ? yearsOf(bond) : 0;
  const safe = curve && result !== null ? onCurve(curve, years) : null;
  const length = bond && result !== null ? duration(bond, result) : null;
  const field = (key: keyof typeof text, label: string, type = "text") => (
    <label>{label}<input type={type} inputMode={type === "text" ? "decimal" : undefined} value={text[key]} onChange={(e) => setText({ ...text, [key]: e.target.value })} /></label>
  );
  return (
    <div className="sheet">
      <div className="form-row three">{field("price", "Koers, per 100")}{field("coupon", "Rente per jaar in %")}{field("maturity", "Loopt tot", "date")}</div>
      {result === null || !bond ? <p className="notice" role="status">Vul een koers, een rente en een datum in de toekomst in.</p> : (
        <>
          <dl className="facts">
            <div><dt>Rendement per jaar</dt><dd>{num(result)}%</dd></div>
            <div><dt>Extra boven de overheid</dt><dd>{safe === null ? "–" : `${signed((result - safe) * 100, 0)} bp`}</dd></div>
            <div><dt>Duration</dt><dd>{num(length, 1)}</dd></div>
            <div><dt>Opgebouwde rente</dt><dd>{num(accrued(bond))}</dd></div>
          </dl>
          <p>Stijgt de rente 1 procentpunt, dan daalt deze obligatie ongeveer {num(length, 1)}%.{safe !== null && ` De overheid betaalt voor ${num(years, 1)} jaar nu ${num(safe)}%.`}</p>
        </>
      )}
      <p className="hint">Voor gewone Amerikaanse bedrijfsobligaties: twee keer per jaar rente, en aan het eind 100 terug. Een basispunt (bp) is 0,01 procentpunt. Koersen van losse obligaties zijn niet gratis te krijgen, dus de koers vul je zelf in.</p>
    </div>
  );
}

function Debt({ debt }: { debt: NonNullable<Economy["debt"]> }) {
  return (
    <section>
      <p className="lead">De Amerikaanse overheid heeft <b>{dollars(debt.total)}</b> schuld. Dit zijn de schuldeisers.</p>
      <ul className="split-bars">{debt.holders.map((h) => {
        const change = h.before === null ? null : (h.value / h.before - 1) * 100;
        return (
          <li key={h.name}>
            <span>{h.name}</span><b>{num((h.value / debt.total) * 100, 0)}%</b>
            <i><u style={{ width: `${(h.value / debt.total) * 100}%` }} /></i>
            <small>{dollars(h.value)}{change !== null && `, ${pct(change, 1)} in een jaar`}</small>
          </li>
        );
      })}</ul>
      <p className="source">FRED, stand op {monthYear(debt.date)}. Verkopen buitenlandse beleggers veel, dan stijgt de rente vaak.</p>
    </section>
  );
}

function Trade({ trade }: { trade: NonNullable<Economy["trade"]> }) {
  const top = Math.max(...trade.rows.flatMap((r) => [r.imports, r.exports]));
  const balance = (r: TradeRow) => r.exports - r.imports;
  return (
    <section>
      {trade.world && <p className="lead">In 12 maanden kochten de VS voor <b>{dollars(trade.world.imports)}</b> aan goederen in het buitenland en verkochten ze er voor <b>{dollars(trade.world.exports)}</b></p>}
      <ul className="trade-key"><li>Invoer</li><li>Uitvoer</li></ul>
      <ul className="trade">{trade.rows.map((r) => (
        <li key={r.country} title={`${r.country}: invoer ${dollars(r.imports)}, uitvoer ${dollars(r.exports)}`}>
          <span>{r.country}</span>
          <i aria-hidden="true"><u style={{ width: `${(r.imports / top) * 100}%` }} /><u style={{ width: `${(r.exports / top) * 100}%` }} /></i>
          <b>{signed(balance(r), 0)}<small>{r.balanceBefore === null ? "" : `was ${signed(-r.balanceBefore, 0)}`}</small></b>
        </li>
      ))}</ul>
      <p className="source">Rechts het saldo in miljard dollar: min is een tekort voor de VS. Bron: FRED (Census Bureau), 12 maanden tot en met {monthYear(trade.until)}, vergeleken met een jaar eerder.</p>
    </section>
  );
}

/** A fund with the nearest contract against one that spreads over twelve months: the difference is the change of the curve. */
const PAIRS = [["Olie", "USO", "USL"], ["Aardgas", "UNG", "UNL"]] as const;
const FUNDS = PAIRS.flatMap(([, near, far]) => [near, far]);
function Commodities({ e }: { e: Economy }) {
  const daily = useDaily(FUNDS);
  const over = (symbol: string, days: number) => changeOver(daily.data?.get(symbol) ?? [], days);
  return (
    <>
      <section>
        <table className="data">
          <thead><tr><th>Grondstof</th><th>Prijs</th><th>Maand</th><th>Jaar</th></tr></thead>
          <tbody>{e.prices.map((p) => <tr key={p.id}><th scope="row">{p.label}<small>{p.unit}, {day(p.date)}</small></th><td>{num(p.value)}</td><td data-dir={direction(p.month)}>{pct(p.month, 1)}</td><td data-dir={direction(p.year)}>{pct(p.year, 1)}</td></tr>)}</tbody>
        </table>
      </section>
      <section>
        <h3>Verschuiving van de termijncurve</h3>
        {daily.error ? <p className="hint">{daily.error.message}</p> : (
          <table className="data">
            <thead><tr><th>Nu tegenover later</th><th>Maand</th><th>Kwartaal</th><th>Betekent</th></tr></thead>
            <tbody>{PAIRS.map(([name, near, far]) => {
              const gap = (days: number) => { const [a, b] = [over(near, days), over(far, days)]; return a === null || b === null ? null : a - b; };
              const month = gap(21);
              return <tr key={name}><th scope="row">{name}<small><button className="link" type="button" onClick={() => useView.getState().select(near, { screen: "terminal" })}>{near}</button> min <button className="link" type="button" onClick={() => useView.getState().select(far, { screen: "terminal" })}>{far}</button></small></th><td data-dir={direction(month)}>{pct(month, 1)}</td><td data-dir={direction(gap(63))}>{pct(gap(63), 1)}</td><td>{month === null ? "–" : Math.abs(month) < 0.5 ? "Vrijwel gelijk" : month > 0 ? "Meer schaarste nu" : "Meer aanbod nu"}</td></tr>;
            })}</tbody>
          </table>
        )}
        <p className="hint">Futures zelf zijn niet gratis. Daarom vergelijkt ORBIT een fonds met alleen de eerstvolgende maand met een fonds dat over 12 maanden spreidt. Stijgt het eerste harder, dan wordt levering nu duurder tegenover later.</p>
      </section>
    </>
  );
}

function Fear({ fear }: { fear: NonNullable<Economy["fear"]> }) {
  const calm = fear.near < fear.far;
  return (
    <section>
      <h3>Onrust, nu en over drie maanden</h3>
      <dl className="facts">
        <div><dt>1 maand (VIX)</dt><dd>{num(fear.near, 1)}</dd></div>
        <div><dt>3 maanden</dt><dd>{num(fear.far, 1)}</dd></div>
        <div><dt>Een maand eerder</dt><dd>{fear.monthAgo ? `${num(fear.monthAgo.near, 1)} en ${num(fear.monthAgo.far, 1)}` : "–"}</dd></div>
      </dl>
      <p>{calm ? "De korte termijn ligt onder de lange. Dat is normaal: er is nu geen paniek." : "De korte termijn ligt boven de lange. Beleggers betalen nu extra voor bescherming, dat wijst op paniek."}</p>
      <p className="source">FRED (Cboe), {day(fear.date)}.</p>
    </section>
  );
}

export default function Macro() {
  const macro = useMacro();
  const economy = useEconomy();
  const part = (render: (e: Economy) => React.ReactNode) => <Await query={economy} title="Deze cijfers kunnen niet laden">{(e) => <div className="sheet">{render(e)}</div>}</Await>;
  const none = <p className="hint">FRED gaf deze cijfers nu niet.</p>;
  return (
    <div className="board">
      <Panel id="rente" title="Rente en economie"><Await query={macro} title="De rente kan niet laden">{(m) => <Rates m={m} />}</Await></Panel>
      <Panel id="handel" title="Handel van de VS">{part((e) => (e.trade ? <Trade trade={e.trade} /> : none))}</Panel>
      <Panel id="grondstoffen" title="Grondstoffen">{part((e) => <Commodities e={e} />)}</Panel>
      <Panel id="obligatie" title="Obligatie doorrekenen"><BondCalculator curve={macro.data?.curve?.points ?? null} /></Panel>
      <Panel id="staatsschuld" title="Wie bezit de staatsschuld">{part((e) => (e.debt ? <Debt debt={e.debt} /> : none))}</Panel>
      <Panel id="onrust" title="Onrust op de beurs">{part((e) => <>{e.fear ? <Fear fear={e.fear} /> : none}{e.problems.map((p) => <p key={p} className="hint">{p}</p>)}<Source name="FRED" at={e.fetchedAt} /></>)}</Panel>
    </div>
  );
}
