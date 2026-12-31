import { create } from "zustand";
import { RequestError, api } from "../api/client";
import type { Alert } from "../lib/alerts";
import { mergeEntries } from "../lib/merge";
import type { Transaction } from "../lib/portfolio";

export type Watchlist = { name: string; symbols: string[]; order: number };
export type Note = { text: string; updatedAt: number };

/** Every section is a set of entries by key, so changes from two devices can be joined per entry. */
export type UserData = {
  watchlists: Record<string, Watchlist>;
  portfolio: Record<string, Transaction>;
  alerts: Record<string, Alert>;
  notes: Record<string, Note>;
  layout: Record<string, unknown>;
  drawings: Record<string, unknown>;
};
export type SectionName = keyof UserData;
export const SECTION_NAMES: readonly SectionName[] = ["watchlists", "portfolio", "alerts", "notes", "layout", "drawings"];

export const DEFAULT_WATCHLISTS: UserData["watchlists"] = {
  mijn: { name: "Mijn lijst", order: 0, symbols: ["NVDA", "AAPL", "MSFT", "SPY"] },
  groot: { name: "Grote namen", order: 1, symbols: ["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "BRK.B", "JPM", "LLY", "V", "WMT", "XOM"] },
  tech: { name: "Tech en AI", order: 2, symbols: ["NVDA", "AMD", "AVGO", "TSM", "MSFT", "GOOGL", "META", "ORCL", "PLTR", "MU", "ARM", "CRM"] },
  etf: { name: "ETF's", order: 3, symbols: ["SPY", "QQQ", "DIA", "IWM", "VTI", "SMH", "XLK", "XLF", "XLE", "TLT"] },
  grondstof: { name: "Indices en grondstoffen", order: 4, symbols: ["SPY", "QQQ", "DIA", "IWM", "GLD", "SLV", "USO", "UNG", "CPER", "DBA"] },
};
const empty = (): UserData => ({ watchlists: DEFAULT_WATCHLISTS, portfolio: {}, alerts: {}, notes: {}, layout: {}, drawings: {} });

export type SyncState = "laden" | "bewaard" | "bezig" | "wacht";
type Remote = { data: unknown; etag: string | null } | null;
type Store = {
  data: UserData;
  sync: SyncState;
  syncError: string | null;
  update<K extends SectionName>(section: K, change: (current: UserData[K]) => UserData[K]): void;
};

const LOCAL_KEY = "orbit-user-v1";
/** What the server had when we last spoke to it. */
let base = empty();
let etags: Partial<Record<SectionName, string | null>> = {};

type Saved = { data: UserData; base: UserData; etags: typeof etags };
function readLocal(): UserData {
  try {
    const saved = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "null") as Saved | null;
    if (!saved) return empty();
    base = { ...empty(), ...saved.base };
    etags = saved.etags;
    return { ...empty(), ...saved.data };
  } catch {
    return empty();
  }
}
function writeLocal(): void {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ data: useUser.getState().data, base, etags } satisfies Saved));
  } catch {
    // Private mode or a full disk: the server copy still works.
  }
}

export const useUser = create<Store>((set) => ({
  data: readLocal(),
  sync: "laden",
  syncError: null,
  update(section, change) {
    set((s) => ({ data: { ...s.data, [section]: change(s.data[section]) } }));
    writeLocal();
    schedule(700);
  },
}));

const isDirty = (section: SectionName) =>
  JSON.stringify(useUser.getState().data[section]) !== JSON.stringify(base[section]);
const isEntries = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function accept(section: SectionName, remote: Remote): void {
  const data = isEntries(remote?.data) ? remote.data : (empty()[section] as Record<string, unknown>);
  useUser.setState((s) => ({
    data: { ...s.data, [section]: mergeEntries(base[section] as Record<string, unknown>, s.data[section] as Record<string, unknown>, data) },
  }));
  base = { ...base, [section]: data };
  etags[section] = remote?.etag ?? null;
}

let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;
let backoff = 2_000;
let active = false;

function schedule(delay: number): void {
  if (!active) return;
  clearTimeout(timer);
  if (SECTION_NAMES.some(isDirty)) useUser.setState({ sync: "wacht" });
  timer = setTimeout(() => void push(), delay);
}

async function push(): Promise<void> {
  if (running) return schedule(500);
  running = true;
  try {
    for (const section of SECTION_NAMES) {
      for (let attempt = 0; isDirty(section) && attempt < 4; attempt++) {
        useUser.setState({ sync: "bezig" });
        const sent = useUser.getState().data[section];
        try {
          const { etag } = await api<{ etag: string | null }>(`/state/${section}`, {
            method: "PUT",
            body: { data: sent, etag: etags[section] ?? null },
          });
          base = { ...base, [section]: sent };
          etags[section] = etag;
        } catch (error) {
          if (!(error instanceof RequestError) || error.status !== 409) throw error;
          accept(section, (error.body as { current: Remote }).current);
        }
      }
    }
    backoff = 2_000;
    useUser.setState({ sync: "bewaard", syncError: null });
  } catch (error) {
    useUser.setState({ sync: "wacht", syncError: error instanceof Error ? error.message : "Opslaan mislukt." });
    if (!(error instanceof RequestError && error.status === 401)) schedule(backoff);
    backoff = Math.min(backoff * 2, 60_000);
  } finally {
    running = false;
    writeLocal();
    if (useUser.getState().sync === "bewaard" && SECTION_NAMES.some(isDirty)) schedule(300);
  }
}

async function pull(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const remote = await api<Record<SectionName, Remote>>("/state");
    for (const section of SECTION_NAMES) if ((remote[section]?.etag ?? null) !== (etags[section] ?? null) || etags[section] === undefined) accept(section, remote[section]);
    useUser.setState({ sync: "bewaard", syncError: null });
    writeLocal();
  } catch (error) {
    useUser.setState({ sync: "wacht", syncError: error instanceof Error ? error.message : "Ophalen mislukt." });
  } finally {
    running = false;
  }
  schedule(300);
}

const onVisible = () => {
  if (document.visibilityState === "visible") void pull();
};

export function startSync(): () => void {
  active = true;
  void pull();
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("online", onVisible);
  return () => {
    active = false;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("online", onVisible);
  };
}

export function clearLocal(): void {
  active = false;
  clearTimeout(timer);
  base = empty();
  etags = {};
  useUser.setState({ data: empty(), sync: "laden", syncError: null });
  localStorage.removeItem(LOCAL_KEY);
}

export const newId = (): string => crypto.randomUUID();
