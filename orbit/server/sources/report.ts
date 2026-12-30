import type { ReportView } from "../../shared/research.ts";
import { blobCached } from "../blobcache.ts";
import { ApiError } from "../http.ts";
import { dependence, fresh, relations, reportLines, riskLines, sentences } from "../report.ts";
import { companyNames, filings, secText } from "./sec.ts";

const count = (list: readonly string[]) => list.reduce((a, s) => a + s.split(" ").length, 0);
/** The latest yearly report next to the one of a year earlier. Such a report never changes, so the answer is kept until the next one. */
export async function report(symbol: string): Promise<ReportView> {
  const { list } = await filings(symbol);
  const [now, before] = list.filter((f) => f.form === "10-K" || f.form === "20-F");
  if (!now) throw new ApiError(404, "NO_REPORT", `${symbol} heeft geen jaarverslag bij de SEC. Dat geldt voor ETF's.`);
  return blobCached(`report-v1/${now.accession}/${before?.accession ?? ""}`, 60 * 86_400_000, async () => {
    const [names, a, b] = await Promise.all([companyNames(), secText(now.url).then(reportLines), before ? secText(before.url).then(reportLines) : null]);
    const [risk, old] = [sentences(riskLines(a)), b ? sentences(riskLines(b)) : []];
    const all = sentences(a);
    // The foreign form 20-F has other headings; without two parts of about the same size there is nothing to compare.
    const ratio = count(risk) / count(old);
    const comparable = risk.length > 20 && old.length > 20 && ratio > 0.6 && ratio < 1.7;
    return {
      form: now.form, filed: now.filed, url: now.url, beforeFiled: before?.filed ?? null, beforeUrl: before?.url ?? null,
      risks: comparable ? { added: fresh(risk, old), removed: fresh(old, risk), sentences: risk.length, words: count(risk), wordsBefore: count(old) } : null,
      dependence: dependence(all), relations: relations(all, names, symbol), fetchedAt: Date.now(),
    };
  });
}
