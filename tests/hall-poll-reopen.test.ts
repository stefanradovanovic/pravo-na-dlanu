import assert from "node:assert/strict";
import { test } from "node:test";
import { closeScheduled, manage, refresh } from "../convex/hallPolls";
import type { PollRoom } from "../convex/hallPollContract";

function fixture(room: PollRoom = "hall", currentId = "poll") {
  const poll = {
    _id: "poll",
    room: room === "office" ? "office" : undefined,
    question: "Изаберите кандидата",
    ticker: "Победник: Први · Гласова: 7",
    status: "finished",
    revision: 4,
    openedAt: 100,
    endsAt: 200,
    options: [
      { id: "1", label: "Први", votes: 7 },
      { id: "2", label: "Други", votes: 3 },
    ],
    winnerIds: ["1"],
    resultsVersion: 2,
    refreshedAt: 200,
    refreshMinutes: 15,
    nextRefreshAt: null as number | null,
  };
  const publication = { _id: "publication", pollId: currentId };
  const other = { _id: "other", status: "finished", endsAt: undefined };
  const totals = { _id: "totals", counts: [7, 3] };
  const writes: string[] = [];
  const jobs: { dueAt: number; args: object }[] = [];
  const ctx = {
    db: {
      normalizeId: (_: string, id: string) => id,
      get: async (_: string, id: string) =>
        id === poll._id ? poll : id === other._id ? other : null,
      query: (table: string) => ({
        withIndex: (index: string) => ({
          unique: async () =>
            table === "hallPublication" ? publication : totals,
          order: () => ({ take: async () => [poll] }),
          async *[Symbol.asyncIterator]() {
            if (index !== "by_room_and_schedule") yield poll;
          },
        }),
      }),
      patch: async (table: string, id: string, data: object) => {
        writes.push(table);
        Object.assign(
          id === poll._id ? poll : id === totals._id ? totals : publication,
          data,
        );
      },
    },
    scheduler: {
      runAt: async (dueAt: number, _: unknown, args: object) => {
        jobs.push({ dueAt, args });
      },
    },
  };
  const reopen = (revision = poll.revision, targetRoom = room) =>
    Reflect.get(manage, "_handler")(ctx, {
      room: targetRoom,
      command: { operation: "reopen", pollId: poll._id, revision },
    });
  return { poll, publication, other, totals, writes, jobs, ctx, reopen };
}

for (const room of ["hall", "office"] as const) {
  test(`${room}: the professor and deputy remain distinct in saved polls`, async () => {
    const f = fixture(room);
    Object.assign(f.poll.options[0], {
      presetId: "milos-pavlovic-fdu",
      label: "Милош Павловић (ФДУ)",
    });
    Object.assign(f.poll.options[1], {
      deputyId: "1586",
      label: "Павловић Милош",
    });
    const result = await f.reopen();
    assert.deepEqual(
      result.data.polls[0].options.map(({ label }: { label: string }) => label),
      ["Проф. Милош Павловић", "Павловић Милош"],
    );
    const duplicate = await Reflect.get(manage, "_handler")(f.ctx, {
      room,
      command: {
        operation: "add-card",
        pollId: f.poll._id,
        revision: f.poll.revision,
        option: { presetId: "milos-pavlovic-fdu", label: "" },
      },
    });
    assert.equal(duplicate.status, "invalid");
    assert.deepEqual(f.totals.counts, [7, 3]);
  });

  test(`${room}: editing the question keeps votes and independent LCD messages`, async () => {
    for (const status of ["draft", "open", "paused", "finished"]) {
      const f = fixture(room);
      f.poll.status = status;
      if (status === "open") f.poll.ticker = f.poll.question;
      const before = structuredClone(f.poll);
      const edit = (question: string) =>
        Reflect.get(manage, "_handler")(f.ctx, {
          room,
          command: {
            operation: "question",
            pollId: before._id,
            revision: before.revision,
            question,
          },
        });
      for (const invalid of ["  ", "a".repeat(201)]) {
        assert.equal((await edit(invalid)).status, "invalid");
      }
      assert.equal((await edit("  Ново питање?  ")).status, "ok");
      assert.equal((await edit("Застарело питање")).status, "conflict");
      assert.deepEqual(f.poll, {
        ...before,
        question: "Ново питање?",
        ticker: status === "open" ? "Ново питање?" : before.ticker,
        revision: before.revision + 1,
      });
      assert.deepEqual(f.writes, ["hallPolls"]);
    }
  });

  test(`${room}: resetting clears pending, published and hidden votes without changing poll timing`, async () => {
    for (const status of ["open", "paused", "finished"]) {
      const f = fixture(room);
      f.poll.status = status;
      if (status === "open") f.poll.nextRefreshAt = 12345;
      Object.assign(f.poll.options[1], { hidden: true });
      f.totals.counts = [10, 5];
      const before = structuredClone(f.poll);
      const reset = () =>
        Reflect.get(manage, "_handler")(f.ctx, {
          room,
          command: {
            operation: "reset-votes",
            pollId: before._id,
            revision: before.revision,
          },
        });
      assert.equal((await reset()).status, "ok");
      assert.deepEqual(f.totals.counts, [0, 0]);
      assert.deepEqual(f.poll, {
        ...before,
        options: before.options.map((option) => ({ ...option, votes: 0 })),
        revision: before.revision + 1,
        resultsVersion: before.resultsVersion + 1,
        refreshedAt: f.poll.refreshedAt,
        ticker: status === "finished" ? before.question : before.ticker,
        winnerIds: [],
      });
      assert.equal((await reset()).status, "conflict");
      assert.deepEqual(f.writes, ["hallPollTotals", "hallPolls"]);
    }
  });

  test(`${room}: reopening retains votes and the original opening, clears the outcome and restarts publication`, async () => {
    const f = fixture(room);
    const before = structuredClone(f.poll);
    const now = Date.now();
    const result = await f.reopen();
    assert.equal(result.status, "ok");
    assert.equal(result.data.currentId, f.poll._id);
    assert.equal(f.poll.status, "open");
    assert.equal(f.poll.revision, before.revision + 1);
    assert.equal(f.poll.openedAt, before.openedAt);
    assert.equal(f.poll.endsAt, undefined);
    assert.equal(f.poll.ticker, before.question);
    assert.deepEqual(f.poll.winnerIds, []);
    assert.deepEqual(f.poll.options, before.options);
    assert.deepEqual(f.totals.counts, [7, 3]);
    assert.equal(f.poll.resultsVersion, before.resultsVersion);
    assert.equal(f.poll.refreshedAt, before.refreshedAt);
    assert(f.poll.nextRefreshAt! >= now + 15 * 60_000);
    assert.deepEqual(f.jobs, [
      {
        dueAt: f.poll.nextRefreshAt,
        args: { pollId: f.poll._id, dueAt: f.poll.nextRefreshAt },
      },
    ]);
    assert.deepEqual(f.writes, ["hallPolls"]);

    await Reflect.get(closeScheduled, "_handler")(f.ctx, {
      pollId: f.poll._id,
      dueAt: before.endsAt,
    });
    await Reflect.get(refresh, "_handler")(f.ctx, {
      pollId: f.poll._id,
      dueAt: before.refreshedAt,
    });
    assert.equal(f.poll.status, "open");
    assert.deepEqual(f.writes, ["hallPolls"]);
  });
}

test("reopening a previous poll republishes it without replacing another running poll", async () => {
  for (const status of ["open", "paused"]) {
    const f = fixture("hall", "other");
    f.other.status = status;
    assert.deepEqual(await f.reopen(), { status: "conflict" });
    assert.deepEqual(f.writes, []);
    assert.deepEqual(f.jobs, []);
    assert.equal(f.publication.pollId, "other");
  }
  const f = fixture("hall", "other");
  assert.equal((await f.reopen()).status, "ok");
  assert.equal(f.publication.pollId, f.poll._id);
  assert.deepEqual(f.writes, ["hallPublication", "hallPolls"]);
});

test("reopening rejects stale revisions, other rooms and polls that are not finished", async () => {
  const f = fixture();
  assert.deepEqual(await f.reopen(3), { status: "conflict" });
  assert.deepEqual(await f.reopen(4, "office"), { status: "invalid" });
  for (const status of ["draft", "open", "paused"]) {
    f.poll.status = status;
    assert.deepEqual(await f.reopen(), { status: "conflict" });
  }
  assert.deepEqual(f.writes, []);
  assert.deepEqual(f.jobs, []);
});
