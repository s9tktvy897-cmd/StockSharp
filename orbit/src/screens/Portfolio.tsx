import { type FormEvent, useMemo, useState } from "react";
import { useCompanies, useRate } from "../api/company";
import { Cohesion } from "../components/Cohesion";
import { Message, Panel } from "../components/Panel";
import { parseSymbol } from "../lib/commands";
import { day, direction, money, num, parseNumber, pct, price } from "../lib/format";
import { wallClock } from "../lib/marketHours";
import { type Currency, PortfolioError, type Position, type Transaction, dayResultUsd, positions, shares, sortTransactions, valuate } from "../lib/portfolio";
import { SECTORS, sectorOf } from "../lib/sectors";
import { newId, useUser } from "../state/user";
import { type Quote, useQuotes } from "../state/quotes";
import { useView } from "../state/view";
import { Logo } from "../components/Logo";

const SIDES = { buy: "Koop", sell: "Verkoop", split: "Splitsing" } as const;
const newYorkDay = (ms: number) => wallClock(ms, "America/New_York").day;
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(new Date());
const blank = () => ({ symbol: "", side: "buy" as Transaction["side"], quantity: "", price: "", fee: "", currency: "USD" as Currency, date: today(), rate: "" });

/** Null when there is no price: then there is nothing to add up either. */
function value(p: Position, quote: Quote | undefined, list: Transaction[], rate: number | null) {
  const none = { value: null, valueEur: null, day: null, open: null, openEur: null, priceEur: null, currencyEur: null };
  // A position that was sold today still has a result today.
  if (p.quantity > 0 && !quote) return none;
  const today = !quote ? 0 : quote.previousClose === null ? null : dayResultUsd(list, p.symbol, newYorkDay(quote.time), quote.last, quote.previousClose);
  const v = valuate(p, quote?.last ?? 0, rate ?? 1);
  return {
    value: v.valueUsd, day: today, open: v.unrealizedUsd,
    ...(rate === null ? { valueEur: null, openEur: null, priceEur: null, currencyEur: null } : { valueEur: v.valueEur, openEur: v.unrealizedEur, priceEur: v.priceEffectEur, currencyEur: v.currencyEffectEur }),
  };
}

/** Dollars above euros, for one total. */
function Total({ label, usd, eur, plain, note }: { label: string; usd: number | null; eur: number | null; plain?: boolean; note?: string }) {
  return (
    <div title={note}>
      <dt>{label}</dt>
      <dd data-dir={plain ? undefined : direction(usd)}>{money(usd, "USD")}</dd>
      <dd className="second" data-dir={plain ? undefined : direction(eur)}>{money(eur, "EUR")}</dd>
    </div>
  );
}
const Split = ({ title, rows }: { title: string; rows: { name: string; value: number }[] }) => (
  <section>
    <h3>{title}</h3>
    <ul className="shares">{shares(rows).map((r) => <li key={r.name}><span>{r.name}</span><i style={{ width: `${r.percent}%` }} /><b>{num(r.percent, 1)}%</b></li>)}</ul>
  </section>
);

export default function Portfolio() {
  const saved = useUser((s) => s.data.portfolio);
  const update = useUser((s) => s.update);
  const { select } = useView();
  const [form, setForm] = useState(blank);
  const [problem, setProblem] = useState<string | null>(null);
  const list = useMemo(() => Object.values(saved), [saved]);
  const book = useMemo(() => {
    try {
      return { rows: positions(list), error: null };
    } catch (e) {
      return { rows: [], error: e instanceof PortfolioError ? e.message : "De transacties kloppen niet." };
    }
  }, [list]);
  const quotes = useQuotes(book.rows.map((p) => p.symbol));
  const ecb = useRate();
  const rate = ecb.data?.usdPerEur ?? null;
  const values = book.rows.map((p) => value(p, quotes.get(p.symbol), list, rate));
  const holdings = book.rows.flatMap((p, i) => (values[i]!.value ? [{ symbol: p.symbol, value: values[i]!.value! }] : []));
  const sum = (key: keyof ReturnType<typeof value>) => (values.some((v) => v[key] === null) ? null : values.reduce((a, v) => a + v[key]!, 0));
  const realized = { usd: book.rows.reduce((a, p) => a + p.realizedUsd, 0), eur: book.rows.reduce((a, p) => a + p.realizedEur, 0) };
  const plus = (a: number | null, b: number) => (a === null ? null : a + b);
  const companies = useCompanies(holdings.map((h) => h.symbol));
  const sectorName = (i: number) => {
    const etf = sectorOf(companies[i]?.data?.profile?.industry);
    return companies[i]?.isPending ? "Laden" : etf ? SECTORS[etf]! : "Fonds of onbekend";
  };
  const dayRate = useRate(form.date <= today() ? form.date : null);
  const field = <K extends keyof typeof form>(key: K) => (value: (typeof form)[K]) => { setForm({ ...form, [key]: value }); setProblem(null); };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const split = form.side === "split";
    const symbol = parseSymbol(form.symbol.trim());
    const quantity = parseNumber(form.quantity);
    const unit = split ? 0 : parseNumber(form.price);
    const fee = split || form.fee.trim() === "" ? 0 : parseNumber(form.fee);
    const usdPerEur = split ? 1 : form.rate.trim() === "" ? dayRate.data?.usdPerEur ?? null : parseNumber(form.rate);
    if (!symbol) return setProblem("Dit is geen geldig Amerikaans symbool.");
    if (!quantity || quantity <= 0) return setProblem(split ? "Vul in hoeveel aandelen je per oud aandeel kreeg." : "Vul een aantal boven nul in.");
    if (unit === null || unit < 0) return setProblem("Vul de prijs per aandeel in.");
    if (fee === null || fee < 0) return setProblem("De kosten moeten een getal zijn.");
    if (!usdPerEur || usdPerEur < 0.2 || usdPerEur > 5) return setProblem("Vul in hoeveel dollar één euro die dag waard was, bijvoorbeeld 1,08.");
    if (form.date > today()) return setProblem("De datum ligt in de toekomst.");
    const t: Transaction = { id: newId(), symbol, side: form.side, quantity, price: unit, fee, currency: form.currency, date: form.date, usdPerEur };
    try {
      positions([...list, t]);
    } catch (error) {
      return setProblem(error instanceof Error ? error.message : "Deze transactie kan niet.");
    }
    update("portfolio", (all) => ({ ...all, [t.id]: t }));
    setForm({ ...blank(), side: form.side, currency: form.currency, date: form.date, rate: form.rate });
  };
  const remove = (t: Transaction) => {
    try {
      positions(list.filter((x) => x.id !== t.id));
    } catch {
      return useView.getState().toast("Dit kan niet: een latere verkoop hangt van deze aankoop af. Verwijder die eerst.", "error");
    }
    if (window.confirm(`${SIDES[t.side]} van ${num(t.quantity, 0)} ${t.symbol} verwijderen?`)) update("portfolio", ({ [t.id]: _gone, ...rest }) => rest);
  };

  return (
    <div className="stack">
      <Panel id="posities" title="Posities">
        <div className="pad">
          {book.error && <p className="notice" data-tone="error">{book.error}</p>}
          {book.rows.length === 0 && !book.error ? (
            <Message title="Je portefeuille is leeg">Voer hieronder je eerste transactie in. De app houdt alleen bij; je kunt hier geen orders plaatsen.</Message>
          ) : (
            <>
              <dl className="facts totals">
                <Total label="Waarde" usd={sum("value")} eur={sum("valueEur")} plain />
                <Total label="Vandaag" usd={sum("day")} eur={rate && sum("day") !== null ? sum("day")! / rate : null} note="In euro omgerekend met de laatste ECB-koers. De beweging van de dollar van vandaag zit er niet in." />
                <Total label="Open resultaat" usd={sum("open")} eur={sum("openEur")} />
                <Total label="Gerealiseerd" usd={realized.usd} eur={realized.eur} />
                <Total label="Totaal resultaat" usd={plus(sum("open"), realized.usd)} eur={plus(sum("openEur"), realized.eur)} />
                <div title="Samen zijn ze het open resultaat in euro."><dt>Open resultaat in euro door</dt><dd className="second">koers {money(sum("priceEur"), "EUR")}</dd><dd className="second">dollar {money(sum("currencyEur"), "EUR")}</dd></div>
              </dl>
              <div className="scroll-x" tabIndex={0}>
                <table className="data">
                  <thead><tr><th>Symbool</th><th>Aantal</th><th>Gem. aankoop</th><th>Koers</th><th>Waarde $</th><th>Waarde €</th><th>Vandaag $</th><th>Open $</th><th>%</th><th>Open €</th><th>door koers</th><th>door dollar</th><th>Gerealiseerd €</th></tr></thead>
                  <tbody>
                    {book.rows.map((p, i) => {
                      const v = values[i]!;
                      const held = p.quantity > 0;
                      return (
                        <tr key={p.symbol} data-dim={held ? undefined : true}>
                          <th scope="row"><button className="link with-logo" onClick={() => select(p.symbol, { screen: "terminal" })}><Logo symbol={p.symbol} />{p.symbol}</button></th>
                          <td>{held ? num(p.quantity, Number.isInteger(p.quantity) ? 0 : 4) : "verkocht"}</td>
                          <td>{held ? price(p.averageUsd) : "–"}</td>
                          <td>{price(quotes.get(p.symbol)?.last)}</td>
                          <td>{num(v.value)}</td>
                          <td>{num(v.valueEur)}</td>
                          {(["day", "open"] as const).map((k) => <td key={k} data-dir={direction(v[k])}>{num(v[k])}</td>)}
                          <td data-dir={direction(v.open)}>{pct(p.costUsd > 0 && v.open !== null ? (v.open / p.costUsd) * 100 : null)}</td>
                          {(["openEur", "priceEur", "currencyEur"] as const).map((k) => <td key={k} data-dir={direction(v[k])}>{num(v[k])}</td>)}
                          <td data-dir={direction(p.realizedEur)}>{num(p.realizedEur)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="hint">{ecb.data ? `Euro's met de koers van de ECB van ${day(ecb.data.date)}: € 1 is $ ${num(ecb.data.usdPerEur, 4)}. "Door dollar" is wat je wint of verliest doordat de dollar sinds je aankoop veranderde.` : ecb.error ? `Geen bedragen in euro: ${ecb.error.message}` : "De wisselkoers wordt opgehaald."}</p>
              {holdings.length > 0 && (
                <div className="columns">
                  <Split title="Verdeling per aandeel" rows={holdings.map((h) => ({ name: h.symbol, value: h.value }))} />
                  <Split title="Verdeling per sector" rows={holdings.map((h, i) => ({ name: sectorName(i), value: h.value }))} />
                </div>
              )}
            </>
          )}
          {values.some((v) => v.value === null) && <p className="hint">Van minstens één aandeel is geen koers. Het totaal blijft dan leeg, omdat het anders te laag zou zijn.</p>}
        </div>
      </Panel>
      {holdings.length > 1 && <Panel id="samenhang" title="Samenhang" meta="Welke aandelen samen bewegen"><Cohesion holdings={holdings} /></Panel>}
      <Panel id="transacties" title="Transacties">
        <div className="pad">
          <form className="form-row" onSubmit={submit}>
            <label>Soort
              <select value={form.side} onChange={(e) => field("side")(e.target.value as Transaction["side"])}>
                {Object.entries(SIDES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <label>Symbool<input value={form.symbol} onChange={(e) => field("symbol")(e.target.value)} autoCapitalize="characters" size={7} required /></label>
            <label>{form.side === "split" ? "Nieuw per oud aandeel" : "Aantal"}<input inputMode="decimal" value={form.quantity} onChange={(e) => field("quantity")(e.target.value)} size={8} required /></label>
            {form.side !== "split" && <>
              <label>Prijs per stuk<input inputMode="decimal" value={form.price} onChange={(e) => field("price")(e.target.value)} size={9} required /></label>
              <label>Kosten<input inputMode="decimal" value={form.fee} onChange={(e) => field("fee")(e.target.value)} size={7} placeholder="0,00" /></label>
              <label>Valuta
                <select value={form.currency} onChange={(e) => field("currency")(e.target.value as Currency)}><option>USD</option><option>EUR</option></select>
              </label>
              <label>Dollar per euro<input inputMode="decimal" value={form.rate} onChange={(e) => field("rate")(e.target.value)} size={8} placeholder={dayRate.data ? num(dayRate.data.usdPerEur, 4) : "bv. 1,08"} required={!dayRate.data} /></label>
            </>}
            <label>Datum<input type="date" value={form.date} max={today()} onChange={(e) => field("date")(e.target.value)} required /></label>
            <button className="btn primary" type="submit">Opslaan</button>
          </form>
          {form.side !== "split" && dayRate.data && <p className="hint">Laat "Dollar per euro" leeg voor de koers van de ECB op {day(dayRate.data.date)}: {num(dayRate.data.usdPerEur, 4)}. Je bank rekent vaak een iets andere koers.</p>}
          <p className="form-error" role="alert">{problem}</p>
          {list.length > 0 && (
            <table className="data">
              <thead><tr><th>Datum</th><th>Soort</th><th>Symbool</th><th>Aantal</th><th>Prijs</th><th>Kosten</th><th>Dollar per euro</th><th /></tr></thead>
              <tbody>
                {sortTransactions(list).reverse().map((t) => (
                  <tr key={t.id}>
                    <td>{t.date.split("-").reverse().join("-")}</td>
                    <td>{SIDES[t.side]}</td>
                    <th scope="row"><span className="with-logo"><Logo symbol={t.symbol} />{t.symbol}</span></th>
                    <td>{num(t.quantity, Number.isInteger(t.quantity) ? 0 : 4)}</td>
                    <td>{t.side === "split" ? "–" : money(t.price, t.currency)}</td>
                    <td>{t.side === "split" ? "–" : money(t.fee, t.currency)}</td>
                    <td>{t.side === "split" ? "–" : num(t.usdPerEur, 4)}</td>
                    <td className="row-actions"><button className="btn" onClick={() => remove(t)}>Verwijderen</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Panel>
    </div>
  );
}
