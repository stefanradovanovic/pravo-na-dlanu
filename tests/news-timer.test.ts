import { newsPatch } from "../scripts/news-patch.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import worker, {
  batchFormat,
  batchDecision,
  dispatchNews,
  checkHour,
} from "../scripts/news-worker.mjs";
import { readFileSync } from "node:fs";

test("the UTC timer dispatches 17 hourly slots plus 00:15 and one morning review, even on DST changes", async () => {
  const config = JSON.parse(readFileSync("scripts/wrangler.jsonc", "utf8"));
  assert.deepEqual(config.triggers.crons, ["*/5 6-23 * * *"]);
  for (const [day, first] of [
    ["2026-01-07", 7],
    ["2026-07-04", 6],
    ["2026-03-29", 6],
    ["2026-10-25", 7],
  ] as const) {
    const slots: number[] = [];
    for (const h of [
      ...Array.from({ length: 18 }, (_, i) => i + 6),
      first + 16.25,
    ]) {
      await dispatchNews(
        Date.parse(day + "T00:00Z") + h * 3600000,
        "test",
        async (url, init) => {
          assert.equal(
            String(url),
            "https://api.github.com/repos/stefanradovanovic/pravo-na-dlanu/actions/workflows/hourly-news.yml/dispatches",
          );
          assert.equal(init?.method, "POST");
          assert.equal(init?.redirect, "manual");
          assert.equal(
            new Headers(init?.headers).get("authorization"),
            "Bearer test",
          );
          assert.deepEqual(JSON.parse(String(init?.body)), {
            ref: "master",
            inputs: { publish: true, timer: true, reconcile: h === first },
          });
          slots.push(h);
          return new Response(null, { status: 204 });
        },
      );
    }
    assert.deepEqual(slots, [
      ...Array.from({ length: 17 }, (_, i) => first + i),
      first + 16.25,
    ]);
  }
});
test("dispatch failures are visible and there is no public trigger", async () => {
  const t = Date.parse("2026-12-15T07:00Z");
  await assert.rejects(dispatchNews(t, undefined), /Missing/);
  await assert.rejects(
    dispatchNews(t, "test", async () => new Response(null, { status: 403 })),
    /HTTP 403/,
  );
  await assert.rejects(
    dispatchNews(t, "test", async () => new Response(null, { status: 302 })),
    /HTTP 302/,
  );
  const result = await worker.fetch(
    new Request("https://example.test/dispatch", { method: "POST" }),
    {},
  );
  assert.equal(result.status, 404);
});

const start = Date.parse("2026-12-15T07:00:00Z");
const interval = 300000;
const published = {
  display_title: "Hourly Vesti · Cloudflare",
  created_at: "2026-12-15T07:01:00Z",
  updated_at: "2026-12-15T07:02:00Z",
  status: "completed",
  conclusion: "success",
};
function fixture() {
  const saved = new Map<string, string>();
  const env = {
    VESTI_DISPATCH_TOKEN: "test",
    VESTI: {
      get: async (k: string) => JSON.parse(saved.get(k) ?? "null"),
      put: async (k: string, v: string) => {
        saved.set(k, v);
      },
    },
  };
  const runs: (typeof published)[] = [];
  const calls: string[] = [];
  const reviews: boolean[] = [];
  const send: typeof fetch = async (url, init) => {
    assert.equal(
      new Headers(init?.headers).get("Authorization"),
      "Bearer test",
    );
    if (init?.method === "POST") {
      calls.push("post");
      reviews.push(JSON.parse(String(init.body)).inputs.reconcile);
      return new Response(null, { status: 204 });
    }
    assert.match(String(url), /\/runs\?branch=master&event=workflow_dispatch/);
    calls.push("get");
    return Response.json({ workflow_runs: runs });
  };
  const tick = (n: number) => checkHour(start + n * interval, env, send);
  return { runs, tick, calls, env, reviews };
}
test("the first successful publisher ends retries, even if no headline changed", async () => {
  const { runs, tick, calls, env } = fixture();
  runs.push({ ...published, display_title: "Hourly Vesti" });
  assert.equal(await tick(-1), "closed");
  assert.equal(await tick(0), "dispatched");
  runs.push({ ...published, status: "queued", conclusion: "" });
  assert.equal(await tick(1), "busy");
  runs[1].status = "in_progress";
  assert.equal(await tick(2), "busy");
  runs[1] = published;
  assert.equal(await tick(3), "complete");
  for (let i = 4; i < 12; i++) assert.equal(await tick(i), "complete");
  assert.equal(calls.filter((c) => c === "post").length, 1);
  assert.equal(calls.filter((c) => c === "get").length, 4);
  assert.equal(
    (await env.VESTI.get("vesti-last-success-v1")).completed,
    Date.parse(published.updated_at),
  );
  assert.equal(await tick(12), "dispatched");
});
test("missed and failed attempts retry at five-minute intervals, at most three times per hour", async () => {
  const { runs, tick, calls } = fixture();
  assert.equal(await tick(0), "dispatched");
  assert.equal(await tick(0), "already checked");
  assert.equal(await tick(1), "dispatched");
  runs.push({ ...published, conclusion: "failure" });
  assert.equal(await tick(2), "dispatched");
  assert.equal(await tick(3), "exhausted");
  assert.equal(await tick(11), "exhausted");
  assert.equal(calls.filter((c) => c === "post").length, 3);
  assert.equal(await tick(12), "dispatched");
});
test("failed lookup does not dispatch blindly or change the last success", async () => {
  const { env, runs, tick } = fixture();
  runs.push({ ...published, display_title: "Hourly Vesti · Publish" });
  assert.equal(await tick(1), "complete");
  await assert.rejects(
    checkHour(
      start + 3600000,
      env,
      async () => new Response(null, { status: 503 }),
    ),
    /lookup failed/,
  );
  assert.equal(
    (await env.VESTI.get("vesti-last-success-v1")).completed,
    Date.parse(published.updated_at),
  );
});

test("continuous readership launches 66 scans per day with one morning review", async () => {
  const { runs, tick, env, reviews } = fixture();
  for (let n = 0; n < 198; n++) {
    const now = start + n * interval;
    await env.VESTI.put("vesti-reader-v1", String(now));
    if (n % 3 !== 0) {
      assert.equal(await tick(n), "complete");
      continue;
    }
    assert.equal(await tick(n), "dispatched");
    assert.equal(await tick(n), "already checked");
    runs.unshift({
      ...published,
      created_at: new Date(now + 15000).toISOString(),
      updated_at: new Date(now + 40000).toISOString(),
    });
  }
  assert.equal(reviews.length, 66);
  assert.equal(reviews[0], true);
  assert.equal(reviews.filter(Boolean).length, 1);
  assert.equal(await tick(198), "closed");
});
test("returning readers share a catch-up on the next tick without repeating morning review", async () => {
  const { runs, tick, env, reviews } = fixture();
  runs.push(published);
  assert.equal(await tick(3), "complete");
  await env.VESTI.put("vesti-reader-v1", String(start + 19 * 60000));
  assert.equal(await tick(4), "dispatched");
  assert.equal(await tick(4), "already checked");
  runs.unshift({
    ...published,
    created_at: new Date(start + 4 * interval + 1000).toISOString(),
    updated_at: new Date(start + 4 * interval + 3000).toISOString(),
  });
  assert.equal(await tick(5), "complete");
  assert.equal(await tick(6), "dispatched");
  assert.deepEqual(reviews, [false, false]);
});
test("catch-up uses completion time and requires strictly more than fifteen minutes", async () => {
  for (const offset of [-1, 0, 1]) {
    const { runs, tick, env } = fixture();
    runs.push({
      ...published,
      updated_at: new Date(start + interval + offset).toISOString(),
    });
    assert.equal(await tick(3), "complete");
    await env.VESTI.put("vesti-reader-v1", String(start + 4 * interval));
    assert.equal(await tick(4), offset < 0 ? "dispatched" : "complete");
  }
});
test("a fresh GitHub completion or a running publisher prevents catch-up with stale KV", async () => {
  const { runs, tick, env, reviews } = fixture();
  runs.push(published);
  assert.equal(await tick(3), "complete");
  await env.VESTI.put("vesti-reader-v1", String(start + 4 * interval));
  runs.unshift({
    ...published,
    status: "in_progress",
    conclusion: "",
    created_at: new Date(start + 3 * interval + 1000).toISOString(),
    updated_at: new Date(start + 4 * interval + 3000).toISOString(),
  });
  assert.equal(await tick(4), "busy");
  runs[0].status = "completed";
  runs[0].conclusion = "success";
  assert.equal(await tick(5), "complete");
  assert.deepEqual(reviews, []);
});
test("a reader arriving after a recent completion waits for the next quarter-hour", async () => {
  const { runs, tick, env } = fixture();
  runs.push({
    ...published,
    updated_at: new Date(start + 2 * interval).toISOString(),
  });
  assert.equal(await tick(3), "complete");
  await env.VESTI.put("vesti-reader-v1", String(start + 4 * interval));
  assert.equal(await tick(4), "complete");
  assert.equal(await tick(5), "complete");
  assert.equal(await tick(6), "dispatched");
  runs.unshift({
    ...published,
    created_at: new Date(start + 6 * interval + 1000).toISOString(),
    updated_at: new Date(start + 6 * interval + 3000).toISOString(),
  });
  assert.equal(await tick(7), "complete");
  assert.equal(await tick(9), "complete");
});
test("expired readers skip quarter-hours, failures retry after five minutes", async () => {
  const { runs, tick, env } = fixture();
  runs.push(published);
  await env.VESTI.put("vesti-reader-v1", String(start));
  assert.equal(await tick(1), "complete");
  assert.equal(await tick(6), "complete");
  assert.equal(await tick(9), "complete");
  assert.equal(await tick(12), "dispatched");
  runs.unshift({
    ...published,
    created_at: new Date(start + 12 * interval + 1000).toISOString(),
    updated_at: new Date(start + 12 * interval + 3000).toISOString(),
  });
  await env.VESTI.put("vesti-reader-v1", String(start + 18 * interval));
  assert.equal(await tick(18), "dispatched");
  assert.equal(await tick(19), "dispatched");
  assert.equal(await tick(20), "dispatched");
  assert.equal(await tick(21), "exhausted");
});
test("edition notifications require editor authentication", async () => {
  const { env } = fixture();
  const key = "a".repeat(64);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(key),
  );
  const notify = (token: string) =>
    worker.fetch(
      new Request("https://example.test/published", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
      }),
      { ...env, KEY_HASH: Buffer.from(digest).toString("hex") },
    );
  assert.equal((await notify("b".repeat(64))).status, 403);
  assert.equal(await env.VESTI.get("vesti-changed-v1"), null);
  assert.equal((await notify(key)).status, 204);
  assert.ok(await env.VESTI.get("vesti-changed-v1"));
});

test("both AI paths reserve before inference and keep the reservation on error", async () => {
  const key = "a".repeat(64);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(key),
  );
  const calls: string[] = [];
  let allowed = false,
    fail = false;
  const env = {
    KEY_HASH: Buffer.from(digest).toString("hex"),
    NEWS_BUDGET: {
      getByName: (day: string) => {
        assert.equal(day, new Date().toISOString().slice(0, 10));
        return {
          reserve: (id: string, amount: number) => {
            assert.ok(id && amount > 105);
            calls.push("reserve");
            return allowed;
          },
          settle: (_: string, n: number) => {
            assert.equal(n, 82);
            calls.push("settle");
          },
        };
      },
    },
    AI: {
      run: async () => {
        calls.push("run");
        if (fail) throw Error("timeout");
        return { response: {}, usage: { neurons: 81.1 } };
      },
    },
  };
  const run = (path: string) =>
    worker.fetch(
      new Request("https://example.test/" + path, {
        method: "POST",
        headers: { Authorization: "Bearer " + key },
        body: "[]",
      }),
      env,
    );
  assert.equal((await run("edit")).status, 429);
  assert.equal((await run("reconcile")).status, 429);
  assert.deepEqual(calls, ["reserve", "reserve"]);
  allowed = true;
  assert.equal((await run("edit")).status, 200);
  assert.deepEqual(calls.slice(-3), ["reserve", "run", "settle"]);
  fail = true;
  await assert.rejects(run("reconcile"), /timeout/);
  assert.deepEqual(calls.slice(-2), ["reserve", "run"]);
});

test("the live endpoint only upgrades first-party readers", async () => {
  let connections = 0;
  const env = {
    NEWS_LIVE: {
      getByName: () => ({
        fetch: () => {
          connections++;
          return new Response("open");
        },
      }),
    },
  };
  const open = (origin: string, upgrade = "websocket") =>
    worker.fetch(
      new Request("https://example.test/live", {
        headers: { origin, upgrade },
      }),
      env,
    );
  assert.equal((await open("https://elsewhere.test")).status, 403);
  assert.equal((await open("https://pravonadlanu.com", "h2c")).status, 426);
  assert.equal((await open("https://pravonadlanu.com")).status, 200);
  assert.equal(connections, 1);
});
test("a connected room drives catch-up without an HTTP reader marker", async () => {
  const { env, runs, tick, claims } = { ...fixture(), claims: [] as number[] };
  runs.push(published);
  Object.assign(env, {
    NEWS_LIVE: {
      getByName: () => ({
        pulse: (stamp: number) => {
          if (stamp) claims.push(stamp);
          return true;
        },
      }),
    },
  });
  assert.equal(await tick(1), "complete");
  assert.ok(claims.includes(Date.parse(published.updated_at)));
  assert.equal(await tick(4), "dispatched");
  assert.equal(await env.VESTI.get("vesti-reader-v1"), null);
});
test("edition patches contain only changed days and removals", () => {
  const before = { "2026-12-13": [1], "2026-12-14": [2], "2026-12-15": [3] };
  const after = { "2026-12-14": [2], "2026-12-15": [3, 4], "2026-12-16": [5] };
  assert.deepEqual(newsPatch(before, after), {
    days: { "2026-12-15": [3, 4], "2026-12-16": [5] },
    removed: ["2026-12-13"],
  });
});

test("rejection memory requires authentication and accepts only bounded hashes", async () => {
  const key = "b".repeat(64);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(key),
  );
  const call = (body: unknown, token = key) =>
    worker.fetch(
      new Request("https://example.test/rejections", {
        method: "POST",
        body: JSON.stringify(body),
        headers: { Authorization: "Bearer " + token },
      }),
      {
        KEY_HASH: Buffer.from(digest).toString("hex"),
        NEWS_BUDGET: {
          getByName: () => ({ rejections: (values: string[]) => values }),
        },
      },
    );
  assert.equal((await call([], "a".repeat(64))).status, 403);
  assert.equal((await call([["raw news"]])).status, 400);
  assert.equal((await call(Array(31).fill([key]))).status, 400);
  assert.deepEqual(await (await call([[key]])).json(), { decision: [key] });
});

test("editor requests one field per fresh item and only returns explicit valid decisions", () => {
  const format = batchFormat(JSON.stringify([[0], [1], [2], [3], [-1], [-2]]));
  assert.deepEqual(format.json_schema.required, [
    "r0",
    "r1",
    "r2",
    "r3",
    "merges",
    "excerpts",
    "historical",
    "order",
  ]);
  assert.deepEqual(
    batchDecision(
      {
        r0: "keep",
        r1: "merge",
        merges: [{ id: 1, target: -1, confidence: 98 }],
        r2: "drop",
        r3: "probably",
        order: [1, 0],
        historical: [0],
        excerpts: [0],
      },
      format,
      new Set([-1, -2]),
    ),
    {
      rows: [
        [1, -1, false, 98],
        [0, "keep", true, 0],
        [2, "drop", false, 0],
      ],
      historical: [0],
    },
  );
  assert.deepEqual(batchDecision('{"r0":"keep"}', format).rows, [
    [0, "keep", false, 0],
  ]);
});

test("both closing slots have independent retries without readers", async () => {
  const { tick, runs } = fixture();
  for (let n = 192; n < 198; n++) {
    assert.equal(await tick(n), "dispatched");
    assert.equal(await tick(n), "already checked");
    runs.push({
      ...published,
      created_at: new Date(start + n * interval + 1000).toISOString(),
      conclusion: "failure",
    });
  }
  for (const n of [198, 203, 204]) assert.equal(await tick(n), "closed");
});

test("a midnight success does not suppress the 00:15 scan or duplicate a busy publisher", async () => {
  const { tick, runs, reviews } = fixture();
  assert.equal(await tick(192), "dispatched");
  runs.push({
    ...published,
    created_at: "2026-12-15T23:00:03Z",
    updated_at: "2026-12-15T23:00:55Z",
  });
  assert.equal(await tick(193), "complete");
  assert.equal(await tick(195), "dispatched");
  runs.unshift({
    ...published,
    created_at: "2026-12-15T23:15:02Z",
    updated_at: "2026-12-15T23:21:00Z",
    status: "in_progress",
    conclusion: "",
  });
  assert.equal(await tick(196), "busy");
  Object.assign(runs[0], { status: "completed", conclusion: "success" });
  assert.equal(await tick(197), "complete");
  assert.equal(await tick(198), "closed");
  assert.deepEqual(reviews, [false, false]);
});

test("only authenticated publishers can update editorial health and pin editions", async () => {
  const key = "d".repeat(64),
    commit = "a".repeat(40);
  const values = new Map<string, string>();
  let metadata, signal;
  const env = {
    KEY_HASH: Buffer.from(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)),
    ).toString("hex"),
    VESTI: {
      put: async (k: string, v: string, opts?: { metadata: unknown }) => {
        values.set(k, v);
        metadata = opts?.metadata;
      },
    },
    NEWS_LIVE: {
      getByName: () => ({
        pulse: (...args: unknown[]) => {
          signal = args[3];
        },
      }),
    },
  };
  const call = (path: string, body: unknown, token = key) =>
    worker.fetch(
      new Request("https://example.test/" + path, {
        method: "POST",
        body: JSON.stringify(body),
        headers: { Authorization: "Bearer " + token, "X-Vesti-Commit": commit },
      }),
      env,
    );
  const status = { editor: "fallback", unavailable: 1 };
  assert.equal((await call("health", status, "e".repeat(64))).status, 403);
  assert.equal((await call("health", {})).status, 400);
  assert.equal((await call("health", status)).status, 204);
  assert.deepEqual(signal, JSON.parse(values.get("vesti-health-v1")!));
  assert.equal((await call("published", {})).status, 204);
  assert.deepEqual(metadata, { commit });
});

test("23:19 replay preserves valid decisions and ignores phantom historical IDs", async () => {
  const input = JSON.stringify([[0], [1], [-1], [-2]]);
  const format = batchFormat(input);
  const decision = batchDecision(
    { r0: ":keep", r1: "drop", excerpts: [], historical: [4], order: [4, 0] },
    format,
  );
  assert.deepEqual(decision, {
    rows: [
      [0, "keep", false, 0],
      [1, "drop", false, 0],
    ],
    historical: [],
  });
});

test("editor limits choices and isolates untrusted decisions and metadata", () => {
  const format = batchFormat("[[0],[1],[2],[-1]]");
  assert.deepEqual(Reflect.get(format.json_schema.properties, "r0").enum, [
    "keep",
    "drop",
    "merge",
  ]);
  assert.deepEqual(
    format.json_schema.properties.historical.items.enum,
    [0, 1, 2],
  );
  for (const merge of [
    { id: 1, target: -9, confidence: 99 },
    { id: 1, target: 0, confidence: 92 },
    { id: 1, target: 2, confidence: 98 },
    { id: 1, target: -1, confidence: 120 },
  ]) {
    const parsed = batchDecision(
      {
        r0: "keep",
        r1: "merge",
        r2: "drop",
        merges: [merge],
        excerpts: [-3, 2],
        historical: [-2, 0, 1, 2, 0, 7],
        order: [42, 0],
      },
      format,
      new Set([-1]),
    );
    assert.deepEqual(parsed, {
      rows: [
        [0, "keep", false, 0],
        [2, "drop", false, 0],
      ],
      historical: [0],
    });
  }
  assert.deepEqual(
    batchDecision(
      { r0: "perhaps keep", r1: "drop this", r2: "::keep", historical: [2] },
      format,
    ),
    { rows: [], historical: [] },
  );
});
