import { z } from "zod";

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
export const timelineSchema = z
  .record(z.iso.date(), dayReports)
  .refine((data) => Object.keys(data).length > 0, "Empty timeline");
export type Timeline = z.infer<typeof timelineSchema>;

function formatter(options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("sr-Cyrl-RS", { ...options, timeZone: "UTC" });
}
const monthFormat = formatter({ year: "numeric", month: "long" });
const dayFormat = formatter({ day: "numeric", month: "long" });
export const weekdayFormat = formatter({ weekday: "long" });

export function archiveMonths(timeline: Timeline) {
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
