import assert from "node:assert/strict";
import { test } from "node:test";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import directory from "../content/assembly-directory.json" with { type: "json" };
import type { api, internal } from "../convex/_generated/api";
import { privateRating, ranking, saveRating } from "../convex/ratings";
import { assemblyVotingWeek } from "../src/lib/assembly-voting-week";

const hour = 60 * 60 * 1_000;
const day = 24 * hour;
const now = Date.parse("2026-12-03T12:00:00Z");
const { startsAt, endsAt } = assemblyVotingWeek(now);
const target = { term: directory.term, memberId: "30" };
const guest = { _id: "guest", credentialHash: "credential" };
const legacyRating = {
  ...target,
  guestId: guest._id,
  score: 0,
  lastVotedAt: now - hour,
  lastWarningAt: null,
};

function ratingHandlers(tables: Record<string, Record<string, unknown>[]>) {
  const ctx = {
    db: {
      query(table: string) {
        let rows = tables[table] ?? [];
        const range = {
          eq(field: string, value: unknown) {
            rows = rows.filter((row) => row[field] === value);
            return range;
          },
        };
        return {
          withIndex(_index: string, select: (index: typeof range) => void) {
            select(range);
            return {
              unique: async () => rows[0] ?? null,
              collect: async () => rows,
            };
          },
        };
      },
      insert: async () => "inserted-row",
      async patch(id: unknown, update: Record<string, unknown>) {
        const row = Object.values(tables)
          .flat()
          .find((row) => row._id === id);
        if (row) Object.assign(row, update);
      },
    },
    runMutation: async () => ({ ok: true }),
    scheduler: { runAt: async () => {} },
  };
  const args = { ...target, credentialHash: guest.credentialHash };
  type Read = typeof internal.ratings.privateRating;
  type Rank = typeof api.ratings.ranking;
  type Write = typeof internal.ratings.saveRating;
  // Call the registered handlers with the test clock and indexed fixture rows.
  const readRating = Reflect.get(privateRating, "_handler") as (
    ctx: object,
    args: FunctionArgs<Read>,
  ) => Promise<FunctionReturnType<Read>>;
  const writeRating = Reflect.get(saveRating, "_handler") as (
    ctx: object,
    args: FunctionArgs<Write>,
  ) => Promise<FunctionReturnType<Write>>;
  const readRanking = Reflect.get(ranking, "_handler") as (
    ctx: object,
    args: FunctionArgs<Rank>,
  ) => Promise<FunctionReturnType<Rank>>;
  return {
    rank: () => readRanking(ctx, { term: target.term, weekStart: startsAt }),
    read: (
      options: Pick<FunctionArgs<Read>, "cooldownFor" | "networkKey"> & {
        now?: number;
      } = {},
    ) => readRating(ctx, { ...args, now, cooldownFor: "vote", ...options }),
    vote: (networkKey = "network") =>
      writeRating(ctx, { ...args, networkKey, score: 10 }),
    warn: () =>
      writeRating(ctx, {
        ...args,
        networkKey: "warning-network",
        score: "warning",
      }),
  };
}

test("an active vote from before weekly archives still blocks a repeat vote", async (t) => {
  t.mock.method(Date, "now", () => now);
  const { read, vote } = ratingHandlers({
    ratingGuests: [guest],
    deputyRatings: [
      legacyRating,
      {
        ...target,
        guestId: guest._id,
        weekStart: startsAt,
        score: null,
        lastWarningAt: now - 2 * hour,
      },
    ],
  });
  assert.deepEqual((await read()).cooldown, {
    source: "browser",
    remainingMs: 23 * hour,
  });
  assert.deepEqual(await vote(), {
    status: "cooldown",
    nextVoteAt: now + 23 * hour,
  });
  assert.equal((await read({ now: now + 23 * hour })).cooldown, null);
});

test("existing votes and every recorded warning carry into the first weekly ranking", async (t) => {
  t.mock.method(Date, "now", () => now);
  const { rank, read } = ratingHandlers({
    ratingGuests: [guest],
    deputyRatingTotals: [
      { ...target, count: 8, sum: 67, warnings: 3 },
      {
        ...target,
        weekStart: startsAt,
        count: 2,
        sum: 14,
        warnings: 2,
        rankingWarnings: 1,
      },
    ],
    deputyRatings: [
      { ...legacyRating, lastWarningAt: now - 4 * hour, warnings: 3 },
    ],
  });
  assert.deepEqual(await rank(), [
    {
      memberId: target.memberId,
      count: 10,
      sum: 81,
      warnings: 5,
    },
  ]);
  assert.equal(
    (await read({ cooldownFor: "warning" })).rating.nextWarningAt,
    now + 20 * hour,
  );
  assert.equal(
    (await read({ cooldownFor: "warning", now: endsAt })).rating.nextWarningAt,
    null,
  );
});

test("a second warning is accepted after 24 hours and adds to the weekly total", async (t) => {
  let currentTime = now;
  t.mock.method(Date, "now", () => currentTime);
  const { rank, read, warn } = ratingHandlers({
    ratingGuests: [guest],
    deputyRatings: [
      {
        ...legacyRating,
        _id: "weekly-rating",
        weekStart: startsAt,
        score: 7,
        lastWarningAt: now,
        voteCount: 1,
        voteSum: 7,
        warnings: 1,
      },
    ],
    deputyRatingTotals: [
      {
        ...target,
        _id: "weekly-total",
        weekStart: startsAt,
        count: 1,
        sum: 7,
        warnings: 1,
      },
    ],
  });
  assert.equal(
    (await read({ cooldownFor: "warning" })).rating.nextWarningAt,
    now + day,
  );
  currentTime += day - 1;
  assert.deepEqual(await warn(), { status: "cooldown", nextVoteAt: now + day });

  currentTime += 1;
  assert.deepEqual(await warn(), {
    status: "ok",
    rating: {
      registered: true,
      score: 7,
      nextVoteAt: null,
      nextWarningAt: now + 2 * day,
    },
  });
  assert.deepEqual(await rank(), [
    { memberId: target.memberId, count: 1, sum: 7, warnings: 2 },
  ]);
});

test("an active network cooldown carries over only until the weekly reset", async (t) => {
  const beforeReset = endsAt - hour;
  t.mock.method(Date, "now", () => beforeReset);
  const { read, vote } = ratingHandlers({
    ratingGuests: [guest],
    ratingNetworkCooldowns: [{ key: "network", expiresAt: endsAt + hour }],
  });
  assert.deepEqual(
    (await read({ now: beforeReset, networkKey: "network" })).cooldown,
    {
      source: "network",
      remainingMs: hour,
    },
  );
  assert.deepEqual(await vote(), {
    status: "network-cooldown",
    nextVoteAt: endsAt,
  });
  assert.equal(
    (await read({ now: endsAt, networkKey: "network" })).cooldown,
    null,
  );
});
