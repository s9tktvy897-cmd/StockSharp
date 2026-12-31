import { useMemo, useState } from "react";
import { useDaily, useMacro } from "../api/company";
import { useNames } from "../api/market";
import { Logo } from "../components/Logo";
import { useCandles } from "../components/LiveChart";
import { Loading, Message, Panel } from "../components/Panel";
import { Plot } from "../components/Plot";
import { type Day, deviation } from "../lib/analysis";
import { day, direction, num, pct, price, shortDay } from "../lib/format";
import { type FactorRow, PATHS, type RuleId, YEAR, cone, factors, falls, pairs, returns, riskOf, spread, testRules } from "../lib/quant";
import { parseSymbol } from "../lib/commands";
import { useUser } from "../state/user";
import { useView } from "../state/view";

const MARKET = "SPY";
const SPANS = [[1, "1 jaar"], [3, "3 jaar"], [6, "Alles"]] as const;
const HORIZONS = [[5, "1 week"], [21, "1 maand"], [63, "3 maanden"]] as const;
const GOAL = 10;
const COSTS = [0, 0.05, 0.1, 0.25] as const;
const RULES: Record<RuleId, { name: string; text: string }> = {
  vasthouden: { name: "Gewoon vasthouden", text: "Eén keer kopen en niets meer doen" },
  trend: { name: "Boven het gemiddelde", text: "Alleen in bezit als de koers boven het gemiddelde van 200 dagen staat" },
  kruising: { name: "Gouden kruising", text: "Alleen in bezit als het gemiddelde van 50 dagen boven dat van 200 staat" },
  momentum: { name: "Momentum", text: "Alleen in bezit als het afgelopen jaar, zonder de laatste maand, winst gaf" },
  uitbraak: { name: "Uitbraak", text: "Kopen op de hoogste stand van 20 dagen, verkopen op de laagste van 10" },
  dip: { name: "Dip kopen", text: "Kopen als de RSI onder 30 zakt, verkopen boven 50" },
};

/** Day bars from the source, as days of the exchange. They start at midnight in New York, which is the same date in UTC. */
function useDays(symbol: string) {
  const query = useCandles(symbol, "1D");
  const days = useMemo(() => query.data?.candles.map((c): Day => ({ ...c, day: new Date(c.time).toISOString().slice(0, 10), vwap: null })) ?? null, [query.data]);
  return { days, error: query.error, at: query.data?.fetchedAt };
}
const last = (days: readonly Day[], years: number) => days.slice(-years * YEAR - 1);
const longDay = (iso: string) => `${shortDay(iso)}-${iso.slice(2, 4)}`;

function Choice({ label, options, value, onChange }: { label: string; options: readonly (readonly [number, string])[]; value: number; onChange(v: number): void }) {
  return <span className="group" role="group" aria-label={label}>{options.map(([id, text]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{text}</button>)}</span>;
}

function RiskPart({ symbol, days, market }: { symbol: string; days: Day[]; market: Day[] | null }) {
  const [years, setYears] = useState(1);
  const curve = useMacro().data?.curve;
  const rate = curve?.points.find((p) => p.label === "3 mnd")?.value ?? null;
  const part = useMemo(() => last(days, years), [days, years]);
  const risk = useMemo(() => riskOf(part, market, rate ?? 0), [part, market, rate]);
  const down = useMemo(() => falls(part), [part]);
  if (!risk) return <Message title="De geschiedenis is te kort">Hiervoor zijn minstens 60 handelsdagen nodig.</Message>;
  const echo = Math.abs(risk.echo) <= risk.echoLimit ? "Geen verband: wat gisteren gebeurde, zegt niets over vandaag" : risk.echo > 0 ? "Een beweging gaat de dag erna iets vaker door" : "Een beweging draait de dag erna iets vaker om";
  type Fact = [name: string, value: string, note: string, dir?: number];
  const facts: Fact[] = [
    ["Per jaar", pct(risk.growth, 1), "Gemiddelde groei van de koers, zonder dividend", risk.growth],
    ["Onrust per jaar", `${num(risk.volatility, 1)}%`, `Nu: ${num(risk.volatilityNow, 1)}%, met meer gewicht voor de laatste weken`],
    ["Sharpe", num(risk.sharpe), "Opbrengst per eenheid onrust. Boven 1 is goed"],
    ["Sortino", num(risk.sortino), "Zoals Sharpe, maar telt alleen onrust naar beneden"],
    ["Grootste daling", `${num(risk.worst.depth, 1)}%`, `Van ${day(risk.worst.from)} tot ${day(risk.worst.to)}`, -1],
    ["Bèta", num(risk.beta), risk.beta === null ? "Te weinig gezamenlijke dagen" : risk.beta < 0 ? "Beweegt meestal tegen de markt in" : `Daalt de markt 1%, dan daalt ${symbol} gemiddeld ${num(risk.beta, 1)}%`],
    ["Samenhang met de markt", num(risk.correlation), "1 is altijd samen, 0 is geen verband"],
    ["Slechte dag (VaR 95%)", `−${num(risk.var95, 1)}%`, `Eén op de twintig dagen was slechter, met gemiddeld −${num(risk.shortfall95, 1)}%`],
    ["Heel slechte dag (VaR 99%)", `−${num(risk.var99, 1)}%`, `Eén op de honderd dagen was slechter. Slechtste dag: ${num(risk.worstDay, 1)}%`],
    ["Dagen met winst", `${num(risk.up, 0)}%`, `Beste dag: ${pct(risk.bestDay, 1)}`],
    ["Uitschieters", num(risk.kurtosis, 1), risk.kurtosis > 1 ? "Boven 0: vaker extreme dagen dan bij toeval past" : "Rond 0: niet meer extreme dagen dan bij toeval past"],
    ["Dag op dag", num(risk.echo), echo],
  ];
  return (
    <div className="pad quant-part">
      <Choice label="Periode" options={SPANS} value={years} onChange={setYears} />
      <dl className="quant-facts">{facts.map(([name, value, note, dir]) => <div key={name}><dt>{name}</dt><dd data-dir={dir === undefined ? undefined : direction(dir)}>{value}<small>{note}</small></dd></div>)}</dl>
      <Plot title="Hoe diep onder de top" lines={[{ name: symbol, values: down }]} base={0} format={(v) => `${num(v, 0)}%`} label={(i) => longDay(part[i]!.day)} ticks={3} />
      <p className="hint">Gemeten over {num(risk.days, 0)} handelsdagen, van {day(risk.from)} tot en met {day(risk.to)}. De markt is SPY. {rate === null ? "De veilige rente kon niet laden, dus die staat op nul." : `Veilige rente: ${num(rate)}% (US Treasury, 3 maanden).`}</p>
    </div>
  );
}

function SpreadPart({ days }: { days: Day[] }) {
  const { bins, n, big, expected } = useMemo(() => {
    const list = returns(last(days, 3));
    const sd = deviation(list);
    return { bins: list.length >= 60 && sd > 0 ? spread(list) : [], n: list.length, big: list.filter((r) => Math.abs(r) > 3 * sd).length, expected: list.length * 0.0027 };
  }, [days]);
  if (bins.length === 0) return null;
  const top = Math.max(...bins.flatMap((b) => [b.count, b.normal]));
  const name = (i: number) => (i === 0 ? `lager dan ${num(bins[0]!.to, 1)}%` : i === bins.length - 1 ? `hoger dan ${num(bins[i]!.from, 1)}%` : `${num(bins[i]!.from, 1)}% tot ${num(bins[i]!.to, 1)}%`);
  return (
    <section>
      <h3>Hoe groot zijn de dagen?</h3>
      <div className="spread" role="img" aria-label={`Verdeling van ${n} dagen. ${big} dagen waren extreem.`}>
        {bins.map((b, i) => <span key={i} title={`${name(i)}: ${b.count} dagen, bij puur toeval ${num(b.normal, 0)}`}><i style={{ height: `${(b.count / top) * 100}%` }} /><u style={{ bottom: `${(b.normal / top) * 100}%` }} /></span>)}
      </div>
      <div className="plot-days" aria-hidden="true"><span>{num(bins[0]!.to, 1)}% of lager</span><span>0%</span><span>{num(bins.at(-1)!.from, 1)}% of hoger</span></div>
      <p className="hint">Elke balk telt de dagen met zo'n beweging, uit de laatste {num(n, 0)} dagen. De streepjes laten zien wat je bij puur toeval zou verwachten. Er waren {big} extreme dagen; bij toeval zouden dat er ongeveer {num(expected, 0)} zijn.</p>
    </section>
  );
}

function ConePart({ days }: { days: Day[] }) {
  const [length, setLength] = useState(21);
  const c = useMemo(() => cone(days, length, GOAL), [days, length]);
  if (!c) return <Message title="De geschiedenis is te kort">Hiervoor zijn minstens 120 handelsdagen nodig.</Message>;
  const band = (i: number) => c.bands.map((b) => b[i]!);
  const end = c.bands.at(-1)!;
  return (
    <section>
      <div className="quant-row"><h3>Waar kan de koers heen?</h3><Choice label="Vooruitkijken" options={HORIZONS} value={length} onChange={setLength} /></div>
      <p className="lead">In 9 van de 10 berekende paden eindigt de koers tussen <b>{price(end[0])}</b> en <b>{price(end[4])}</b>.</p>
      <Plot title="Mogelijke koersen" lines={[{ name: "Midden", values: band(2) }]} areas={[{ low: band(0), high: band(4) }, { low: band(1), high: band(3) }]} base={days.at(-1)!.close} format={price}
        label={(i) => (i === 0 ? "Nu" : i === 1 ? "1 beursdag" : `${i} beursdagen`)}
        read={(i) => <><span>9 van 10: <b>{price(c.bands[i]![0])} – {price(c.bands[i]![4])}</b></span> <span>helft: <b>{price(c.bands[i]![1])} – {price(c.bands[i]![3])}</b></span></>} />
      <table className="data"><thead><tr><th>Kans</th><th>Aan het eind</th><th>Ergens onderweg</th></tr></thead><tbody>
        <tr><th scope="row">{GOAL}% hoger</th><td>{num(c.up, 0)}%</td><td>{num(c.touchUp, 0)}%</td></tr>
        <tr><th scope="row">{GOAL}% lager</th><td>{num(c.down, 0)}%</td><td>{num(c.touchDown, 0)}%</td></tr>
      </tbody></table>
      <p className="hint">Dit is een berekening, geen voorspelling. ORBIT trekt {num(PATHS, 0)} keer willekeurige dagen uit het afgelopen jaar en maakt ze zo onrustig als het aandeel nu is. De richting is eruit gehaald, want vorig jaar zegt niets over volgend jaar. Cijfers en groot nieuws die nog komen, zitten er niet in.</p>
    </section>
  );
}

function RulesPart({ symbol, days }: { symbol: string; days: Day[] }) {
  const [cost, setCost] = useState(0.1);
  const [shown, setShown] = useState<RuleId>("trend");
  const result = useMemo(() => testRules(days, cost), [days, cost]);
  if (!result) return <Message title="De geschiedenis is te kort">Hiervoor is ongeveer anderhalf jaar aan koersen nodig.</Message>;
  const [hold, ...others] = result.tests;
  const chosen = others.find((t) => t.id === shown)!;
  const better = (t: typeof chosen) => t.halves.filter((h, i) => h > hold!.halves[i]!).length;
  const both = others.filter((t) => better(t) === 2).length;
  return (
    <div className="pad quant-part">
      <div className="quant-row">
        <p className="lead">{both === 0 ? <>Geen van deze {others.length} regels was bij {symbol} in <b>beide helften</b> beter dan gewoon vasthouden.</> : <><b>{both} van de {others.length}</b> regels {both === 1 ? "was" : "waren"} bij {symbol} in beide helften beter dan vasthouden. Dat kan toeval zijn.</>}</p>
        <label>Kosten per keer <select value={cost} onChange={(e) => setCost(Number(e.target.value))}>{COSTS.map((c) => <option key={c} value={c}>{num(c)}%</option>)}</select></label>
      </div>
      <Plot title="Wat werd 100?" lines={[{ name: "Vasthouden", values: hold!.line, quiet: true }, { name: RULES[shown].name, values: chosen.line }]} base={100} format={(v) => num(v, 0)} label={(i) => longDay(result.days[i]!)} />
      <div className="scroll-x" tabIndex={0}>
        <table className="data quant-table">
          <thead><tr><th>Regel</th><th>Resultaat</th><th>Per jaar</th><th>Sharpe</th><th>Grootste daling</th><th>Handel</th><th>In bezit</th><th>1e helft</th><th>2e helft</th><th>Beter dan vasthouden</th></tr></thead>
          <tbody>{result.tests.map((t) => (
            <tr key={t.id} data-mine={t.id === shown || undefined}>
              <th scope="row">{t.id === "vasthouden" ? RULES[t.id].name : <button className="link" type="button" aria-pressed={t.id === shown} onClick={() => setShown(t.id)}>{RULES[t.id].name}</button>}<small>{RULES[t.id].text}</small></th>
              <td data-dir={direction(t.total)}>{pct(t.total, 0)}</td><td data-dir={direction(t.growth)}>{pct(t.growth, 1)}</td><td>{num(t.sharpe)}</td><td>{num(t.worst, 0)}%</td><td>{t.trades}×</td><td>{num(t.inside, 0)}%</td>
              <td data-dir={direction(t.halves[0])}>{pct(t.halves[0], 0)}</td><td data-dir={direction(t.halves[1])}>{pct(t.halves[1], 0)}</td>
              <td>{t.id === "vasthouden" ? "–" : ["Nee", "In één helft", "In beide helften"][better(t)]}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="hint">Getest van {day(result.days[0]!)} tot en met {day(result.days.at(-1)!)}. Een regel beslist na het slot en handelt bij de volgende opening, dus zonder kennis van later. Dividend, belasting en rente op stilstaand geld tellen niet mee. Je bekijkt een aandeel dat nu nog bestaat, en dat maakt elke test te mooi. In ons eigen onderzoek over negen jaar en de hele markt verdiende geen enkele van de 34 geteste manieren aantoonbaar geld.</p>
    </div>
  );
}

type Column = "score" | "momentum" | "trend" | "calm" | "month" | "beta";
const COLUMNS: [Column, string, string][] = [
  ["score", "Score", "0 tot 100: de gemiddelde plek op momentum, trend en rust"], ["momentum", "Momentum", "Verandering over een jaar, zonder de laatste maand"], ["trend", "Trend", "Afstand tot het gemiddelde van 200 dagen"],
  ["calm", "Onrust", "Per jaar, over de laatste 60 dagen. Laag telt als goed"], ["month", "Maand", "Verandering over de laatste maand. Telt niet mee in de score"], ["beta", "Bèta", "Hoe hard het meebeweegt met de markt. Telt niet mee in de score"],
];
const open = (symbol: string) => useView.getState().select(symbol, { screen: "quant" });
const Name = ({ symbol, name }: { symbol: string; name?: string | undefined }) => <button className="link with-logo" type="button" title={name} onClick={() => open(symbol)}><Logo symbol={symbol} />{symbol}</button>;

function FactorPart({ rows, names }: { rows: FactorRow[]; names: Record<string, string> }) {
  const [sort, setSort] = useState<{ by: Column; down: boolean }>({ by: "score", down: true });
  const list = useMemo(() => [...rows].sort((a, b) => ((b[sort.by] ?? -Infinity) - (a[sort.by] ?? -Infinity)) * (sort.down ? 1 : -1)), [rows, sort]);
  return (
    <div className="pad quant-part">
      <p className="lead">Je eigen aandelen tegenover elkaar. Bovenaan staat wat het sterkst en rustigst was, <b>niet wat gaat stijgen</b>.</p>
      <div className="scroll-x" tabIndex={0}>
        <table className="data quant-table">
          <thead><tr><th>Aandeel</th>{COLUMNS.map(([id, label, title]) => <th key={id} title={title} aria-sort={sort.by === id ? (sort.down ? "descending" : "ascending") : undefined}><button type="button" onClick={() => setSort({ by: id, down: sort.by === id ? !sort.down : id !== "calm" })}>{label}</button></th>)}</tr></thead>
          <tbody>{list.map((r) => (
            <tr key={r.symbol}>
              <th scope="row"><Name symbol={r.symbol} name={names[r.symbol]} /></th>
              <td><span className="score" aria-hidden="true"><i style={{ width: `${r.score}%` }} /></span>{num(r.score, 0)}</td>
              <td data-dir={direction(r.momentum)}>{pct(r.momentum, 0)}</td><td data-dir={direction(r.trend)}>{pct(r.trend, 0)}</td><td>{num(r.calm, 0)}%</td><td data-dir={direction(r.month)}>{pct(r.month, 0)}</td><td>{num(r.beta, 1)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="hint">De score is de gemiddelde plek op drie dingen: momentum (een jaar zonder de laatste maand), trend (afstand tot het gemiddelde van 200 dagen) en rust (weinig onrust in 60 dagen). Aandelen met minder dan een jaar koersen doen niet mee.</p>
    </div>
  );
}

function Lists({ symbols, selected }: { symbols: string[]; selected: string }) {
  const daily = useDaily([...symbols, MARKET]);
  const names = useNames(symbols);
  const result = useMemo(() => daily.data && { rows: factors(daily.data, symbols, daily.data.get(MARKET) ?? null), pairs: pairs(daily.data, symbols).slice(0, 10) }, [daily.data, symbols]);
  const failed = daily.error && <Message title="De koersen kunnen niet laden">{daily.error.message}</Message>;
  return (
    <>
      <Panel id="quant-factoren" title="Rangorde" meta="Je watchlist">
        {failed ?? (!result ? <Loading /> : result.rows.length === 0 ? <Message title="Te weinig aandelen">Zet minstens vier aandelen met een jaar aan koersen in je watchlist.</Message> : <FactorPart rows={result.rows} names={names} />)}
      </Panel>
      <Panel id="quant-paren" title="Paren" meta="Bewegen meestal samen">
        {failed ?? (!result ? <Loading /> : result.pairs.length === 0 ? <Message title="Geen paren gevonden">In je watchlist staan geen twee aandelen die sterk samen bewegen.</Message> : (
          <div className="pad quant-part">
            <p className="lead">Deze aandelen bewegen meestal samen. Bovenaan staan de paren die nu het verst uit elkaar liggen.</p>
            <table className="data quant-table">
              <thead><tr><th>Paar</th><th title="1 is altijd samen">Samenhang</th><th title="Standaardafwijkingen van het gemiddelde van 60 dagen">Afstand</th></tr></thead>
              <tbody>{result.pairs.map((p) => {
                const [dear, cheap] = p.z > 0 ? [p.a, p.b] : [p.b, p.a];
                return <tr key={p.a + p.b} data-mine={selected === p.a || selected === p.b || undefined}><th scope="row"><span className="pair"><Name symbol={dear} name={names[dear]} /> <Name symbol={cheap} name={names[cheap]} /></span><small>{Math.abs(p.z) < 1 ? "Ligt rond het normale verschil" : `${dear} is duurder dan normaal tegenover ${cheap}`}</small></th><td>{num(p.correlation)}</td><td>{num(Math.abs(p.z), 1)}</td></tr>;
              })}</tbody>
            </table>
            <p className="hint">De afstand telt in standaardafwijkingen van het gemiddelde over 60 dagen. Boven 2 is ongewoon. Dat verschil kan weer kleiner worden, maar ook groter als er iets veranderd is bij een van de twee.</p>
          </div>
        ))}
      </Panel>
    </>
  );
}

export default function Quant() {
  const { symbol, listId } = useView();
  const lists = useUser((s) => s.data.watchlists);
  const symbols = useMemo(() => [...new Set([...(lists[listId]?.symbols ?? []), ...Object.values(lists).flatMap((l) => l.symbols)])].filter((s) => s !== MARKET).slice(0, 40), [lists, listId]);
  const name = useNames([symbol])[symbol];
  const { days, error, at } = useDays(symbol);
  const market = useDays(MARKET).days;
  const [typed, setTyped] = useState("");
  const wait = error ? <Message title="De koersen kunnen niet laden">{error.message}</Message> : !days ? <Loading /> : days.length < 61 ? <Message title="De geschiedenis is te kort">Van {symbol} zijn nog maar {days.length} handelsdagen bekend.</Message> : null;
  return (
    <div className="quant-page">
      <div className="toolbar quant-head">
        <Logo symbol={symbol} large /><h2>{symbol}</h2>{name && <span className="quote-name">{name}</span>}
        <form onSubmit={(e) => { e.preventDefault(); const next = parseSymbol(typed.trim()); if (next) { open(next); setTyped(""); } else if (typed) useView.getState().toast(`"${typed}" is geen geldig Amerikaans symbool.`, "error"); }}>
          <input aria-label="Ander symbool" placeholder="Ander symbool" list="quant-symbols" autoCapitalize="characters" autoComplete="off" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} />
          <datalist id="quant-symbols">{symbols.map((s) => <option key={s} value={s} />)}</datalist>
          <button className="btn" type="submit">Toon</button>
        </form>
        {at && days && <span className="source">Alpaca, koersen tot en met {day(days.at(-1)!.day)}</span>}
      </div>
      <Panel id="quant-risico" title="Risico en opbrengst" meta={symbol}>{wait ?? <RiskPart key={symbol} symbol={symbol} days={days!} market={market} />}</Panel>
      <Panel id="quant-kansen" title="Kansen" meta={symbol}>{wait ?? <div className="pad quant-part"><ConePart days={days!} /><SpreadPart days={days!} /></div>}</Panel>
      <Panel id="quant-regels" title="Regels getest" meta={symbol}>{wait ?? <RulesPart symbol={symbol} days={days!} />}</Panel>
      <Lists symbols={symbols} selected={symbol} />
    </div>
  );
}
