import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { dispatchNews, checkHour } from "../scripts/news-worker.mjs";
import { readFileSync } from "node:fs";

test("the UTC timer dispatches 16 local slots and one morning review, even on DST changes", async () => {
  const config = JSON.parse(readFileSync("scripts/wrangler.jsonc", "utf8"));
  assert.deepEqual(config.triggers.crons, ["*/5 6-22 * * *"]);
  for (const [day, first] of [
    ["2026-01-07", 7],
    ["2026-07-04", 6],
    ["2026-03-29", 6],
    ["2026-10-25", 7],
  ] as const) {
    const slots: number[] = [];
    for (let h = 6; h <= 22; h++) {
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
    assert.deepEqual(
      slots,
      Array.from({ length: 16 }, (_, i) => first + i),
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

test("readers share one five-minute publication and only the first morning review", async () => {
  const { runs, tick, env, reviews } = fixture();
  for (let n = 0; n < 6; n++) {
    const now = start + n * interval;
    await env.VESTI.put("vesti-reader-v1", String(now));
    assert.equal(await tick(n), "dispatched");
    assert.equal(await tick(n), "already checked");
    runs.unshift({
      ...published,
      created_at: new Date(now + 15000).toISOString(),
      updated_at: new Date(now + 40000).toISOString(),
    });
  }
  assert.deepEqual(reviews, [true, false, false, false, false, false]);
  assert.equal(await tick(7), "complete");
  assert.equal(
    (await env.VESTI.get("vesti-last-success-v1")).completed,
    start + 5 * interval + 40000,
  );
  assert.equal(await tick(12), "dispatched");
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
