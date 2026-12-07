import type {
  HallOwnVote,
  HallPoll,
  PollRoom,
} from "../../../../convex/hallPollContract";

export type HallVoteReceipt = Required<HallOwnVote>;
export type PendingHallVote = Pick<HallOwnVote, "pollId" | "optionId"> & {
  baseVersion: number;
};

const storageKey = "hall-vote-receipts";

export function isHallVoteReceipt(value: unknown): value is HallVoteReceipt {
  if (!value || typeof value !== "object") return false;
  const vote = value as Partial<HallVoteReceipt>;
  return (
    typeof vote.pollId === "string" &&
    typeof vote.optionId === "string" &&
    Number.isSafeInteger(vote.recordedAt) &&
    Number.isSafeInteger(vote.resultsVersion)
  );
}

export function readHallVoteReceipts(
  room: PollRoom = "hall",
): HallVoteReceipt[] {
  try {
    const votes: unknown = JSON.parse(
      sessionStorage.getItem(
        room === "office" ? "office-vote-receipts" : storageKey,
      ) ?? "[]",
    );
    return Array.isArray(votes) ? votes.filter(isHallVoteReceipt) : [];
  } catch {
    return [];
  }
}

export function saveHallVoteReceipts(
  votes: readonly HallVoteReceipt[],
  room: PollRoom = "hall",
) {
  try {
    sessionStorage.setItem(
      room === "office" ? "office-vote-receipts" : storageKey,
      JSON.stringify(votes),
    );
  } catch {
    /* The active Hall still keeps its pending receipts in memory. */
  }
}

export function rememberHallVote(
  previous: readonly HallVoteReceipt[],
  vote: HallVoteReceipt,
) {
  return [
    ...previous.filter(
      (receipt) =>
        receipt.pollId === vote.pollId &&
        receipt.resultsVersion >= vote.resultsVersion &&
        receipt.recordedAt !== vote.recordedAt,
    ),
    vote,
  ];
}

export function visibleHallVoteCounts(
  poll: HallPoll | null | undefined,
  receipts: readonly HallVoteReceipt[],
  pending: PendingHallVote | null,
) {
  if (!poll) return undefined;
  const counts = Object.fromEntries(
    poll.options.map(({ id, votes }) => [id, votes]),
  );
  for (const receipt of receipts) {
    if (
      receipt.pollId === poll.id &&
      receipt.resultsVersion > poll.resultsVersion &&
      Object.hasOwn(counts, receipt.optionId)
    )
      counts[receipt.optionId]++;
  }
  if (
    pending?.pollId === poll.id &&
    pending.baseVersion === poll.resultsVersion &&
    Object.hasOwn(counts, pending.optionId)
  )
    counts[pending.optionId]++;
  return counts;
}
