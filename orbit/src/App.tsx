import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { forgetFigures, restore, startKeeping } from "./api/keep";
import { RequestError, api, setNoSessionHandler } from "./api/client";
import { Login } from "./components/Login";
import { Shell } from "./components/Shell";
import { startAlerts } from "./state/alertEngine";
import { startFeed } from "./state/feed";
import { startLive } from "./state/live";
import { clearLocal, startSync } from "./state/user";

const INSIDE = "orbit-in";
type Session = { state: "check" } | { state: "out"; problem?: string } | { state: "in" };

export function App() {
  // Whoever was logged in on this device sees the app at once, with the lists that are kept here. Every answer of the
  // server still needs a valid session: the first refusal leads to the login screen.
  const [session, setSession] = useState<Session>({ state: localStorage.getItem(INSIDE) ? "in" : "check" });
  const queries = useQueryClient();

  const enter = useCallback(() => {
    localStorage.setItem(INSIDE, "1");
    setSession({ state: "in" });
  }, []);
  const check = useCallback(() => {
    api("/session").then(
      enter,
      (error: unknown) =>
        setSession({
          state: "out",
          ...(error instanceof RequestError && error.status !== 401 ? { problem: error.message } : {}),
        }),
    );
  }, [enter]);

  useEffect(() => {
    setNoSessionHandler(() => { localStorage.removeItem(INSIDE); setSession({ state: "out" }); });
    if (!localStorage.getItem(INSIDE)) check();
  }, [check]);
  useEffect(() => {
    if (session.state !== "in") return;
    restore(queries);
    const stops = [startSync(), startFeed(), startAlerts(), startLive(queries), startKeeping(queries)];
    return () => stops.forEach((stop) => stop());
  }, [session.state, queries]);

  const logout = useCallback(async () => {
    try {
      await api("/logout", { method: "POST" });
    } catch (error) {
      // Without the server the cookie stays, so being logged out would only be an appearance.
      if (!(error instanceof RequestError && error.status === 401)) throw error;
    }
    localStorage.removeItem(INSIDE);
    clearLocal();
    forgetFigures();
    queries.clear();
    setSession({ state: "out" });
  }, [queries]);

  if (session.state === "check") return <div className="boot" role="status" aria-label="Laden" />;
  if (session.state === "out") return <Login problem={session.problem} onDone={enter} />;
  return <Shell onLogout={logout} />;
}
