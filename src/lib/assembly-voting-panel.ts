import type { RatingChoice } from "../../convex/ratingContract";
import type { PollRoom } from "../../convex/hallPollContract";

export const assemblyVotingPanelPath = "/institucije/skupstina/glasanje";

export type AssemblyVotingPanel =
  | { view: "hall" | "office"; candidate?: string }
  | { view: "rating" | "warning"; deputy: string }
  | { view: "personal" | "rankings" };

export type AssemblyRatingAttempt = {
  term: number;
  memberId: string;
  score: RatingChoice;
  at: number;
};

export type AssemblyRatingRecorded = AssemblyRatingAttempt & {
  type: "assembly-rating-recorded";
  recordedAt: number;
  until: number | null;
};

export type AssemblyRatingMessage =
  | AssemblyRatingRecorded
  | (AssemblyRatingAttempt & {
      type:
        | "assembly-rating-pending"
        | "assembly-rating-rejected"
        | "assembly-rating-verification";
    });

export type RoomBallotStatus = {
  type: `assembly-${PollRoom}-status`;
  pollId?: string;
  open: boolean;
  pending: boolean;
  timer?: string;
  ownVote?: string;
  verifying: boolean;
  error?: string;
  counts?: Record<string, number>;
  resultsVersion?: number;
};

export function assemblyVotingPanelHref(
  origin: string,
  target: AssemblyVotingPanel,
) {
  const url = new URL(assemblyVotingPanelPath, origin);
  for (const [key, value] of Object.entries(target)) {
    if (value) url.searchParams.set(key, value);
  }
  return url.href;
}
