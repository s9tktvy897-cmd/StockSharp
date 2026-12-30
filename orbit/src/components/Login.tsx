import { type FormEvent, useState } from "react";
import { api } from "../api/client";
import { BRAND } from "../config/brand";
import { ClockStrip } from "./Clocks";
import { Mark } from "./Mark";

export function Login({ problem, onDone }: { problem: string | undefined; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(problem);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await api("/login", { method: "POST", body: { password } });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Inloggen mislukt.");
      setBusy(false);
    }
  };

  return (
    <main className="login">
      <form className="login-box corners" onSubmit={submit}>
        <h1>
          <Mark size={34} />
          {BRAND.name}
        </h1>
        <p className="login-sub">{BRAND.description}</p>
        <label htmlFor="password">Wachtwoord</label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          autoFocus
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "login-error" : undefined}
        />
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? "Bezig…" : "Inloggen"}
        </button>
        <p id="login-error" className="login-error" role="alert">
          {error}
        </p>
      </form>
      <ClockStrip />
    </main>
  );
}
