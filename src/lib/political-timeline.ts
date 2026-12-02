import { z } from "zod";
import publishedTimeline from "../../content/political-timeline.json";

const event = z.object({
  headline: z.string().trim().min(1),
  reportedAt: z.iso.time({ precision: -1 }).optional(),
  sources: z
    .array(z.object({ label: z.string().trim().min(1), url: z.httpUrl() }))
    .min(1),
});
const dayReports = z
  .array(event)
  .min(1)
  .transform((entries) =>
    entries.toSorted((first, second) =>
      (second.reportedAt ?? "").localeCompare(first.reportedAt ?? ""),
    ),
  );
export const timeline = z
  .record(z.iso.date(), dayReports)
  .parse(publishedTimeline);

function formatter(options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("sr-Cyrl-RS", { ...options, timeZone: "UTC" });
}
const monthFormat = formatter({ year: "numeric", month: "long" });
const dayFormat = formatter({ day: "numeric", month: "long" });
export const weekdayFormat = formatter({ weekday: "long" });

function archiveMonths() {
  const months = new Map<string, string[]>();
  for (const date of Object.keys(timeline).sort().reverse()) {
    const month = date.slice(0, 7);
    const days = months.get(month);
    if (days) days.push(date);
    else months.set(month, [date]);
  }
  return Array.from(months, ([month, dates]) => {
    const name = monthFormat.format(new Date(dates[0]));
    return {
      month,
      id: `mesec-${month}`,
      label: name[0].toUpperCase() + name.slice(1),
      days: dates.map((date) => ({
        id: `dan-${date}`,
        date,
        label: dayFormat.format(new Date(date)),
      })),
    };
  });
}

export const timelineMonths = archiveMonths();
export type TimelineMonth = (typeof timelineMonths)[number];

export function timelinePath(month: TimelineMonth) {
  return month === timelineMonths[0] ? "/vesti" : `/vesti/${month.month}`;
}
