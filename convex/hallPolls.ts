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
  officeCandidatePresets,
  pollPortraitLimit,
  type HallPollOptionInput,
  type PollRoom,
} from "./hallPollContract";
import {
  adminCommand,
  adminState,
  castResult,
  hallCooldown,
  publicPoll,
  pollRoom,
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

function publication(ctx: QueryCtx, room: PollRoom) {
  return ctx.db
    .query("hallPublication")
    .withIndex("by_key", (q) =>
      q.eq("key", room === "office" ? "office" : "current"),
    )
    .unique();
}

const presetsById = new Map(
  officeCandidatePresets.map((preset) => [preset.id, preset]),
);

function optionLabel(option: HallPollOptionInput) {
  return (
    (option.presetId && presetsById.get(option.presetId)?.label) || option.label
  );
}

async function pollView(
  ctx: QueryCtx,
  poll: Doc<"hallPolls">,
  includeHidden = false,
) {
  const options = includeHidden
    ? poll.options
    : poll.options.filter(({ hidden }) => !hidden);
  return {
    id: poll._id,
    openedAt: poll.openedAt,
    endsAt: poll.endsAt,
    scheduledAt: poll.scheduledAt,
    revision: poll.revision,
    question: poll.question,
    ticker: poll.ticker,
    status: poll.status,
    options: await Promise.all(
      options.map(async ({ portraitId, ...option }) => {
        const preset = option.presetId
          ? presetsById.get(option.presetId)
          : undefined;
        const portraitUrl =
          preset?.portraitUrl ??
          (portraitId && (await ctx.storage.getUrl(portraitId)));
        return {
          ...option,
          label: preset?.label ?? option.label,
          ...(portraitUrl && { portraitUrl }),
        };
      }),
    ),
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
    label: optionLabel(option),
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

async function listPolls(ctx: QueryCtx, room: PollRoom) {
  const [published, polls] = await Promise.all([
    publication(ctx, room),
    ctx.db
      .query("hallPolls")
      .withIndex("by_room", (q) =>
        q.eq("room", room === "office" ? "office" : undefined),
      )
      .order("desc")
      .take(20),
  ]);
  // Keep upcoming drafts manageable even after newer polls push them out of recent history.
  const upcoming = ctx.db
    .query("hallPolls")
    .withIndex("by_room_and_schedule", (q) =>
      q
        .eq("room", room === "office" ? "office" : undefined)
        .gte("scheduledAt", Date.now()),
    );
  const recent = new Set(polls.map((poll) => poll._id));
  for await (const poll of upcoming)
    if (!recent.has(poll._id)) polls.push(poll);
  if (published && !polls.some((poll) => poll._id === published.pollId)) {
    const current = await ctx.db.get("hallPolls", published.pollId);
    if (current) polls.push(current);
  }
  return {
    currentId: published?.pollId ?? null,
    polls: await Promise.all(polls.map((poll) => pollView(ctx, poll, true))),
  };
}

export const current = query({
  args: { room: pollRoom },
  returns: v.union(publicPoll, v.null()),
  handler: async (ctx, { room = "hall" }) => {
    const published = await publication(ctx, room);
    if (!published) return null;
    const poll = await ctx.db.get("hallPolls", published.pollId);
    return poll ? await pollView(ctx, poll) : null;
  },
});

export const list = internalQuery({
  args: { room: pollRoom },
  returns: adminState,
  handler: (ctx, { room = "hall" }) => listPolls(ctx, room),
});

function readPortrait(value: string) {
  if (value.length > pollPortraitLimit || !/^[A-Za-z0-9+/]+={0,2}$/.test(value))
    return null;
  try {
    const bytes = Uint8Array.from(atob(value), (character) =>
      character.charCodeAt(0),
    );
    if (
      bytes.length < 4 ||
      bytes[0] !== 255 ||
      bytes[1] !== 216 ||
      bytes.at(-2) !== 255 ||
      bytes.at(-1) !== 217
    )
      return null;
    return new Blob([bytes], { type: "image/jpeg" });
  } catch {
    return null;
  }
}

function candidateKey(label: string) {
  return label.normalize("NFKC").toLocaleLowerCase("sr");
}

function readCandidate(option: HallPollOptionInput, index: number) {
  const preset = option.presetId ? presetsById.get(option.presetId) : undefined;
  if (
    option.presetId !== undefined &&
    (!preset ||
      option.deputyId !== undefined ||
      option.portraitJpeg !== undefined)
  )
    return null;
  const label =
    preset?.label ??
    (option.deputyId === undefined
      ? option.label.trim()
      : deputyNames.get(option.deputyId));
  if (!label || label.length > 85) return null;
  const portrait =
    option.portraitJpeg === undefined
      ? undefined
      : option.deputyId === undefined
        ? readPortrait(option.portraitJpeg)
        : null;
  if (portrait === null) return null;
  return {
    id: String(index + 1),
    label,
    ...(option.deputyId !== undefined && { deputyId: option.deputyId }),
    ...(preset && { presetId: preset.id }),
    portrait,
    votes: 0,
  };
}

async function storeCandidate(
  ctx: MutationCtx,
  { portrait, ...option }: NonNullable<ReturnType<typeof readCandidate>>,
) {
  return {
    ...option,
    ...(portrait && { portraitId: await ctx.storage.store(portrait) }),
  };
}

async function finishPoll(ctx: MutationCtx, poll: Doc<"hallPolls">) {
  const revision = poll.revision + 1;
  const options = await publishedOptions(ctx, poll);
  const best = Math.max(...options.map(({ votes }) => votes));
  const winners = best ? options.filter(({ votes }) => votes === best) : [];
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
}
export const closeScheduled = internalMutation({
  args: { pollId: v.id("hallPolls"), dueAt: v.number() },
  returns: v.null(),
  handler: async (ctx, { pollId, dueAt }) => {
    const poll = await ctx.db.get("hallPolls", pollId);
    if (
      poll?.endsAt === dueAt &&
      (poll.status === "open" || poll.status === "paused")
    )
      await finishPoll(ctx, poll);
    return null;
  },
});

async function activate(
  ctx: MutationCtx,
  poll: Doc<"hallPolls">,
  open: boolean,
) {
  const room = poll.room ?? "hall",
    revision = poll.revision + 1;
  const published = await publication(ctx, room);
  if (!published) {
    await ctx.db.insert("hallPublication", {
      key: room === "office" ? "office" : "current",
      pollId: poll._id,
    });
  } else if (published.pollId !== poll._id) {
    const previous = await ctx.db.get("hallPolls", published.pollId);
    if (previous?.status === "open" || previous?.status === "paused") {
      if (!previous.endsAt || previous.endsAt > Date.now()) return false;
      await finishPoll(ctx, previous);
    }
    await ctx.db.patch("hallPublication", published._id, {
      pollId: poll._id,
    });
  }
  if (open) {
    const nextRefreshAt = await scheduleNext(
      ctx,
      poll._id,
      poll.refreshMinutes,
    );
    await ctx.db.patch("hallPolls", poll._id, {
      status: "open",
      openedAt: poll.openedAt ?? poll.scheduledAt ?? Date.now(),
      scheduledAt: undefined,
      revision,
      nextRefreshAt,
      ...(poll.status === "finished" && {
        endsAt: undefined,
        winnerIds: [],
        ticker: poll.question,
      }),
    });
  } else {
    await ctx.db.patch("hallPolls", poll._id, { revision });
  }
  return true;
}

export const openScheduled = internalMutation({
  args: { pollId: v.id("hallPolls"), dueAt: v.number() },
  returns: v.null(),
  handler: async (ctx, { pollId, dueAt }) => {
    const poll = await ctx.db.get("hallPolls", pollId);
    if (
      poll?.status === "draft" &&
      poll.scheduledAt === dueAt &&
      (!poll.endsAt || poll.endsAt > Date.now())
    )
      await activate(ctx, poll, true);
    return null;
  },
});

async function checkWindow(
  ctx: MutationCtx,
  room: PollRoom,
  dueAt: number,
  end: number | undefined,
  pollId?: Id<"hallPolls">,
) {
  if (
    !Number.isSafeInteger(dueAt) ||
    dueAt <= Date.now() ||
    dueAt > 253402214400000
  )
    return { status: "invalid" as const };

  if (
    !end ||
    !Number.isSafeInteger(end) ||
    end <= dueAt ||
    end > 253402214400000
  )
    return { status: "invalid" as const };
  const published = await publication(ctx, room);
  const running =
    published && (await ctx.db.get("hallPolls", published.pollId));
  if (
    running &&
    (running.status === "open" || running.status === "paused") &&
    running.endsAt &&
    running.endsAt > dueAt
  )
    return { status: "conflict" as const };
  const others = ctx.db
    .query("hallPolls")
    .withIndex("by_room_and_schedule", (q) =>
      q
        .eq("room", room === "office" ? "office" : undefined)
        .gte("scheduledAt", Date.now())
        .lt("scheduledAt", end),
    );
  for await (const other of others)
    if (other._id !== pollId && (!other.endsAt || other.endsAt > dueAt))
      return { status: "conflict" as const };
  return null;
}
async function schedulePoll(
  ctx: MutationCtx,
  pollId: Id<"hallPolls">,
  dueAt: number,
  end: number,
) {
  await ctx.scheduler.runAt(end, internal.hallPolls.closeScheduled, {
    pollId,
    dueAt: end,
  });
  await ctx.scheduler.runAt(dueAt, internal.hallPolls.openScheduled, {
    pollId,
    dueAt,
  });
}

export const manage = internalMutation({
  args: { command: adminCommand, room: pollRoom },
  returns: v.union(
    v.object({ status: v.literal("ok"), data: adminState }),
    v.object({ status: v.union(v.literal("invalid"), v.literal("conflict")) }),
  ),
  handler: async (ctx, { command, room = "hall" }) => {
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
      const candidates = [];
      for (const option of command.options) {
        const candidate = readCandidate(option, candidates.length);
        if (!candidate) return { status: "invalid" as const };
        const key = candidateKey(candidate.label);
        if (keys.has(key)) return { status: "invalid" as const };
        keys.add(key);
        candidates.push(candidate);
      }
      const timing = command.timing;
      if (timing) {
        const failure = await checkWindow(
          ctx,
          room,
          timing.scheduledAt,
          timing.endsAt,
        );
        if (failure) return failure;
      }
      const options = await Promise.all(
        candidates.map((candidate) => storeCandidate(ctx, candidate)),
      );
      const pollId = await ctx.db.insert("hallPolls", {
        ...timing,
        ...(room === "office" && { room }),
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
      if (timing)
        await schedulePoll(ctx, pollId, timing.scheduledAt, timing.endsAt);
      await ctx.db.insert("hallPollTotals", {
        pollId,
        counts: options.map(() => 0),
      });
    } else {
      const id = ctx.db.normalizeId("hallPolls", command.pollId);
      const poll = id && (await ctx.db.get("hallPolls", id));
      if (!poll || (poll.room ?? "hall") !== room)
        return { status: "invalid" as const };
      if (poll.revision !== command.revision)
        return { status: "conflict" as const };
      const revision = poll.revision + 1;
      if (command.operation === "reset-votes" && poll.status !== "draft") {
        const total = await totals(ctx, poll._id);
        const counts = poll.options.map(() => 0);
        if (total) await ctx.db.patch("hallPollTotals", total._id, { counts });
        else
          await ctx.db.insert("hallPollTotals", { pollId: poll._id, counts });
        await ctx.db.patch("hallPolls", poll._id, {
          options: poll.options.map((option) => ({ ...option, votes: 0 })),
          winnerIds: [],
          ...(poll.status === "finished" && { ticker: poll.question }),
          resultsVersion: (poll.resultsVersion ?? 0) + 1,
          refreshedAt: Date.now(),
          revision,
        });
      } else if (command.operation === "set-card-visibility") {
        const card = poll.options.find(({ id }) => id === command.optionId);
        if (!card) return { status: "invalid" as const };
        const hidden = !command.visible;
        if (Boolean(card.hidden) !== hidden) {
          if (
            command.visible &&
            poll.options.filter(({ hidden }) => !hidden).length >=
              hallPollMaxOptions
          )
            return { status: "invalid" as const };
          await ctx.db.patch("hallPolls", poll._id, {
            options: poll.options.map((option) =>
              option === card ? { ...option, hidden } : option,
            ),
            revision,
          });
        }
      } else if (command.operation === "add-card") {
        const candidate = readCandidate(command.option, poll.options.length);
        if (
          !candidate ||
          poll.options.filter(({ hidden }) => !hidden).length >=
            hallPollMaxOptions ||
          poll.options.some(
            (option) =>
              candidateKey(optionLabel(option)) ===
              candidateKey(candidate.label),
          )
        )
          return { status: "invalid" as const };
        const total = await totals(ctx, poll._id);
        const counts = poll.options.map(
          ({ votes }, i) => total?.counts[i] ?? votes,
        );
        counts.push(0);
        const option = await storeCandidate(ctx, candidate);
        if (total) await ctx.db.patch("hallPollTotals", total._id, { counts });
        else
          await ctx.db.insert("hallPollTotals", { pollId: poll._id, counts });
        await ctx.db.patch("hallPolls", poll._id, {
          options: [...poll.options, option],
          revision,
        });
      } else if (command.operation === "question") {
        const question = command.question.trim();
        if (!question || question.length > hallPollTextLimit)
          return { status: "invalid" as const };
        await ctx.db.patch("hallPolls", poll._id, {
          question,
          ...(poll.ticker === poll.question && { ticker: question }),
          revision,
        });
      } else if (command.operation === "ticker") {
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
      } else if (
        poll.status === "draft" &&
        (command.operation === "open" ||
          command.operation === "show-candidates")
      ) {
        if (command.operation === "open" && poll.scheduledAt)
          return { status: "conflict" as const };
        if (!(await activate(ctx, poll, command.operation === "open")))
          return { status: "conflict" as const };
      } else if (command.operation === "schedule" && poll.status === "draft") {
        const dueAt = command.scheduledAt;
        if (dueAt !== null) {
          const failure = await checkWindow(
            ctx,
            room,
            dueAt,
            command.endsAt,
            poll._id,
          );
          if (failure) return failure;
          await schedulePoll(ctx, poll._id, dueAt, command.endsAt!);
        }
        await ctx.db.patch("hallPolls", poll._id, {
          revision,
          endsAt: dueAt === null ? undefined : command.endsAt,
          scheduledAt: dueAt ?? undefined,
        });
      } else if (command.operation === "pause" && poll.status === "open") {
        await ctx.db.patch("hallPolls", poll._id, {
          status: "paused",
          revision,
          nextRefreshAt: null,
        });
      } else if (command.operation === "reopen" && poll.status === "finished") {
        if (!(await activate(ctx, poll, true)))
          return { status: "conflict" as const };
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
        await finishPoll(ctx, poll);
      } else return { status: "conflict" as const };
    }
    return { status: "ok" as const, data: await listPolls(ctx, room) };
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
      .take(2);
    for (const poll of overdue) await publishAndSchedule(ctx, poll);
    return null;
  },
});

const identityArgs = {
  credentialHash: v.string(),
  networkKey: v.string(),
  room: pollRoom,
};

function voteLocks(ctx: QueryCtx, browserKey: string, networkKey: string) {
  return Promise.all([
    ctx.db
      .query("hallVoteLocks")
      .withIndex("by_source_key", (q) =>
        q.eq("source", "browser").eq("key", browserKey),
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
  handler: async (ctx, { credentialHash, networkKey, now, room = "hall" }) => {
    const [browser, network] = await voteLocks(
      ctx,
      lockKey(room, credentialHash),
      lockKey(room, networkKey),
    );
    return cooldown(browser, network, now);
  },
});

function lockKey(room: PollRoom, key: string) {
  return room === "office" ? "office:" + key : key;
}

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
    { pollId, optionId, credentialHash, networkKey, proof, room = "hall" },
  ) => {
    const id = ctx.db.normalizeId("hallPolls", pollId);
    const poll = id && (await ctx.db.get("hallPolls", id));
    if (
      !poll ||
      (poll.room ?? "hall") !== room ||
      poll.status !== "open" ||
      (poll.endsAt && poll.endsAt <= Date.now())
    )
      return { status: "closed" as const };
    const optionIndex = poll.options.findIndex(
      (option) => option.id === optionId && !option.hidden,
    );
    if (optionIndex < 0) return { status: "invalid" as const };
    const browserKey = lockKey(room, credentialHash);
    const scopedNetworkKey = lockKey(room, networkKey);
    const [browser, network] = await voteLocks(
      ctx,
      browserKey,
      scopedNetworkKey,
    );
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
        key: browserKey,
        expiresAt,
        ownVote,
      });
    if (network)
      await ctx.db.patch("hallVoteLocks", network._id, { expiresAt });
    else
      await ctx.db.insert("hallVoteLocks", {
        source: "network",
        key: scopedNetworkKey,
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
