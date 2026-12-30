import { type FormEvent, useState } from "react";
import { addAlert, describeAlert } from "../components/actions";
import { Message, Panel } from "../components/Panel";
import { type AlertRule, rearm } from "../lib/alerts";
import { parseSymbol } from "../lib/commands";
import { dateTime, parseNumber, price } from "../lib/format";
import { useUser } from "../state/user";
import { useView } from "../state/view";

export default function Alerts() {
  const alerts = useUser((s) => s.data.alerts);
  const update = useUser((s) => s.update);
  const { symbol, toast } = useView();
  const [form, setForm] = useState<{ symbol: string; rule: AlertRule; level: string }>({ symbol, rule: "above", level: "" });
  const [permission, setPermission] = useState(() => ("Notification" in window ? Notification.permission : "unsupported"));
  const list = Object.values(alerts).sort((a, b) => Number(!!a.triggeredAt) - Number(!!b.triggeredAt) || b.createdAt - a.createdAt);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const s = parseSymbol(form.symbol.trim());
    const level = form.rule === "vwap" ? 0 : parseNumber(form.level);
    if (!s) return toast("Dit is geen geldig Amerikaans symbool.", "error");
    if (level === null || (form.rule !== "vwap" && level <= 0)) return toast("Vul een getal boven nul in.", "error");
    addAlert(s, form.rule, level);
    setForm({ ...form, level: "" });
  };

  return (
    <div className="single">
      <Panel id="alerts" title="Alerts">
        <div className="pad">
          <p className="notice">
            Alerts werken alleen zolang de app open is. Sluit je de app of gaat je telefoon op slot, dan krijg je geen melding.
          </p>
          <form className="form-row" onSubmit={submit}>
            <label>Symbool<input value={form.symbol} onChange={(e) => setForm({ ...form, symbol: e.target.value })} autoCapitalize="characters" size={8} required /></label>
            <label>
              Voorwaarde
              <select value={form.rule} onChange={(e) => setForm({ ...form, rule: e.target.value as AlertRule })}>
                <option value="above">Prijs op of boven</option>
                <option value="below">Prijs op of onder</option>
                <option value="move">Dagbeweging van minstens</option>
                <option value="vwap">Kruist de VWAP</option>
              </select>
            </label>
            {form.rule !== "vwap" && (
              <label>
                {form.rule === "move" ? "Procent" : "Prijs in dollar"}
                <input inputMode="decimal" value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} size={10} required />
              </label>
            )}
            <button className="btn primary" type="submit">Alert maken</button>
            {permission === "default" && (
              <button className="btn" type="button" onClick={async () => setPermission(await Notification.requestPermission())}>
                Browsermeldingen aanzetten
              </button>
            )}
          </form>
          {permission === "denied" && <p className="hint">Browsermeldingen staan uit in je browser. Je ziet alerts dan alleen in de app.</p>}
          {permission === "unsupported" && <p className="hint">Deze browser kent geen meldingen. Op een iPhone werkt het nadat je de app op je beginscherm zet.</p>}
          {list.length === 0 ? (
            <Message title="Nog geen alerts">Maak er hierboven een, of typ ALERT NVDA &gt; 150 in de commandobalk.</Message>
          ) : (
            <table className="data">
              <thead><tr><th>Symbool</th><th>Voorwaarde</th><th>Gemaakt</th><th>Stand</th><th /></tr></thead>
              <tbody>
                {list.map((a) => (
                  <tr key={a.id} data-dim={a.triggeredAt ? true : undefined}>
                    <th scope="row">{a.symbol}</th>
                    <td>{describeAlert(a)}</td>
                    <td>{dateTime(a.createdAt)}</td>
                    <td>{a.triggeredAt ? `Afgegaan op ${dateTime(a.triggeredAt)} bij $ ${price(a.triggeredPrice)}` : "Actief"}</td>
                    <td className="row-actions">
                      {a.triggeredAt && <button className="btn" onClick={() => update("alerts", (all) => ({ ...all, [a.id]: rearm(a) }))}>Opnieuw aanzetten</button>}
                      <button className="btn" onClick={() => update("alerts", ({ [a.id]: _gone, ...rest }) => rest)}>Verwijderen</button>
                    </td>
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
