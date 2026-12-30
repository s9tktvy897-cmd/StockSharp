import { useEffect } from "react";
import type { Stake } from "../../shared/ownership";
import { useHolders, useInsiders, usePoliticians, useShort } from "../api/company";
import { compact, date, direction, num, pct, price, signed } from "../lib/format";
import { type InsiderKind, type InsiderTrade, buyingCluster, classify, perDay } from "../lib/insiders";
import { Bars } from "./Bars";
import { External } from "./External";
import { BorrowPart } from "./research";
import { Await, Source } from "./tabs";

export const day = (iso: string): string => date(Date.parse(`${iso}T12:00:00Z`));
const DAY = 86_400_000;
const KIND_TEXT: Record<InsiderKind, string> = {
  aankoop: "Aankoop", verkoop: "Verkoop", "geplande verkoop": "Verkoop volgens plan", "geplande aankoop": "Aankoop volgens plan",
  optie: "Opties omgezet", toekenning: "Toegekend als beloning", belasting: "Ingehouden voor belasting", schenking: "Schenking", overig: "Overig",
};
const ON_MARKET: InsiderKind[] = ["aankoop", "verkoop"];

function InsiderTable({ trades }: { trades: InsiderTrade[] }) {
  return (
    <div className="scroll-x" tabIndex={0}>
      <table className="data left2">
        <thead><tr><th>Datum</th><th>Wie</th><th>Soort</th><th>Aantal</th><th>Prijs</th></tr></thead>
        <tbody>{trades.map((t, i) => {
          const kind = classify(t.code, t.planned);
          return (
            <tr key={i}>
              <td><External href={t.url}>{day(t.date)}</External></td><td>{t.owner}<small>{t.role}</small></td>
              <td data-dir={kind === "aankoop" ? "up" : kind === "verkoop" ? "down" : undefined}>{KIND_TEXT[kind]}</td><td>{signed(t.shares, 0)}</td><td>{price(t.price)}</td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}

function Insiders({ symbol }: { symbol: string }) {
  const query = useInsiders(symbol);
  const pending = query.data?.pending ?? 0;
  // Thirty reports at a time, until everything of the past year has been read.
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => void query.refetch(), 2000);
    return () => clearTimeout(timer);
  }, [pending, query.dataUpdatedAt]); // eslint-disable-line
  return (
    <Await query={query} title="De meldingen van bestuurders kunnen niet laden">
      {(d) => {
        const trades = perDay(d.trades);
        const own = trades.filter((t) => ON_MARKET.includes(classify(t.code, t.planned)));
        const rest = trades.filter((t) => !own.includes(t));
        const cluster = buyingCluster(d.trades, new Date().toISOString().slice(0, 10));
        return (
          <>
            {cluster.length > 0 && <p className="notice">{cluster.length} bestuurders kochten in de laatste 30 dagen op de beurs: {cluster.join(", ")}.</p>}
            <section>
              <h3>Eigen aan- en verkopen op de beurs</h3>
              <p className="hint">Zonder vast plan vooraf. Dit zijn de stippen in de grafiek. Meer transacties van één persoon op één dag staan op één regel, met de gemiddelde prijs.</p>
              {own.length > 0 ? <InsiderTable trades={own.slice(0, 40)} /> : <p>Geen in het afgelopen jaar.</p>}
            </section>
            <details>
              <summary>Verkopen volgens plan, opties, beloningen en schenkingen ({rest.length})</summary>
              <InsiderTable trades={rest.slice(0, 80)} />
            </details>
            <Source name="SEC, Form 4" at={d.fetchedAt}>{pending > 0 ? `Nog ${pending} meldingen te lezen.` : `Meldingen sinds ${day(d.since)}.`}</Source>
            <Stakes stakes={d.stakes} />
          </>
        );
      }}
    </Await>
  );
}

const Stakes = ({ stakes }: { stakes: Stake[] }) => (
  <section>
    <h3>Eigenaren van meer dan 5%</h3>
    {stakes.length === 0 ? <p>Geen meldingen in de laatste twee jaar die ik kan lezen.</p> : (
      <table className="data left1">
        <thead><tr><th>Eigenaar</th><th>Belang</th><th>Aandelen</th><th>Gemeld</th></tr></thead>
        <tbody>{stakes.slice(0, 10).map((s) => (
          <tr key={s.name}><td>{s.name}<small>{s.form === "13D" ? "13D: wil invloed uitoefenen" : "13G: belegt passief"}</small></td><td>{num(s.percent, 1)}%</td><td>{compact(s.shares)}</td><td><External href={s.url}>{day(s.filed)}</External></td></tr>
        ))}</tbody>
      </table>
    )}
    <p className="source">Bron: SEC, Schedule 13D en 13G.</p>
  </section>
);

function Funds({ symbol }: { symbol: string }) {
  const query = useHolders(symbol);
  return (
    <section>
      <h3>Grootste fondsen</h3>
      <Await query={query} title="De fondsen kunnen niet laden">
        {({ holders: h }) => {
          if (!h) return <p>Er zijn te weinig fondsen die {symbol} melden, of de SEC-lijst noemt dit aandeel niet.</p>;
          const age = Math.floor((Date.now() - Date.parse(h.period)) / DAY);
          return (
            <>
              <table className="data left1">
                <thead><tr><th>Fonds</th><th>Aandelen</th><th>Verschil</th><th>%</th></tr></thead>
                <tbody>{h.top.map((f) => {
                  const change = f.before === null ? null : f.shares - f.before;
                  return <tr key={f.name}><td>{f.name}</td><td>{compact(f.shares)}</td><td data-dir={direction(change)}>{change === null ? "–" : `${change > 0 ? "+" : ""}${compact(change)}`}</td><td data-dir={direction(change)}>{f.before ? pct((f.shares / f.before - 1) * 100, 1) : f.before === 0 ? "nieuw" : "–"}</td></tr>;
                })}</tbody>
              </table>
              {!h.comparable && <p className="hint">Dit aandeel is gesplitst of nieuw. De kwartalen zijn daarom niet te vergelijken.</p>}
              <p className="source">Bron: SEC, Form 13F. Stand op {day(h.period)}, vergeleken met {day(h.before)}. {num(h.funds, 0)} fondsen samen: {compact(h.shares)} aandelen. Fondsen hoeven dit pas 45 dagen na het kwartaal te melden.{age > 140 && " Er is al een nieuwer kwartaal: deze lijst is aan vernieuwing toe (zie README)."}</p>
            </>
          );
        }}
      </Await>
    </section>
  );
}

function Politicians({ symbol }: { symbol: string }) {
  const query = usePoliticians(symbol);
  return (
    <section>
      <h3>Politici</h3>
      <Await query={query} title="De meldingen van politici kunnen niet laden">
        {(p) => (
          <>
            {p.trades.length === 0 ? <p>Geen gemelde transacties in {symbol}.</p> : (
              <div className="scroll-x" tabIndex={0}>
                <table className="data left2">
                  <thead><tr><th>Datum</th><th>Wie</th><th>Soort</th><th>Bedrag</th><th>Gemeld na</th></tr></thead>
                  <tbody>{p.trades.slice(0, 25).map((t, i) => (
                    <tr key={i}><td><External href={t.url}>{day(t.date)}</External></td><td>{t.name}<small>{t.state}</small></td><td data-dir={t.kind === "aankoop" ? "up" : t.kind === "verkoop" ? "down" : undefined}>{t.kind === "aankoop" ? "Aankoop" : t.kind === "verkoop" ? "Verkoop" : "Ruil"}</td><td>{t.amount}</td><td>{Math.round((Date.parse(t.filed) - Date.parse(t.date)) / DAY)} dagen</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            {p.trades.length > 25 && <p className="hint">De nieuwste 25 van {p.trades.length}.</p>}
            <p className="source">Bron: Huis van Afgevaardigden, bijgewerkt tot en met {p.until && day(p.until)}. De Senaat ontbreekt, omdat die zijn meldingen niet vrij aan programma's geeft. {p.unreadable} meldingen op papier zijn niet te lezen.{p.pending > 0 && ` Nog ${p.pending} nieuwe te verwerken.`}</p>
          </>
        )}
      </Await>
    </section>
  );
}

export const InsiderTab = ({ symbol }: { symbol: string }) => (
  <div className="sheet"><Insiders symbol={symbol} /><Funds symbol={symbol} /><Politicians symbol={symbol} /></div>
);

export const short = (iso: string) => `${Number(iso.slice(8))}-${Number(iso.slice(5, 7))}`;
export function ShortTab({ symbol }: { symbol: string }) {
  const query = useShort(symbol);
  return (
    <div className="sheet">
      <Await query={query} title="De shortgegevens kunnen niet laden">
        {(d) => {
          const [last, before] = [d.interest.at(-1), d.interest.at(-2)];
          const change = last && before ? (last.shares / before.shares - 1) * 100 : null;
          const day1 = d.volume.at(-1);
          return (
            <>
              {d.problems.map((p) => <p key={p} className="notice" data-tone="error">{p}</p>)}
              <section>
                <h3>Short interest</h3>
                {last ? (
                  <>
                    <dl className="facts">
                      <div><dt>Geleend en verkocht</dt><dd>{compact(last.shares)}</dd></div>
                      <div><dt>Verschil</dt><dd>{pct(change, 1)}</dd></div>
                      <div><dt>Dagen om te dekken</dt><dd>{num(last.days, 1)}</dd></div>
                      <div><dt>Gemeten op</dt><dd>{day(last.date)}</dd></div>
                    </dl>
                    <Bars title="Verloop, in miljoen aandelen" format={(v) => num(v, v >= 100 ? 0 : 1)} bars={d.interest.slice(-10).map((i) => ({ key: i.date, label: short(i.date), value: i.shares / 1e6, note: day(i.date) }))} />
                    <p className="hint">Het aantal aandelen dat beleggers op die datum hadden geleend en verkocht, omdat ze een daling verwachten of een ander belang afdekken. Dagen om te dekken: zoveel dagen gemiddelde handel is nodig om alles terug te kopen.</p>
                  </>
                ) : <p>FINRA heeft geen short interest van {symbol}.</p>}
              </section>
              <section>
                <h3>Shortvolume per dag</h3>
                {day1 ? (
                  <>
                    <Bars title="Deel van het volume dat short was, in procent" format={(v) => num(v, 0)} bars={d.volume.slice(-10).map((v) => ({ key: v.date, label: short(v.date), value: (v.short / v.total) * 100, note: day(v.date) }))} />
                    <p className="hint">Dit is iets anders dan short interest. Het telt verkopen van die dag, ook van handelaren die minuten later alweer terugkopen. Ongeveer de helft is daarom heel gewoon en zegt niet dat beleggers op een daling rekenen. Het gaat alleen om handel buiten de beurzen om, die aan FINRA is gemeld.</p>
                  </>
                ) : <p>FINRA heeft geen shortvolume van {symbol}.</p>}
              </section>
              <BorrowPart symbol={symbol} />
              <Source name="FINRA" at={d.fetchedAt}>Short interest wordt twee keer per maand gemeten en ongeveer anderhalve week later bekend.</Source>
            </>
          );
        }}
      </Await>
    </div>
  );
}
