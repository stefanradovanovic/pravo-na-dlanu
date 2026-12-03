import { signSnapshot } from "../src/lib/assembly-signature";
import {
  defaultSchedule,
  nextSlot,
  publicationLimit,
  statusAt,
  validSchedule,
  type Schedule,
} from "../src/lib/live-voting";
import { publicationDue } from "../src/lib/assembly-voting-hours";
import { MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import {
  snapshotUrl,
  type AssemblySnapshot,
} from "../src/lib/assembly-snapshot";
import { v } from "convex/values";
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
  dailyLimits,
  validLimits,
  type Allowance,
  type PrivateRating,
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

function findGuest(ctx: QueryCtx, credentialHash: string) {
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
  now: number,
) {
  const [weekly, legacy] = guestId
    ? await Promise.all([
        findRating(ctx, term, memberId, guestId, week.startsAt),
        week.startsAt === rolloutWeekStart
          ? findRating(ctx, term, memberId, guestId)
          : null,
      ])
    : [null, null];
  const { vote, warning } = legacyLastActions(legacy);
  const day = votingDay(now);
  const available = (...times: (number | null | undefined)[]) =>
    times.some((time) => time != null && time >= day.startsAt)
      ? day.endsAt
      : null;
  return {
    weekly,
    nextVoteAt: available(weekly?.lastVotedAt, vote),
    nextWarningAt: available(weekly?.lastWarningAt, warning),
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
    return {
      // Capture the read transaction, which can start after the publishing action.
      asOf: Date.now(),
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

// Only the transaction accepting the final action queues this notification.
// Enforcement stays transactional even while Cloudflare is unreachable.
export const notifyDailyLimit = internalAction({
  args: { fullUntil: v.number(), attempt: v.number() },
  returns: v.null(),
  handler: async (ctx, { fullUntil, attempt }): Promise<null> => {
    if (Date.now() >= fullUntil) return null;
    const origin = process.env.ASSEMBLY_PUBLISH_ORIGIN;
    const key = process.env.ASSEMBLY_CONTROL_KEY;
    if (!origin || !key)
      throw Error("Missing voting notification configuration");
    try {
      const response = await fetch(new URL("/api/assembly-time", origin), {
        method: "POST",
        redirect: "error",
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ fullUntil }),
      });
      if (response.status !== 204)
        throw Error("Daily limit notification failed");
    } catch (error) {
      if (attempt >= 4) throw error;
      await ctx.scheduler.runAfter(
        5000 * 3 ** attempt,
        internal.ratings.notifyDailyLimit,
        {
          fullUntil,
          attempt: attempt + 1,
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
    planned: v.optional(
      v.object({
        slot: v.number(),
        next: v.union(v.number(), v.null()),
        revision: v.number(),
      }),
    ),
  },
  returns: v.union(v.null(), v.number()),
  handler: async (ctx, { force, planned, manual }): Promise<null | number> => {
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
      const rows = await ctx.runQuery(internal.ratings.snapshotRows, {
        term,
        weekStart,
        archived,
      });
      const snapshot: AssemblySnapshot = {
        ...rows,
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
  limits: v.optional(v.object({ vote: v.number(), warning: v.number() })),
  vote: v.number(),
  warning: v.number(),
  resetsAt: v.number(),
  full: v.boolean(),
});

async function dailyUsage(
  ctx: QueryCtx,
  credentialHash: string,
  networkKey: string,
  now: number,
  control?: Doc<"dailyVoting"> | null,
) {
  const expiresAt = votingDay(now).endsAt;
  const read = async (key: string) => ({
    key,
    row: await ctx.db
      .query("dailyVoting")
      .withIndex("by_expiry_key", (q) =>
        q.eq("expiresAt", expiresAt).eq("key", key),
      )
      .unique(),
  });
  const [browser, network, global] = await Promise.all([
    read("browser:" + credentialHash),
    read("network:" + networkKey),
    (async () => {
      const row = control === undefined ? await globalControl(ctx) : control;
      if (!row) return read("all");
      return {
        key: "control",
        row:
          row.counterDay === expiresAt ? row : { ...row, vote: 0, warning: 0 },
      };
    })(),
  ]);
  const defaultLimit = Number(process.env.ASSEMBLY_DAILY_LIMIT ?? 3000);
  const override = process.env.ASSEMBLY_DAILY_LIMIT_OVERRIDE?.match(
    /^(\d{4}-\d{2}-\d{2}):(\d+)$/,
  );
  const limit =
    override &&
    defaultLimit > 0 &&
    override[1] === new Date(belgradeTimeAsUtc(now)).toISOString().slice(0, 10)
      ? Number(override[2])
      : defaultLimit;
  if (!Number.isSafeInteger(limit) || limit < 0)
    throw Error("Invalid daily voting limit");
  const used = (global.row?.vote ?? 0) + (global.row?.warning ?? 0);
  const limits = global.row?.limits;
  function remaining(kind: "vote" | "warning") {
    return Math.max(
      0,
      (limits ?? dailyLimits)[kind] -
        Math.max(browser.row?.[kind] ?? 0, network.row?.[kind] ?? 0),
    );
  }
  const allowance = {
    ...(limits
      ? { limits: { vote: limits.vote, warning: limits.warning } }
      : {}),
    vote: remaining("vote"),
    warning: remaining("warning"),
    resetsAt: expiresAt,
    full: used >= limit,
  };
  return {
    allowance,
    alreadyOnNetwork(kind: "vote" | "warning", id: string) {
      return (
        network.row?.[kind === "vote" ? "voted" : "warned"]?.includes(id) ??
        false
      );
    },
    async consume(writer: MutationCtx, kind: "vote" | "warning", id: string) {
      for (const entry of [browser, network, global]) {
        const { key, row } = entry;
        const list = kind === "vote" ? "voted" : "warned";
        const update = {
          ...(entry.key === "control" ? { counterDay: expiresAt } : {}),
          vote: row?.vote ?? 0,
          warning: row?.warning ?? 0,
          ...(entry === network
            ? { [list]: [...(row?.[list] ?? []), id] }
            : {}),
        };
        update[kind]++;
        if (row) await writer.db.patch(row._id, update);
        else
          await writer.db.insert("dailyVoting", { key, expiresAt, ...update });
      }
      return {
        ...allowance,
        [kind]: allowance[kind] - 1,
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
    const { weekly, nextVoteAt, nextWarningAt } = await guestRatingCooldowns(
      ctx,
      { term, memberId },
      guest?._id,
      week,
      now,
    );
    const state = {
      registered: !!guest,
      score: weekly?.score ?? null,
      nextVoteAt,
      nextWarningAt,
    };
    const usage = await dailyUsage(ctx, credentialHash, networkKey, now);
    const { allowance } = usage;
    if (!cooldownFor) return { rating: state, allowance, cooldown: null };

    const browser =
      (cooldownFor === "warning" ? state.nextWarningAt : state.nextVoteAt) ??
      now;
    const networkExpiresAt = usage.alreadyOnNetwork(cooldownFor, memberId)
      ? allowance.resetsAt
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
    if (!control?.control || !statusAt(control.control, now).open)
      return { status: "unavailable" };
    const week = assemblyVotingWeek(now);
    const weekStart = week.startsAt;
    if (
      !isCurrentDeputy(term, memberId) ||
      (score !== null && score !== "warning" && !isRatingScore(score))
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

    const {
      weekly: oldRating,
      nextVoteAt,
      nextWarningAt,
    } = await guestRatingCooldowns(
      ctx,
      { term, memberId },
      guest?._id,
      week,
      now,
    );
    const cooldown = score === "warning" ? nextWarningAt : nextVoteAt;
    if (score !== null && cooldown !== null) {
      return { status: "cooldown", nextVoteAt: cooldown };
    }

    const usage = await dailyUsage(
      ctx,
      credentialHash,
      networkKey,
      now,
      control,
    );
    let allowance = usage.allowance;
    const expiresAt = allowance.resetsAt;
    if (score !== null) {
      const kind = score === "warning" ? "warning" : "vote";
      if (usage.alreadyOnNetwork(kind, memberId))
        return { status: "network-cooldown", nextVoteAt: expiresAt };
      if (allowance.full || !allowance[kind])
        return { status: "daily-limit", allowance };
      allowance = await usage.consume(ctx, kind, memberId);
      if (allowance.full && process.env.ASSEMBLY_CONTROL_KEY)
        await ctx.scheduler.runAfter(2000, internal.ratings.notifyDailyLimit, {
          fullUntil: allowance.resetsAt,
          attempt: 0,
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
  returns: v.null(),
  handler: async (ctx, limits) => {
    if (
      !validLimits(limits) ||
      !Number.isSafeInteger(limits.revision) ||
      limits.revision < 0
    )
      throw Error("Invalid limits");
    const row = await globalControl(ctx);
    if (!row) throw Error("Missing voting schedule");
    if (row.limits && row.limits.revision >= limits.revision) {
      if (
        row.limits.revision === limits.revision &&
        row.limits.vote === limits.vote &&
        row.limits.warning === limits.warning
      )
        return null;
      throw Error("Outdated limits");
    }
    await ctx.db.patch(row._id, { limits });
    return null;
  },
});
const scheduleArgs = {
  on: v.number(),
  start: v.number(),
  end: v.number(),
  paused: v.boolean(),
  revision: v.number(),
};
const resultValidator = v.object({
  ...scheduleArgs,
  next: v.union(v.number(), v.null()),
  used: v.number(),
  day: v.number(),
});
function summary(c: Control) {
  const { on, start, end, paused, revision, next, used, day } = c;
  return { on: on ?? 0, start, end, paused, revision, next, used, day };
}
async function plan(
  ctx: MutationCtx,
  id: Id<"dailyVoting">,
  schedule: Schedule,
  revision: number,
  used: number,
  now: number,
  publishSlot: number | null,
) {
  const publish = publishSlot !== null && used < publicationLimit;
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
    });
  return summary(control);
}

export const changeSchedule = internalMutation({
  args: scheduleArgs,
  returns: resultValidator,
  handler: async (
    ctx,
    { on, start, end, paused, revision },
  ): Promise<ReturnType<typeof summary>> => {
    const schedule = { on, start, end, paused };
    if (
      !validSchedule(schedule) ||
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
        paused
      )
        throw Error("Initialize the voting schedule first");
      const old = await ctx.db
        .query("dailyVoting")
        .withIndex("by_expiry_key", (q) =>
          q.eq("expiresAt", day.endsAt).eq("key", "all"),
        )
        .unique();
      const id = await ctx.db.insert("dailyVoting", {
        key: "control",
        expiresAt: permanent,
        counterDay: day.endsAt,
        vote: old?.vote ?? 0,
        warning: old?.warning ?? 0,
      });
      const minute = (belgradeTimeAsUtc(now) % 86400000) / 60000;
      const used = Math.min(
        publicationLimit,
        Math.max(0, Math.floor((minute - defaultSchedule.start) / 10)),
      );
      return plan(ctx, id, schedule, revision, used, now, null);
    }
    const old = row.control!;
    if (
      revision === old.revision &&
      on === old.on &&
      start === old.start &&
      end === old.end &&
      paused === old.paused
    )
      return summary(old);
    if (revision <= old.revision) throw Error("Outdated schedule");
    if (old.job) {
      const job = await ctx.db.system.get(old.job);
      if (job?.state.kind === "pending") await ctx.scheduler.cancel(old.job);
    }
    const used = old.day === day.startsAt ? old.used : 0;
    const closing = statusAt(old, now).open && !statusAt(schedule, now).open;
    const overdue = old.next !== null && old.next <= now ? old.next : null;
    return plan(
      ctx,
      row._id,
      schedule,
      revision,
      used,
      now,
      overdue ?? (closing ? now : null),
    );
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
      used = c.day === votingDay(now).startsAt ? c.used : 0;
    await plan(
      ctx,
      row._id,
      { on: c.on, start: c.start, end: c.end, paused: c.paused },
      revision,
      used,
      now,
      slot,
    );
    return null;
  },
});
