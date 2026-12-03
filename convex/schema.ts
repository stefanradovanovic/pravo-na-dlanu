import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

const deputy = { term: v.number(), memberId: v.string() };
const votingWeek = { weekStart: v.optional(v.number()) };

export default defineSchema({
  ratingGuests: defineTable({
    credentialHash: v.string(),
    challengeHash: v.optional(v.string()),
  })
    .index("by_credential", ["credentialHash"])
    .index("by_challenge", ["challengeHash"]),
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
  })
    .index("by_deputy_guest_and_week", [
      "term",
      "memberId",
      "guestId",
      "weekStart",
    ])
    .index("by_deputy_week_and_warnings", [
      "term",
      "memberId",
      "weekStart",
      "warnings",
    ]),
  deputyRatingEvents: defineTable({
    ...deputy,
    weekStart: v.number(),
    guestId: v.id("ratingGuests"),
    score: v.union(v.number(), v.literal("warning"), v.null()),
    recordedAt: v.number(),
  }).index("by_term_and_week", ["term", "weekStart"]),
  deputyRatingTotals: defineTable({
    ...deputy,
    ...votingWeek,
    memberName: v.optional(v.string()),
    count: v.number(),
    sum: v.number(),
    warnings: v.optional(v.number()),
    rankingWarnings: v.optional(v.number()),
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
