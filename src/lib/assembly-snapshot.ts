import { z } from "zod";

const timestamp = z.number().int().nonnegative();
const score = z.object({
  memberId: z.string(),
  sum: z.number().int().nonnegative(),
  count: z.number().int().nonnegative(),
});
const rankingTotal = score.extend({
  memberName: z.string().nullable(),
  warnings: z.number().int().nonnegative(),
});
const votingWindow = z
  .object({
    startsAt: timestamp,
    endsAt: timestamp,
    windowId: timestamp.optional(),
    totals: z.array(rankingTotal),
  })
  .refine((window) => window.startsAt < window.endsAt);
export const lastWindowSchema = z.object({
  updatedAt: timestamp,
  asOf: timestamp.optional(),
  firstWeek: timestamp.nullable(),
  votingWindow,
});
export type LastWindowSnapshot = z.infer<typeof lastWindowSchema>;
export const snapshotSchema = z.object({
  term: z.number().int().positive(),
  weekStart: timestamp,
  firstWeek: timestamp.nullable(),
  updatedAt: timestamp,
  asOf: timestamp.optional(),
  nextAt: timestamp.nullable().optional(),
  scheduleRevision: timestamp.optional(),
  closingWeek: z.boolean().optional(),
  intervalMinutes: z.union([z.literal(10), z.literal(30), z.literal(60)]),
  archived: z.boolean(),
  totals: z.array(rankingTotal),
  daily: votingWindow.optional(),
  votingWindow: votingWindow.nullable().optional(),
  profiles: z.array(score),
});
export type AssemblySnapshot = z.infer<typeof snapshotSchema>;
export const assemblyResultsDuration = 10 * 60_000;

export function isClosingSnapshot<
  T extends AssemblySnapshot | LastWindowSnapshot,
>(
  data: T | undefined,
  end: number,
): data is T & { votingWindow: LastWindowSnapshot["votingWindow"] } {
  return (
    data?.votingWindow?.endsAt === end && (data.asOf ?? data.updatedAt) >= end
  );
}

export { snapshotPath, snapshotUrl } from "./assembly-snapshot-url";
