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

import { releaseDelay } from "../scripts/news-release.mjs";

test("only early editions wait and invalid targets fail closed", () => {
  const target = Date.parse("2026-12-15T07:30Z");
  assert.equal(releaseDelay(String(target), target - 300000), 300000);
  assert.equal(releaseDelay(String(target), target - 10500), 10500);
  assert.equal(releaseDelay(String(target), target), 0);
  assert.equal(releaseDelay(String(target), target + 60000), 0);
  for (const bad of [
    "",
    "invalid",
    String(target + 1),
    String(target + 1800000),
  ])
    assert.throws(() => releaseDelay(bad, target));
});

test("the UTC timer covers all 17 hourly editions across DST changes", async () => {
  const config = JSON.parse(readFileSync("scripts/wrangler.jsonc", "utf8"));
  assert.deepEqual(config.triggers.crons, ["55 5 * * *", "*/5 6-23 * * *"]);
  for (const [day, first] of [
    ["2026-01-07", 7],
    ["2026-07-04", 6],
    ["2026-03-29", 6],
    ["2026-10-25", 7],
  ] as const) {
    const midnight = Date.parse(day + "T00:00Z");
    const opening = midnight + first * 3600000;
    const slots: number[] = [];
    for (let m = 355; m < 1440; m += 60) {
      const time = midnight + m * 60000;
      await dispatchNews(time, "test", async (url, init) => {
        assert.match(String(url), /hourly-news.yml\/dispatches$/);
        assert.equal(init?.method, "POST");
        assert.equal(init?.redirect, "manual");
        assert.equal(
          new Headers(init?.headers).get("authorization"),
          "Bearer test",
        );
        const target = time + 300000;
        assert.deepEqual(JSON.parse(String(init?.body)), {
          ref: "master",
          inputs: {
            publish: true,
            timer: true,
            reconcile: target === opening,
            publish_at: String(target),
          },
        });
        slots.push(target);
        return new Response(null, { status: 204 });
      });
    }
    assert.deepEqual(
      slots,
      Array.from({ length: 17 }, (_, i) => opening + i * 3600000),
    );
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

const start = Date.parse("2026-12-15T06:55:00Z");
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
  const targets: number[] = [];
  const send: typeof fetch = async (url, init) => {
    assert.equal(
      new Headers(init?.headers).get("Authorization"),
      "Bearer test",
    );
    if (init?.method === "POST") {
      calls.push("post");
      const { reconcile, publish_at } = JSON.parse(String(init.body)).inputs;
      reviews.push(reconcile);
      targets.push(Number(publish_at));
      return new Response(null, { status: 204 });
    }
    assert.match(String(url), /\/runs\?branch=master&event=workflow_dispatch/);
    calls.push("get");
    return Response.json({ workflow_runs: runs });
  };
  const tick = (n: number) => checkHour(start + n * interval, env, send);
  return { runs, tick, calls, env, reviews, targets };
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
test("missed and failed attempts retry at five-minute intervals, at most three times per edition", async () => {
  const { runs, tick, calls, targets } = fixture();
  assert.equal(await tick(0), "dispatched");
  assert.equal(await tick(0), "already checked");
  assert.equal(await tick(1), "dispatched");
  runs.push({ ...published, conclusion: "failure" });
  assert.equal(await tick(2), "dispatched");
  assert.equal(await tick(3), "exhausted");
  assert.equal(await tick(5), "exhausted");
  assert.equal(calls.filter((c) => c === "post").length, 3);
  assert.deepEqual(targets, Array(3).fill(start + interval));
  assert.equal(await tick(6), "exhausted");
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

test("17 hourly scans and one morning review run even without readers", async () => {
  const { runs, tick, reviews } = fixture();
  for (let n = 0; n < 198; n++) {
    const now = start + n * interval;
    if (n % 12 !== 0) {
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
  assert.equal(reviews.length, 17);
  assert.equal(reviews[0], true);
  assert.equal(reviews.filter(Boolean).length, 1);
  assert.equal(await tick(198), "closed");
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
test("a connected room receives heartbeats without extra scans", async () => {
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
  assert.equal(await tick(4), "complete");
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

test("the midnight edition has two retries without readers", async () => {
  const { tick, runs } = fixture();
  for (let n = 192; n < 195; n++) {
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

test("a delayed midnight scan blocks duplicate launches and closes without a 00:15 edition", async () => {
  const { tick, runs, reviews } = fixture();
  assert.equal(await tick(192), "dispatched");
  runs.push({
    ...published,
    created_at: "2026-12-15T22:55:03Z",
    updated_at: "2026-12-15T23:01:00Z",
    status: "in_progress",
    conclusion: "",
  });
  assert.equal(await tick(193), "busy");
  Object.assign(runs[0], { status: "completed", conclusion: "success" });
  for (let n = 194; n < 198; n++) assert.equal(await tick(n), "complete");
  assert.equal(await tick(198), "closed");
  assert.deepEqual(reviews, [false]);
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
    "merge",
    "drop-foreign",
    "drop-routine-crime",
    "drop-sports",
    "drop-entertainment",
    "drop-advertising",
    "drop-no-public-interest",
    "drop-insufficient-evidence",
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

test("the collector reads owner rules only with its editor credential", async () => {
  const token = "a".repeat(64);
  const rules = { РЕМ: { mode: "exclude" } };
  const env = {
    KEY_HASH: Buffer.from(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)),
    ).toString("hex"),
    DASHBOARD: {
      getByName: (name: string) => {
        assert.equal(name, "site");
        return { newsTopics: () => ({ rules, revision: 2 }) };
      },
    },
  };
  const read = (key: string) =>
    worker.fetch(
      new Request("https://example.org/topics", {
        method: "POST",
        headers: { Authorization: "Bearer " + key },
      }),
      env,
    );
  assert.equal((await read("b".repeat(64))).status, 403);
  assert.deepEqual(await (await read(token)).json(), { decision: rules });
});

test("summaries reserve separately and use the small model only when funded", async () => {
  const key = "b".repeat(64);
  let allowed = false;
  const calls: string[] = [];
  const env = {
    KEY_HASH: Buffer.from(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)),
    ).toString("hex"),
    NEWS_BUDGET: {
      getByName(name: string) {
        assert.equal(name, "summary-" + new Date().toISOString().slice(0, 10));
        return {
          reserve(_id: string, amount: number, summary: boolean) {
            assert.equal(summary, true);
            assert.ok(amount >= 2 && amount < 8);
            calls.push("reserve");
            return allowed;
          },
          settle(_id: string, amount: number) {
            assert.equal(amount, 7);
            calls.push("settle");
            return 7;
          },
        };
      },
    },
    AI: {
      run(model: string, options: { max_tokens: number }) {
        assert.equal(model, "@cf/ibm-granite/granite-4.0-h-micro");
        assert.equal(options.max_tokens, 48);
        calls.push("run");
        return {
          choices: [
            { message: { content: JSON.stringify({ sentences: [1, 3] }) } },
          ],
          usage: { neurons: 6.1 },
        };
      },
    },
  };
  const run = () =>
    worker.fetch(
      new Request("https://example.test/summary", {
        method: "POST",
        headers: { Authorization: "Bearer " + key },
        body: '[["title","source"]]',
      }),
      env,
    );
  assert.equal((await run()).status, 429);
  allowed = true;
  const result = await run();
  assert.equal(result.status, 200);
  const body = await result.json();
  assert.equal(body.remaining, 1493);
  assert.deepEqual(JSON.parse(body.decision), {
    sentences: [1, 3],
  });
  assert.deepEqual(calls, ["reserve", "reserve", "run", "settle"]);
});

test("daily reservations stop exactly at 1500 for summaries and 6000 for routine editing", async () => {
  const { reserve, settle } = await import("../scripts/news-budget.mjs");
  for (const [summary, limit] of [
    [true, 1500],
    [false, 6000],
  ] as const) {
    const store = new Map();
    const kv = { get: store.get.bind(store), put: store.set.bind(store) };
    assert.equal(reserve(kv, "a", limit, summary), true);
    assert.equal(reserve(kv, "b", 1, summary), false);
    assert.equal(settle(kv, "a", limit - 2), limit - 2);
    assert.equal(reserve(kv, "b", 2, summary), true);
    assert.equal(reserve(kv, "c", 1, summary), false);
  }
});

test("only critical edits can use the emergency reserve and open charges count", async () => {
  const { reserve, settle, dailyUsage } =
    await import("../scripts/news-budget.mjs");
  const store = new Map();
  const kv = { get: store.get.bind(store), put: store.set.bind(store) };
  assert.ok(reserve(kv, "ordinary", 6000));
  assert.equal(reserve(kv, "ordinary2", 1), false);
  assert.ok(reserve(kv, "urgent", 1500, false, true));
  assert.equal(reserve(kv, "urgent2", 1, false, true), false);
  assert.equal(settle(kv, "urgent", 300), 6300);
  assert.equal(reserve(kv, "ordinary3", 1), false);
  assert.ok(reserve(kv, "urgent3", 1200, false, true));
  assert.deepEqual(dailyUsage(7500, 1500), {
    editing: 7500,
    summaries: 1500,
    total: 9000,
    mode: "local",
    routineRemaining: 0,
    summaryRemaining: 0,
    reserveRemaining: 0,
  });
  assert.equal(dailyUsage(5000, 999).mode, "normal");
  assert.equal(dailyUsage(5000, 1000).mode, "reduced");
  assert.equal(dailyUsage(6000, 1500).mode, "priority");
});
test("the authenticated budget read counts both UTC pools without inference", async () => {
  const token = "a".repeat(64);
  const env = {
    KEY_HASH: Buffer.from(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)),
    ).toString("hex"),
    NEWS_BUDGET: {
      getByName: (name: string) => ({
        spent: () => (name.startsWith("summary-") ? 300 : 5900),
      }),
    },
  };
  const read = (key: string) =>
    worker.fetch(
      new Request("https://example.org/budget", {
        method: "POST",
        headers: { Authorization: "Bearer " + key },
      }),
      env,
    );
  assert.equal((await read("b".repeat(64))).status, 403);
  const result = await read(token);
  assert.equal(result.status, 200);
  assert.equal((await result.json()).decision.total, 6200);
});

test("structured rejection reasons remain attached to their candidate", () => {
  const format = batchFormat("[[0],[1]]");
  assert.deepEqual(
    batchDecision({ r0: "keep", r1: "drop-entertainment" }, format),
    {
      rows: [
        [0, "keep", false, 0],
        [1, "drop", false, 0],
      ],
      historical: [],
      reasons: { "1": "entertainment" },
    },
  );
});
