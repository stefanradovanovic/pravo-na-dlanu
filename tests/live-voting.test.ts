import assert from "node:assert/strict";
import { test } from "node:test";
import {
  defaultSchedule,
  extendedRefreshMinutes,
  nextSlot,
  period,
  statusAt,
  validSchedule,
  windows,
} from "../src/lib/live-voting";
import { votingDay } from "../src/lib/assembly-voting-week";
import { changeSchedule, publicationTick, saveRating } from "../convex/ratings";

const minute = 60000;
const midnight = Date.parse("2026-12-09T23:00Z");
const at = (m: number) => midnight + m * minute;
const three = {
  on: midnight,
  start: 14 * 60 + 15,
  end: 17 * 60 + 15,
  paused: false,
};

test("the shared cap closes the active window", () => {
  const capped = { ...three, fullUntil: at(1440) };
  assert.equal(statusAt(capped, at(900)).open, false);
  assert.equal(statusAt(capped, at(900)).scheduled, false);
  assert.match(
    statusAt(capped, at(900)).message,
    /лимит оцена и опомена за овај термин/,
  );
  assert.equal(statusAt(capped, at(900)).until, at(1035));
  assert.equal(
    statusAt(capped, at(1035)).message,
    "Данашње гласање је завршено.",
  );
  assert.equal(
    statusAt(capped, at(1440)).message,
    "Тренутно нема заказаног гласања.",
  );
  assert.equal(
    statusAt({ ...capped, on: at(1440) }, at(1440 + 900)).open,
    true,
  );
});

test("Belgrade status follows the exact minute, pause and local midnight", () => {
  assert.equal(statusAt(three, at(855) - 1).open, false);
  assert.equal(statusAt(three, at(855) - 1).scheduled, true);
  assert.match(statusAt(three, at(800)).message, /14:15.*17:15/);
  assert.equal(statusAt(three, at(855)).open, true);
  assert.equal(statusAt(three, at(855)).scheduled, false);
  assert.equal(statusAt(three, at(1035) - 1).open, true);
  assert.equal(statusAt(three, at(1035)).open, false);
  assert.equal(statusAt(three, at(1035)).scheduled, false);
  assert.match(statusAt(three, at(1035)).message, /завршено/);
  assert.equal(statusAt({ ...three, paused: true }, at(900)).open, false);
  assert.equal(statusAt({ ...three, paused: true }, at(800)).scheduled, false);
  assert.ok(
    validSchedule({ on: midnight, start: 0, end: 1440, paused: false }),
  );
  assert.ok(!validSchedule({ ...three, end: three.start }));
  assert.ok(!validSchedule({ ...three, start: 1.5 }));
});
test("an extension to midnight displays 00:00 and keeps the midnight cutoff", () => {
  const extended = { ...three, end: 1440, extended: true };
  const open = statusAt(extended, at(1439));
  assert.equal(open.message, "Гласање је продужено до 00:00.");
  assert.equal(open.until, at(1440));
  assert.equal(statusAt(extended, at(1440)).open, false);
});

test("regular voting through midnight shows 00:00 before and during voting", () => {
  const schedule = { ...three, start: 18 * 60, end: 1440 };
  assert.equal(period(schedule), "18:00–00:00");
  assert.match(statusAt(schedule, at(1000)).message, /18:00 до 00:00/);
  assert.match(statusAt(schedule, at(1439)).message, /до 00:00\./);
  assert.equal(statusAt(schedule, at(1439)).until, at(1440));
  assert.equal(statusAt(schedule, at(1440)).open, false);
});
test("spring skips missing minutes and autumn represents both occurrences", () => {
  const s = { start: 135, end: 165, paused: false };
  assert.deepEqual(windows(s, Date.parse("2026-03-29T12:00Z")), []);
  const repeated = windows(s, Date.parse("2026-10-25T12:00Z"));
  assert.equal(repeated.length, 2);
  assert.equal(repeated[1].start - repeated[0].start, 3600000);
  assert.equal(statusAt(s, repeated[0].end).open, false);
});
test("two, three, four and six hours distribute twelve slots through closing", () => {
  for (const hours of [2, 3, 4, 6]) {
    const s = {
      on: midnight,
      start: 600,
      end: 600 + 60 * hours,
      paused: false,
    };
    let cursor = midnight;
    for (let i = 0; i < 12; i++) {
      cursor = nextSlot(s, cursor, i)!;
      assert.equal(cursor, at(600 + (i + 1) * hours * 5));
    }
    assert.equal(nextSlot(s, cursor, 12), null);
    assert.equal(nextSlot(s, at(1440), 0), null);
    assert.equal(statusAt(s, at(1440 + 601)).open, false);
  }
  assert.equal(nextSlot({ ...three, paused: true }, midnight, 0), null);
});

test("an extended four-hour window keeps quarter-hour updates through midnight", () => {
  const schedule = {
    ...three,
    start: 20 * 60,
    end: 1440,
    publicationInterval: extendedRefreshMinutes,
  } as const;
  let cursor = at(22 * 60 + 17);
  for (let used = 9; used < 16; used++) {
    cursor = nextSlot(schedule, cursor, used)!;
    assert.equal(cursor, at(20 * 60 + (used + 1) * 15));
  }
  assert.equal(nextSlot(schedule, cursor, 16), null);
});

test("short sessions publish at closing, even when scheduled in the final minute", () => {
  for (const length of [1, 2, 5, 9, 10]) {
    const session = { ...three, start: 600, end: 600 + length };
    const close = at(session.end);
    assert.equal(nextSlot(session, at(550), 0), close);
    assert.equal(nextSlot(session, close - 500, 11), close);
    assert.equal(nextSlot(session, close, 1), null);
    assert.equal(nextSlot(session, close - 500, 12), null);
  }
});

test("transactional schedule edits retain usage and schedule extended updates past the ordinary limit", async (t) => {
  let now = at(800);
  t.mock.method(Date, "now", () => now);
  let row!: Record<string, unknown> & {
    control: { job: string; next: number; used: number; day: number };
  };
  const jobs = new Map<string, unknown>();
  let seq = 0,
    publications = 0;
  const ctx = {
    db: {
      query: () => ({ withIndex: () => ({ unique: async () => row ?? null }) }),
      insert: async (_table: string, value: object) => {
        row = { ...value, _id: "control" } as unknown as typeof row;
        return "control";
      },
      patch: async (_id: string, value: object) => Object.assign(row, value),
      system: {
        get: async (id: string) =>
          jobs.has(id) ? { state: { kind: "pending" } } : null,
      },
    },
    scheduler: {
      runAt: async (_time: number, _fn: unknown, args: unknown) => {
        const id = String(++seq);
        jobs.set(id, args);
        return id;
      },
      cancel: async (id: string) => jobs.delete(id),
      runAfter: async () => {
        publications++;
      },
    },
  };
  const change = Reflect.get(changeSchedule, "_handler"),
    tick = Reflect.get(publicationTick, "_handler");
  await change(ctx, { ...defaultSchedule, revision: 0 });
  const stale = { revision: 0, slot: at(1090) };
  await change(ctx, { ...three, revision: 1 });
  assert.equal(row.control.next, at(870));
  now = at(870);
  const first = jobs.get(row.control.job);
  await tick(ctx, first);
  await tick(ctx, first);
  await tick(ctx, stale);
  assert.equal(publications, 1);
  now = at(875);
  await change(ctx, { ...three, paused: true, revision: 2 });
  assert.equal(row.control.next, null);
  assert.equal(publications, 2);
  assert.deepEqual(await Reflect.get(saveRating, "_handler")(ctx, {}), {
    status: "unavailable",
  });
  await change(ctx, { ...three, revision: 3 });
  await change(ctx, { ...three, revision: 3 });
  await assert.rejects(change(ctx, { ...three, revision: 1 }));
  while (row.control.used < 11) {
    now = row.control.next;
    await tick(ctx, jobs.get(row.control.job));
  }
  assert.equal(row.control.next, at(three.end));
  now = row.control.next;
  const previousClose = jobs.get(row.control.job);
  await change(ctx, { ...three, end: 1080, revision: 4 });
  await tick(ctx, previousClose);
  assert.equal(publications, 11);
  for (const slot of [1050, 1065, 1080]) {
    assert.equal(row.control.next, at(slot));
    now = row.control.next;
    await tick(ctx, jobs.get(row.control.job));
  }
  assert.equal(publications, 14);
  assert.equal(row.control.next, null);
  now = at(1440 + 900);
  assert.deepEqual(await Reflect.get(saveRating, "_handler")(ctx, {}), {
    status: "unavailable",
  });
  await change(ctx, { ...three, on: at(1440), revision: 5 });
  now = row.control.next;
  await tick(ctx, jobs.get(row.control.job));
  assert.equal(row.control.used, 1);
  assert.equal(row.control.day, votingDay(now).startsAt);
  const before = publications;
  await change(ctx, {
    ...three,
    on: at(1440),
    revision: 6,
    publicationInterval: extendedRefreshMinutes,
  });
  assert.equal(publications, before);
  assert.equal(row.control.used, 1);
  assert.equal(row.control.next, at(1440 + 915));

  const tomorrow = { ...three, on: at(1440) };
  now = row.control.next;
  await tick(ctx, jobs.get(row.control.job));
  const beforeChange = publications;
  Object.assign(row, {
    counterDay: votingDay(now).endsAt,
    counterWindow: Reflect.get(row.control, "windowId"),
    vote: 75,
    warning: 12,
  });
  const { control: old, ...votingState } = row;
  const previousJob = jobs.get(old.job);
  const update = { ...tomorrow, revision: 7, refreshMinutes: 30 };
  await assert.rejects(change(ctx, { ...update, refreshMinutes: 15.5 }));
  await assert.rejects(change(ctx, { ...update, end: tomorrow.end + 1 }));
  const saved = await change(ctx, update);
  assert.equal(saved.refreshMinutes, 30);
  assert.equal(saved.next, at(1440 + 945));
  assert.equal(saved.windowId, Reflect.get(old, "windowId"));
  assert.equal(saved.siteUsage.vote, 75);
  assert.equal(saved.siteUsage.warning, 12);
  const { control: current, ...preserved } = row;
  assert.deepEqual(preserved, votingState);
  assert.equal(current.used, old.used);
  assert.equal(jobs.has(old.job), false);
  assert.equal((await change(ctx, update)).next, current.next);
  await tick(ctx, previousJob);
  assert.equal(publications, beforeChange);

  const faster = await change(ctx, {
    ...tomorrow,
    revision: 8,
    refreshMinutes: 15,
  });
  assert.equal(faster.next, at(1440 + 930));
  now = faster.next;
  await tick(ctx, jobs.get(row.control.job));
  assert.equal(publications, beforeChange + 1);
  assert.equal(row.control.next, at(1440 + 945));
  const extended = await change(ctx, {
    ...tomorrow,
    end: tomorrow.end + 4,
    revision: 9,
  });
  assert.equal(extended.refreshMinutes, 15);
  assert.equal(nextSlot(extended, at(1440 + 1035), 12), at(1440 + 1039));
  now = extended.next;
  const dueJob = jobs.get(row.control.job);
  const reset = await change(ctx, {
    ...tomorrow,
    end: tomorrow.end + 4,
    revision: 10,
    refreshMinutes: null,
  });
  await tick(ctx, dueJob);
  assert.equal(publications, beforeChange + 2);
  assert.equal(reset.next, at(1440 + 960));
  assert.equal(reset.refreshMinutes, undefined);
  assert.equal(reset.publicationInterval, extendedRefreshMinutes);
});
