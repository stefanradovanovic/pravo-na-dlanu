import { localClock } from "../src/lib/news";
import { normalizePersonName } from "../src/lib/search";
import {
  timelineSchema,
  type Timeline,
  type Report,
} from "../src/lib/timeline-model";

// Backstop for older entries, missing model decisions and editor outages.
// Match completed milestones rather than every mention of a public institution.
export function isMilestone(report: Report) {
  const title = normalizePersonName(report.headline);
  return [
    /\b(konacn\w* rezultat\w* .*izbor|raspisan\w* .*izbor|raspustena skupstina|potvrden\w* mandat\w* poslanik)/,
    /\b(izabrana (nova )?vlada|formirana (nova )?vlada|izglasano nepoverenje|pala vlada|izabran\w* (nov\w* )?(premijer|predsednik srbije))/,
    /\b(ostavk|smenjen)/.test(title) &&
      /\b(minist|premijer|predsednik|vlade|gradonacel)/,
    /\b(usvoji\w*|usvojen\w*|izglasa\w*|promenjen\w*)\b.*\b(zakon|ustav)/,
    /\b(masovn\w* protest|generalni strajk|stotine hiljada|desetine hiljada|najveci protest|studentska lista .*predala .*list)/,
    /\b(uhaps|hapsenj|optuznic|presud|osuden|osloboden)/.test(title) &&
      /\b(minist|premijer|gradonacel|korupc|nadstresnic|protest|studentsk|izbor|funkcioner)/,
    /\b(ustavni sud .*ukinuo|ustavni sud .*neustavn|pravosnazna presuda)/,
  ].some((pattern) => pattern && pattern.test(title));
}

export function cleanArchive(data: Timeline, now: Date) {
  const { date, time } = localClock(now);
  // Subtract calendar dates, independent of the length of the local day.
  const cutoff = new Date(Date.parse(date) - 60 * 86400000)
    .toISOString()
    .slice(0, 10);
  let removed = 0,
    marked = 0;
  const retained: Timeline = {};
  for (const [day, reports] of Object.entries(data)) {
    const keep: Report[] = [];
    for (const report of reports) {
      if (!report.automatic || report.historical) {
        keep.push(report);
      } else if (isMilestone(report)) {
        keep.push({ ...report, historical: true });
        marked++;
      } else if (time >= "08:00" && time < "12:00" && day <= cutoff) {
        removed++;
      } else keep.push(report);
    }
    if (keep.length) retained[day] = keep;
  }
  // Never replace the archive with an invalid or empty snapshot.
  timelineSchema.parse(retained);
  return { data: retained, removed, marked, cutoff };
}
