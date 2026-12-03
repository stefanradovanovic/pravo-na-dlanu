import { z } from "zod";

const timestamp = z.number().int().nonnegative();
const score = z.object({
  memberId: z.string(),
  sum: z.number().int().nonnegative(),
  count: z.number().int().nonnegative(),
});
export const snapshotSchema = z.object({
  term: z.number().int().positive(),
  weekStart: timestamp,
  firstWeek: timestamp.nullable(),
  updatedAt: timestamp,
  nextAt: timestamp.nullable().optional(),
  scheduleRevision: timestamp.optional(),
  closingWeek: z.boolean().optional(),
  intervalMinutes: z.union([z.literal(10), z.literal(30), z.literal(60)]),
  archived: z.boolean(),
  totals: z.array(
    score.extend({
      memberName: z.string().nullable(),
      warnings: z.number().int().nonnegative(),
    }),
  ),
  profiles: z.array(score),
});
export type AssemblySnapshot = z.infer<typeof snapshotSchema>;
export const snapshotPath = "/api/assembly-results";
export function snapshotUrl(
  term: number,
  weekStart: number,
  archived: boolean,
) {
  return (
    snapshotPath +
    "?" +
    new URLSearchParams({
      term: String(term),
      week: String(weekStart),
      period: archived ? "archive" : "current",
    })
  );
}
