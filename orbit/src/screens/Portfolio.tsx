import { type FormEvent, useMemo, useState } from "react";
import { Cohesion } from "../components/Cohesion";
import { Message, Panel } from "../components/Panel";
import { parseSymbol } from "../lib/commands";
import { direction, money, num, parseNumber, pct, price } from "../lib/format";
import { wallClock } from "../lib/marketHours";
import { type Currency, PortfolioError, type Position, type Transaction, dayResultUsd, positions, sortTransactions } from "../lib/portfolio";
import { newId, useUser } from "../state/user";
import { type Quote, useQuotes } from "../state/quotes";
import { useView } from "../state/view";

const SIDES = { buy: "Koop", sell: "Verkoop", split: "Splitsing" } as const;
const newYorkDay = (ms: number) => wallClock(ms, "America/New_York").day;
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(new Date());
const blank = () => ({ symbol: "", side: "buy" as Transaction["side"], quantity: "", price: "", fee: "", currency: "USD" as Currency, date: today(), rate: "" });

/** Null when there is no price: then there is nothing to add up either. */
function value(p: Position, quote: Quote | undefined, list: Transaction[]) {
  if (p.quantity === 0) return { value: 0, day: 0, open: 0 };
  if (!quote) return { value: null, day: null, open: null };
  const now = p.quantity * quote.last;
  return { value: now, open: now - p.costUsd, day: quote.previousClose === null ? null : dayResultUsd(list, p.symbol, newYorkDay(quote.time), quote.last, quote.previousClose) };
}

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
  const values = book.rows.map((p) => value(p, quotes.get(p.symbol), list));
  const holdings = book.rows.flatMap((p, i) => (values[i]!.value ? [{ symbol: p.symbol, value: values[i]!.value! }] : []));
  const sum = (key: "value" | "day" | "open") => (values.some((v) => v[key] === null) ? null : values.reduce((a, v) => a + v[key]!, 0));
  const field = <K extends keyof typeof form>(key: K) => (value: (typeof form)[K]) => { setForm({ ...form, [key]: value }); setProblem(null); };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const split = form.side === "split";
    const symbol = parseSymbol(form.symbol.trim());
    const quantity = parseNumber(form.quantity);
    const unit = split ? 0 : parseNumber(form.price);
    const fee = split || form.fee.trim() === "" ? 0 : parseNumber(form.fee);
    const rate = split ? 1 : parseNumber(form.rate);
    if (!symbol) return setProblem("Dit is geen geldig Amerikaans symbool.");
    if (!quantity || quantity <= 0) return setProblem(split ? "Vul in hoeveel aandelen je per oud aandeel kreeg." : "Vul een aantal boven nul in.");
    if (unit === null || unit < 0) return setProblem("Vul de prijs per aandeel in.");
    if (fee === null || fee < 0) return setProblem("De kosten moeten een getal zijn.");
    if (!rate || rate < 0.2 || rate > 5) return setProblem("Vul in hoeveel dollar één euro die dag waard was, bijvoorbeeld 1,08.");
    if (form.date > today()) return setProblem("De datum ligt in de toekomst.");
    const t: Transaction = { id: newId(), symbol, side: form.side, quantity, price: unit, fee, currency: form.currency, date: form.date, usdPerEur: rate };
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
            <table className="data">
              <thead><tr><th>Symbool</th><th>Aantal</th><th>Gem. aankoop</th><th>Koers</th><th>Waarde</th><th>Vandaag</th><th>Resultaat</th><th>%</th><th>Inleg in dollar</th><th>Inleg in euro</th><th>Gerealiseerd in dollar</th><th>Gerealiseerd in euro</th></tr></thead>
              <tbody>
                {book.rows.map((p, i) => (
                  <tr key={p.symbol}>
                    <th scope="row"><button className="link" onClick={() => select(p.symbol, { screen: "terminal" })}>{p.symbol}</button></th>
                    <td>{num(p.quantity, Number.isInteger(p.quantity) ? 0 : 4)}</td>
                    <td>$ {price(p.averageUsd)}</td>
                    <td>{price(quotes.get(p.symbol)?.last)}</td>
                    <td>{money(values[i]!.value, "USD")}</td>
                    <td data-dir={direction(values[i]!.day)}>{money(values[i]!.day, "USD")}</td>
                    <td data-dir={direction(values[i]!.open)}>{money(values[i]!.open, "USD")}</td>
                    <td data-dir={direction(values[i]!.open)}>{pct(p.costUsd > 0 && values[i]!.open !== null ? (values[i]!.open! / p.costUsd) * 100 : null)}</td>
                    <td>{money(p.costUsd, "USD")}</td>
                    <td>{money(p.costEur, "EUR")}</td>
                    <td data-dir={direction(p.realizedUsd)}>{money(p.realizedUsd, "USD")}</td>
                    <td data-dir={direction(p.realizedEur)}>{money(p.realizedEur, "EUR")}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Totaal</th><td /><td /><td />
                  <td>{money(sum("value"), "USD")}</td>
                  <td data-dir={direction(sum("day"))}>{money(sum("day"), "USD")}</td>
                  <td data-dir={direction(sum("open"))}>{money(sum("open"), "USD")}</td>
                  <td colSpan={5} />
                </tr>
              </tfoot>
            </table>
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
              <label>Dollar per euro<input inputMode="decimal" value={form.rate} onChange={(e) => field("rate")(e.target.value)} size={8} placeholder="bv. 1,08" required /></label>
            </>}
            <label>Datum<input type="date" value={form.date} max={today()} onChange={(e) => field("date")(e.target.value)} required /></label>
            <button className="btn primary" type="submit">Opslaan</button>
          </form>
          <p className="form-error" role="alert">{problem}</p>
          {list.length > 0 && (
            <table className="data">
              <thead><tr><th>Datum</th><th>Soort</th><th>Symbool</th><th>Aantal</th><th>Prijs</th><th>Kosten</th><th>Dollar per euro</th><th /></tr></thead>
              <tbody>
                {sortTransactions(list).reverse().map((t) => (
                  <tr key={t.id}>
                    <td>{t.date.split("-").reverse().join("-")}</td>
                    <td>{SIDES[t.side]}</td>
                    <th scope="row">{t.symbol}</th>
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
