import { useEffect, useMemo, useRef, useState } from "react";
import { useGeneralNews, useNewsOf } from "../api/company";
import { NewsList } from "../components/NewsList";
import { Loading, Message, Panel } from "../components/Panel";
import { type NewsFilter, filterNews, mergeNews, newest } from "../lib/news";
import { useLive } from "../state/live";
import { time } from "../lib/format";
import { useUser } from "../state/user";
import { useView } from "../state/view";

const STREAMS = [["algemeen", "Algemeen"], ["aandeel", "Per aandeel"], ["lijst", "Mijn lijst"]] as const;
type Stream = (typeof STREAMS)[number][0];
const MAX_SYMBOLS = 15;
/** Not a number of hours, but "as short as possible". */
const NEWEST = -1;
const NONE: NewsFilter = { source: "", lang: "", hours: NEWEST, text: "" };

/** Proof that the list is alive, also when nothing new came in. */
function Checked() {
  const { checkedAt, problem } = useLive();
  return <span className="live-check" data-on={checkedAt !== null && !problem ? true : undefined} title={problem ?? undefined}>{checkedAt ? `Live, gekeken om ${time(checkedAt, true)}` : "Live nieuws start"}</span>;
}

export default function News() {
  const { symbol, listId } = useView();
  const list = useUser((s) => s.data.watchlists[listId]);
  const seenSaved = useUser((s) => s.data.layout.nieuwsGezien);
  const [stream, setStream] = useState<Stream>("algemeen");
  const [filter, setFilter] = useState(NONE);
  const symbols = useMemo(() => (stream === "aandeel" ? [symbol] : stream === "lijst" ? (list?.symbols ?? []).slice(0, MAX_SYMBOLS) : []), [stream, symbol, list]);
  const general = useGeneralNews();
  const own = useNewsOf(symbols);
  const queries = stream === "algemeen" ? [general] : own;

  // What counts as new is fixed when the screen opens; leaving it marks everything as seen.
  const seen = useRef(typeof seenSaved === "number" ? seenSaved : Date.now() - 6 * 3_600_000);
  useEffect(() => () => useUser.getState().update("layout", (all) => ({ ...all, nieuwsGezien: Date.now() })), []);

  const answers = queries.map((q) => q.data);
  const stories = useMemo(() => mergeNews(answers.flatMap((a) => a?.items ?? [])), [...answers, answers.length]); // eslint-disable-line
  const sources = useMemo(() => [...new Set(stories.map((s) => s.source))].sort(), [stories]);
  const shown = filter.hours === NEWEST ? newest(filterNews(stories, { ...filter, hours: 0 }, Date.now()), Date.now()) : filterNews(stories, filter, Date.now());
  const waiting = queries.filter((q) => q.isPending).length;
  const problems = [...new Set([...answers.flatMap((a) => a?.problems ?? []), ...queries.flatMap((q) => (q.error ? [q.error.message] : []))])];
  const set = (patch: Partial<NewsFilter>) => setFilter({ ...filter, ...patch });

  return (
    <div className="single">
      <Panel id="nieuws" title="Nieuws" meta={stream === "aandeel" ? symbol : stream === "lijst" ? list?.name : <Checked />}>
        <div className="toolbar">
          <span className="group" role="group" aria-label="Stroom">
            {STREAMS.map(([id, label]) => <button key={id} type="button" aria-pressed={stream === id} onClick={() => { setStream(id); setFilter(NONE); }}>{label}</button>)}
          </span>
          <input type="search" aria-label="Zoeken in nieuws" placeholder="Zoeken" value={filter.text} onChange={(e) => set({ text: e.target.value })} />
          <select aria-label="Bron" value={filter.source} onChange={(e) => set({ source: e.target.value })}>
            <option value="">Alle bronnen</option>{sources.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select aria-label="Taal" value={filter.lang} onChange={(e) => set({ lang: e.target.value })}>
            <option value="">Alle talen</option><option value="nl">Nederlands</option><option value="en">Engels</option>
          </select>
          <select aria-label="Tijd" value={filter.hours} onChange={(e) => set({ hours: Number(e.target.value) })}>
            <option value={NEWEST}>Nieuwste</option><option value={1}>Laatste uur</option><option value={6}>Laatste 6 uur</option><option value={24}>Laatste dag</option><option value={0}>Alles, ook ouder</option>
          </select>
          <span className="hint">{waiting > 0 ? `Nog ${waiting} van ${queries.length} laden` : `${shown.length} berichten`}{stream === "lijst" && (list?.symbols.length ?? 0) > MAX_SYMBOLS && `, van de eerste ${MAX_SYMBOLS} aandelen`}</span>
        </div>
        {problems.map((p) => <p key={p} className="notice" data-tone="error">{p}</p>)}
        {stories.length === 0 && waiting > 0 ? <Loading label="Nieuws laden" />
          : stories.length === 0 && problems.length > 0 ? <Message title="Er is nu geen nieuws te laden" action={<button className="btn" onClick={() => queries.forEach((q) => void q.refetch())}>Opnieuw proberen</button>} />
          : <NewsList key={stream} stories={shown} seenUntil={seen.current} empty={stories.length > 0 ? "Geen bericht past bij je filters." : "Voor deze keuze vond de bron geen nieuws."} />}
      </Panel>
    </div>
  );
}
