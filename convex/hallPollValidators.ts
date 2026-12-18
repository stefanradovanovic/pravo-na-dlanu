import { v } from "convex/values";

export const pollStatus = v.union(
  v.literal("draft"),
  v.literal("open"),
  v.literal("paused"),
  v.literal("finished"),
);
const optionInput = {
  label: v.string(),
  deputyId: v.optional(v.string()),
  presetId: v.optional(v.string()),
};
const newOption = v.object({
  ...optionInput,
  portraitJpeg: v.optional(v.string()),
});
export const pollRoom = v.optional(
  v.union(v.literal("hall"), v.literal("office")),
);
const optionFields = {
  ...optionInput,
  id: v.string(),
  votes: v.number(),
  hidden: v.optional(v.boolean()),
};
export const pollOption = v.object({
  ...optionFields,
  portraitId: v.optional(v.id("_storage")),
});
export const pollFields = {
  openedAt: v.optional(v.number()),
  endsAt: v.optional(v.number()),
  scheduledAt: v.optional(v.number()),
  revision: v.number(),
  question: v.string(),
  ticker: v.string(),
  status: pollStatus,
  options: v.array(pollOption),
  resultsVersion: v.optional(v.number()),
  winnerIds: v.array(v.string()),
  refreshMinutes: v.number(),
  refreshedAt: v.union(v.number(), v.null()),
  nextRefreshAt: v.union(v.number(), v.null()),
};
export const publicPoll = v.object({
  ...pollFields,
  options: v.array(
    v.object({ ...optionFields, portraitUrl: v.optional(v.string()) }),
  ),
  id: v.id("hallPolls"),
  resultsVersion: v.number(),
});
export const adminState = v.object({
  currentId: v.union(v.id("hallPolls"), v.null()),
  polls: v.array(publicPoll),
});
const adminTarget = { pollId: v.string(), revision: v.number() };
export const adminCommand = v.union(
  v.object({
    ...adminTarget,
    operation: v.literal("schedule"),
    endsAt: v.optional(v.number()),
    scheduledAt: v.union(v.number(), v.null()),
  }),
  v.object({
    operation: v.literal("create"),
    timing: v.optional(
      v.object({ scheduledAt: v.number(), endsAt: v.number() }),
    ),
    question: v.string(),
    ticker: v.string(),
    options: v.array(newOption),
    refreshMinutes: v.number(),
  }),
  v.object({
    ...adminTarget,
    operation: v.literal("add-card"),
    option: newOption,
  }),
  v.object({
    ...adminTarget,
    operation: v.literal("set-card-visibility"),
    optionId: v.string(),
    visible: v.boolean(),
  }),
  v.object({
    operation: v.union(
      v.literal("show-candidates"),
      v.literal("open"),
      v.literal("pause"),
      v.literal("resume"),
      v.literal("reopen"),
      v.literal("reset-votes"),
      v.literal("finish"),
      v.literal("publish"),
    ),
    ...adminTarget,
  }),
  v.object({
    operation: v.literal("question"),
    ...adminTarget,
    question: v.string(),
  }),
  v.object({
    operation: v.literal("ticker"),
    ...adminTarget,
    ticker: v.string(),
  }),
  v.object({
    operation: v.literal("refresh-interval"),
    ...adminTarget,
    refreshMinutes: v.number(),
  }),
);

export const hallOwnVote = v.object({
  pollId: v.id("hallPolls"),
  optionId: v.string(),
  recordedAt: v.optional(v.number()),
  resultsVersion: v.optional(v.number()),
});
export const hallCooldown = v.object({
  until: v.number(),
  source: v.union(v.literal("browser"), v.literal("network")),
  ownVote: v.union(hallOwnVote, v.null()),
});
export const castResult = v.union(
  v.object({ status: v.literal("ok"), cooldown: hallCooldown }),
  v.object({ status: v.literal("cooldown"), cooldown: hallCooldown }),
  v.object({
    status: v.union(
      v.literal("challenge"),
      v.literal("closed"),
      v.literal("invalid"),
      v.literal("limited"),
    ),
  }),
);
