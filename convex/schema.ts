import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { hallOwnVote, pollFields } from "./hallPollValidators";

const deputy = { term: v.number(), memberId: v.string() };
const votingWeek = { weekStart: v.optional(v.number()) };

export default defineSchema({
  hallPolls: defineTable({
    ...pollFields,
    room: v.optional(v.literal("office")),
  })
    .index("by_status_and_next_refresh_at", ["status", "nextRefreshAt"])
    .index("by_room_and_schedule", ["room", "scheduledAt"])
    .index("by_room", ["room"]),
  hallPollTotals: defineTable({
    pollId: v.id("hallPolls"),
    counts: v.array(v.number()),
  }).index("by_poll_id", ["pollId"]),
  hallPublication: defineTable({
    key: v.union(v.literal("current"), v.literal("office")),
    pollId: v.id("hallPolls"),
  }).index("by_key", ["key"]),
  hallVoteLocks: defineTable({
    source: v.union(v.literal("browser"), v.literal("network")),
    key: v.string(),
    expiresAt: v.number(),
    ownVote: v.optional(hallOwnVote),
  })
    .index("by_source_key", ["source", "key"])
    .index("by_expires_at", ["expiresAt"]),
  ratingGuests: defineTable({
    credentialHash: v.string(),
    challengeHash: v.optional(v.string()),
  })
    .index("by_credential", ["credentialHash"])
    .index("by_challenge", ["challengeHash"]),
  dailyVoting: defineTable({
    key: v.string(),
    expiresAt: v.number(),
    vote: v.number(),
    warning: v.number(),
    // The persistent global allowance also carries the authoritative schedule.
    // One key per window in chronological order. Null retains pre-migration usage.
    roundKeys: v.optional(v.array(v.union(v.string(), v.null()))),
    lastRankingWindow: v.optional(
      v.object({
        startsAt: v.number(),
        endsAt: v.number(),
        windowId: v.optional(v.number()),
      }),
    ),
    rankingWindowStart: v.optional(
      v.object({ nominal: v.number(), actual: v.number() }),
    ),
    counterDay: v.optional(v.number()),
    counterWindow: v.optional(v.number()),
    limits: v.optional(
      v.object({
        vote: v.number(),
        warning: v.number(),
        revision: v.number(),
        setAt: v.optional(v.number()),
      }),
    ),
    siteLimit: v.optional(
      v.object({
        windowId: v.number(),
        revision: v.number(),
        limit: v.number(),
      }),
    ),
    control: v.optional(
      v.object({
        on: v.optional(v.number()),
        windowId: v.optional(v.number()),
        start: v.number(),
        end: v.number(),
        paused: v.boolean(),
        publicationInterval: v.optional(v.literal(15)),
        refreshMinutes: v.optional(v.number()),
        revision: v.number(),
        day: v.number(),
        used: v.number(),
        next: v.union(v.number(), v.null()),
        job: v.optional(v.id("_scheduled_functions")),
      }),
    ),
    // Browser and network lists are scoped to one voting window.
    voted: v.optional(v.array(v.string())),
    warned: v.optional(v.array(v.string())),
    usedScores: v.optional(v.array(v.number())),
  }).index("by_expiry_key", ["expiresAt", "key"]),
  ratingNetworkCooldowns: defineTable({
    ...votingWeek,
    key: v.string(),
    expiresAt: v.number(),
  }).index("by_key_and_week", ["key", "weekStart"]),
  deputyRatings: defineTable({
    ...deputy,
    ...votingWeek,
    guestId: v.id("ratingGuests"),
    score: v.union(v.number(), v.null()),
    lastVotedAt: v.optional(v.number()),
    lastWarningAt: v.optional(v.union(v.number(), v.null())),
    voteCount: v.optional(v.number()),
    warnings: v.optional(v.number()),
    voteSum: v.optional(v.number()),
  }).index("by_deputy_guest_and_week", [
    "term",
    "memberId",
    "guestId",
    "weekStart",
  ]),
  deputyRatingEvents: defineTable({
    ...deputy,
    weekStart: v.number(),
    guestId: v.id("ratingGuests"),
    score: v.union(v.number(), v.literal("warning"), v.null()),
    recordedAt: v.number(),
  })
    .index("by_term_and_week", ["term", "weekStart"])
    .index("by_term_and_recorded_at", ["term", "recordedAt"]),
  deputyRatingTotals: defineTable({
    ...deputy,
    ...votingWeek,
    memberName: v.optional(v.string()),
    count: v.number(),
    sum: v.number(),
    warnings: v.optional(v.number()),
    rankingWarnings: v.optional(v.number()), // Kept for totals stored under the weekly warning limit.
    changedGuests: v.array(v.id("ratingGuests")),
    publicationScheduled: v.boolean(),
  }).index("by_term_week_and_deputy", ["term", "weekStart", "memberId"]),
  deputyRatingResults: defineTable({
    ...deputy,
    ...votingWeek,
    count: v.number(),
    average: v.number(),
    sum: v.optional(v.number()),
  }).index("by_term_week_and_deputy", ["term", "weekStart", "memberId"]),
});
