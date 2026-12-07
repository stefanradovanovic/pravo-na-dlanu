import assert from "node:assert/strict";
import { test } from "node:test";
import { votingInstant, votingMidnight } from "../src/lib/assembly-voting-week";
import { nextSlot, statusAt } from "../src/lib/live-voting";
import { openScheduled } from "../convex/hallPolls";

test("future windows start on Serbian time with a fresh publication budget", () => {
  const on = votingMidnight("2027-07-01");
  assert.equal(on, Date.parse("2027-06-30T22:00Z"));
  const s = { on, start: 600, end: 660, paused: false };
  assert.equal(statusAt(s, on - 1).scheduled, true);
  assert.equal(statusAt(s, on - 1).open, false);
  assert.equal(statusAt(s, on + 600 * 60000).open, true);
  assert.equal(nextSlot(s, on - 1, 12), nextSlot(s, on, 0));
  assert.ok(nextSlot(s, on - 1, 12)! > on);
  assert.equal(votingInstant("2027-03-28T02:30"), undefined);
  assert.equal(
    votingInstant("2027-10-31T02:30"),
    Date.parse("2027-10-31T00:30Z"),
  );
});

test("scheduled opening ignores stale jobs and protects the running poll", async () => {
  const run = Reflect.get(openScheduled, "_handler");
  const poll = {
    _id: "new",
    room: "office",
    revision: 1,
    status: "draft",
    scheduledAt: 100,
    refreshMinutes: 15,
  };
  const previous = { status: "paused" };
  const writes: string[] = [];
  const ctx = {
    db: {
      get: async (_: string, id: string) => (id === "new" ? poll : previous),
      query: () => ({
        withIndex: () => ({
          unique: async () => ({ _id: "pub", pollId: "old" }),
        }),
      }),
      patch: async (table: string, _: string, data: object) => {
        writes.push(table);
        if (table === "hallPolls") Object.assign(poll, data);
      },
    },
    scheduler: { runAt: async () => writes.push("refresh") },
  };
  await run(ctx, { pollId: "new", dueAt: 100 });
  previous.status = "finished";
  await run(ctx, { pollId: "new", dueAt: 99 });
  assert.deepEqual(writes, []);
  await run(ctx, { pollId: "new", dueAt: 100 });
  assert.equal(poll.status, "open");
  assert.equal(poll.scheduledAt, undefined);
  assert.deepEqual(writes, ["hallPublication", "refresh", "hallPolls"]);
});
