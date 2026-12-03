import { test } from "node:test";
import assert from "node:assert/strict";
import { cloudflare, reconcile, totalRequests } from "./guard.mjs";

test("use Workers-compatible manual redirects and change only the presence route", async (t) => {
  const changes = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.redirect, "manual");
    assert.equal(
      url,
      "https://api.cloudflare.com/client/v4/zones/site/workers/routes/presence",
    );
    assert.equal(init.method, "PUT");
    changes.push(JSON.parse(init.body));
    return Response.json({ success: true });
  });
  const api = cloudflare({ ZONE_ID: "site" });
  await api.set("presence", true);
  await api.set("presence", false);
  const route = { id: "presence", pattern: "pravonadlanu.com/live-presence" };
  assert.deepEqual(changes, [route, { ...route, script: "pravo-live" }]);
});

const before = Date.parse("2026-12-03T23:59:00Z"),
  after = before + 60000;
function fixture() {
  const store = new Map();
  store.put = store.set;
  const changes = [];
  const api = {
    requests: 69999,
    enabled: true,
    async count() {
      return this.requests;
    },
    async route() {
      return {
        id: "presence",
        script: this.enabled ? "pravo-live" : undefined,
      };
    },
    async set(id, paused) {
      assert.equal(id, "presence");
      changes.push(paused);
      this.enabled = !paused;
    },
  };
  return {
    api,
    store,
    changes,
    run: (now = before) => reconcile(api, store, now),
  };
}
test("combine account Workers and Pages totals, reject partial analytics", () => {
  const account = {
    workersInvocationsAdaptive: [{ sum: { requests: 69990 } }],
    pagesFunctionsInvocationsAdaptiveGroups: [{ sum: { requests: 10 } }],
  };
  const data = { viewer: { accounts: [account] } };
  assert.equal(totalRequests({ data }), 70000);
  assert.throws(() => totalRequests({ data, errors: [{}] }));
  delete account.workersInvocationsAdaptive;
  assert.throws(() => totalRequests({ data }));
});
test("pause at exactly 70,000, stay paused through revisions, resume at UTC midnight", async () => {
  const { api, changes, run } = fixture();
  assert.equal((await run()).paused, false);
  api.requests = 70000;
  assert.equal((await run()).paused, true);
  api.requests = 0;
  assert.equal((await run()).paused, true);
  assert.equal((await run(after)).paused, false);
  await run(after);
  assert.deepEqual(changes, [true, false]);
});
test("retry a failed update and repair an accidental same-day reattachment", async () => {
  const { api, changes, run } = fixture();
  api.requests = 80000;
  const set = api.set;
  api.set = async () => {
    throw Error("routes");
  };
  assert.equal((await run()).error, "routes");
  api.set = set;
  api.requests = 100;
  await run();
  api.enabled = true;
  await run();
  assert.deepEqual(changes, [true, true]);
});
test("missing analytics never reopen a paused route", async () => {
  const { api, changes, run } = fixture();
  api.requests = 70000;
  await run();
  api.count = async () => {
    throw Error("analytics");
  };
  assert.equal((await run(after)).error, "analytics");
  assert.deepEqual(changes, [true]);
});
test("leave manually disabled routing alone", async () => {
  const { api, changes, run } = fixture();
  api.enabled = false;
  assert.equal((await run()).error, "routes");
  assert.deepEqual(changes, []);
});
