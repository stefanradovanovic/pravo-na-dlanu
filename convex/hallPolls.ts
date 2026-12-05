import { MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { v } from "convex/values";
import directory from "../content/assembly-directory.json";
import { components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import {
  hallPollMaxOptions,
  hallPollMaxRefreshMinutes,
  hallPollTextLimit,
  hallVoteIntervalMs,
} from "./hallPollContract";
import {
  adminCommand,
  adminState,
  castResult,
  hallCooldown,
  publicPoll,
} from "./hallPollValidators";
import { findGuest } from "./ratings";

const deputyNames = new Map(
  directory.members.map(({ id, name }) => [id, name]),
);
const limiter = new RateLimiter(components.rateLimiter, {
  hallGuestChecks: {
    kind: "token bucket",
    rate: 120,
    capacity: 30,
    period: MINUTE,
  },
});

function publication(ctx: QueryCtx) {
  return ctx.db
    .query("hallPublication")
    .withIndex("by_key", (q) => q.eq("key", "current"))
    .unique();
}

function asPublic(poll: Doc<"hallPolls">) {
  return {
    id: poll._id,
    revision: poll.revision,
    question: poll.question,
    ticker: poll.ticker,
    status: poll.status,
    options: poll.options,
    resultsVersion: poll.resultsVersion ?? 0,
    winnerIds: poll.winnerIds,
    refreshMinutes: poll.refreshMinutes,
    refreshedAt: poll.refreshedAt,
    nextRefreshAt: poll.nextRefreshAt,
  };
}

function totals(ctx: QueryCtx, pollId: Id<"hallPolls">) {
  return ctx.db
    .query("hallPollTotals")
    .withIndex("by_poll_id", (q) => q.eq("pollId", pollId))
    .unique();
}

function validRefresh(value: number) {
  return (
    Number.isSafeInteger(value) &&
    value >= 1 &&
    value <= hallPollMaxRefreshMinutes
  );
}

async function scheduleNext(
  ctx: MutationCtx,
  pollId: Id<"hallPolls">,
  minutes: number,
  now = Date.now(),
) {
  const dueAt = now + minutes * MINUTE;
  await ctx.scheduler.runAt(dueAt, internal.hallPolls.refresh, {
    pollId,
    dueAt,
  });
  return dueAt;
}

async function publishedOptions(ctx: QueryCtx, poll: Doc<"hallPolls">) {
  const counts = (await totals(ctx, poll._id))?.counts;
  return poll.options.map((option, i) => ({
    ...option,
    votes: counts?.[i] ?? option.votes,
  }));
}

async function publishAndSchedule(
  ctx: MutationCtx,
  poll: Doc<"hallPolls">,
  revision = poll.revision,
) {
  const refreshedAt = Date.now();
  const nextRefreshAt =
    poll.status === "open"
      ? await scheduleNext(ctx, poll._id, poll.refreshMinutes, refreshedAt)
      : null;
  await ctx.db.patch("hallPolls", poll._id, {
    options: await publishedOptions(ctx, poll),
    resultsVersion: (poll.resultsVersion ?? 0) + 1,
    refreshedAt,
    nextRefreshAt,
    revision,
  });
}

async function listPolls(ctx: QueryCtx) {
  const [published, polls] = await Promise.all([
    publication(ctx),
    ctx.db.query("hallPolls").order("desc").take(20),
  ]);
  if (published && !polls.some((poll) => poll._id === published.pollId)) {
    const current = await ctx.db.get("hallPolls", published.pollId);
    if (current) polls.unshift(current);
  }
  return { currentId: published?.pollId ?? null, polls: polls.map(asPublic) };
}

export const current = query({
  args: {},
  returns: v.union(publicPoll, v.null()),
  handler: async (ctx) => {
    const published = await publication(ctx);
    if (!published) return null;
    const poll = await ctx.db.get("hallPolls", published.pollId);
    return poll && asPublic(poll);
  },
});

export const list = internalQuery({
  args: {},
  returns: adminState,
  handler: listPolls,
});

export const manage = internalMutation({
  args: { command: adminCommand },
  returns: v.union(
    v.object({ status: v.literal("ok"), data: adminState }),
    v.object({ status: v.union(v.literal("invalid"), v.literal("conflict")) }),
  ),
  handler: async (ctx, { command }) => {
    if (command.operation === "create") {
      const question = command.question.trim();
      const ticker = command.ticker.trim() || question;
      if (
        !question ||
        question.length > hallPollTextLimit ||
        ticker.length > hallPollTextLimit ||
        !validRefresh(command.refreshMinutes) ||
        command.options.length < 2 ||
        command.options.length > hallPollMaxOptions
      )
        return { status: "invalid" as const };
      const keys = new Set<string>();
      const options = [];
      for (const option of command.options) {
        const label =
          option.deputyId === undefined
            ? option.label.trim()
            : deputyNames.get(option.deputyId);
        if (!label || label.length > 85) return { status: "invalid" as const };
        const key = label.normalize("NFKC").toLocaleLowerCase("sr");
        if (keys.has(key)) return { status: "invalid" as const };
        keys.add(key);
        options.push({
          id: String(options.length + 1),
          label,
          ...(option.deputyId !== undefined && { deputyId: option.deputyId }),
          votes: 0,
        });
      }
      const pollId = await ctx.db.insert("hallPolls", {
        question,
        ticker,
        options,
        revision: 0,
        status: "draft",
        winnerIds: [],
        refreshMinutes: command.refreshMinutes,
        refreshedAt: null,
        resultsVersion: 0,
        nextRefreshAt: null,
      });
      await ctx.db.insert("hallPollTotals", {
        pollId,
        counts: options.map(() => 0),
      });
    } else {
      const id = ctx.db.normalizeId("hallPolls", command.pollId);
      const poll = id && (await ctx.db.get("hallPolls", id));
      if (!poll) return { status: "invalid" as const };
      if (poll.revision !== command.revision)
        return { status: "conflict" as const };
      const revision = poll.revision + 1;
      if (command.operation === "ticker") {
        const ticker = command.ticker.trim();
        if (!ticker || ticker.length > hallPollTextLimit)
          return { status: "invalid" as const };
        await ctx.db.patch("hallPolls", poll._id, { ticker, revision });
      } else if (
        command.operation === "refresh-interval" &&
        poll.status !== "finished"
      ) {
        if (!validRefresh(command.refreshMinutes))
          return { status: "invalid" as const };
        const nextRefreshAt =
          poll.status === "open"
            ? await scheduleNext(ctx, poll._id, command.refreshMinutes)
            : null;
        await ctx.db.patch("hallPolls", poll._id, {
          refreshMinutes: command.refreshMinutes,
          nextRefreshAt,
          revision,
        });
      } else if (
        command.operation === "publish" &&
        (poll.status === "open" || poll.status === "paused")
      ) {
        await publishAndSchedule(ctx, poll, revision);
      } else if (command.operation === "open" && poll.status === "draft") {
        const published = await publication(ctx);
        if (published) {
          const previous = await ctx.db.get("hallPolls", published.pollId);
          if (previous && previous.status !== "finished")
            return { status: "conflict" as const };
          await ctx.db.patch("hallPublication", published._id, {
            pollId: poll._id,
          });
        } else {
          await ctx.db.insert("hallPublication", {
            key: "current",
            pollId: poll._id,
          });
        }
        const nextRefreshAt = await scheduleNext(
          ctx,
          poll._id,
          poll.refreshMinutes,
        );
        await ctx.db.patch("hallPolls", poll._id, {
          status: "open",
          revision,
          nextRefreshAt,
        });
      } else if (command.operation === "pause" && poll.status === "open") {
        await ctx.db.patch("hallPolls", poll._id, {
          status: "paused",
          revision,
          nextRefreshAt: null,
        });
      } else if (command.operation === "resume" && poll.status === "paused") {
        const nextRefreshAt = await scheduleNext(
          ctx,
          poll._id,
          poll.refreshMinutes,
        );
        await ctx.db.patch("hallPolls", poll._id, {
          status: "open",
          revision,
          nextRefreshAt,
        });
      } else if (
        command.operation === "finish" &&
        (poll.status === "open" || poll.status === "paused")
      ) {
        const options = await publishedOptions(ctx, poll);
        const best = Math.max(...options.map(({ votes }) => votes));
        const winners = best
          ? options.filter(({ votes }) => votes === best)
          : [];
        const ticker =
          winners.length === 0
            ? "Гласање је завршено без гласова."
            : winners.length === 1
              ? `Победник: ${winners[0].label} · Гласова: ${best}`
              : `Изједначено · ${winners.map(({ label }) => label).join(" · ")} · По ${best} гласова`;
        await ctx.db.patch("hallPolls", poll._id, {
          status: "finished",
          revision,
          winnerIds: winners.map(({ id }) => id),
          ticker,
          options,
          resultsVersion: (poll.resultsVersion ?? 0) + 1,
          refreshedAt: Date.now(),
          nextRefreshAt: null,
        });
      } else return { status: "conflict" as const };
    }
    return { status: "ok" as const, data: await listPolls(ctx) };
  },
});

export const refresh = internalMutation({
  args: { pollId: v.id("hallPolls"), dueAt: v.number() },
  returns: v.null(),
  handler: async (ctx, { pollId, dueAt }) => {
    const poll = await ctx.db.get("hallPolls", pollId);
    if (!poll || poll.status !== "open" || poll.nextRefreshAt !== dueAt)
      return null;
    await publishAndSchedule(ctx, poll);
    return null;
  },
});

export const recoverOverdueRefresh = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const overdue = await ctx.db
      .query("hallPolls")
      .withIndex("by_status_and_next_refresh_at", (q) =>
        q.eq("status", "open").lte("nextRefreshAt", Date.now() - MINUTE),
      )
      .first();
    if (overdue) await publishAndSchedule(ctx, overdue);
    return null;
  },
});

const identityArgs = { credentialHash: v.string(), networkKey: v.string() };

function voteLocks(ctx: QueryCtx, credentialHash: string, networkKey: string) {
  return Promise.all([
    ctx.db
      .query("hallVoteLocks")
      .withIndex("by_source_key", (q) =>
        q.eq("source", "browser").eq("key", credentialHash),
      )
      .unique(),
    ctx.db
      .query("hallVoteLocks")
      .withIndex("by_source_key", (q) =>
        q.eq("source", "network").eq("key", networkKey),
      )
      .unique(),
  ]);
}

function cooldown(
  browser: Doc<"hallVoteLocks"> | null,
  network: Doc<"hallVoteLocks"> | null,
  now: number,
) {
  const browserUntil = browser?.expiresAt ?? 0;
  const networkUntil = network?.expiresAt ?? 0;
  const until = Math.max(browserUntil, networkUntil);
  if (until <= now) return null;
  return {
    until,
    source:
      networkUntil > browserUntil ? ("network" as const) : ("browser" as const),
    ownVote: browserUntil > now ? (browser?.ownVote ?? null) : null,
  };
}

export const status = internalQuery({
  args: { ...identityArgs, now: v.number() },
  returns: v.union(hallCooldown, v.null()),
  handler: async (ctx, { credentialHash, networkKey, now }) => {
    const [browser, network] = await voteLocks(ctx, credentialHash, networkKey);
    return cooldown(browser, network, now);
  },
});

export const allowChallenge = internalMutation({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => (await limiter.limit(ctx, "hallGuestChecks")).ok,
});

export const cast = internalMutation({
  args: {
    ...identityArgs,
    pollId: v.string(),
    optionId: v.string(),
    proof: v.optional(v.object({ hash: v.optional(v.string()) })),
  },
  returns: castResult,
  handler: async (
    ctx,
    { pollId, optionId, credentialHash, networkKey, proof },
  ) => {
    const id = ctx.db.normalizeId("hallPolls", pollId);
    const poll = id && (await ctx.db.get("hallPolls", id));
    if (!poll || poll.status !== "open") return { status: "closed" as const };
    const optionIndex = poll.options.findIndex(
      (option) => option.id === optionId,
    );
    if (optionIndex < 0) return { status: "invalid" as const };
    const [browser, network] = await voteLocks(ctx, credentialHash, networkKey);
    const now = Date.now();
    const locked = cooldown(browser, network, now);
    if (locked) return { status: "cooldown" as const, cooldown: locked };
    const total = await totals(ctx, poll._id);
    if (!total) return { status: "invalid" as const };

    if (!(await findGuest(ctx, credentialHash))) {
      if (!proof) return { status: "challenge" as const };
      const challengeHash = proof.hash;
      if (
        challengeHash &&
        (await ctx.db
          .query("ratingGuests")
          .withIndex("by_challenge", (q) =>
            q.eq("challengeHash", challengeHash),
          )
          .first())
      )
        return { status: "challenge" as const };
      await ctx.db.insert("ratingGuests", { credentialHash, challengeHash });
    }

    const expiresAt = now + hallVoteIntervalMs;
    const ownVote = {
      pollId: poll._id,
      optionId,
      recordedAt: now,
      resultsVersion: (poll.resultsVersion ?? 0) + 1,
    };
    if (browser)
      await ctx.db.patch("hallVoteLocks", browser._id, { expiresAt, ownVote });
    else
      await ctx.db.insert("hallVoteLocks", {
        source: "browser",
        key: credentialHash,
        expiresAt,
        ownVote,
      });
    if (network)
      await ctx.db.patch("hallVoteLocks", network._id, { expiresAt });
    else
      await ctx.db.insert("hallVoteLocks", {
        source: "network",
        key: networkKey,
        expiresAt,
      });
    const counts = [...total.counts];
    counts[optionIndex]++;
    await ctx.db.patch("hallPollTotals", total._id, { counts });
    return {
      status: "ok" as const,
      cooldown: { until: expiresAt, source: "browser" as const, ownVote },
    };
  },
});

export const cleanExpiredLocks = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const expired = await ctx.db
      .query("hallVoteLocks")
      .withIndex("by_expires_at", (q) => q.lte("expiresAt", Date.now()))
      .take(256);
    for (const lock of expired) await ctx.db.delete("hallVoteLocks", lock._id);
    if (expired.length === 256)
      await ctx.scheduler.runAfter(0, internal.hallPolls.cleanExpiredLocks, {});
    return null;
  },
});
