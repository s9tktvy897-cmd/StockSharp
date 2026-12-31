import type { EarningsDate } from "../../shared/company";
import { shortDay } from "../lib/format";
import { External } from "./External";

/** How sure the day is: announced by the company, named in the news, or only guessed by the calendar. */
export function Certainty({ date }: { date: EarningsDate }) {
  const { basis } = date;
  if (!basis) return <span className="certainty" title="De kalender van Finnhub schat deze datum. Het bedrijf kan hem nog verzetten.">Geschat</span>;
  return (
    <span className="certainty" data-sure title={`${basis.source}, ${shortDay(new Date(basis.time).toISOString().slice(0, 10))}${date.guessed ? `. De kalender gaf nog ${shortDay(date.guessed)}` : ""}`}>
      <External href={basis.url}>{basis.kind === "bedrijf" ? "Bevestigd" : `Volgens ${basis.source}`}</External>
    </span>
  );
}
