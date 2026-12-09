import { signSnapshot } from "../src/lib/assembly-signature";
import {
  defaultSchedule,
  extendedRefreshMinutes,
  extendsVotingSchedule,
  fixedRefreshMinutes,
  nextSlot,
  publicationLimit,
  statusAt,
  validSchedule,
  validRefreshMinutes,
  votingWindowId,
  windows,
  type Schedule,
} from "../src/lib/live-voting";
import { publicationDue } from "../src/lib/assembly-voting-hours";
import {
  configuredSiteLimit,
  validSiteLimit,
  type SiteUsageSnapshot,
} from "../src/lib/site-voting-usage";
import { MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import {
  snapshotUrl,
  type AssemblySnapshot,
} from "../src/lib/assembly-snapshot";
import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import directory from "../content/assembly-directory.json";
import {
  assemblyVotingWeek,
  belgradeTimeAsUtc,
  votingDay,
} from "../src/lib/assembly-voting-week";
import { components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  internalAction,
  type QueryCtx,
  type MutationCtx,
} from "./_generated/server";
import {
  isRatingScore,
  minimumPublishedRatings,
  ratingLimitsAt,
  singleUseRatingScores,
  singleUseRatingsStart,
  validLimits,
  type Allowance,
  type PrivateRating,
  type RatingBoard,
  type RatingChoice,
  type RatingCooldown,
  type RatingResponse,
} from "./ratingContract";

const memberNames = new Map(
  directory.members.map(({ id, name }) => [id, name]),
);
const target = { term: v.number(), memberId: v.string() };
const votingWeek = { weekStart: v.optional(v.number()) };
// Weekly voting went live midweek. The existing totals belong to that round.
const rolloutWeekStart = assemblyVotingWeek(Date.UTC(2026, 11, 3)).startsAt;
const publicationDelay = 5 * MINUTE;
const minimumChangedGuests = 3;

const limiter = new RateLimiter(components.rateLimiter, {
  guestChecks: {
    kind: "token bucket",
    rate: 120,
    capacity: 30,
    period: MINUTE,
  },
  guestWrites: { kind: "token bucket", rate: 30, capacity: 10, period: MINUTE },
});

type VotingWeek = ReturnType<typeof assemblyVotingWeek>;

export function isCurrentDeputy(term: number, memberId: string) {
  return term === directory.term && memberNames.has(memberId);
}

export function findGuest(ctx: QueryCtx, credentialHash: string) {
  return ctx.db
    .query("ratingGuests")
    .withIndex("by_credential", (q) => q.eq("credentialHash", credentialHash))
    .unique();
}

function findRating(
  ctx: QueryCtx,
  term: number,
  memberId: string,
  guestId: Id<"ratingGuests">,
  weekStart?: number,
) {
  return ctx.db
    .query("deputyRatings")
    .withIndex("by_deputy_guest_and_week", (q) =>
      q
        .eq("term", term)
        .eq("memberId", memberId)
        .eq("guestId", guestId)
        .eq("weekStart", weekStart),
    )
    .unique();
}

function legacyLastActions(rating: Doc<"deputyRatings"> | null) {
  if (!rating || rating.lastWarningAt !== undefined) {
    return { vote: rating?.lastVotedAt, warning: rating?.lastWarningAt };
  }
  // Early rows used one timestamp for both kinds of action.
  const lastAction = rating.lastVotedAt ?? rating._creationTime;
  const warned = (rating.warnings ?? 0) > 0;
  return {
    vote: rating.score !== null || !warned ? lastAction : undefined,
    warning: warned ? lastAction : null,
  };
}

async function guestRatingCooldowns(
  ctx: QueryCtx,
  { term, memberId }: { term: number; memberId: string },
  guestId: Id<"ratingGuests"> | undefined,
  week: VotingWeek,
  usage: Awaited<ReturnType<typeof dailyUsage>>,
) {
  const [weekly, legacy] = guestId
    ? await Promise.all([
        findRating(ctx, term, memberId, guestId, week.startsAt),
        usage.legacy && week.startsAt === rolloutWeekStart
          ? findRating(ctx, term, memberId, guestId)
          : null,
      ])
    : [null, null];
  const { vote, warning } = legacyLastActions(legacy);
  // Finish an existing window with its stored timestamps. New rounds track
  // membership independently of weekly scores, including after withdrawal.
  const available = (
    kind: "vote" | "warning",
    ...times: (number | null | undefined)[]
  ) =>
    (
      usage.legacy
        ? times.some((time) => time != null && time >= usage.dayStart)
        : usage.alreadyInBrowser(kind, memberId)
    )
      ? usage.windowEnd
      : null;
  return {
    weekly,
    nextVoteAt: available("vote", weekly?.lastVotedAt, vote),
    nextWarningAt: available("warning", weekly?.lastWarningAt, warning),
  };
}

function findResult(
  ctx: QueryCtx,
  term: number,
  memberId: string,
  weekStart?: number,
) {
  return ctx.db
    .query("deputyRatingResults")
    .withIndex("by_term_week_and_deputy", (q) =>
      q.eq("term", term).eq("weekStart", weekStart).eq("memberId", memberId),
    )
    .unique();
}

function totalsForWeek(ctx: QueryCtx, term: number, weekStart?: number) {
  return ctx.db
    .query("deputyRatingTotals")
    .withIndex("by_term_week_and_deputy", (q) =>
      q.eq("term", term).eq("weekStart", weekStart),
    );
}

function findTotals(
  ctx: QueryCtx,
  term: number,
  memberId: string,
  weekStart?: number,
) {
  return ctx.db
    .query("deputyRatingTotals")
    .withIndex("by_term_week_and_deputy", (q) =>
      q.eq("term", term).eq("weekStart", weekStart).eq("memberId", memberId),
    )
    .unique();
}

function roundedAverage(sum: number, count: number) {
  return Math.round((sum / count) * 10) / 10;
}

function publishedSum({ count, average, sum }: Doc<"deputyRatingResults">) {
  if (sum !== undefined) return sum;

  // Legacy snapshots predate zero scores. Use their rounded average only
  // when exactly one total on the original 1–10 scale fits.
  const candidate = Math.round(count * average);
  const fits = (points: number) =>
    points >= count &&
    points <= count * 10 &&
    roundedAverage(points, count) === average;
  return fits(candidate) && !fits(candidate - 1) && !fits(candidate + 1)
    ? candidate
    : null;
}

const rankingFields = {
  memberId: v.string(),
  count: v.number(),
  sum: v.number(),
  warnings: v.number(),
};
const rankingWindowFields = { startsAt: v.number(), endsAt: v.number() };
type RankingWindow = { startsAt: number; endsAt: number; windowId?: number };

function startedRankingWindow(
  schedule: (Schedule & { windowId?: number }) | undefined,
  now: number,
  startOverride?: Doc<"dailyVoting">["rankingWindowStart"],
): RankingWindow | undefined {
  if (!schedule?.on) return;
  const period = windows(schedule, schedule.on).findLast(
    ({ start }) => start <= now,
  );
  if (!period) return;
  return {
    startsAt:
      startOverride?.nominal === period.start
        ? startOverride.actual
        : period.start,
    endsAt: period.end,
    ...(schedule.windowId !== undefined && { windowId: schedule.windowId }),
  };
}

function latestRankingWindow(row: Doc<"dailyVoting"> | null, now: number) {
  const last = row?.lastRankingWindow;
  const started = startedRankingWindow(
    row?.control,
    now,
    row?.rankingWindowStart,
  );
  return started && (!last || started.startsAt >= last.endsAt) ? started : last;
}

async function rankingTotals(ctx: QueryCtx, term: number, weekStart: number) {
  // Each indexed round holds at most one total per deputy.
  const weekly = await totalsForWeek(ctx, term, weekStart).collect();
  if (weekStart !== rolloutWeekStart) return weekly;

  const carriedOver = await totalsForWeek(ctx, term).collect();
  const totals = new Map(carriedOver.map((row) => [row.memberId, row]));
  for (const row of weekly) {
    const previous = totals.get(row.memberId);
    totals.set(row.memberId, {
      ...row,
      memberName: row.memberName ?? previous?.memberName,
      count: row.count + (previous?.count ?? 0),
      sum: row.sum + (previous?.sum ?? 0),
      warnings: (row.warnings ?? 0) + (previous?.warnings ?? 0),
    });
  }
  return [...totals.values()];
}

async function firstVotingWeek(ctx: QueryCtx, term: number) {
  const firstWeek = await ctx.db
    .query("deputyRatingTotals")
    .withIndex("by_term_week_and_deputy", (q) =>
      q.eq("term", term).gt("weekStart", undefined),
    )
    .first();
  const firstWeekStart = firstWeek?.weekStart ?? null;
  if (firstWeekStart !== null && firstWeekStart <= rolloutWeekStart) {
    return firstWeekStart;
  }
  const carriedOver = await totalsForWeek(ctx, term).first();
  return carriedOver ? rolloutWeekStart : firstWeekStart;
}

export const snapshotRows = internalQuery({
  args: { term: v.number(), weekStart: v.number(), archived: v.boolean() },
  returns: v.object({
    asOf: v.number(),
    firstWeek: v.union(v.number(), v.null()),
    windowRange: v.optional(
      v.union(
        v.object({ ...rankingWindowFields, windowId: v.optional(v.number()) }),
        v.null(),
      ),
    ),
    profiles: v.array(
      v.object({ memberId: v.string(), count: v.number(), sum: v.number() }),
    ),
    totals: v.array(
      v.object({ ...rankingFields, memberName: v.union(v.string(), v.null()) }),
    ),
  }),
  handler: async (ctx, { term, weekStart, archived }) => {
    const firstWeek = await firstVotingWeek(ctx, term);
    // Keep the existing profile thresholds and publication delay.
    const results = archived
      ? []
      : await ctx.db
          .query("deputyRatingResults")
          .withIndex("by_term_week_and_deputy", (q) =>
            q.eq("term", term).eq("weekStart", weekStart),
          )
          .collect();
    const profiles = results.flatMap((row) => {
      const sum = publishedSum(row);
      return sum === null || !memberNames.has(row.memberId)
        ? []
        : [{ memberId: row.memberId, count: row.count, sum }];
    });
    const totals = await rankingTotals(ctx, term, weekStart);
    const asOf = Date.now();
    const windowRange = archived
      ? undefined
      : (latestRankingWindow(await globalControl(ctx), asOf) ?? null);
    return {
      // Capture the read transaction, which can start after the publishing action.
      asOf,
      ...(windowRange !== undefined && { windowRange }),
      firstWeek,
      profiles,
      totals: totals.flatMap(
        ({ memberId, memberName, count, sum, warnings = 0 }) =>
          count > 0 || warnings > 0
            ? [
                {
                  memberId,
                  memberName: memberName ?? memberNames.get(memberId) ?? null,
                  count,
                  sum,
                  warnings,
                },
              ]
            : [],
      ),
    };
  },
});

type RankingEvent = {
  recordedAt: number;
  memberId: string;
  guestId: string;
  score: number | "warning" | null;
};
function createRankingTotals() {
  const byMember = new Map<
    string,
    Map<string, { count: number; sum: number; warnings: number }>
  >();
  return {
    add({ memberId, guestId, score }: RankingEvent) {
      let guests = byMember.get(memberId);
      if (!guests) byMember.set(memberId, (guests = new Map()));
      if (score === null) {
        guests.delete(guestId);
        return;
      }
      const total = guests.get(guestId) ?? {
        count: 0,
        sum: 0,
        warnings: 0,
      };
      if (score === "warning") total.warnings++;
      else {
        total.count++;
        total.sum += score;
      }
      guests.set(guestId, total);
    },
    totals() {
      return [...byMember].flatMap(([memberId, guests]) => {
        if (!guests.size) return [];
        const total = {
          memberId,
          memberName: memberNames.get(memberId) ?? null,
          count: 0,
          sum: 0,
          warnings: 0,
        };
        for (const guest of guests.values()) {
          total.count += guest.count;
          total.sum += guest.sum;
          total.warnings += guest.warnings;
        }
        return [total];
      });
    },
  };
}
const windowEventFields = {
  recordedAt: v.number(),
  memberId: v.string(),
  guestId: v.id("ratingGuests"),
  score: v.union(v.number(), v.literal("warning"), v.null()),
};

export const rankingWindowEvents = internalQuery({
  args: {
    term: v.number(),
    ...rankingWindowFields,
    paginationOpts: paginationOptsValidator,
  },
  returns: v.object({
    events: v.array(v.object(windowEventFields)),
    cursor: v.union(v.string(), v.null()),
  }),
  handler: async (ctx, { term, startsAt, endsAt, paginationOpts }) => {
    const { page, isDone, continueCursor } = await ctx.db
      .query("deputyRatingEvents")
      .withIndex("by_term_and_recorded_at", (q) =>
        q.eq("term", term).gte("recordedAt", startsAt).lt("recordedAt", endsAt),
      )
      .paginate(paginationOpts);
    return {
      events: page.map(({ recordedAt, memberId, guestId, score }) => ({
        recordedAt,
        memberId,
        guestId,
        score,
      })),
      cursor: isDone ? null : continueCursor,
    };
  },
});

const siteUsageValidator = v.object({
  windowId: v.number(),
  windowOn: v.number(),
  revision: v.number(),
  limit: v.number(),
  vote: v.number(),
  warning: v.number(),
  confirmedAt: v.number(),
});

async function sendVotingUpdate(data: {
  publishedAt?: number;
  fullUntil?: number;
  siteUsage?: SiteUsageSnapshot;
}) {
  const origin = process.env.ASSEMBLY_PUBLISH_ORIGIN;
  const key = process.env.ASSEMBLY_CONTROL_KEY;
  if (!origin || !key) throw Error("Missing voting notification configuration");
  const response = await fetch(new URL("/api/assembly-time", origin), {
    method: "POST",
    redirect: "error",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  if (response.status !== 204) throw Error("Voting update notification failed");
}

// Only the transaction accepting the final action queues this notification.
export const notifyDailyLimit = internalAction({
  args: {
    fullUntil: v.number(),
    attempt: v.number(),
    siteUsage: v.optional(siteUsageValidator),
  },
  returns: v.null(),
  handler: async (ctx, { fullUntil, attempt, siteUsage }): Promise<null> => {
    if (Date.now() >= fullUntil) return null;
    try {
      await sendVotingUpdate({ fullUntil, siteUsage });
    } catch (error) {
      if (attempt >= 4) throw error;
      await ctx.scheduler.runAfter(
        5000 * 3 ** attempt,
        internal.ratings.notifyDailyLimit,
        {
          fullUntil,
          attempt: attempt + 1,
          ...(siteUsage && { siteUsage }),
        },
      );
    }
    return null;
  },
});

export const publishSnapshot = internalAction({
  args: {
    manual: v.optional(v.boolean()),
    force: v.optional(v.boolean()),
    siteUsage: v.optional(siteUsageValidator),
    planned: v.optional(
      v.object({
        slot: v.number(),
        next: v.union(v.number(), v.null()),
        revision: v.number(),
      }),
    ),
  },
  returns: v.union(v.null(), v.number()),
  handler: async (
    ctx,
    { force, planned, manual, siteUsage },
  ): Promise<null | number> => {
    const updatedAt = Date.now();
    if (manual) {
      const current = await ctx.runQuery(internal.ratings.publicationPlan, {});
      planned = { ...current, slot: updatedAt };
    }
    const intervalMinutes =
      process.env.ASSEMBLY_REFRESH_MINUTES === "60"
        ? 60
        : process.env.ASSEMBLY_REFRESH_MINUTES === "30"
          ? 30
          : 10;
    if (
      !planned &&
      (process.env.ASSEMBLY_CONTROL_KEY ||
        (!force && !publicationDue(updatedAt, intervalMinutes)))
    )
      return null;
    const origin = process.env.ASSEMBLY_PUBLISH_ORIGIN;
    const signingKey = process.env.ASSEMBLY_SIGNING_KEY ?? "";
    if (!origin || !signingKey)
      throw Error("Assembly snapshot publishing is not configured");
    const term = directory.term;
    async function publish(
      weekStart: number,
      archived: boolean,
    ): Promise<number | null> {
      const { windowRange, ...rows } = await ctx.runQuery(
        internal.ratings.snapshotRows,
        {
          term,
          weekStart,
          archived,
        },
      );

      const day = votingDay(rows.asOf);
      const daily = archived
        ? undefined
        : { ...day, totals: [] as AssemblySnapshot["totals"] };
      let votingWindow: AssemblySnapshot["votingWindow"] =
        windowRange === null ? null : undefined;
      if (windowRange) {
        // Read today's sessions once. A previous day's last session can be
        // published independently without carrying its votes into today.
        const overlaps = windowRange.endsAt > day.startsAt;
        const session = createRankingTotals();
        const today = createRankingTotals();
        let cursor: string | null = null;
        do {
          const page: { events: RankingEvent[]; cursor: string | null } =
            await ctx.runQuery(internal.ratings.rankingWindowEvents, {
              term,
              startsAt: overlaps
                ? Math.min(day.startsAt, windowRange.startsAt)
                : windowRange.startsAt,
              endsAt: overlaps
                ? rows.asOf + 1
                : Math.min(windowRange.endsAt, rows.asOf + 1),
              paginationOpts: { numItems: 512, cursor },
            });
          cursor = page.cursor;
          for (const event of page.events) {
            if (event.recordedAt >= day.startsAt) today.add(event);
            if (
              event.recordedAt >= windowRange.startsAt &&
              event.recordedAt < windowRange.endsAt
            )
              session.add(event);
          }
        } while (cursor !== null);
        votingWindow = { ...windowRange, totals: session.totals() };
        if (daily) daily.totals = today.totals();
      }
      const snapshot: AssemblySnapshot = {
        ...(daily && { daily }),
        ...rows,
        ...(votingWindow !== undefined && { votingWindow }),
        term,
        weekStart,
        archived,
        updatedAt,
        intervalMinutes,
        ...(planned
          ? {
              nextAt: planned.next,
              scheduleRevision: planned.revision,
              closingWeek:
                votingDay(planned.slot - 1).endsAt ===
                  assemblyVotingWeek(planned.slot - 1).endsAt &&
                (planned.next === null ||
                  planned.next > assemblyVotingWeek(planned.slot - 1).endsAt),
            }
          : {}),
      };
      const body = JSON.stringify(snapshot);
      const response = await fetch(
        new URL(snapshotUrl(term, weekStart, archived), origin),
        {
          method: "PUT",
          redirect: "error",
          headers: {
            "Content-Type": "application/json",
            "X-Assembly-Signature": await signSnapshot(body, signingKey),
          },
          body,
        },
      );
      if (!response.ok)
        throw Error(
          "Assembly snapshot publication failed (" + response.status + ")",
        );
      const { nextArchive } = await response.json();
      if (nextArchive !== null && !Number.isSafeInteger(nextArchive))
        throw Error("Invalid archive cursor");
      return nextArchive;
    }
    const slot = planned?.slot ?? Math.floor(updatedAt / 600000) * 600000;
    const current = assemblyVotingWeek(
      force || manual ? updatedAt : slot - 1,
    ).startsAt;
    const next = await publish(current, false);
    if (process.env.ASSEMBLY_CONTROL_KEY && (!manual || siteUsage)) {
      await sendVotingUpdate({
        ...(!manual && { publishedAt: updatedAt }),
        ...(siteUsage && { siteUsage }),
      }).catch(() => {
        console.error("Voting publication notification failed");
      });
    }
    if (manual) return updatedAt;
    if (next !== null && next < current) await publish(next, true);
    return null;
  },
});

export const backfillPublishedSums = internalMutation({
  args: { term: v.number() },
  returns: v.object({ scanned: v.number(), updated: v.number() }),
  handler: async (ctx, { term }) => {
    const results = await ctx.db
      .query("deputyRatingResults")
      .withIndex("by_term_week_and_deputy", (q) =>
        q.eq("term", term).eq("weekStart", undefined),
      )
      .collect();
    let updated = 0;
    for (const result of results) {
      if (result.sum !== undefined) continue;
      const known = publishedSum(result);
      if (known !== null) {
        await ctx.db.patch(result._id, { sum: known });
        updated += 1;
        continue;
      }
      const totals = await findTotals(ctx, term, result.memberId);
      if (totals?.count === result.count && totals.changedGuests.length === 0) {
        await ctx.db.patch(result._id, { sum: totals.sum });
        updated += 1;
      }
    }
    return { scanned: results.length, updated };
  },
});

const allowanceValidator = v.object({
  siteLimitRevision: v.optional(v.number()),
  siteLimitWindow: v.optional(v.number()),
  limits: v.optional(v.object({ vote: v.number(), warning: v.number() })),
  vote: v.number(),
  warning: v.number(),
  resetsAt: v.number(),
  full: v.boolean(),
  usedScores: v.optional(v.array(v.number())),
});

function siteUsageNow(
  row: Pick<
    Doc<"dailyVoting">,
    | "counterDay"
    | "counterWindow"
    | "control"
    | "siteLimit"
    | "vote"
    | "warning"
  > | null,
  now: number,
  day: ReturnType<typeof votingDay>,
  schedule: Pick<Control, "on" | "windowId"> | undefined = row?.control,
): SiteUsageSnapshot {
  const windowId = schedule?.windowId ?? 0;
  const windowOn = schedule?.on ?? 0;
  const current =
    row?.counterDay === day.endsAt && (row.counterWindow ?? 0) === windowId;
  const setting =
    windowOn === day.startsAt && row?.siteLimit?.windowId === windowId
      ? row.siteLimit
      : undefined;
  return {
    windowId,
    windowOn,
    revision: setting?.revision ?? 0,
    limit:
      setting?.limit ??
      configuredSiteLimit(
        now,
        process.env.ASSEMBLY_DAILY_LIMIT,
        process.env.ASSEMBLY_DAILY_LIMIT_OVERRIDE,
      ),
    vote: current ? (row.vote ?? 0) : 0,
    warning: current ? (row.warning ?? 0) : 0,
    confirmedAt: now,
  };
}

// The autumn clock change can split a single local schedule into two openings.
function activeRound(row: Doc<"dailyVoting"> | null, now: number) {
  const schedule = row?.control;
  if (!schedule || schedule.paused || schedule.on !== votingDay(now).startsAt)
    return null;
  const periods = windows(schedule, now);
  const index = periods.findIndex(
    ({ start, end }) => start <= now && now < end,
  );
  if (index < 0) return null;
  return { end: periods[index].end, key: row?.roundKeys?.[index] ?? null };
}

async function readDailyCounter(ctx: QueryCtx, expiresAt: number, key: string) {
  return {
    key,
    row: await ctx.db
      .query("dailyVoting")
      .withIndex("by_expiry_key", (q) =>
        q.eq("expiresAt", expiresAt).eq("key", key),
      )
      .unique(),
  };
}

function roundPrefix(round: NonNullable<ReturnType<typeof activeRound>>) {
  return round.key ? "round:" + round.key + ":" : "";
}

export const privateRatingBoard = internalQuery({
  args: { credentialHash: v.string(), now: v.number() },
  returns: v.object({
    endsAt: v.union(v.number(), v.null()),
    grades: v.array(v.object({ score: v.number(), memberId: v.string() })),
  }),
  handler: async (ctx, { credentialHash, now }): Promise<RatingBoard> => {
    if (now < singleUseRatingsStart) return { endsAt: null, grades: [] };
    const round = activeRound(await globalControl(ctx), now);
    if (!round) return { endsAt: null, grades: [] };
    const { row } = await readDailyCounter(
      ctx,
      votingDay(now).endsAt,
      roundPrefix(round) + "browser:" + credentialHash,
    );
    const scores = row?.usedScores ?? [];
    // A round that predates the grade rollout can have earlier votes without a grade slot.
    const members = scores.length ? row?.voted?.slice(-scores.length) : [];
    const grades = scores.flatMap((score, index) => {
      const memberId = members?.[index];
      return memberId ? [{ score, memberId }] : [];
    });
    return { endsAt: round.end, grades };
  },
});

async function dailyUsage(
  ctx: QueryCtx,
  credentialHash: string,
  networkKey: string,
  now: number,
  control?: Doc<"dailyVoting"> | null,
) {
  const day = votingDay(now);
  const expiresAt = day.endsAt;
  const row = control === undefined ? await globalControl(ctx) : control;
  const round = activeRound(row, now);
  const windowEnd = round?.end ?? expiresAt;
  const legacy = round !== null && round.key === null;
  const prefix = round ? roundPrefix(round) : "";
  const read = (key: string) => readDailyCounter(ctx, expiresAt, key);
  const [browser, network, global] = await Promise.all([
    round ? read(prefix + "browser:" + credentialHash) : { key: "", row: null },
    round ? read(prefix + "network:" + networkKey) : { key: "", row: null },
    row ? { key: "control", row } : read("all"),
  ]);
  const snapshot = siteUsageNow(
    global.row && global.key === "all"
      ? { ...global.row, counterDay: expiresAt }
      : global.row,
    now,
    day,
  );
  const limit = snapshot.limit;
  const used = snapshot.vote + snapshot.warning;
  const singleUse = now >= singleUseRatingsStart;
  const { vote, warning } = ratingLimitsAt(now, global.row?.limits);
  const usedScores = singleUse
    ? [...new Set([
        ...(browser.row?.usedScores ?? []),
        ...(network.row?.usedScores ?? []),
      ])]
    : undefined;
  function remaining(kind: "vote" | "warning") {
    return Math.max(
      0,
      (kind === "vote" ? vote : warning) -
        Math.max(browser.row?.[kind] ?? 0, network.row?.[kind] ?? 0),
    );
  }
  const allowance: Allowance = {
    ...(singleUse || global.row?.limits ? { limits: { vote, warning } } : {}),
    ...(usedScores && { usedScores }),
    vote: Math.min(
      remaining("vote"),
      usedScores ? singleUseRatingScores.length - usedScores.length : Infinity,
    ),
    warning: remaining("warning"),
    resetsAt: used >= limit ? expiresAt : windowEnd,
    full: used >= limit,
    ...(snapshot.revision && { siteLimitRevision: snapshot.revision }),
    ...(snapshot.windowId && { siteLimitWindow: snapshot.windowId }),
  };
  return {
    allowance,
    snapshot,
    legacy,
    dayStart: day.startsAt,
    windowEnd,
    alreadyInBrowser(kind: "vote" | "warning", id: string) {
      return (
        browser.row?.[kind === "vote" ? "voted" : "warned"]?.includes(id) ??
        false
      );
    },
    alreadyOnNetwork(kind: "vote" | "warning", id: string) {
      return (
        network.row?.[kind === "vote" ? "voted" : "warned"]?.includes(id) ??
        false
      );
    },
    async consume(writer: MutationCtx, choice: RatingChoice, id: string) {
      const kind = choice === "warning" ? "warning" : "vote";
      const scores =
        usedScores && choice !== "warning"
          ? [...usedScores, choice]
          : undefined;
      for (const entry of [browser, network, global]) {
        const { key, row } = entry;
        const list = kind === "vote" ? "voted" : "warned";
        const update = {
          ...(entry.key === "control"
            ? { counterDay: expiresAt, counterWindow: snapshot.windowId }
            : {}),
          vote: entry === global ? snapshot.vote : (row?.vote ?? 0),
          warning: entry === global ? snapshot.warning : (row?.warning ?? 0),
          ...(entry !== global ? { [list]: [...(row?.[list] ?? []), id] } : {}),
          ...(entry !== global && scores && choice !== "warning"
            ? { usedScores: [...(row?.usedScores ?? []), choice] }
            : {}),
        };
        update[kind]++;
        if (row) await writer.db.patch(row._id, update);
        else
          await writer.db.insert("dailyVoting", { key, expiresAt, ...update });
      }
      return {
        ...allowance,
        ...(scores && { usedScores: scores }),
        [kind]: allowance[kind] - 1,
        resetsAt: used + 1 >= limit ? expiresAt : windowEnd,
        full: used + 1 >= limit,
      };
    },
  };
}

export const cleanDailyVoting = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("dailyVoting")
      .withIndex("by_expiry_key", (q) => q.lte("expiresAt", Date.now()))
      .take(256);
    for (const row of rows) await ctx.db.delete(row._id);
    if (rows.length === 256)
      await ctx.scheduler.runAfter(0, internal.ratings.cleanDailyVoting, {});
    return null;
  },
});

const privateRatingValidator = v.object({
  registered: v.boolean(),
  score: v.union(v.number(), v.null()),
  nextVoteAt: v.union(v.number(), v.null()),
  nextWarningAt: v.union(v.number(), v.null()),
});

export const privateRating = internalQuery({
  args: {
    ...target,
    credentialHash: v.string(),
    now: v.number(),
    cooldownFor: v.optional(v.union(v.literal("vote"), v.literal("warning"))),
    networkKey: v.string(),
  },
  returns: v.object({
    rating: privateRatingValidator,
    allowance: allowanceValidator,
    cooldown: v.union(
      v.null(),
      v.object({
        source: v.union(v.literal("browser"), v.literal("network")),
        remainingMs: v.number(),
      }),
    ),
  }),
  handler: async (
    ctx,
    { term, memberId, credentialHash, now, cooldownFor, networkKey },
  ): Promise<{
    rating: PrivateRating;
    allowance: Allowance;
    cooldown: RatingCooldown | null;
  }> => {
    const week = assemblyVotingWeek(now);
    const guest = await findGuest(ctx, credentialHash);
    const usage = await dailyUsage(ctx, credentialHash, networkKey, now);
    const { weekly, nextVoteAt, nextWarningAt } = await guestRatingCooldowns(
      ctx,
      { term, memberId },
      guest?._id,
      week,
      usage,
    );
    const state = {
      registered: !!guest,
      score: weekly?.score ?? null,
      nextVoteAt,
      nextWarningAt,
    };
    const { allowance } = usage;
    if (!cooldownFor) return { rating: state, allowance, cooldown: null };

    const browser =
      (cooldownFor === "warning" ? state.nextWarningAt : state.nextVoteAt) ??
      now;
    const networkExpiresAt = usage.alreadyOnNetwork(cooldownFor, memberId)
      ? usage.windowEnd
      : now;
    const later = Math.max(browser, networkExpiresAt);
    return {
      rating: state,
      allowance,
      cooldown:
        later > now
          ? {
              source: networkExpiresAt > browser ? "network" : "browser",
              remainingMs: later - now,
            }
          : null,
    };
  },
});

export const allowGuestCheck = internalMutation({
  args: {},
  returns: v.union(
    v.object({ ok: v.literal(true), retryAfter: v.optional(v.number()) }),
    v.object({ ok: v.literal(false), retryAfter: v.number() }),
  ),
  handler: (ctx) => limiter.limit(ctx, "guestChecks"),
});

// Keep the handler for jobs queued before daily quotas replaced per-vote cleanup.
export const expireNetworkCooldown = internalMutation({
  args: { cooldownId: v.id("ratingNetworkCooldowns") },
  returns: v.null(),
  handler: async (ctx, { cooldownId }) => {
    const cooldown = await ctx.db.get("ratingNetworkCooldowns", cooldownId);
    if (cooldown && cooldown.expiresAt <= Date.now()) {
      await ctx.db.delete("ratingNetworkCooldowns", cooldownId);
    }
    return null;
  },
});

export const saveRating = internalMutation({
  args: {
    ...target,
    credentialHash: v.string(),
    score: v.union(v.number(), v.literal("warning"), v.null()),
    verifiedChallenge: v.optional(v.object({ hash: v.optional(v.string()) })),
    networkKey: v.string(),
  },
  returns: v.union(
    v.object({
      status: v.literal("ok"),
      recordedAt: v.optional(v.number()),
      rating: privateRatingValidator,
      allowance: allowanceValidator,
    }),
    v.object({
      status: v.literal("daily-limit"),
      allowance: allowanceValidator,
      retryAt: v.optional(v.number()),
    }),
    v.object({
      status: v.literal("score-used"),
      allowance: allowanceValidator,
    }),
    v.object({ status: v.literal("cooldown"), nextVoteAt: v.number() }),
    v.object({ status: v.literal("network-cooldown"), nextVoteAt: v.number() }),
    v.object({ status: v.literal("limited"), retryAfter: v.number() }),
    v.object({
      status: v.union(
        v.literal("challenge"),
        v.literal("invalid"),
        v.literal("unavailable"),
      ),
    }),
  ),
  handler: async (
    ctx,
    { term, memberId, credentialHash, score, verifiedChallenge, networkKey },
  ): Promise<RatingResponse> => {
    const now = Date.now();
    const control = await globalControl(ctx);
    if (!control?.control) return { status: "unavailable" };
    const window = statusAt(control.control, now);
    if (!window.open) return { status: "unavailable" };
    const week = assemblyVotingWeek(now);
    const weekStart = week.startsAt;
    if (
      !isCurrentDeputy(term, memberId) ||
      (score !== null && score !== "warning" && !isRatingScore(score, now))
    ) {
      return { status: "invalid" };
    }

    const guest = await findGuest(ctx, credentialHash);
    if (!guest) {
      if (!verifiedChallenge || score === null) return { status: "challenge" };
      const challengeHash = verifiedChallenge.hash;
      if (challengeHash) {
        const used = await ctx.db
          .query("ratingGuests")
          .withIndex("by_challenge", (q) =>
            q.eq("challengeHash", challengeHash),
          )
          .first();
        if (used) return { status: "challenge" };
      }
    } else {
      const limit = await limiter.limit(ctx, "guestWrites", { key: guest._id });
      if (!limit.ok)
        return {
          status: "limited",
          retryAfter: Math.ceil(limit.retryAfter / 1000),
        };
    }

    const usage = await dailyUsage(
      ctx,
      credentialHash,
      networkKey,
      now,
      control,
    );
    const {
      weekly: oldRating,
      nextVoteAt,
      nextWarningAt,
    } = await guestRatingCooldowns(
      ctx,
      { term, memberId },
      guest?._id,
      week,
      usage,
    );
    const cooldown = score === "warning" ? nextWarningAt : nextVoteAt;
    if (score !== null && cooldown !== null) {
      return { status: "cooldown", nextVoteAt: cooldown };
    }

    let allowance = usage.allowance;
    const expiresAt = usage.windowEnd;
    if (score !== null) {
      const kind = score === "warning" ? "warning" : "vote";
      if (usage.alreadyOnNetwork(kind, memberId))
        return { status: "network-cooldown", nextVoteAt: expiresAt };
      if (allowance.full || !allowance[kind])
        return {
          status: "daily-limit",
          allowance,
          ...(allowance.full && { retryAt: window.until }),
        };
      if (typeof score === "number" && allowance.usedScores?.includes(score))
        return { status: "score-used", allowance };
      allowance = await usage.consume(ctx, score, memberId);
      if (allowance.full && process.env.ASSEMBLY_CONTROL_KEY)
        await ctx.scheduler.runAfter(2000, internal.ratings.notifyDailyLimit, {
          fullUntil: allowance.resetsAt,
          attempt: 0,
          siteUsage: { ...usage.snapshot, [kind]: usage.snapshot[kind] + 1 },
        });
    }

    const guestId =
      guest?._id ??
      (await ctx.db.insert("ratingGuests", {
        credentialHash,
        challengeHash: verifiedChallenge?.hash,
      }));
    if (!guest) {
      await limiter.limit(ctx, "guestWrites", { key: guestId });
    }
    const previousCount = oldRating?.voteCount ?? 0;
    const previousSum = oldRating?.voteSum ?? 0;
    const previousWarnings = oldRating?.warnings ?? 0;
    const isVote = typeof score === "number";
    const lastScore = score === "warning" ? (oldRating?.score ?? null) : score;
    const lastVotedAt = isVote ? now : oldRating?.lastVotedAt;
    const lastWarningAt =
      score === "warning" ? now : (oldRating?.lastWarningAt ?? null);
    const rating = {
      registered: true,
      score: lastScore,
      nextVoteAt: isVote ? expiresAt : nextVoteAt,
      nextWarningAt: score === "warning" ? expiresAt : nextWarningAt,
    };
    if (score === null && previousCount === 0 && previousWarnings === 0)
      return { status: "ok", rating, allowance };

    const points = isVote ? score : 0;
    const countChange = score === null ? -previousCount : Number(isVote);
    const sumChange = score === null ? -previousSum : points;
    const warningsChange =
      score === null ? -previousWarnings : Number(score === "warning");
    const guestUpdate = {
      score: lastScore,
      warnings: previousWarnings + warningsChange,
      lastVotedAt,
      lastWarningAt,
      voteCount: previousCount + countChange,
      voteSum: previousSum + sumChange,
    };
    if (oldRating) await ctx.db.patch(oldRating._id, guestUpdate);
    else
      await ctx.db.insert("deputyRatings", {
        term,
        memberId,
        weekStart,
        guestId,
        ...guestUpdate,
      });

    await ctx.db.insert("deputyRatingEvents", {
      term,
      memberId,
      weekStart,
      guestId,
      score,
      recordedAt: now,
    });

    const totals = await findTotals(ctx, term, memberId, weekStart);
    const count = (totals?.count ?? 0) + countChange;
    const sum = (totals?.sum ?? 0) + sumChange;
    const warnings = (totals?.warnings ?? 0) + warningsChange;
    const changedGuests = totals?.changedGuests ?? [];
    if (
      countChange !== 0 &&
      changedGuests.length < minimumChangedGuests &&
      !changedGuests.includes(guestId)
    ) {
      changedGuests.push(guestId);
    }
    let publicationScheduled = totals?.publicationScheduled ?? false;
    if (
      count < minimumPublishedRatings &&
      (totals?.count ?? 0) >= minimumPublishedRatings
    ) {
      const published = await findResult(ctx, term, memberId, weekStart);
      if (published) await ctx.db.delete(published._id);
    }
    if (
      !publicationScheduled &&
      count >= minimumPublishedRatings &&
      changedGuests.length >= minimumChangedGuests
    ) {
      const published = await findResult(ctx, term, memberId, weekStart);
      await ctx.scheduler.runAfter(
        published ? publicationDelay : 0,
        internal.ratings.publishResult,
        { term, memberId, weekStart },
      );
      publicationScheduled = true;
    }

    const update = {
      memberName: totals?.memberName ?? memberNames.get(memberId),
      count,
      sum,
      warnings,
      changedGuests,
      publicationScheduled,
    };
    if (totals) await ctx.db.patch(totals._id, update);
    else
      await ctx.db.insert("deputyRatingTotals", {
        term,
        memberId,
        weekStart,
        ...update,
      });
    return { status: "ok", rating, allowance, recordedAt: now };
  },
});

export const publishResult = internalMutation({
  // Scheduled publications from before weekly voting have no weekStart.
  args: { ...target, ...votingWeek },
  returns: v.null(),
  handler: async (ctx, { term, memberId, weekStart }) => {
    const totals = await findTotals(ctx, term, memberId, weekStart);
    if (!totals?.publicationScheduled) return null;

    const { count, sum, changedGuests } = totals;
    if (
      count < minimumPublishedRatings ||
      changedGuests.length < minimumChangedGuests
    ) {
      await ctx.db.patch(totals._id, { publicationScheduled: false });
      return null;
    }

    const average = roundedAverage(sum, count);
    const published = await findResult(ctx, term, memberId, weekStart);
    if (!published)
      await ctx.db.insert("deputyRatingResults", {
        term,
        memberId,
        weekStart,
        count,
        average,
        sum,
      });
    else if (published.count !== count || published.sum !== sum) {
      await ctx.db.patch(published._id, { count, average, sum });
    }
    await ctx.db.patch(totals._id, {
      publicationScheduled: false,
      changedGuests: [],
    });
    return null;
  },
});

// Keep the global row outside the expiry sweep. Its counters roll over lazily
// at Belgrade midnight. Reading it in the vote transaction serializes pauses
// against in-flight submissions without another per-vote database lookup.
const permanent = Number.MAX_SAFE_INTEGER;
function globalControl(ctx: QueryCtx) {
  return ctx.db
    .query("dailyVoting")
    .withIndex("by_expiry_key", (q) =>
      q.eq("expiresAt", permanent).eq("key", "control"),
    )
    .unique();
}
type Control = NonNullable<Doc<"dailyVoting">["control"]>;
// Manual publications reuse the scheduled metadata without consuming or
// replenishing an automatic slot, cancelling a job, or opening voting.
export const publicationPlan = internalQuery({
  args: {},
  returns: v.object({
    next: v.union(v.number(), v.null()),
    revision: v.number(),
  }),
  handler: async (ctx) => {
    const control = (await globalControl(ctx))?.control;
    if (!control) throw Error("Missing voting schedule");
    return { next: control.next, revision: control.revision };
  },
});
export const changeLimits = internalMutation({
  args: { vote: v.number(), warning: v.number(), revision: v.number() },
  returns: siteUsageValidator,
  handler: async (ctx, limits) => {
    if (
      !validLimits(limits) ||
      !Number.isSafeInteger(limits.revision) ||
      limits.revision < 0
    )
      throw Error("Invalid limits");
    const row = await globalControl(ctx);
    if (!row) throw Error("Missing voting schedule");
    const now = Date.now();
    if (row.limits && row.limits.revision >= limits.revision) {
      if (
        row.limits.revision === limits.revision &&
        row.limits.vote === limits.vote &&
        row.limits.warning === limits.warning
      )
        return siteUsageNow(row, now, votingDay(now));
      throw Error("Outdated limits");
    }
    await ctx.db.patch(row._id, { limits: { ...limits, setAt: now } });
    return siteUsageNow(row, now, votingDay(now));
  },
});
export const changeSiteLimit = internalMutation({
  args: { limit: v.number(), revision: v.number(), windowId: v.number() },
  returns: v.object({
    revision: v.number(),
    applied: v.boolean(),
    siteUsage: siteUsageValidator,
  }),
  handler: async (ctx, { limit, revision, windowId }) => {
    if (
      !validSiteLimit(limit) ||
      !Number.isSafeInteger(revision) ||
      revision < 1 ||
      !validSiteLimit(windowId)
    )
      throw Error("Invalid site-wide limit");
    const row = await globalControl(ctx);
    if (!row?.control) throw Error("Missing voting schedule");
    const now = Date.now();
    const day = votingDay(now);
    const current = siteUsageNow(row, now, day);
    if (windowId !== current.windowId || row.control.on !== day.startsAt)
      return { revision, applied: false, siteUsage: current };
    if (revision < current.revision) throw Error("Outdated site-wide limit");
    if (revision === current.revision) {
      if (current.limit !== limit) throw Error("Outdated site-wide limit");
      return { revision, applied: true, siteUsage: current };
    }
    const siteLimit = { windowId, revision, limit };
    await ctx.db.patch(row._id, { siteLimit });
    return {
      revision,
      applied: true,
      siteUsage: { ...current, revision, limit },
    };
  },
});
const scheduleArgs = {
  on: v.number(),
  start: v.number(),
  end: v.number(),
  paused: v.boolean(),
  revision: v.number(),
  publicationInterval: v.optional(v.literal(extendedRefreshMinutes)),
};
const resultValidator = v.object({
  ...scheduleArgs,
  refreshMinutes: v.optional(v.number()),
  windowId: v.number(),
  next: v.union(v.number(), v.null()),
  used: v.number(),
  day: v.number(),
  siteUsage: siteUsageValidator,
});
function summary(c: Control) {
  const { on, start, end, paused, revision, next, used, day } = c;
  return {
    on: on ?? 0,
    windowId: c.windowId ?? 0,
    start,
    end,
    paused,
    ...(c.publicationInterval && {
      publicationInterval: c.publicationInterval,
    }),
    ...(c.refreshMinutes !== undefined && { refreshMinutes: c.refreshMinutes }),
    revision,
    next,
    used,
    day,
  };
}
async function plan(
  ctx: MutationCtx,
  id: Id<"dailyVoting">,
  schedule: Schedule,
  revision: number,
  used: number,
  siteUsage: SiteUsageSnapshot,
  publishSlot: number | null,
  fixedSlot = false,
) {
  const now = siteUsage.confirmedAt;
  const publish =
    publishSlot !== null && (used < publicationLimit || fixedSlot);
  if (publish) used++;
  const anchor =
    publishSlot !== null && now - publishSlot < 60000 ? publishSlot : now;
  const next = nextSlot(schedule, anchor, used);
  const job =
    next === null
      ? undefined
      : await ctx.scheduler.runAt(next, internal.ratings.publicationTick, {
          revision,
          slot: next,
        });
  const control: Control = {
    ...schedule,
    windowId: siteUsage.windowId,
    revision,
    day: votingDay(now).startsAt,
    used,
    next,
    ...(job ? { job } : {}),
  };
  await ctx.db.patch(id, { control });
  if (publish && publishSlot !== null)
    await ctx.scheduler.runAfter(0, internal.ratings.publishSnapshot, {
      planned: { slot: publishSlot, next, revision },
      siteUsage,
    });
  return summary(control);
}

export const changeSchedule = internalMutation({
  args: {
    ...scheduleArgs,
    refreshMinutes: v.optional(v.union(v.number(), v.null())),
  },
  returns: resultValidator,
  handler: async (
    ctx,
    { on, start, end, paused, revision, publicationInterval, refreshMinutes },
  ): Promise<ReturnType<typeof summary> & { siteUsage: SiteUsageSnapshot }> => {
    const schedule: Schedule = { on, start, end, paused };
    if (
      !validSchedule(schedule) ||
      (refreshMinutes != null && !validRefreshMinutes(refreshMinutes)) ||
      (on !== 0 && votingDay(on).startsAt !== on) ||
      !Number.isSafeInteger(revision) ||
      revision < 0
    )
      throw Error("Invalid schedule");
    const now = Date.now(),
      day = votingDay(now),
      row = await globalControl(ctx);
    if (!row) {
      // Bootstrap once, preserving today's pre-migration allowance and reserving
      // every legacy ten-minute publication that could already have run.
      if (
        start !== defaultSchedule.start ||
        end !== defaultSchedule.end ||
        paused ||
        refreshMinutes !== undefined
      )
        throw Error("Initialize the voting schedule first");
      const old = await ctx.db
        .query("dailyVoting")
        .withIndex("by_expiry_key", (q) =>
          q.eq("expiresAt", day.endsAt).eq("key", "all"),
        )
        .unique();
      const initial = {
        key: "control",
        expiresAt: permanent,
        counterDay: day.endsAt,
        vote: old?.vote ?? 0,
        warning: old?.warning ?? 0,
      };
      const id = await ctx.db.insert("dailyVoting", initial);
      const minute = (belgradeTimeAsUtc(now) % 86400000) / 60000;
      const used = Math.min(
        publicationLimit,
        Math.max(0, Math.floor((minute - defaultSchedule.start) / 10)),
      );
      const siteUsage = siteUsageNow(initial, now, day, schedule);
      return {
        ...(await plan(ctx, id, schedule, revision, used, siteUsage, null)),
        siteUsage,
      };
    }
    const old = row.control!;
    const sameHours = on === old.on && start === old.start && end === old.end;
    const sameWindow = sameHours && paused === old.paused;
    if (refreshMinutes !== undefined && !sameWindow)
      throw Error("Cannot change voting hours and refresh interval together");
    if (
      revision === old.revision &&
      sameWindow &&
      (refreshMinutes === undefined ||
        refreshMinutes === (old.refreshMinutes ?? null))
    )
      return { ...summary(old), siteUsage: siteUsageNow(row, now, day) };
    if (revision <= old.revision) throw Error("Outdated schedule");
    if (old.job) {
      const job = await ctx.db.system.get(old.job);
      if (job?.state.kind === "pending") await ctx.scheduler.cancel(old.job);
    }
    const used = old.day === day.startsAt ? old.used : 0;
    const extending = extendsVotingSchedule(old, schedule);
    const adoptingInterval =
      !!publicationInterval && sameWindow && !old.publicationInterval;
    if (extending || adoptingInterval || (sameHours && old.publicationInterval))
      schedule.publicationInterval = extendedRefreshMinutes;
    const customInterval =
      refreshMinutes === undefined ? old.refreshMinutes : refreshMinutes;
    if (customInterval != null) schedule.refreshMinutes = customInterval;
    if (adoptingInterval || refreshMinutes !== undefined) {
      const siteUsage = siteUsageNow(row, now, day);
      // A publication already due keeps its slot even if the interval changes.
      const overdue =
        refreshMinutes !== undefined && old.next !== null && old.next <= now
          ? old.next
          : null;
      return {
        ...(await plan(
          ctx,
          row._id,
          schedule,
          revision,
          used,
          siteUsage,
          overdue,
          !!fixedRefreshMinutes(old),
        )),
        siteUsage,
      };
    }
    const current = activeRound(row, now);
    const oldPeriods = extending ? windows(old, on) : [];
    const roundKeys = windows(schedule, on).map(({ start, end }, index) => {
      if (current && start <= now && now < end) return current.key;
      // At the old closing time an extension can keep the key even when writes
      // have already stopped. The repeated autumn hour can have two keys.
      const previous = oldPeriods.findLastIndex(
        (period) =>
          period.end > start &&
          period.start < end &&
          period.start <= Math.max(start, now),
      );
      return previous < 0
        ? revision + ":" + index
        : (row.roundKeys?.[previous] ?? null);
    });
    const previousRanking = latestRankingWindow(row, now);
    const nextRanking = startedRankingWindow(schedule, now);
    const nextStarted =
      nextRanking && nextRanking.endsAt > now ? nextRanking : undefined;
    const extendingRanking =
      extending &&
      nextStarted &&
      previousRanking &&
      nextStarted.startsAt < previousRanking.endsAt;
    const continuing =
      nextStarted &&
      previousRanking &&
      (previousRanking.endsAt > now || extendingRanking);
    const lastRankingWindow =
      previousRanking && !continuing && previousRanking.startsAt < now
        ? { ...previousRanking, endsAt: Math.min(previousRanking.endsAt, now) }
        : row.lastRankingWindow;
    const rankingWindowStart = nextStarted
      ? {
          nominal: nextStarted.startsAt,
          actual: continuing
            ? previousRanking.startsAt
            : Math.max(nextStarted.startsAt, lastRankingWindow?.endsAt ?? 0),
        }
      : undefined;
    await ctx.db.patch(row._id, {
      roundKeys,
      lastRankingWindow,
      rankingWindowStart,
    });
    const closing = !!current && !statusAt(schedule, now).open;
    // A superseded closing job should leave its slot for the extended round.
    const overdue =
      old.next !== null &&
      old.next <= now &&
      !(extendingRanking && old.next === previousRanking.endsAt)
        ? old.next
        : null;
    const windowId = votingWindowId(old, schedule, now, revision);
    const siteUsage = siteUsageNow(row, now, day, { on, windowId });
    const result = await plan(
      ctx,
      row._id,
      schedule,
      revision,
      used,
      siteUsage,
      overdue ?? (closing ? now : null),
    );
    return { ...result, siteUsage };
  },
});

export const publicationTick = internalMutation({
  args: { revision: v.number(), slot: v.number() },
  returns: v.null(),
  handler: async (ctx, { revision, slot }): Promise<null> => {
    const row = await globalControl(ctx),
      c = row?.control;
    if (!row || !c || !c.on || c.revision !== revision || c.next !== slot)
      return null;
    const now = Date.now(),
      day = votingDay(now),
      used = c.day === day.startsAt ? c.used : 0;
    await plan(
      ctx,
      row._id,
      {
        on: c.on,
        start: c.start,
        end: c.end,
        paused: c.paused,
        ...(c.publicationInterval && {
          publicationInterval: c.publicationInterval,
        }),
        ...(c.refreshMinutes !== undefined && {
          refreshMinutes: c.refreshMinutes,
        }),
      },
      revision,
      used,
      siteUsageNow(row, now, day),
      slot,
      !!fixedRefreshMinutes(c),
    );
    return null;
  },
});
