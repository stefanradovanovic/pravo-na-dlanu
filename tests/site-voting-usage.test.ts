import assert from "node:assert/strict";
import { test } from "node:test";
import { changeSchedule, changeSiteLimit } from "../convex/ratings";
import { votingDay } from "../src/lib/assembly-voting-week";
import { statusAt } from "../src/lib/live-voting";
import {
  newerSiteUsage,
  siteUsageAt,
  type SiteUsageSnapshot,
} from "../src/lib/site-voting-usage";

test("edits retain an open window's counts and a second window starts at zero on the same day", async (t) => {
  let now = Date.parse("2026-12-03T20:00:00Z");
  t.mock.method(Date, "now", () => now);
  const day = votingDay(now);
  const savedEnvironment = process.env;
  process.env = {
    ...savedEnvironment,
    ASSEMBLY_DAILY_LIMIT: "3000",
    ASSEMBLY_DAILY_LIMIT_OVERRIDE: "2026-12-03:9007199254740991",
  };
  t.after(() => {
    process.env = savedEnvironment;
  });
  const original = {
    on: day.startsAt,
    start: 1200,
    end: 1290,
    paused: false,
    revision: 5,
    next: null,
    day: day.startsAt,
    used: 12,
  };
  const row = {
    _id: "control",
    control: { ...original },
    counterDay: day.endsAt,
    vote: 24,
    warning: 6,
  };
  const patches: Record<string, unknown>[] = [];
  const ctx = {
    db: {
      query(table: string) {
        assert.equal(table, "dailyVoting");
        return {
          withIndex(index: string) {
            assert.equal(index, "by_expiry_key");
            return { unique: async () => row };
          },
        };
      },
      async patch(id: string, patch: Record<string, unknown>) {
        assert.equal(id, row._id);
        patches.push(patch);
        Object.assign(row, patch);
      },
    },
    scheduler: {
      runAt: async () => "scheduled-job",
      runAfter: async () => {},
    },
  };
  type Confirmation = { siteUsage: SiteUsageSnapshot };
  const edit = (limit: number, revision: number, windowId = 0) =>
    Reflect.get(changeSiteLimit, "_handler")(ctx, {
      limit,
      revision,
      windowId,
    }) as Promise<Confirmation & { applied: boolean }>;
  const schedule = (
    start: number,
    end: number,
    revision: number,
    paused = false,
    on = day.startsAt,
  ) =>
    Reflect.get(changeSchedule, "_handler")(ctx, {
      on,
      start,
      end,
      paused,
      revision,
    }) as Promise<Confirmation & { windowId: number }>;
  const read = ({ siteUsage }: Confirmation) =>
    siteUsageAt(siteUsage, now, siteUsage.windowId, siteUsage.windowOn);

  assert.equal(
    read(await schedule(1200, 1290, 5))?.limit,
    Number.MAX_SAFE_INTEGER,
  );
  const lowered = await edit(29, 8);
  assert.deepEqual(read(lowered), {
    vote: 24,
    warning: 6,
    total: 30,
    remaining: 0,
    limit: 29,
    confirmedAt: now,
  });
  const raised = await edit(36, 9);
  assert.equal(read(raised)?.remaining, 6);
  assert.equal((await edit(36, 9)).applied, true);
  await assert.rejects(edit(55, 9), /Outdated/);
  await assert.rejects(edit(100, 8), /Outdated/);
  assert.deepEqual(patches, [
    { siteLimit: { windowId: 0, revision: 8, limit: 29 } },
    { siteLimit: { windowId: 0, revision: 9, limit: 36 } },
  ]);
  assert.equal(read(await schedule(1200, 1300, 10, true))?.total, 30);
  assert.equal(read(await schedule(1200, 1300, 11))?.limit, 36);
  assert.equal(row.vote, 24);
  assert.equal(row.warning, 6);
  assert.equal(row.counterDay, day.endsAt);

  now = Date.parse("2026-12-03T21:00:00Z");
  const second = await schedule(1320, 1380, 12);
  assert.equal(second.windowId, 12);
  assert.equal(read(second)?.total, 0);
  assert.equal(read(second)?.limit, Number.MAX_SAFE_INTEGER);
  assert.equal((await edit(2, 13)).applied, false);
  const secondCap = await edit(2, 14, second.windowId);
  assert.equal(read(secondCap)?.remaining, 2);
  assert.equal(
    newerSiteUsage(
      { ...raised.siteUsage, confirmedAt: now + 1 },
      secondCap.siteUsage,
    ),
    false,
  );

  now = day.endsAt;
  assert.equal(read(secondCap), null);
  assert.equal((await edit(2, 14, second.windowId)).applied, false);
  const next = await schedule(0, 60, 15, false, now);
  assert.equal(read(next)?.remaining, 3000);
});

test("raising a full cap can reopen voting only while the window is active and unpaused", () => {
  const now = Date.parse("2026-10-25T12:30:00Z");
  const day = votingDay(now);
  const capped = {
    windowId: 5,
    windowOn: day.startsAt,
    revision: 6,
    limit: 4,
    vote: 3,
    warning: 1,
    confirmedAt: now,
  };
  const raised = { ...capped, revision: 7, limit: 5 };
  assert.equal(day.endsAt - day.startsAt, 25 * 3600000);
  assert.equal(
    newerSiteUsage({ ...capped, confirmedAt: now + 1000 }, raised),
    false,
  );
  assert.equal(newerSiteUsage({ ...raised, vote: 4 }, raised), true);
  const schedule = { on: day.startsAt, start: 0, end: 1440, paused: false };
  assert.equal(
    statusAt({ ...schedule, fullUntil: day.endsAt }, now).open,
    false,
  );
  assert.equal(statusAt(schedule, now).open, true);
  assert.equal(statusAt({ ...schedule, paused: true }, now).open, false);
  assert.equal(statusAt({ ...schedule, end: 12 * 60 }, now).open, false);
  assert.equal(statusAt(schedule, day.endsAt).open, false);
});
