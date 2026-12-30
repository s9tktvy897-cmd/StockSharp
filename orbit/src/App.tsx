import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { RequestError, api, setNoSessionHandler } from "./api/client";
import { Login } from "./components/Login";
import { Shell } from "./components/Shell";
import { startAlerts } from "./state/alertEngine";
import { startFeed } from "./state/feed";
import { clearLocal, startSync } from "./state/user";

type Session = { state: "check" } | { state: "out"; problem?: string } | { state: "in" };

export function App() {
  const [session, setSession] = useState<Session>({ state: "check" });
  const queries = useQueryClient();

  const check = useCallback(() => {
    api("/session").then(
      () => setSession({ state: "in" }),
      (error: unknown) =>
        setSession({
          state: "out",
          ...(error instanceof RequestError && error.status !== 401 ? { problem: error.message } : {}),
        }),
    );
  }, []);

  useEffect(() => {
    setNoSessionHandler(() => setSession({ state: "out" }));
    check();
  }, [check]);
  useEffect(() => {
    if (session.state !== "in") return;
    const stops = [startSync(), startFeed(), startAlerts()];
    return () => stops.forEach((stop) => stop());
  }, [session.state]);

  const logout = useCallback(async () => {
    try {
      await api("/logout", { method: "POST" });
    } catch (error) {
      // Without the server the cookie stays, so being logged out would only be an appearance.
      if (!(error instanceof RequestError && error.status === 401)) throw error;
    }
    clearLocal();
    queries.clear();
    setSession({ state: "out" });
  }, [queries]);

  if (session.state === "check") return <div className="boot" role="status" aria-label="Laden" />;
  if (session.state === "out") return <Login problem={session.problem} onDone={() => setSession({ state: "in" })} />;
  return <Shell onLogout={logout} />;
}
