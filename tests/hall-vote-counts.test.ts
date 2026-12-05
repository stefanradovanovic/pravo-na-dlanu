import assert from "node:assert/strict";
import test from "node:test";
import type { HallPoll } from "../convex/hallPollContract";
import {
  rememberHallVote,
  visibleHallVoteCounts,
} from "../src/app/institucije/skupstina/hall-vote-counts";

const poll: HallPoll = {
  id: "poll",
  revision: 1,
  question: "Питање",
  ticker: "Питање",
  status: "open",
  options: [
    { id: "1", label: "Прва", votes: 2 },
    { id: "2", label: "Друга", votes: 3 },
  ],
  resultsVersion: 2,
  winnerIds: [],
  refreshMinutes: 15,
  refreshedAt: 0,
  nextRefreshAt: 900_000,
};
const pending = { pollId: poll.id, optionId: "2", baseVersion: 2 };
const receipt = {
  pollId: poll.id,
  optionId: "2",
  recordedAt: 1_000,
  resultsVersion: 3,
};

test("the pending vote appears immediately and disappears if rejected", () => {
  assert.deepEqual(visibleHallVoteCounts(poll, [], pending), {
    "1": 2,
    "2": 4,
  });
  assert.deepEqual(visibleHallVoteCounts(poll, [], null), { "1": 2, "2": 3 });
});

test("refresh reconciliation only counts the ballot once, even if the snapshot arrives first", () => {
  const refreshed = {
    ...poll,
    resultsVersion: 3,
    options: [poll.options[0], { ...poll.options[1], votes: 4 }],
  };
  assert.deepEqual(visibleHallVoteCounts(poll, [receipt], null), {
    "1": 2,
    "2": 4,
  });
  assert.deepEqual(visibleHallVoteCounts(refreshed, [], pending), {
    "1": 2,
    "2": 4,
  });
  assert.deepEqual(visibleHallVoteCounts(refreshed, [receipt], null), {
    "1": 2,
    "2": 4,
  });
});

test("duplicate receipts do not count twice, but two votes in a long refresh interval do", () => {
  const nextReceipt = {
    ...receipt,
    recordedAt: receipt.recordedAt + 3_600_000,
  };
  const saved = rememberHallVote(
    rememberHallVote([receipt], receipt),
    nextReceipt,
  );
  assert.deepEqual(saved, [receipt, nextReceipt]);
  assert.deepEqual(visibleHallVoteCounts(poll, saved, null), {
    "1": 2,
    "2": 5,
  });
});
