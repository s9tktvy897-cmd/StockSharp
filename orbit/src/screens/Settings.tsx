import { useRef, useState } from "react";
import { Panel } from "../components/Panel";
import { dateTime } from "../lib/format";
import { api } from "../api/client";
import { BRAND } from "../config/brand";
import { SECTION_NAMES, type UserData, useUser } from "../state/user";
import { beep, soundOn } from "../state/alertEngine";
import { useFeed } from "../state/feed";
import { useView } from "../state/view";

const SOURCES: readonly [id: string, label: string, path: string][] = [
  ["server", "Eigen server", "/session"],
  ["finnhub", "Finnhub (koersen)", "/test/finnhub"],
  ["alpaca", "Alpaca (koershistorie)", "/test/alpaca"],
  ["options", "Alpaca (opties)", "/company/AAPL/options"],
  ["sec", "SEC (meldingen en cijfers)", "/ownership/AAPL/filings"],
  ["finra", "FINRA (shorts)", "/ownership/AAPL/short"],
  ["ecb", "ECB (wisselkoers)", "/rate"],
  ["macro", "US Treasury, FRED en CFTC", "/macro"],
  ["gdelt", "GDELT (wereldnieuws)", "/world"],
];
const FEED = { uit: "staat uit", verbinden: "bezig met verbinden", live: "werkt", wacht: "verbroken, ik probeer het opnieuw", geweigerd: "wordt steeds verbroken, waarschijnlijk is de app ook op een ander apparaat open" } as const;

type Backup = { app: "orbit-backup"; version: 1; createdAt: number; data: UserData };
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function readBackup(text: string): Backup {
  const v: unknown = JSON.parse(text);
  if (!isObject(v) || v.app !== "orbit-backup" || v.version !== 1 || !isObject(v.data) || !SECTION_NAMES.every((n) => isObject((v.data as Record<string, unknown>)[n])))
    throw new Error("Dit is geen geldig back-upbestand.");
  return v as Backup;
}

export default function Settings({ onLogout }: { onLogout: () => Promise<void> }) {
  const file = useRef<HTMLInputElement>(null);
  const { toast } = useView();
  const { sync, syncError, update } = useUser();
  const [results, setResults] = useState<Record<string, string>>({});
  const { feed } = useFeed();
  const sound = soundOn();

  const exportAll = () => {
    const backup: Backup = { app: "orbit-backup", version: 1, createdAt: Date.now(), data: useUser.getState().data };
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${BRAND.name.toLowerCase()}-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const importAll = async (picked: File | undefined) => {
    if (!picked) return;
    try {
      const backup = readBackup(await picked.text());
      if (!window.confirm(`Je huidige gegevens vervangen door de back-up van ${dateTime(backup.createdAt)}?`)) return;
      for (const name of SECTION_NAMES) update(name, () => backup.data[name] as never);
      toast("De back-up is teruggezet.");
    } catch (e) {
      toast(e instanceof SyntaxError ? "Dit is geen geldig back-upbestand." : (e as Error).message, "error");
    } finally {
      if (file.current) file.current.value = "";
    }
  };
  const test = async () => {
    setResults(Object.fromEntries(SOURCES.map(([id]) => [id, "Bezig…"])));
    await Promise.all(SOURCES.map(async ([id, , path]) => {
      const start = performance.now();
      const text = await api(path).then(() => `Werkt (${Math.round(performance.now() - start)} ms)`, (e: Error) => e.message);
      setResults((r) => ({ ...r, [id]: text }));
    }));
  };

  return (
    <div className="single">
      <Panel id="instellingen" title="Instellingen">
        <div className="settings">
          <section>
            <h3>Verbinding</h3>
            <p>{SOURCES.map(([id, label]) => <span key={id} className="line">{label}: <b>{results[id] ?? "nog niet getest"}</b></span>)}<span className="line">Live verbinding: <b>{FEED[feed]}</b></span></p>
            <p>Opslag: <b>{syncError ?? { laden: "laden", bewaard: "alles is bewaard", bezig: "bezig met bewaren", wacht: "wacht op verbinding" }[sync]}</b></p>
            <button className="btn" onClick={() => void test()}>Verbindingen testen</button>
          </section>
          <section>
            <h3>Back-up</h3>
            <p>Bevat je lijsten, transacties, alerts, notities en indeling. Geen wachtwoord en geen sleutels.</p>
            <button className="btn" onClick={exportAll}>Back-up downloaden</button>
            <button className="btn" onClick={() => file.current?.click()}>Back-up terugzetten</button>
            <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => void importAll(e.target.files?.[0])} />
          </section>
          <section>
            <h3>Indeling</h3>
            <p>Zet de panelen en kolombreedtes van de terminal terug naar het begin.</p>
            <button className="btn" onClick={() => { update("layout", ({ terminal: _old, ...rest }) => rest); toast("De indeling is hersteld."); }}>Indeling herstellen</button>
          </section>
          <section>
            <h3>Geluid</h3>
            <p>Een korte toon als een alert afgaat. In Safari werkt geluid pas nadat je een keer in de app hebt getikt.</p>
            <button className="btn" aria-pressed={sound} onClick={() => { update("layout", (all) => ({ ...all, geluid: !sound })); if (!sound) beep(); }}>{sound ? "Geluid uitzetten" : "Geluid aanzetten"}</button>
            {sound && <button className="btn" onClick={beep}>Geluid testen</button>}
          </section>
          <section>
            <h3>Account</h3>
            <p>Uitloggen wist ook de kopie van je gegevens op dit apparaat. Op de server blijven ze staan.</p>
            <button
              className="btn danger"
              onClick={() => {
                if (sync !== "bewaard" && !window.confirm("Je laatste wijzigingen staan nog niet op de server en gaan verloren. Toch uitloggen?")) return;
                onLogout().catch((e: Error) => toast(e.message, "error"));
              }}
            >
              Uitloggen
            </button>
          </section>
        </div>
      </Panel>
    </div>
  );
}
