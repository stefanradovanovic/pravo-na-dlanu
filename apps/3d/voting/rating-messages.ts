import type { RatingChoice } from "../../../convex/ratingContract";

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
