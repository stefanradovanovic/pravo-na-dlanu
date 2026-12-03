import { MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { v } from "convex/values";
import directory from "../content/assembly-directory.json";
import { assemblyVotingWeek } from "../src/lib/assembly-voting-week";
import { components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  query,
  type QueryCtx,
} from "./_generated/server";
import {
  isRatingScore,
  minimumPublishedRatings,
  ratingCooldownHours,
  type PrivateRating,
  type RatingCooldown,
  type RatingResponse,
} from "./ratingContract";

const memberNames = new Map(directory.members.map(({ id, name }) => [id, name]));
const target = { term: v.number(), memberId: v.string() };
const votingWeek = { weekStart: v.optional(v.number()) };
// Weekly voting went live midweek. The existing totals belong to that round.
const rolloutWeekStart = assemblyVotingWeek(Date.UTC(2026, 11, 3)).startsAt;
const publicationDelay = 5 * MINUTE;
const minimumChangedGuests = 3;
const ratingCooldownMs = ratingCooldownHours * 60 * MINUTE;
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

function findNetworkCooldown(ctx: QueryCtx, key: string, weekStart?: number) {
  return ctx.db
    .query("ratingNetworkCooldowns")
    .withIndex("by_key_and_week", (q) =>
      q.eq("key", key).eq("weekStart", weekStart),
    )
    .unique();
}

function availableAt(
  lastAction: number,
  now: number,
  weekEndsAt: number,
) {
  const endsAt = Math.min(lastAction + ratingCooldownMs, weekEndsAt);
  return endsAt > now ? endsAt : null;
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
  const warnedBeforeRollout = (legacy?.warnings ?? 0) > 0;
  return {
    weekly,
    warnedBeforeRollout,
    nextVoteAt: availableAt(
      Math.max(weekly?.lastVotedAt ?? -Infinity, vote ?? -Infinity),
      now,
      week.endsAt,
    ),
    nextWarningAt:
      weekly?.lastWarningAt != null || warnedBeforeRollout
        ? week.endsAt
        : availableAt(warning ?? -Infinity, now, week.endsAt),
  };
}

async function networkCooldown(ctx: QueryCtx, key: string, week: VotingWeek) {
  const [weekly, legacy] = await Promise.all([
    findNetworkCooldown(ctx, key, week.startsAt),
    week.startsAt === rolloutWeekStart ? findNetworkCooldown(ctx, key) : null,
  ]);
  return {
    weekly,
    expiresAt: Math.min(
      Math.max(weekly?.expiresAt ?? 0, legacy?.expiresAt ?? 0),
      week.endsAt,
    ),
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

export const result = query({
  args: { ...target, ...votingWeek },
  returns: v.union(
    v.null(),
    v.object({
      count: v.number(),
      average: v.number(),
      sum: v.union(v.number(), v.null()),
    }),
  ),
  handler: async (ctx, { term, memberId, weekStart }) => {
    if (!isCurrentDeputy(term, memberId)) return null;
    // Older static builds omit the week. Current clients supply it at rollover.
    const result = await findResult(
      ctx,
      term,
      memberId,
      weekStart ?? assemblyVotingWeek(Date.now()).startsAt,
    );
    return (
      result && {
        count: result.count,
        average: result.average,
        sum: publishedSum(result),
      }
    );
  },
});

const rankingFields = {
  memberId: v.string(),
  count: v.number(),
  sum: v.number(),
  warnings: v.number(),
  rankingWarnings: v.optional(v.number()),
};

function warningRows(
  ctx: QueryCtx,
  total: Doc<"deputyRatingTotals"> | undefined | null,
) {
  if (!total?.warnings) return [];
  return ctx.db
    .query("deputyRatings")
    .withIndex("by_deputy_week_and_warnings", (q) =>
      q
        .eq("term", total.term)
        .eq("memberId", total.memberId)
        .eq("weekStart", total.weekStart)
        .gt("warnings", 0),
    )
    .take(total.warnings);
}

async function rankingWarningCount(
  ctx: QueryCtx,
  weekly: Doc<"deputyRatingTotals"> | undefined | null,
  carriedOver?: Doc<"deputyRatingTotals"> | null,
) {
  if (weekly?.rankingWarnings !== undefined) return weekly.rankingWarnings;
  const warnings = (weekly?.warnings ?? 0) + (carriedOver?.warnings ?? 0);
  if (warnings <= 1) return warnings;
  // Before the weekly limit, a guest could warn repeatedly or appear in both rows.
  const [current, carried] = await Promise.all([
    warningRows(ctx, weekly),
    warningRows(ctx, carriedOver),
  ]);
  return new Set([...current, ...carried].map(({ guestId }) => guestId)).size;
}

async function rankingTotals(ctx: QueryCtx, term: number, weekStart: number) {
  // Each indexed round holds at most one total per deputy.
  const weekly = await totalsForWeek(ctx, term, weekStart).collect();
  const carriedOver =
    weekStart === rolloutWeekStart
      ? await totalsForWeek(ctx, term).collect()
      : [];
  const weeklyByMember = new Map(weekly.map((row) => [row.memberId, row]));
  const carriedByMember = new Map(
    carriedOver.map((row) => [row.memberId, row]),
  );
  const members = new Set([
    ...weeklyByMember.keys(),
    ...carriedByMember.keys(),
  ]);

  return Promise.all(
    [...members].map(async (memberId) => {
      const current = weeklyByMember.get(memberId);
      const carried = carriedByMember.get(memberId);
      return {
        memberId,
        memberName: current?.memberName ?? carried?.memberName,
        count: (current?.count ?? 0) + (carried?.count ?? 0),
        sum: (current?.sum ?? 0) + (carried?.sum ?? 0),
        warnings: (current?.warnings ?? 0) + (carried?.warnings ?? 0),
        rankingWarnings: await rankingWarningCount(ctx, current, carried),
      };
    }),
  );
}

export const ranking = query({
  args: { term: v.number(), ...votingWeek },
  returns: v.array(v.object(rankingFields)),
  handler: async (
    ctx,
    { term, weekStart = assemblyVotingWeek(Date.now()).startsAt },
  ) => {
    if (term !== directory.term) return [];
    const totals = await rankingTotals(ctx, term, weekStart);
    return totals.flatMap(
      ({ memberId, count, sum, warnings, rankingWarnings }) =>
        (count > 0 || warnings > 0) && memberNames.has(memberId)
          ? [{ memberId, count, sum, warnings, rankingWarnings }]
          : [],
    );
  },
});

export const firstVotingWeek = query({
  args: { term: v.number() },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, { term }) => {
    if (term !== directory.term) return null;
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
  },
});

export const archivedRanking = query({
  args: { term: v.number(), weekStart: v.number() },
  returns: v.array(
    v.object({ ...rankingFields, memberName: v.union(v.string(), v.null()) }),
  ),
  handler: async (ctx, { term, weekStart }) => {
    if (term !== directory.term) return [];
    const totals = await rankingTotals(ctx, term, weekStart);
    return totals.flatMap(
      ({ memberId, memberName, count, sum, warnings, rankingWarnings }) =>
        count > 0 || warnings > 0
          ? [
              {
                memberId,
                memberName: memberName ?? memberNames.get(memberId) ?? null,
                count,
                sum,
                warnings,
                rankingWarnings,
              },
            ]
          : [],
    );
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
    networkKey: v.optional(v.string()),
  },
  returns: v.object({
    rating: privateRatingValidator,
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
  ): Promise<{ rating: PrivateRating; cooldown: RatingCooldown | null }> => {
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
    if (!cooldownFor) return { rating: state, cooldown: null };

    const browser =
      (cooldownFor === "warning" ? state.nextWarningAt : state.nextVoteAt) ??
      now;
    const networkExpiresAt = networkKey
      ? (await networkCooldown(ctx, networkKey, week)).expiresAt
      : now;
    const later = Math.max(browser, networkExpiresAt);
    return {
      rating: state,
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
    networkKey: v.optional(v.string()),
  },
  returns: v.union(
    v.object({
      status: v.literal("ok"),
      rating: privateRatingValidator,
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
    {
      term,
      memberId,
      credentialHash,
      score,
      verifiedChallenge,
      networkKey,
    },
  ): Promise<RatingResponse> => {
    const now = Date.now();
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
      warnedBeforeRollout,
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

    const expiresAt = Math.min(now + ratingCooldownMs, week.endsAt);
    if (score !== null) {
      if (!networkKey) return { status: "unavailable" };
      const { weekly: network, expiresAt: networkExpiresAt } = await networkCooldown(
        ctx, networkKey, week,
      );
      if (networkExpiresAt > now) {
        return { status: "network-cooldown", nextVoteAt: networkExpiresAt };
      }
      let cooldownId;
      if (network) {
        cooldownId = network._id;
        await ctx.db.patch(cooldownId, { expiresAt });
      } else {
        cooldownId = await ctx.db.insert("ratingNetworkCooldowns", {
          key: networkKey,
          weekStart,
          expiresAt,
        });
      }
      await ctx.scheduler.runAt(
        expiresAt,
        internal.ratings.expireNetworkCooldown,
        { cooldownId },
      );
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
      nextWarningAt: score === "warning" ? week.endsAt : nextWarningAt,
    };
    if (score === null && previousCount === 0 && previousWarnings === 0)
      return { status: "ok", rating };

    const points = isVote ? score : 0;
    const countChange = score === null ? -previousCount : Number(isVote);
    const sumChange = score === null ? -previousSum : points;
    const warningsChange =
      score === null ? -previousWarnings : Number(score === "warning");
    const totals = await findTotals(ctx, term, memberId, weekStart);
    let rankingWarnings = totals?.rankingWarnings;
    if (warningsChange !== 0) {
      const carriedOver =
        rankingWarnings === undefined && weekStart === rolloutWeekStart
          ? await findTotals(ctx, term, memberId)
          : null;
      const previous = await rankingWarningCount(ctx, totals, carriedOver);
      rankingWarnings =
        previous + (warnedBeforeRollout ? 0 : Math.sign(warningsChange));
    }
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
      rankingWarnings,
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
    return { status: "ok", rating };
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
