import { votingHours } from "../src/lib/assembly-voting-hours";
// These dated scenarios exercise a fixed winter evening window in this isolated test process.
Object.assign(votingHours, { open: 18, close: 20 });
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import directory from "../content/assembly-directory.json" with { type: "json" };
import type { internal } from "../convex/_generated/api";
import { isRatingScore, ratingLimitsAt } from "../convex/ratingContract";
import {
  cleanDailyVoting,
  changeLimits,
  changeSchedule,
  changeSiteLimit,
  privateRating,
  privateRatingBoard,
  snapshotRows,
  saveRating,
} from "../convex/ratings";
import { assemblyVotingWeek, votingDay } from "../src/lib/assembly-voting-week";

const hour = 60 * 60 * 1_000;
const day = 24 * hour;
const now = Date.parse("2026-12-03T18:00:00Z");
const { startsAt, endsAt } = assemblyVotingWeek(now);
const close = now + hour;
const midnight = votingDay(now).endsAt;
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
  const daily = (tables.dailyVoting ??= []);
  const schedule = {
    on: votingDay(Date.now()).startsAt,
    windowId: 0,
    start: 1080,
    end: 1200,
    paused: false,
  };
  daily.push({
    _id: "control",
    key: "control",
    expiresAt: Number.MAX_SAFE_INTEGER,
    counterDay: midnight,
    vote:
      daily.find((r) => r.key === "all" && r.expiresAt === midnight)?.vote ?? 0,
    control: {
      ...schedule,
      revision: 0,
      used: 12,
      day: schedule.on,
      next: null,
    },
  });
  const ctx = {
    db: {
      system: { get: async () => null },
      query(table: string) {
        let rows = tables[table] ?? [];
        const range = {
          gt(field: string, value: unknown) {
            rows = rows.filter(
              (row) => value === undefined && row[field] !== undefined,
            );
            return range;
          },
          eq(field: string, value: unknown) {
            rows = rows.filter((row) => row[field] === value);
            return range;
          },
        };
        return {
          withIndex(_index: string, select: (index: typeof range) => void) {
            select(range);
            return {
              first: async () => rows[0] ?? null,
              unique: async () => rows[0] ?? null,
              collect: async () => rows,
            };
          },
        };
      },
      async insert(table: string, value: Record<string, unknown>) {
        const rows = (tables[table] ??= []);
        const _id = table + rows.length;
        rows.push({ ...value, _id });
        return _id;
      },
      async patch(id: unknown, update: Record<string, unknown>) {
        const row = Object.values(tables)
          .flat()
          .find((row) => row._id === id);
        if (row) Object.assign(row, update);
      },
    },
    runMutation: async () => ({ ok: true }),
    scheduler: {
      runAt: async () => "publication-job",
      runAfter: async (
        _delay: number,
        _fn: unknown,
        args: { fullUntil?: number },
      ) => {
        if (args.fullUntil) closures.push(args.fullUntil);
      },
    },
  };
  const closures: number[] = [];
  const args = { ...target, credentialHash: guest.credentialHash };
  type Read = typeof internal.ratings.privateRating;
  type Board = typeof internal.ratings.privateRatingBoard;
  type Rank = typeof internal.ratings.snapshotRows;
  type Write = typeof internal.ratings.saveRating;
  // Call the registered handlers with the test clock and indexed fixture rows.
  const readRating = Reflect.get(privateRating, "_handler") as (
    ctx: object,
    args: FunctionArgs<Read>,
  ) => Promise<FunctionReturnType<Read>>;
  const readBoard = Reflect.get(privateRatingBoard, "_handler") as (
    ctx: object,
    args: FunctionArgs<Board>,
  ) => Promise<FunctionReturnType<Board>>;
  const writeRating = Reflect.get(saveRating, "_handler") as (
    ctx: object,
    args: FunctionArgs<Write>,
  ) => Promise<FunctionReturnType<Write>>;
  const readRanking = Reflect.get(snapshotRows, "_handler") as (
    ctx: object,
    args: FunctionArgs<Rank>,
  ) => Promise<FunctionReturnType<Rank>>;
  const snapshot = () =>
    readRanking(ctx, { term: target.term, weekStart: startsAt, archived: false });
  return {
    closures,
    board: (credentialHash = guest.credentialHash) =>
      readBoard(ctx, { credentialHash, now: Date.now() }),
    change: (revision: number, start: number, end: number, paused = false) =>
      Reflect.get(changeSchedule, "_handler")(ctx, {
        ...schedule,
        revision,
        start,
        end,
        paused,
      }),
    scheduleToday: () => {
      (daily.find((r) => r.key === "control")!.control as typeof schedule).on =
        votingDay(Date.now()).startsAt;
    },
    setLimits: (vote: number, warning: number, revision: number) =>
      Reflect.get(changeLimits, "_handler")(ctx, { vote, warning, revision }),
    setWindowLimit: (limit: number, revision: number) =>
      Reflect.get(changeSiteLimit, "_handler")(ctx, {
        limit,
        revision,
        windowId: schedule.windowId,
      }),
    submit: (
      memberId: string,
      score: number | "warning" | null,
      credentialHash = "credential",
      networkKey = "network",
    ) =>
      writeRating(ctx, {
        term: target.term,
        memberId,
        score,
        credentialHash,
        networkKey,
      }),
    snapshot,
    rank: async () =>
      (await snapshot()).totals.map(({ memberId, count, sum, warnings }) => ({
        memberId,
        count,
        sum,
        warnings,
      })),
    read: (
      options: Partial<
        Pick<FunctionArgs<Read>, "cooldownFor" | "networkKey" | "credentialHash">
      > & {
        now?: number;
      } = {},
    ) =>
      readRating(ctx, {
        ...args,
        now,
        cooldownFor: "vote",
        networkKey: "network",
        ...options,
      }),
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
    remainingMs: close - now,
  });
  assert.deepEqual(await vote(), {
    status: "cooldown",
    nextVoteAt: close,
  });
  assert.equal((await read({ now: close })).cooldown, null);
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
    close,
  );
  assert.equal(
    (await read({ cooldownFor: "warning", now: endsAt })).rating.nextWarningAt,
    null,
  );
});

test("a second warning is accepted on the next Belgrade day and adds to the weekly total", async (t) => {
  let currentTime = now;
  t.mock.method(Date, "now", () => currentTime);
  const { rank, read, warn, scheduleToday } = ratingHandlers({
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
    close,
  );
  currentTime += 1000;
  assert.deepEqual(await warn(), { status: "cooldown", nextVoteAt: close });

  currentTime = now + day - hour;
  scheduleToday();
  assert.deepEqual(await warn(), {
    status: "ok",
    recordedAt: currentTime,
    allowance: { vote: 10, warning: 4, full: false, resetsAt: close + day },
    rating: {
      registered: true,
      score: 7,
      nextVoteAt: null,
      nextWarningAt: close + day,
    },
  });
  assert.deepEqual(await rank(), [
    { memberId: target.memberId, count: 1, sum: 7, warnings: 2 },
  ]);
});

test("a network duplicate is blocked until the window closes", async (t) => {
  const beforeReset = endsAt - 5 * hour;
  t.mock.method(Date, "now", () => beforeReset);
  const { read, vote } = ratingHandlers({
    ratingGuests: [guest],
    dailyVoting: [
      {
        key: "network:network",
        expiresAt: endsAt,
        vote: 1,
        warning: 0,
        voted: [target.memberId],
      },
    ],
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
    nextVoteAt: beforeReset + hour,
  });
  assert.equal(
    (await read({ now: endsAt, networkKey: "network" })).cooldown,
    null,
  );
});

test("a write that reaches the mutation at closing is rejected after the schedule lookup", async (t) => {
  t.mock.method(Date, "now", () => Date.parse("2026-12-03T19:00:00Z"));
  const save = Reflect.get(saveRating, "_handler");
  assert.deepEqual(
    await save(
      {
        db: {
          query: () => ({
            withIndex: () => ({
              unique: async () => ({
                control: {
                  on: votingDay(now).startsAt,
                  start: 1080,
                  end: 1200,
                  paused: false,
                },
              }),
            }),
          }),
        },
      },
      { ...target, credentialHash: "credential", score: 8 },
    ),
    { status: "unavailable" },
  );
});

test("new windows refresh both quotas and duplicate checks without clearing weekly results", async (t) => {
  let clock = now;
  t.mock.method(Date, "now", () => clock);
  const { change, setLimits, submit, read, rank } = ratingHandlers({
    ratingGuests: [guest, { _id: "other", credentialHash: "other" }],
  });
  await setLimits(1, 1, 1);
  const id = target.memberId;
  for (const score of [8, "warning"] as const)
    assert.equal((await submit(id, score)).status, "ok");
  await change(1, 1080, 1230);
  assert.equal((await read()).allowance.vote, 0);
  await change(2, 1260, 1320);
  clock += 2 * hour;
  assert.equal((await read({ now: clock })).cooldown, null);
  assert.equal((await read({ now: clock })).allowance.warning, 1);
  for (const score of [10, "warning"] as const) {
    assert.equal((await submit(id, score)).status, "ok");
    assert.equal(
      (await submit(id, score, "credential", "different")).status,
      "cooldown",
    );
    assert.equal((await submit(id, score, "other")).status, "network-cooldown");
  }
  await change(3, 1260, 1350);
  assert.equal((await submit(id, 10)).status, "cooldown");
  await change(4, 1260, 1350, true);
  await change(5, 1260, 1350);
  assert.equal((await submit(id, 9)).status, "ok");
  assert.deepEqual(await rank(), [
    { memberId: id, count: 3, sum: 27, warnings: 2 },
  ]);
});

test("Sunday accepts repeat grades through midnight and Monday starts a new ballot", async (t) => {
  const cutoff = Date.parse("2026-12-06T23:00:00Z");
  let clock = cutoff - 5 * hour;
  t.mock.method(Date, "now", () => clock);
  const { change, setLimits, submit, read, scheduleToday } = ratingHandlers({
    ratingGuests: [guest],
  });
  const [a, b, c] = directory.members;
  await setLimits(10, 5, 1);
  await change(2, 1080, 1440);

  clock = cutoff - 1;
  assert.equal(isRatingScore(0, clock), true);
  assert.equal((await submit(a.id, 5)).status, "ok");
  assert.equal((await submit(b.id, 5)).status, "ok");
  assert.equal((await submit(c.id, 12)).status, "invalid");
  const sunday = (await read({ now: clock })).allowance;
  assert.equal(sunday.vote, 8);
  assert.equal(sunday.warning, 5);
  assert.equal(sunday.usedScores, undefined);
  assert.equal(sunday.resetsAt, cutoff);

  assert.equal(isRatingScore(0, cutoff), false);
  assert.equal(isRatingScore(12, cutoff), true);
  assert.equal(isRatingScore(13, cutoff), false);
  assert.equal(isRatingScore(1.5, cutoff), false);

  clock = cutoff + 18 * hour;
  scheduleToday();
  const monday = (await read({ now: clock })).allowance;
  assert.equal(monday.vote, 12);
  assert.equal(monday.warning, 5);
  assert.deepEqual(monday.usedScores, []);
  assert.equal((await submit(a.id, 0)).status, "invalid");
  assert.equal((await submit(a.id, 12)).status, "ok");
  assert.deepEqual(ratingLimitsAt(clock, { vote: 0, warning: 5 }), {
    vote: 0,
    warning: 5,
  });
  await setLimits(10, 5, 3);
  assert.equal((await read({ now: clock })).allowance.vote, 9);
});

test("grades are consumed once per browser and network and reset in the next voting round", async (t) => {
  let clock = Date.parse("2026-12-07T18:00:00Z");
  t.mock.method(Date, "now", () => clock);
  const { board, change, submit, read } = ratingHandlers({
    ratingGuests: [guest, { _id: "other", credentialHash: "other" }],
  });
  const [first, ...others] = directory.members;
  const differentDeputy = others[11].id;
  assert.deepEqual((await board()).grades, []);
  assert.equal((await submit(first.id, 12)).status, "ok");
  assert.equal((await submit(first.id, 5)).status, "cooldown");
  assert.equal((await submit(first.id, 5, "other")).status, "network-cooldown");
  const networkReuse = await submit(others[0].id, 12, "other");
  assert.equal(networkReuse.status, "score-used");
  if (networkReuse.status === "score-used")
    assert.deepEqual(networkReuse.allowance.usedScores, [12]);
  assert.deepEqual(
    (await read({ now: clock, credentialHash: "other" })).allowance.usedScores,
    [12],
  );
  assert.equal(
    (await submit(differentDeputy, 12, "other", "other-network")).status,
    "ok",
  );
  const reused = await submit(others[0].id, 12);
  assert.equal(reused.status, "score-used");
  if (reused.status === "score-used") {
    assert.equal(reused.allowance.vote, 11);
    assert.deepEqual(reused.allowance.usedScores, [12]);
  }
  assert.equal((await submit(first.id, "warning")).status, "ok");
  for (const { id } of others.slice(0, 4))
    assert.equal((await submit(id, "warning")).status, "ok");
  assert.equal((await submit(others[4].id, "warning")).status, "daily-limit");
  assert.deepEqual((await read({ now: clock })).allowance.usedScores, [12]);
  assert.deepEqual((await board()).grades, [{ score: 12, memberId: first.id }]);
  assert.deepEqual((await board("other")).grades, [{ score: 12, memberId: differentDeputy }]);
  assert.deepEqual((await board("unknown")).grades, []);

  for (const [index, { id }] of others.slice(0, 11).entries()) {
    const score = index + 1;
    assert.equal((await submit(id, score)).status, "ok", `Grade ${score}`);
  }
  const spent = (await read({ now: clock })).allowance;
  assert.equal(spent.vote, 0);
  assert.equal(spent.warning, 0);
  assert.deepEqual(spent.usedScores, [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.equal((await submit(others[12].id, 12)).status, "daily-limit");
  const grades = [
    { score: 12, memberId: first.id },
    ...others.slice(0, 11).map(({ id }, index) => ({ score: index + 1, memberId: id })),
  ];
  assert.deepEqual((await board()).grades, grades);

  await change(1, 1080, 1230);
  assert.deepEqual((await read({ now: clock })).allowance.usedScores, spent.usedScores);
  assert.deepEqual(await board(), { endsAt: clock + 90 * 60_000, grades });
  await change(2, 1260, 1320);
  clock += 2 * hour;
  assert.deepEqual((await read({ now: clock })).allowance.usedScores, []);
  assert.deepEqual(
    (await read({ now: clock, credentialHash: "other" })).allowance.usedScores,
    [],
  );
  assert.deepEqual((await board()).grades, []);
  assert.equal((await submit(first.id, 12)).status, "ok");
  assert.equal((await submit(first.id, "warning")).status, "ok");
});

test("the two openings during the repeated autumn hour have separate limits", async (t) => {
  let clock = Date.parse("2026-10-25T00:00:00Z");
  t.mock.method(Date, "now", () => clock);
  const { change, vote, read } = ratingHandlers({ ratingGuests: [guest] });
  await change(1, 135, 165);
  clock += hour / 2;
  assert.equal((await vote()).status, "ok");
  assert.equal((await vote()).status, "cooldown");
  clock += hour;
  assert.equal((await read({ now: clock })).allowance.vote, 10);
  assert.equal((await vote()).status, "ok");
});

test("dashboard limits retain spent votes, allow zero and reject stale edits", async (t) => {
  t.mock.method(Date, "now", () => now);
  const { submit, setLimits, read } = ratingHandlers({ ratingGuests: [guest] });
  const [a, b] = directory.members;
  assert.equal((await submit(a.id, 8)).status, "ok");
  await setLimits(1, 0, 1);
  assert.equal((await submit(b.id, 8)).status, "daily-limit");
  assert.equal((await submit(b.id, "warning")).status, "daily-limit");
  await setLimits(3, 1, 2);
  await setLimits(3, 1, 2);
  await assert.rejects(setLimits(1, 1, 1));
  await assert.rejects(setLimits(-1, 1, 3));
  await assert.rejects(setLimits(1, 0.5, 3));
  assert.deepEqual((await read()).allowance, {
    vote: 2,
    warning: 1,
    limits: { vote: 3, warning: 1 },
    full: false,
    resetsAt: close,
  });
  assert.equal((await submit(b.id, "warning")).status, "ok");
});

for (const editAt of [close - 60_000, close]) {
  test(`an extension ${editAt < close ? "before" : "at"} closing keeps results, quotas and duplicate checks`, async (t) => {
    let clock = now - 2 * hour;
    t.mock.method(Date, "now", () => clock);
    const { change, setLimits, setWindowLimit, submit, read, snapshot } =
      ratingHandlers({
        ratingGuests: [guest, { _id: "other", credentialHash: "other" }],
      });
    const [a, b, c] = directory.members;
    const original = await change(1, 1090, 1200);
    const extendedClose = close + hour;
    clock = now;
    await setLimits(1, 1, 2);
    await setWindowLimit(100, 3);
    for (const score of [8, "warning"] as const) {
      assert.equal((await submit(a.id, score)).status, "ok");
      assert.equal((await submit(b.id, score)).status, "daily-limit");
    }

    const before = await snapshot();
    clock = editAt;
    const extension = await change(4, 1090, 1260);
    assert.deepEqual(await change(4, 1090, 1260), extension);
    assert.equal(extension.windowId, original.windowId);
    assert.equal(extension.siteUsage.vote, 1);
    assert.equal(extension.siteUsage.warning, 1);
    assert.equal(extension.siteUsage.limit, 100);
    assert.deepEqual((await snapshot()).totals, before.totals);

    clock = close + 30 * 60_000;
    const atCurrentTime = () => read({ now: clock });
    const spent = (await atCurrentTime()).allowance;
    assert.equal(spent.vote, 0);
    assert.equal(spent.warning, 0);
    assert.equal(spent.resetsAt, extendedClose);
    await setLimits(2, 2, 5);
    const available = (await atCurrentTime()).allowance;
    assert.equal(available.vote, 1);
    assert.equal(available.warning, 1);
    for (const score of [9, "warning"] as const) {
      assert.deepEqual(await submit(a.id, score, "credential", "other"), {
        status: "cooldown",
        nextVoteAt: extendedClose,
      });
      assert.deepEqual(await submit(a.id, score, "other"), {
        status: "network-cooldown",
        nextVoteAt: extendedClose,
      });
      assert.equal((await submit(b.id, score)).status, "ok");
      assert.equal((await submit(c.id, score)).status, "daily-limit");
    }

    clock = extendedClose;
    assert.equal((await submit(c.id, 10)).status, "unavailable");
    const final = await snapshot();
    assert.deepEqual(final.windowRange, {
      ...before.windowRange,
      endsAt: extendedClose,
    });
    assert.deepEqual(
      final.totals.map(({ memberId, count, sum, warnings }) => ({
        memberId, count, sum, warnings,
      })),
      [
        { memberId: a.id, count: 1, sum: 8, warnings: 1 },
        { memberId: b.id, count: 1, sum: 9, warnings: 1 },
      ],
    );
  });
}

test("daily quotas follow both identities, remain separate and survive withdrawals", async (t) => {
  let clock = now;
  t.mock.method(Date, "now", () => clock);
  const { submit, scheduleToday } = ratingHandlers({
    ratingGuests: [guest, { _id: "other", credentialHash: "other" }],
  });
  const ids = directory.members.slice(0, 12).map((x) => x.id);
  for (const id of ids.slice(0, 10))
    assert.equal((await submit(id, 0)).status, "ok");
  for (const id of ids.slice(0, 5))
    assert.equal((await submit(id, "warning")).status, "ok");
  assert.equal((await submit(ids[0], null)).status, "ok");
  for (const [browser, network] of [
    ["other", "network"],
    ["credential", "different"],
  ]) {
    for (const score of [10, "warning"] as const)
      assert.deepEqual(await submit(ids[11], score, browser, network), {
        status: "daily-limit",
        allowance: { vote: 0, warning: 0, full: false, resetsAt: close },
      });
  }
  assert.equal(
    (await submit(ids[0], 10, "other", "network")).status,
    "network-cooldown",
  );
  assert.equal((await submit(ids[0], 10, "other", "different")).status, "ok");
  clock += day;
  scheduleToday();
  assert.equal((await submit(ids[0], 10)).status, "ok");
});
test("the shared ceiling applies across networks and a new Belgrade day can have a new window", async (t) => {
  const saved = process.env;
  t.after(() => {
    process.env = saved;
  });
  process.env = {
    ...saved,
    ASSEMBLY_DAILY_LIMIT: "1",
    ASSEMBLY_CONTROL_KEY: "fixture",
  };
  let clock = now;
  t.mock.method(Date, "now", () => clock);
  const { submit, scheduleToday, closures } = ratingHandlers({
    ratingGuests: [guest, { _id: "other", credentialHash: "other" }],
  });
  assert.equal((await submit(target.memberId, 5)).status, "ok");
  assert.equal(
    (await submit(target.memberId, "warning", "other", "other")).status,
    "daily-limit",
  );
  assert.deepEqual(closures, [votingDay(clock).endsAt]);
  clock += day;
  scheduleToday();
  assert.equal(
    (await submit(target.memberId, "warning", "other", "other")).status,
    "ok",
  );
});

test("a second same-day window resets shared and personal allowances", async (t) => {
  let clock = now;
  t.mock.method(Date, "now", () => clock);
  const { submit, setLimits, setWindowLimit, change, read } = ratingHandlers({
    ratingGuests: [guest, { _id: "other", credentialHash: "other" }],
  });
  const [a, b, c] = directory.members;
  await setLimits(1, 1, 1);
  await setWindowLimit(1, 2);
  assert.equal((await submit(a.id, 5)).status, "ok");
  const exhausted = await submit(b.id, "warning", "other", "other");
  assert.equal(exhausted.status, "daily-limit");
  if (exhausted.status === "daily-limit")
    assert.equal(exhausted.retryAt, Date.parse("2026-12-03T19:00:00Z"));
  await setWindowLimit(2, 3);
  assert.equal((await submit(b.id, "warning", "other", "other")).status, "ok");
  assert.equal((await read()).allowance.full, true);
  clock = close + hour / 2;
  await change(4, 1230, 1350);
  const { allowance } = await read({ now: clock });
  assert.equal(allowance.full, false);
  assert.equal(allowance.vote, 1);
  assert.equal(allowance.siteLimitWindow, 4);
  assert.equal((await submit(c.id, 5)).status, "ok");
  assert.equal((await submit(c.id, 5, "other", "other")).status, "ok");
});

test("a dated ceiling applies only on its Belgrade calendar day", async (t) => {
  const saved = process.env;
  t.after(() => {
    process.env = saved;
  });
  process.env = {
    ...saved,
    ASSEMBLY_DAILY_LIMIT: "3000",
    ASSEMBLY_DAILY_LIMIT_OVERRIDE: "2026-12-03:7500",
  };
  t.mock.method(Date, "now", () => now);
  const { read, vote } = ratingHandlers({
    ratingGuests: [guest],
    dailyVoting: [
      { _id: "today", key: "all", expiresAt: midnight, vote: 7499 },
      { _id: "tomorrow", key: "all", expiresAt: midnight + day, vote: 3000 },
    ],
  });

  assert.deepEqual((await read()).allowance, {
    vote: 10,
    warning: 5,
    full: false,
    resetsAt: close,
  });
  assert.equal((await read({ now: midnight })).allowance.full, false);
  process.env.ASSEMBLY_DAILY_LIMIT = "0";
  assert.equal((await read()).allowance.full, true);
  process.env.ASSEMBLY_DAILY_LIMIT = "3000";
  const last = await vote();
  assert.equal(last.status, "ok");
  if (last.status === "ok") assert.equal(last.allowance.full, true);
  assert.equal((await read()).allowance.full, true);
});
test("local midnight follows both daylight saving transitions", () => {
  for (const [date, hours] of [
    ["2026-03-29", 23],
    ["2026-10-25", 25],
  ] as const) {
    const day = votingDay(Date.parse(date + "T12:00Z"));
    assert.equal(day.endsAt - day.startsAt, hours * hour);
  }
});

test("cleanup deletes only expired rows and schedules another batch only when full", async (t) => {
  t.mock.method(Date, "now", () => now);
  const records = Array.from({ length: 258 }, (_, i) => ({
    _id: String(i),
    expiresAt: i === 257 ? midnight : now,
  }));
  let queued = 0;
  const ctx = {
    db: {
      query: (table: string) => {
        assert.equal(table, "dailyVoting");
        return {
          withIndex: (name: string, range: (q: object) => void) => {
            assert.equal(name, "by_expiry_key");
            let cutoff = 0;
            range({
              lte(field: string, value: number) {
                assert.equal(field, "expiresAt");
                cutoff = value;
              },
            });
            return {
              take: async (n: number) =>
                records.filter((r) => r.expiresAt <= cutoff).slice(0, n),
            };
          },
        };
      },
      delete: async (id: string) => {
        records.splice(
          records.findIndex((row) => row._id === id),
          1,
        );
      },
    },
    scheduler: {
      runAfter: async () => {
        queued++;
      },
    },
  };
  const run = Reflect.get(cleanDailyVoting, "_handler");
  await run(ctx, {});
  assert.equal(records.length, 2);
  assert.equal(queued, 1);
  await run(ctx, {});
  assert.deepEqual(records, [{ _id: "257", expiresAt: midnight }]);
  assert.equal(queued, 1);
});
