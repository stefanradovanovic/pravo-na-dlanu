import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assemblyVotingWeek,
  formatVotingCountdown,
} from "../src/lib/assembly-voting-week";

for (const { start, end, hours, display } of [
  {
    start: "2026-11-29T23:00:00Z",
    end: "2026-12-06T23:00:00Z",
    hours: 168,
    display: ["7", "00", "00"],
  },
  {
    start: "2026-03-22T23:00:00Z",
    end: "2026-03-29T22:00:00Z",
    hours: 167,
    display: ["6", "23", "00"],
  },
  {
    start: "2026-10-18T22:00:00Z",
    end: "2026-10-25T23:00:00Z",
    hours: 169,
    display: ["7", "01", "00"],
  },
]) {
  test(`assembly voting runs for ${hours} hours up to Belgrade midnight on ${end}`, () => {
    const startsAt = Date.parse(start);
    const endsAt = Date.parse(end);
    assert.deepEqual(assemblyVotingWeek(endsAt - 1), { startsAt, endsAt });
    assert.equal(assemblyVotingWeek(endsAt).startsAt, endsAt);
    const digits = (now: number) =>
      formatVotingCountdown(endsAt, now).map(({ value }) => value);
    assert.deepEqual(digits(startsAt), display);
    assert.deepEqual(digits(endsAt - 1), ["0", "00", "01"]);
    assert.deepEqual(digits(endsAt), ["0", "00", "00"]);
  });
}
