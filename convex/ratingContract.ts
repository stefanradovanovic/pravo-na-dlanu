export const assemblyRatingPath = "/assembly-ratings";
export const assemblyVotingPaused = false;
export const assemblyRatingAction = "assembly_rating";
export const minimumPublishedRatings = 10;
export const dailyLimits = { vote: 10, warning: 5 } as const;
export type DailyLimits = { vote: number; warning: number };
export function validLimits(value: unknown): value is DailyLimits {
  const limits = value as DailyLimits;
  return (
    !!limits &&
    [limits.vote, limits.warning].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    )
  );
}
export type Allowance = {
  limits?: DailyLimits;
  siteLimitRevision?: number;
  siteLimitWindow?: number;
  vote: number;
  warning: number;
  resetsAt: number;
  full: boolean;
};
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
  | {
      status: "ok";
      recordedAt?: number;
      rating: PrivateRating;
      allowance: Allowance;
      cooldown?: RatingCooldown | null;
    }
  | {
      status: "cooldown" | "network-cooldown";
      nextVoteAt: number;
      remainingMs?: number;
    }
  | { status: "daily-limit"; allowance: Allowance; retryAt?: number }
  | { status: "limited"; retryAfter: number }
  | { status: "challenge" | "invalid" | "unavailable" };
