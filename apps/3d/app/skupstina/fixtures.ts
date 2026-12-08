import type { HallPoll } from "../../../../convex/hallPollContract";

const half = [
  [6, 7, 7, 7, 8, 8, 4],
  [3, 5, 5, 6, 7, 7, 8],
  [4, 5, 5, 6, 7, 7, 8],
  [3, 4, 5, 5, 6, 7, 7],
];

export const fixtureRows = [...half, ...half.toReversed()];

export function fixturePoll(room: "hall" | "office"): HallPoll {
  return {
    id: `preview-${room}`,
    revision: 1,
    status: "finished",
    question: "Пробни резултати",
    ticker: "Пробни резултати",
    options: [
      { id: "a", label: "Кандидат А", votes: 12 },
      { id: "b", label: "Кандидат Б", votes: 8 },
    ],
    winnerIds: ["a"],
    resultsVersion: 1,
    refreshMinutes: 15,
    refreshedAt: null,
    nextRefreshAt: null,
  };
}
