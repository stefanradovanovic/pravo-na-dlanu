import test from "node:test";
import assert from "node:assert/strict";
import { update, summarize } from "./stats.mjs";
const now = 3600000,
  id = crypto.randomUUID();
const visit = (path, at = now) =>
  update(null, JSON.stringify({ id, path }), at);
test("one browser across tabs and reconnects, newest page wins", () => {
  const d = summarize([visit("/", now - 1000), visit("/a")], [visit("/")], now);
  assert.deepEqual(d.pages, [["/a", 1]]);
  assert.deepEqual([d.active, d.five, d.thirty, d.trend.at(-1)], [1, 1, 1, 1]);
});
test("closed, stale and expired browsers leave the correct windows", () => {
  const v = visit("/");
  assert.equal(summarize([], [v], now).active, 0);
  assert.equal(summarize([v], [], now + 75000).active, 0);
  assert.equal(summarize([], [v], now + 300000).five, 0);
  assert.equal(summarize([], [v], now + 1800000).thirty, 0);
});
test("reject malformed messages, fragments and queries", () => {
  assert.equal(update(null, "invalid", now), undefined);
  assert.equal(visit("/?search=private"), undefined);
  assert.equal(visit("/#private"), undefined);
});
test("one sample per browser per minute across repeated reports", () => {
  const v = update(visit("/"), JSON.stringify({ id, path: "/b" }), now + 1000);
  assert.deepEqual(v.minutes, [60]);
});
import { validHours } from "./hours.mjs";
test("schedule stays within the current publication budget, including clock changes", () => {
  assert.ok(validHours({ open: 19, close: 21 }));
  assert.ok(validHours({ open: 23, close: 24 }));
  for (const [open, close] of [
    [1, 3],
    [2, 4],
    [18, 21],
    [20, 18],
    [10, 10],
    [1.5, 2],
    [-1, 1],
    [24, 25],
  ])
    assert.equal(validHours({ open, close }), false);
});
