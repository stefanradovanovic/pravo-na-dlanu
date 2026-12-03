import assert from "node:assert/strict";
import { test } from "node:test";
import {
  publicationCronHours,
  publicationDue,
  votingHours,
  votingOpen,
} from "../src/lib/assembly-voting-hours";

test("the released Belgrade schedule stays within the daily publication budget", () => {
  const { open, close } = votingHours;
  assert.ok(close - open <= 2);
  const cron = publicationCronHours().split(",").map(Number);
  for (const midnight of [
    "2026-03-28T23:00Z",
    "2026-10-24T22:00Z",
    "2026-12-09T23:00Z",
  ]) {
    const start = Date.parse(midnight);
    const hours = midnight.includes("03-28")
      ? 23
      : midnight.includes("10-24")
        ? 25
        : 24;
    let slots = 0;
    for (let i = 1; i <= hours * 6; i++) {
      const end = start + i * 600000;
      const due = publicationDue(end, 10);
      assert.equal(due, votingOpen(end - 1));
      if (due) {
        assert.ok(cron.includes(new Date(end).getUTCHours()));
        slots++;
      }
    }
    assert.equal(slots, (close - open) * 6);
  }
});
