export const assemblyRatingPath = "/assembly-ratings";
export const assemblyVotingPaused = true;
export const assemblyRatingAction = "assembly_rating";
export const minimumPublishedRatings = 10;
export const ratingCooldownHours = 24;
export const ratingScores = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export function isRatingScore(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 10
  );
}

export type RatingChoice = number | "warning";
export type RatingKind = "vote" | "warning";

export type RatingCooldown = {
  source: "browser" | "network";
  remainingMs: number;
};

export type PrivateRating = {
  registered: boolean;
  score: number | null;
  nextVoteAt: number | null;
  nextWarningAt: number | null;
};

type RatingTarget = { term: number; memberId: string; credential: string };

export type RatingRequest = RatingTarget &
  (
    | { operation: "read"; cooldownFor?: RatingKind }
    | { operation: "write"; score: RatingChoice | null; challenge?: string }
  );

export type RatingResponse =
  | { status: "ok"; rating: PrivateRating; cooldown?: RatingCooldown | null }
  | {
      status: "cooldown" | "network-cooldown";
      nextVoteAt: number;
      remainingMs?: number;
    }
  | { status: "limited"; retryAfter: number }
  | { status: "challenge" | "invalid" | "unavailable" };
