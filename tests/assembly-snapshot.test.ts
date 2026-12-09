import { votingHours } from "../src/lib/assembly-voting-hours";
// These dated scenarios exercise a fixed winter evening window in this isolated test process.
Object.assign(votingHours, { open: 18, close: 20 });
import { generateKeyPairSync } from "node:crypto";
import { signSnapshot } from "../src/lib/assembly-signature";
import {
  nextPublication,
  publicationCronHours,
  publicationDue,
  votingOpen,
} from "../src/lib/assembly-voting-hours";
import assert from "node:assert/strict";
import { test } from "node:test";
import { onRequestGet } from "../functions/api/assembly-time";
import { onRequest } from "../functions/api/assembly-results";
import { publishSnapshot, snapshotRows } from "../convex/ratings";
import directory from "../content/assembly-directory.json" with { type: "json" };
import { assemblyVotingWeek, votingDay } from "../src/lib/assembly-voting-week";
import {
  snapshotUrl,
  type AssemblySnapshot,
} from "../src/lib/assembly-snapshot";

const now = Date.parse("2026-12-10T17:00:00Z");
const week = assemblyVotingWeek(now).startsAt;
const previous = assemblyVotingWeek(week - 1).startsAt;
const term = directory.term;
const origin = "https://example.org";
const pair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const secret = pair.privateKey
  .export({ format: "der", type: "pkcs8" })
  .toString("base64");
const publicKey = pair.publicKey
  .export({ format: "der", type: "spki" })
  .toString("base64");
const row = { memberId: directory.members[0].id, count: 12, sum: 73 };
const rows = {
  firstWeek: previous,
  totals: [{ ...row, memberName: "Име", warnings: 1 }],
  profiles: [{ ...row, count: 10, sum: 60 }],
};
function fixture() {
  const values = new Map<string, string>();
  const env = {
    ASSEMBLY_PUBLIC_KEY: publicKey,
    ASSEMBLY_RESULTS: {
      async get(key: string) {
        return values.get(key) ?? null;
      },
      async put(key: string, value: string) {
        values.set(key, value);
      },
    },
  };
  const serve = (request: Request) => onRequest({ request, env });
  const get = (archived = false) =>
    serve(
      new Request(
        origin + snapshotUrl(term, archived ? previous : week, archived),
      ),
    );
  return { serve, get, values };
}

test("only authenticated, matching public snapshots replace the last good copy", async () => {
  const { serve, get } = fixture();
  const data = {
    ...rows,
    term,
    weekStart: week,
    updatedAt: Date.now(),
    intervalMinutes: 60,
    archived: false,
    privateField: "omit",
  };
  const put = async (body: unknown, token?: string) =>
    serve(
      new Request(origin + snapshotUrl(term, week, false), {
        method: "PUT",
        headers: {
          "X-Assembly-Signature":
            token ?? (await signSnapshot(JSON.stringify(body), secret)),
        },
        body: JSON.stringify(body),
      }),
    );
  assert.equal((await get()).status, 404);
  assert.equal((await put(data, "incorrect")).status, 403);
  assert.equal((await put(data)).status, 200);
  assert.equal((await put({ ...data, weekStart: previous })).status, 400);
  assert.equal((await put({ ...data, totals: null })).status, 400);
  const response = await get();
  assert.match(response.headers.get("cache-control")!, /max-age=60/);
  assert.equal(
    response.headers.get("access-control-allow-origin"),
    "https://pravonadlanu.com",
  );
  const result = await response.json();
  assert.equal(result.privateField, undefined);
  assert.deepEqual(result.profiles, rows.profiles);
  assert.deepEqual(result.totals, rows.totals);
});

test("a midnight closing snapshot is available while the live key still serves pre-close data", async (t) => {
  const { serve, get, values } = fixture();
  const close = assemblyVotingWeek(week).endsAt;
  t.mock.method(Date, "now", () => close + 1000);
  const liveUrl = origin + snapshotUrl(term, week, false);
  const finalUrl = origin + snapshotUrl(term, week, false, close);
  const initial = {
    ...rows,
    term,
    weekStart: week,
    updatedAt: close - 30_000,
    intervalMinutes: 10,
    archived: false,
    votingWindow: {
      startsAt: close - 6 * 60 * 60_000,
      endsAt: close,
      totals: [],
    },
  } satisfies AssemblySnapshot;
  const put = async (snapshot: AssemblySnapshot) => {
    const body = JSON.stringify(snapshot);
    return serve(
      new Request(liveUrl, {
        method: "PUT",
        headers: { "X-Assembly-Signature": await signSnapshot(body, secret) },
        body,
      }),
    );
  };
  assert.equal((await put(initial)).status, 200);
  assert.equal(values.has(`${term}/close/${close}`), false);
  const final = {
    ...initial,
    updatedAt: close + 100,
    closingWeek: true,
    votingWindow: { ...initial.votingWindow, totals: rows.totals },
  };
  assert.equal((await put(final)).status, 200);
  values.set(`${term}/current/${week}`, JSON.stringify(initial));
  assert.equal((await (await get()).json()).updatedAt, initial.updatedAt);
  const closingResponse = await serve(new Request(finalUrl));
  assert.equal(closingResponse.headers.get("cache-control"), "no-store");
  assert.deepEqual(await closingResponse.json(), final);
  const monday = await serve(
    new Request(origin + snapshotUrl(term, close, false)),
  );
  assert.deepEqual((await monday.json()).totals, []);
});

test("manual publication writes one signed current snapshot outside voting without changing the automatic plan", async (t) => {
  const { serve, get } = fixture();
  const saved = process.env;
  t.after(() => {
    process.env = saved;
  });
  process.env = {
    ...saved,
    ASSEMBLY_CONTROL_KEY: "fixture",
    ASSEMBLY_PUBLISH_ORIGIN: origin,
    ASSEMBLY_SIGNING_KEY: secret,
  };
  const time = now + 4 * 3600000;
  t.mock.method(Date, "now", () => time);
  let writes = 0;
  t.mock.method(globalThis, "fetch", (url: URL, init: RequestInit) => {
    writes++;
    return serve(new Request(url, init));
  });
  const ctx = {
    runQuery: async (_: unknown, args: { weekStart?: number }) =>
      args.weekStart ? { ...rows, asOf: time } : { next: null, revision: 7 },
  };
  assert.equal(
    await Reflect.get(publishSnapshot, "_handler")(ctx, { manual: true }),
    time,
  );
  const data = await (await get()).json();
  assert.equal(writes, 1);
  assert.equal(data.nextAt, null);
  assert.equal(data.scheduleRevision, 7);
  assert.equal(data.asOf, time);
  assert.deepEqual(data.totals, rows.totals);
});

test("scheduled publication notifies connected viewers after the signed snapshot is stored", async (t) => {
  const { serve } = fixture();
  const saved = process.env;
  t.after(() => {
    process.env = saved;
  });
  process.env = {
    ...saved,
    ASSEMBLY_CONTROL_KEY: "fixture",
    ASSEMBLY_PUBLISH_ORIGIN: origin,
    ASSEMBLY_SIGNING_KEY: secret,
  };
  t.mock.method(Date, "now", () => now);
  const calls: { url: string; body: unknown }[] = [];
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    calls.push({ url: url.pathname, body: JSON.parse(String(init.body)) });
    if (url.pathname === "/api/assembly-time")
      return new Response(null, { status: 204 });
    return serve(new Request(url, init));
  });
  const ctx = { runQuery: async () => rows };
  await Reflect.get(publishSnapshot, "_handler")(ctx, {
    planned: { slot: now, next: now + 600000, revision: 7 },
  });
  assert.equal(calls[0].url, "/api/assembly-results");
  assert.deepEqual(
    calls.find(({ url }) => url === "/api/assembly-time")?.body,
    { publishedAt: now },
  );
});

test("hourly and half-hour updates, shared reads and one-time archive catch-up", async (t) => {
  const { serve, get } = fixture();
  const saved = process.env;
  t.after(() => {
    process.env = saved;
  });
  process.env = {
    ...saved,
    ASSEMBLY_PUBLISH_ORIGIN: origin,
    ASSEMBLY_SIGNING_KEY: secret,
  };
  process.env.ASSEMBLY_REFRESH_MINUTES = "60";
  let time = now + 1800000;
  t.mock.method(Date, "now", () => time);
  t.mock.method(globalThis, "fetch", (url: URL, init: RequestInit) =>
    serve(new Request(url, init)),
  );
  const calls: number[] = [];
  const ctx = {
    async runQuery(_: unknown, args: { weekStart: number; archived: boolean }) {
      calls.push(args.weekStart);
      return { ...rows, profiles: args.archived ? [] : rows.profiles };
    },
  };
  const run = () => Reflect.get(publishSnapshot, "_handler")(ctx, {});
  await run();
  assert.deepEqual(calls, []);
  time = now + 3600000;
  await run();
  assert.deepEqual(calls, [week, previous]);
  assert.equal((await (await get(true)).json()).weekStart, previous);
  for (let i = 0; i < 100; i++)
    assert.equal((await (await get()).json()).intervalMinutes, 60);
  assert.deepEqual(calls, [week, previous]);
  process.env.ASSEMBLY_REFRESH_MINUTES = "30";
  time += 1800000;
  await run();
  assert.deepEqual(calls, [week, previous, week]);
  assert.equal((await (await get()).json()).intervalMinutes, 30);
});

test("snapshot reads published profile scores separately and excludes guest records", async () => {
  const tables: Record<string, object[]> = {
    deputyRatingTotals: [{ ...row, changedGuests: ["private"], warnings: 1 }],
    deputyRatingResults: [{ ...rows.profiles[0], average: 6 }],
  };
  const ctx = {
    db: {
      query: (table: string) => ({
        withIndex: () => ({
          first: async () => ({ weekStart: week }),
          unique: async () => null,
          collect: async () => tables[table],
        }),
      }),
    },
  };
  const result = await Reflect.get(snapshotRows, "_handler")(ctx, {
    term,
    weekStart: week,
    archived: false,
  });
  assert.deepEqual(result.profiles, rows.profiles);
  assert.equal(result.totals[0].sum, 73);
  assert.equal(JSON.stringify(result).includes("private"), false);
});

test("window results publish only running-window aggregates across event pages", async (t) => {
  const { serve, get } = fixture();
  const saved = process.env;
  t.after(() => {
    process.env = saved;
  });
  process.env = {
    ...saved,
    ASSEMBLY_CONTROL_KEY: "fixture",
    ASSEMBLY_PUBLISH_ORIGIN: origin,
    ASSEMBLY_SIGNING_KEY: secret,
  };
  const asOf = now + 600000;
  const updatedAt = asOf - 1000;
  const windowRange = { startsAt: now, endsAt: now + 3600000, windowId: 7 };
  t.mock.method(Date, "now", () => updatedAt);
  t.mock.method(globalThis, "fetch", (url: URL, init: RequestInit) =>
    serve(new Request(url, init)),
  );
  const event = (guestId: string, score: number | "warning" | null) => ({
    memberId: row.memberId,
    guestId,
    recordedAt: now,
    score,
  });
  const cursors: (string | null)[] = [];
  const ctx = {
    async runQuery(
      _: unknown,
      args: {
        weekStart?: number;
        startsAt?: number;
        endsAt?: number;
        paginationOpts?: { cursor: string | null };
      },
    ) {
      if (args.weekStart) return { ...rows, asOf, windowRange };
      if (!args.paginationOpts) return { next: null, revision: 7 };
      assert.equal(args.startsAt, votingDay(now).startsAt);
      assert.equal(args.endsAt, asOf + 1);
      cursors.push(args.paginationOpts.cursor);
      return args.paginationOpts.cursor === null
        ? {
            cursor: "next",
            events: [
              { ...event("private-early", 5), recordedAt: now - 1000 },
              event("private-a", 9),
              event("private-b", 0),
            ],
          }
        : {
            cursor: null,
            events: [
              event("private-a", null),
              event("private-b", "warning"),
              event("private-c", 3),
            ],
          };
    },
  };
  await Reflect.get(publishSnapshot, "_handler")(ctx, { manual: true });
  const data = await (await get()).json();
  assert.deepEqual(cursors, [null, "next"]);
  assert.deepEqual(data.daily, {
    ...votingDay(now),
    totals: [{ ...data.votingWindow.totals[0], count: 3, sum: 8 }],
  });
  assert.deepEqual(data.votingWindow, {
    ...windowRange,
    totals: [
      {
        memberId: row.memberId,
        memberName: directory.members[0].name,
        count: 2,
        sum: 3,
        warnings: 1,
      },
    ],
  });
  assert.deepEqual(data.totals, rows.totals);
  assert.equal(JSON.stringify(data).includes("private-"), false);
  const nextWeek = assemblyVotingWeek(week).endsAt;
  const nextResponse = await serve(
    new Request(origin + snapshotUrl(term, nextWeek, false)),
  );
  assert.equal(nextResponse.status, 404);
  assert.deepEqual(await nextResponse.json(), {
    updatedAt,
    asOf,
    firstWeek: rows.firstWeek,
    votingWindow: data.votingWindow,
  });
});

test("Belgrade voting accepts 18:00–20:00 and publishes at the end of each interval in winter and summer", () => {
  for (const start of [
    Date.parse("2026-12-10T17:00Z"),
    Date.parse("2026-07-10T16:00Z"),
  ]) {
    const end = start + 2 * 3600000;
    assert.equal(votingOpen(start - 1), false);
    assert.equal(votingOpen(start), true);
    assert.equal(votingOpen(end - 1), true);
    assert.equal(votingOpen(end), false);
    for (const interval of [10, 30, 60] as const) {
      const slots = Array.from(
        { length: 144 },
        (_, i) => start + i * 600000,
      ).filter((time) => publicationDue(time, interval));
      assert.equal(slots.length, 120 / interval);
      assert.equal(slots[0], start + interval * 60000);
      assert.equal(slots.at(-1), end);
      assert.equal(
        nextPublication(end, interval),
        start + 86400000 + interval * 60000,
      );
      for (const slot of slots)
        assert.ok(
          publicationCronHours()
            .split(",")
            .includes(String(new Date(slot).getUTCHours())),
        );
    }
  }
  assert.equal(
    nextPublication(Date.parse("2026-03-28T20:00Z"), 10),
    Date.parse("2026-03-29T16:10Z"),
  );
  assert.equal(
    nextPublication(Date.parse("2026-10-24T19:00Z"), 10),
    Date.parse("2026-10-25T17:10Z"),
  );
});

test("a full Sunday needs 12 current reads, with no extra scan for the archive or Monday reset", async (t) => {
  const { serve } = fixture();
  const saved = process.env;
  t.after(() => {
    process.env = saved;
  });
  process.env = {
    ...saved,
    ASSEMBLY_PUBLISH_ORIGIN: origin,
    ASSEMBLY_SIGNING_KEY: secret,
  };
  delete process.env.ASSEMBLY_REFRESH_MINUTES;
  const sunday = Date.parse("2026-12-13T00:00Z");
  let time = sunday;
  t.mock.method(Date, "now", () => time);
  t.mock.method(globalThis, "fetch", (url: URL, init: RequestInit) =>
    serve(new Request(url, init)),
  );
  let reads = 0;
  const ctx = {
    async runQuery() {
      reads++;
      return { ...rows, firstWeek: week };
    },
  };
  for (; time < sunday + 86400000; time += 600000)
    await Reflect.get(publishSnapshot, "_handler")(ctx, {});
  assert.equal(reads, 12);
  const get = async (start: number, archived: boolean) =>
    (
      await serve(new Request(origin + snapshotUrl(term, start, archived)))
    ).json();
  const archive = await get(week, true);
  assert.deepEqual(archive.totals, rows.totals);
  assert.equal(archive.updatedAt, Date.parse("2026-12-13T19:00Z"));
  const monday = await get(assemblyVotingWeek(week).endsAt, false);
  assert.deepEqual(monday.totals, []);
  assert.equal(monday.firstWeek, week);
  assert.equal(monday.intervalMinutes, 10);
});

test("the voting clock returns fresh server time independently of standings", async () => {
  const before = Date.now();
  const response = onRequestGet();
  assert.equal(response.headers.get("cache-control"), "no-store");
  const { now } = await response.json();
  assert.ok(before <= now && now <= Date.now());
});
