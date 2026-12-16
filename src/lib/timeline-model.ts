import { z } from "zod";

const clockTime = z.iso.time({ precision: -1 });
const event = z
  .object({
    headline: z.string().trim().min(1),
    summary: z.string().trim().min(1).optional(),
    mergedIds: z
      .array(z.string().regex(/^vest-\d{4}-\d{2}-\d{2}-[a-z0-9]{1,7}$/))
      .optional(),
    automatic: z.literal(true).optional(),
    historical: z.literal(true).optional(),
    reportedAt: clockTime.optional(),
    estimatedEventTime: clockTime.optional(),
    sources: z
      .array(
        z.object({
          label: z.string().trim().min(1),
          url: z.httpUrl(),
          reportedDate: z.iso.date().optional(),
          reportedAt: clockTime.optional(),
        }),
      )
      .min(1),
  })
  .refine(
    (entry) => !(entry.reportedAt && entry.estimatedEventTime),
    "Use an event estimate only when publication time is unknown",
  );
const dayReports = z
  .array(event)
  .min(1)
  .transform((entries) =>
    entries.toSorted((first, second) =>
      (second.reportedAt ?? second.estimatedEventTime ?? "").localeCompare(
        first.reportedAt ?? first.estimatedEventTime ?? "",
      ),
    ),
  );
export const timelineSchema = z
  .record(z.iso.date(), dayReports)
  .refine((data) => Object.keys(data).length > 0, "Empty timeline");
export type Timeline = z.infer<typeof timelineSchema>;
export type Report = Timeline[string][number];

function formatter(options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("sr-Cyrl-RS", { ...options, timeZone: "UTC" });
}
const monthFormat = formatter({ year: "numeric", month: "long" });
const dayFormat = formatter({ day: "numeric", month: "long" });
const fullDateFormat = formatter({ dateStyle: "full" });

export function timelineDate(date: string) {
  const label = fullDateFormat.format(new Date(date));
  return label[0].toUpperCase() + label.slice(1);
}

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
