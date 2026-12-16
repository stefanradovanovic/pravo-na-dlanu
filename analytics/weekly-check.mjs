import assert from "node:assert/strict";
import { weeklyCalendar } from "./weekly.mjs";
import { votingMidnight } from "../src/lib/assembly-voting-week.ts";

const sunday = { days: [6], start: 480, end: 1380 };
const next = (date, rule = sunday, items = []) =>
  weeklyCalendar(items, null, votingMidnight(date), rule);
for (const [before, after] of [
  ["2027-03-21", "2027-03-28"],
  ["2027-10-24", "2027-10-31"],
]) {
  const { weekly } = next(before);
  const { calendar } = weeklyCalendar([], weekly, weekly.on + 24 * 3600000);
  assert.equal(calendar[0].on, votingMidnight(after));
  assert.equal(calendar[0].start, 480);
}
const skipped = next("2027-03-28", { ...sunday, start: 150 });
assert.equal(skipped.weekly.on, votingMidnight("2027-04-04"));
const first = next("2027-03-28");
const conflict = next("2027-03-28", sunday, first.calendar);
assert.equal(conflict.weekly.on, votingMidnight("2027-04-04"));
assert.deepEqual(
  weeklyCalendar(
    conflict.calendar,
    conflict.weekly,
    votingMidnight("2027-03-28"),
    null,
  ).calendar,
  first.calendar,
);
console.log("Verified Serbian clock changes and one-time overrides");
