import { useRef, useState } from "react";
import { Panel } from "../components/Panel";
import { dateTime } from "../lib/format";
import { api } from "../api/client";
import { BRAND } from "../config/brand";
import { SECTION_NAMES, type UserData, useUser } from "../state/user";
import { useView } from "../state/view";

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
  const [server, setServer] = useState<string | null>(null);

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
    setServer("Bezig…");
    const start = performance.now();
    try {
      await api("/session");
      setServer(`Werkt (${Math.round(performance.now() - start)} ms)`);
    } catch (e) {
      setServer((e as Error).message);
    }
  };

  return (
    <div className="single">
      <Panel id="instellingen" title="Instellingen">
        <div className="settings">
          <section>
            <h3>Verbinding</h3>
            <p>Eigen server: <b>{server ?? "nog niet getest"}</b></p>
            <p>Opslag: <b>{syncError ?? { laden: "laden", bewaard: "alles is bewaard", bezig: "bezig met bewaren", wacht: "wacht op verbinding" }[sync]}</b></p>
            <button className="btn" onClick={() => void test()}>Verbinding testen</button>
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
