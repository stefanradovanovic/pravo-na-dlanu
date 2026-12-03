import assert from "node:assert/strict";
import { test } from "node:test";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import directory from "../content/assembly-directory.json" with { type: "json" };
import type { internal } from "../convex/_generated/api";
import { privateRating, saveRating } from "../convex/ratings";
import { assemblyVotingWeek } from "../src/lib/assembly-voting-week";

const hour = 60 * 60 * 1_000;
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
            return { unique: async () => rows[0] ?? null };
          },
        };
      },
      insert: async () => "inserted-row",
      patch: async () => {},
    },
    runMutation: async () => ({ ok: true }),
    scheduler: { runAt: async () => {} },
  };
  const args = { ...target, credentialHash: guest.credentialHash };
  type Read = typeof internal.ratings.privateRating;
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
  return {
    read: (options: { now?: number; networkKey?: string } = {}) =>
      readRating(ctx, { ...args, now, cooldownFor: "vote", ...options }),
    vote: (networkKey = "network") =>
      writeRating(ctx, { ...args, networkKey, score: 10 }),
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
