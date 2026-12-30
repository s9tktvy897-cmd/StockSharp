import { useMemo, useState } from "react";
import { type Energy, GRIDS, PASSENGERS, type SeriesInfo } from "../../shared/signals";
import { useEnergy, useHours } from "../api/company";
import { Panel } from "../components/Panel";
import { Await, Source } from "../components/tabs";
import { type Summary, byYear, dayAt, meanOf, summarize, weeks } from "../lib/energy";
import { compact, day, direction, num, pct, time } from "../lib/format";
import { useView } from "../state/view";

type Row = SeriesInfo & { values: (number | null)[]; sum: Summary };
const INFO = [...GRIDS, PASSENGERS];
const isPeople = (id: string) => id === PASSENGERS.id;
/** Electricity in gigawatt hours, from a thousand on in terawatt hours; passengers in millions. */
const show = (id: string, v: number) => (isPeople(id) ? `${num(v / 1e6, 2)} mln.` : v >= 1e6 ? `${num(v / 1e6, 2)} TWh` : `${num(v / 1e3, 0)} GWh`);
const MONTHS = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

function Line({ values, className = "" }: { values: readonly number[]; className?: string }) {
  if (values.length < 2) return null;
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return <svg className={`spark ${className}`} viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><polyline points={values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(1)},${(19 - ((v - low) / (high - low || 1)) * 18).toFixed(1)}`).join(" ")} /></svg>;
}

function Table({ rows, chosen, choose }: { rows: Row[]; chosen: string; choose(id: string): void }) {
  const cell = (v: number | null) => <td data-dir={direction(v)}>{pct(v, 1)}</td>;
  return (
    <div className="scroll-x">
      <table className="data energy-table">
        <thead><tr><th>Reeks</th><th>90 dagen</th><th>Laatste dag</th><th>7 dagen</th><th>28 dagen</th><th>Dit jaar</th><th>Op 3 jaar</th><th>Plek in het jaar</th></tr></thead>
        <tbody>{rows.map(({ id, name, sum }) => (
          <tr key={id} data-chosen={id === chosen || undefined} onClick={() => choose(id)}>
            <th scope="row"><button type="button" aria-pressed={id === chosen}>{name}</button></th>
            <td><Line values={sum.spark} /></td><td>{show(id, sum.last)}</td>{cell(sum.week)}{cell(sum.month)}{cell(sum.yearToDate)}{cell(sum.threeYears)}
            <td>{sum.place === null ? "–" : <span className="place" role="img" aria-label={`${num(sum.place * 100, 0)}% van laag naar hoog`}><i style={{ left: `${sum.place * 100}%` }} /></span>}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

const SPANS = [[1, "Per dag"], [7, "7 dagen"], [28, "28 dagen"]] as const;
function Years({ row, start }: { row: Row; start: string }) {
  const [span, setSpan] = useState<1 | 7 | 28>(7);
  const years = useMemo(() => byYear(row.values, start, span), [row, start, span]);
  const now = years.at(-1)!;
  // In the first weeks of a year there is hardly a line yet, so the year before stays bright.
  const older = years.slice(-4, -1);
  const all = [...older, now].flatMap((y) => y.values).filter((v): v is number => v !== null);
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const at = (v: number) => 100 - ((v - low) / (high - low || 1)) * 96 - 2;
  const line = (values: (number | null)[]) => {
    let pen = false;
    return values.map((v, i) => { if (v === null) { pen = false; return ""; } const p = `${pen ? "L" : "M"}${((i / 365) * 100).toFixed(2)} ${at(v).toFixed(2)}`; pen = true; return p; }).join("");
  };
  const before = older.at(-1);
  const gaps = now.values.map((v, i) => { const b = before?.values[i]; return v === null || !b ? null : (v / b - 1) * 100; });
  const top = Math.max(5, ...gaps.map((g) => Math.abs(g ?? 0)));
  return (
    <>
      <div className="toolbar"><span className="group">{SPANS.map(([n, label]) => <button key={n} type="button" aria-pressed={span === n} onClick={() => setSpan(n)}>{label}</button>)}</span></div>
      <div className="years pad">
        <ul className="year-key">{[...older, now].map((y, i, list) => <li key={y.year} data-back={list.length - 1 - i}>{y.year}</li>)}</ul>
        <div className="year-chart"><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${row.name}: ${now.year} tegenover de jaren ervoor`}>
          {older.map((y, i) => <path key={y.year} d={line(y.values)} data-back={older.length - i} />)}
          <path d={line(now.values)} data-back={0} />
        </svg><span>{show(row.id, high)}</span><span>{show(row.id, low)}</span></div>
        {before && gaps.some((g) => g !== null) && (
          <div className="year-gaps" role="img" aria-label={`Verschil per dag met ${before.year}`}><svg viewBox="0 0 366 40" preserveAspectRatio="none">
            {gaps.map((g, i) => g !== null && <rect key={i} x={i} width="1.05" y={g > 0 ? 20 - (g / top) * 19 : 20} height={(Math.abs(g) / top) * 19} data-dir={direction(g)} />)}
          </svg></div>
        )}
        <p className="year-months" aria-hidden="true">{MONTHS.map((m) => <span key={m}>{m}</span>)}</p>
        {before && <p className="hint">Onder: {now.year} tegenover dezelfde datum in {before.year}, tot {num(top, 0)}% verschil.</p>}
        {row.symbols.length > 0 && <p className="chips">{row.symbols.map((s) => <button key={s} type="button" onClick={() => useView.getState().select(s, { screen: "terminal" })}>{s}</button>)}</p>}
      </div>
    </>
  );
}

/** Green is more than a year earlier, red is less; from 10% on the colour is full. */
const shade = (v: number | null) => (v === null ? undefined : { opacity: 0.14 + Math.min(1, Math.abs(v) / 10) * 0.86 });
function Weeks({ rows, start, chosen, choose }: { rows: Row[]; start: string; chosen: string; choose(id: string): void }) {
  const end = Math.max(...rows.map((r) => r.sum.end));
  const [seen, setSeen] = useState<{ name: string; week: number; value: number | null } | null>(null);
  return (
    <div className="pad weeks" onPointerLeave={() => setSeen(null)}>
      {rows.map((r) => (
        <div key={r.id} data-chosen={r.id === chosen || undefined}>
          <button type="button" onClick={() => choose(r.id)}>{r.name}</button>
          <span role="img" aria-label={`${r.name}: verandering per week tegenover een jaar eerder`}>
            {weeks(r.values, end).map((v, i) => <i key={i} data-dir={direction(v)} style={shade(v)} onPointerEnter={() => setSeen({ name: r.name, week: i, value: v })} />)}
          </span>
        </div>
      ))}
      <p className="weeks-months" aria-hidden="true">{Array.from({ length: 13 }, (_, i) => <span key={i}>{MONTHS[Number(dayAt(start, end - (51 - i * 4) * 7).slice(5, 7)) - 1]}</span>)}</p>
      <p className="hint">{seen ? <><b>{seen.name}</b>, week tot {day(dayAt(start, end - (51 - seen.week) * 7))}: {pct(seen.value, 1)} tegenover een jaar eerder</> : "Groen is meer dan een jaar eerder, rood is minder. Wijs een vakje aan voor het cijfer."}</p>
    </div>
  );
}

function Scatter({ rows, chosen, choose }: { rows: Row[]; chosen: string; choose(id: string): void }) {
  const known = rows.filter((r) => r.sum.week !== null && r.sum.month !== null);
  const reach = (list: number[]) => Math.max(2, ...list.map(Math.abs)) * 1.25;
  const [x, y] = [reach(known.map((r) => r.sum.month!)), reach(known.map((r) => r.sum.week!))];
  return (
    <div className="pad scatter-box">
      <div className="scatter">
        <span>Deze week omhoog</span><span>Deze week omlaag</span><span>+{num(x, 0)}%</span><span>−{num(x, 0)}%</span>
        {known.map((r) => {
          const left = 50 + (r.sum.month! / x) * 50;
          return <button key={r.id} type="button" data-chosen={r.id === chosen || undefined} data-side={left > 62 ? "left" : undefined} style={{ left: `${left}%`, top: `${50 - (r.sum.week! / y) * 50}%` }} title={`28 dagen ${pct(r.sum.month, 1)}, 7 dagen ${pct(r.sum.week, 1)}`} onClick={() => choose(r.id)}>{r.name.replace(/ \(.*/, "")}</button>;
        })}
      </div>
      <p className="hint">Opzij: 28 dagen tegenover een jaar eerder. Omhoog: 7 dagen.</p>
    </div>
  );
}

function HourGrid({ id }: { id: string }) {
  const query = useHours(id);
  const [seen, setSeen] = useState<number | null>(null);
  return (
    <Await query={query} title="Het verbruik per uur kan niet laden">
      {({ hours, fetchedAt }) => {
        if (hours.length === 0) return <p className="hint pad">De EIA gaf geen uren.</p>;
        const values = hours.map((h) => h.value);
        const [low, high] = [Math.min(...values), Math.max(...values)];
        const days = new Map<string, Map<number, { time: number; value: number }>>();
        for (const h of hours) {
          const key = new Date(h.time).toISOString().slice(0, 10);
          days.set(key, (days.get(key) ?? new Map()).set(new Date(h.time).getUTCHours(), h));
        }
        const last = hours.at(-1)!;
        const at = (n: number) => hours.find((h) => h.time === last.time - n * 3_600_000)?.value;
        const change = (n: number) => { const then = at(n); return then ? (last.value / then - 1) * 100 : null; };
        const pointed = hours.find((h) => h.time === seen);
        return (
          <div className="pad hour-box" onPointerLeave={() => setSeen(null)}>
            <dl className="facts">
              <div><dt>Nu</dt><dd>{num(last.value / 1000, 1)} GW</dd></div><div><dt>Een dag eerder</dt><dd data-dir={direction(change(24))}>{pct(change(24), 1)}</dd></div><div><dt>Een week eerder</dt><dd data-dir={direction(change(168))}>{pct(change(168), 1)}</dd></div>
            </dl>
            <Line values={values} className="long" />
            <div className="hour-grid" role="img" aria-label="Verbruik per uur, een rij per dag. Lichter is meer.">
              {[...days].map(([d, row]) => <div key={d}><small>{day(d).replace(/ \d{4}$/, "")}</small>{Array.from({ length: 24 }, (_, i) => { const h = row.get(i); return <i key={i} style={h && { opacity: 0.06 + ((h.value - low) / (high - low || 1)) * 0.94 }} data-none={h ? undefined : true} onPointerEnter={() => setSeen(h?.time ?? null)} />; })}</div>)}
            </div>
            <p className="hint">{pointed ? <><b>{num(pointed.value / 1000, 1)} GW</b> op {day(new Date(pointed.time).toISOString().slice(0, 10))} om {time(pointed.time)}, jouw tijd</> : `Laagste ${num(low / 1000, 0)} GW, hoogste ${num(high / 1000, 0)} GW. Laatste uur: ${time(last.time)}, jouw tijd. Links is 00:00 UTC.`}</p>
            <Source name="EIA" at={fetchedAt} />
          </div>
        );
      }}
    </Await>
  );
}

function Passengers({ row, start }: { row: Row; start: string }) {
  const from = Math.max(0, row.sum.end - 149);
  const bars = row.values.slice(from, row.sum.end + 1);
  const top = Math.max(...bars.map((v) => v ?? 0));
  const mean = bars.map((_, i) => meanOf(row.values, from + i, 7));
  return (
    <div className="pad flights">
      <dl className="facts">
        <div><dt>{day(dayAt(start, row.sum.end))}</dt><dd>{show(row.id, row.sum.last)}</dd></div><div><dt>7 dagen, op een jaar</dt><dd data-dir={direction(row.sum.week)}>{pct(row.sum.week, 1)}</dd></div><div><dt>Dit jaar</dt><dd data-dir={direction(row.sum.yearToDate)}>{pct(row.sum.yearToDate, 1)}</dd></div>
      </dl>
      <svg viewBox={`0 0 ${bars.length} 100`} preserveAspectRatio="none" role="img" aria-label="Vliegpassagiers per dag, 150 dagen, met het gemiddelde van 7 dagen">
        {bars.map((v, i) => v !== null && <rect key={i} x={i + 0.15} width="0.7" y={100 - (v / top) * 96} height={(v / top) * 96} />)}
        <polyline points={mean.flatMap((v, i) => (v === null ? [] : [`${i + 0.5},${100 - (v / top) * 96}`])).join(" ")} />
      </svg>
      <p className="hint">Mensen door de controle op Amerikaanse vliegvelden, 150 dagen. De lijn is het gemiddelde van 7 dagen. Hoogste dag: {compact(top)}.</p>
    </div>
  );
}

function View({ data }: { data: Energy }) {
  const rows = useMemo(() => INFO.flatMap((info): Row[] => {
    const values = data.series.find((s) => s.id === info.id)?.values;
    const sum = values && summarize(values, data.start);
    return values && sum ? [{ ...info, values, sum }] : [];
  }), [data]);
  const [wanted, choose] = useState("US48");
  const row = rows.find((r) => r.id === wanted) ?? rows[0]!;
  const people = rows.find((r) => isPeople(r.id));
  const power = rows.some((r) => !isPeople(r.id));
  return (
    <div className="energy" data-power={power || undefined}>
      <Panel id="energie-tabel" title="Stroom en reizigers tegenover hun eigen verleden" meta="Verandering op dezelfde weekdagen een jaar eerder">
        {data.problems.map((p) => <p key={p} className="notice">{p}</p>)}
        <Table rows={rows} chosen={row.id} choose={choose} />
        <div className="pad"><Source name="EIA en TSA" at={data.fetchedAt}>Meer stroom kan groei betekenen, maar ook kou of hitte. Feestdagen vallen niet elk jaar op dezelfde weekdag.</Source></div>
      </Panel>
      <Panel id="energie-jaren" title={row.name} meta="Dit jaar tegenover de drie ervoor"><Years key={row.id} row={row} start={data.start} /></Panel>
      <Panel id="energie-weken" title="Tweeënvijftig weken"><Weeks rows={rows} start={data.start} chosen={row.id} choose={choose} /></Panel>
      {power && <Panel id="energie-plek" title="Deze maand en deze week"><Scatter rows={rows} chosen={row.id} choose={choose} /></Panel>}
      {power && <Panel id="energie-uren" title="Verbruik per uur" meta={isPeople(row.id) ? "Heel de VS" : row.name}><HourGrid id={isPeople(row.id) ? "US48" : row.id} /></Panel>}
      {people && <Panel id="energie-vliegen" title="Vliegpassagiers per dag"><Passengers row={people} start={data.start} /></Panel>}
    </div>
  );
}

export default function EnergyScreen() {
  const query = useEnergy();
  if (query.data) return <View data={query.data} />;
  return <div className="single"><Panel id="energie-tabel" title="Stroom en reizigers"><Await query={query} title="Deze cijfers kunnen niet laden">{() => null}</Await></Panel></div>;
}
