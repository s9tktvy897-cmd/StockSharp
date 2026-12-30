import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Candle, PlanKey } from "../../shared/market";
import { fetchOlder } from "../api/market";
import { type Past, extend, join } from "../lib/history";

const PAUSE = 15_000;
const NOTHING: Candle[] = [];

/** The candles of the server, with older pieces in front that are fetched when the chart asks for them. */
export function useHistory(symbol: string | null, tf: PlanKey, latest: Candle[] | undefined) {
  const key = `${symbol}/${tf}`;
  const client = useQueryClient();
  const [state, setState] = useState<{ key: string; past: Past | null; loading: boolean; error: string | null }>({ key, past: null, loading: false, error: null });
  const own = state.key === key ? state : null;
  const past = own?.past ?? null;
  const now = latest ?? NOTHING;
  const live = useRef({ key, past, now, busy: "", until: 0 });
  // A question that was asked for another share must not end up in this chart.
  useEffect(() => { live.current = { ...live.current, key, past, now }; }, [key, past, now]);
  const candles = useMemo(() => join(past, now), [past, now]);

  const older = useCallback(async () => {
    const l = live.current;
    if (!symbol || l.key !== key || l.busy === key || l.now.length === 0 || l.past?.done || Date.now() < l.until) return;
    l.busy = key;
    setState({ key, past: l.past, loading: true, error: null });
    const before = l.past?.start ?? l.now[0]!.time;
    try {
      const piece = await client.fetchQuery({ queryKey: ["older", symbol, tf, before], queryFn: () => fetchOlder(symbol, tf, before), staleTime: Infinity });
      if (live.current.key === key) setState({ key, past: extend(live.current.past, live.current.now, piece), loading: false, error: null });
    } catch (error) {
      live.current.until = Date.now() + PAUSE;
      if (live.current.key === key) setState({ key, past: live.current.past, loading: false, error: error instanceof Error ? error.message : "Onbekende fout" });
    } finally {
      if (live.current.busy === key) live.current.busy = "";
    }
  }, [client, key, symbol, tf]);

  return { candles, older, loading: own?.loading ?? false, done: past?.done ?? false, error: own?.error ?? null };
}
