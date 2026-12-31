import { useState } from "react";
import { date, time } from "../lib/format";
import type { Story } from "../lib/news";
import { useView } from "../state/view";
import { External } from "./External";
import { Message } from "./Panel";

const DAY = 86_400_000;
export function ago(ms: number, now: number): string {
  const minutes = Math.floor((now - ms) / 60_000);
  if (minutes < 1) return "zojuist";
  if (minutes < 60) return `${minutes} min`;
  return now - ms < DAY ? time(ms) : `${date(ms).replace(/ \d{4}$/, "")} ${time(ms)}`;
}

export function NewsList({ stories, seenUntil, empty }: { stories: Story[]; seenUntil?: number; empty: string }) {
  const [count, setCount] = useState(60);
  const now = Date.now();
  if (stories.length === 0) return <Message title="Geen berichten">{empty}</Message>;
  return (
    <div className="news">
      <ul>
        {stories.slice(0, count).map((s) => (
          <li key={s.id} data-new={seenUntil !== undefined && s.time > seenUntil ? true : undefined}>
            <span className="news-time">{ago(s.time, now)}</span>
            <div>
              <External href={s.url} className="news-title">{s.title}</External>
              {s.summary && <p>{s.summary}</p>}
              <p className="news-meta">
                {seenUntil !== undefined && s.time > seenUntil && <b>Nieuw</b>}
                <span>{s.source}</span>
                {s.also.map((a) => <External key={a.source} href={a.url}>ook bij {a.source}</External>)}
                {s.symbols.slice(0, 6).map((x) => <button key={x} className="link" type="button" onClick={() => useView.getState().select(x, { screen: "terminal", tab: "nieuws" })}>{x}</button>)}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {stories.length > count && <button className="btn" type="button" onClick={() => setCount(count + 60)}>Meer berichten</button>}
    </div>
  );
}
