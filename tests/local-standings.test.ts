import assert from "node:assert/strict";
import test from "node:test";
import { assemblyVotingWeek } from "../src/lib/assembly-voting-week";
import {
  localTotals,
  localWindowTotals,
  previewRating,
  subscribeRatingActivity,
} from "../src/app/institucije/skupstina/local-standings";

const at = Date.parse("2026-12-03T17:05Z");
const weekStart = assemblyVotingWeek(at).startsAt;
const data = {
  term: 14,
  weekStart,
  firstWeek: weekStart,
  updatedAt: at - 10,
  asOf: at,
  intervalMinutes: 10 as const,
  archived: false,
  profiles: [],
  totals: [{ memberId: "a", memberName: null, count: 2, sum: 12, warnings: 1 }],
};
const vote = { term: 14, memberId: "a", score: 8, at: at + 1, pending: false };

test("personal standings include zero scores and warnings without changing the published rows", () => {
  const rows = localTotals(data, [
    vote,
    { ...vote, score: "warning" },
    { ...vote, memberId: "b", score: 0 },
  ]);
  assert.deepEqual(rows, [
    { ...data.totals[0], count: 3, sum: 20, warnings: 2 },
    { memberId: "b", memberName: null, count: 1, sum: 0, warnings: 0 },
  ]);
  assert.equal(data.totals[0].sum, 12);
});
test("only changes newer than the snapshot read survive, scoped to the current term and week", () => {
  const changes = [
    vote,
    { ...vote, at: at + 2, score: 1 },
    { ...vote, term: 15 },
    { ...vote, at: assemblyVotingWeek(at).endsAt },
  ];
  assert.equal(localTotals({ ...data, asOf: at + 1 }, changes)[0].sum, 13);
  assert.equal(localTotals({ ...data, asOf: at + 2 }, changes), data.totals);
  assert.equal(localTotals({ ...data, archived: true }, changes), data.totals);
});
test("window standings preview only the local votes and warnings from their own window", () => {
  const window = { startsAt: at, endsAt: at + 60, totals: [], windowId: 2 };
  const warning = {
    ...vote,
    score: "warning" as const,
    at: at + 2,
    pending: true,
    windowId: 2,
  };
  const otherChanges = [
    { ...vote, at: at - 1 },
    { ...vote, at: window.endsAt },
    { ...vote, term: 15 },
    { ...vote, windowId: 1 },
  ];
  const voted = {
    memberId: "a",
    memberName: null,
    count: 1,
    sum: 8,
    warnings: 0,
  };
  assert.deepEqual(
    localWindowTotals(14, window, [...otherChanges, vote, warning]),
    [{ ...voted, warnings: 1 }],
  );
  assert.deepEqual(localWindowTotals(14, window, [...otherChanges, vote]), [
    voted,
  ]);
  assert.deepEqual(
    localWindowTotals(14, { ...window, asOf: warning.at, totals: [voted] }, [
      ...otherChanges,
      vote,
      warning,
    ]),
    [voted],
  );
});
test("only confirmed local votes and warnings emit rating activity, once each", (t) => {
  const recorded: unknown[] = [];
  t.after(
    subscribeRatingActivity(({ term, memberId, score, at }) =>
      recorded.push({ term, memberId, score, at }),
    ),
  );
  const reject = previewRating(14, "a", 8);
  const acceptVote = previewRating(14, "a", 0);
  const acceptWarning = previewRating(14, "b", "warning");
  assert.deepEqual(recorded, []);
  reject();
  assert.deepEqual(recorded, []);
  acceptVote(at + 1);
  acceptWarning(at + 2);
  acceptVote(at + 3);
  assert.deepEqual(recorded, [
    { term: 14, memberId: "a", score: 0, at: at + 1 },
    { term: 14, memberId: "b", score: "warning", at: at + 2 },
  ]);
});

test("an optimistic vote plays once and a rejected warning retracts its feedback", (t) => {
  const events: unknown[] = [];
  t.after(subscribeRatingActivity(({ score }, canceled) => events.push({ score, canceled })));
  const finishVote = previewRating(14, "a", 12, true);
  const finishWarning = previewRating(14, "a", "warning", true);
  assert.deepEqual(events, [{ score: 12, canceled: false }, { score: "warning", canceled: false }]);
  finishVote(at + 1);
  finishWarning();
  assert.deepEqual(events, [
    { score: 12, canceled: false },
    { score: "warning", canceled: false },
    { score: "warning", canceled: true },
  ]);
});
