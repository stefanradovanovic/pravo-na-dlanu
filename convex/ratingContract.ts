export const assemblyRatingPath = "/assembly-ratings";
export const assemblyVotingPaused = false;
export const assemblyRatingAction = "assembly_rating";
export const minimumPublishedRatings = 10;
export const dailyLimits = { vote: 10, warning: 5 } as const;
export type DailyLimits = { vote: number; warning: number };
type ConfiguredLimits = DailyLimits & { setAt?: number };

export const singleUseRatingsStart = Date.parse("2026-12-07T00:00:00+01:00");
export const ratingScores = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export const singleUseRatingScores = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export function ratingScoresAt(time: number): readonly number[] {
  return time >= singleUseRatingsStart ? singleUseRatingScores : ratingScores;
}

export function ratingLimitsAt(
  time: number,
  limits?: ConfiguredLimits,
): ConfiguredLimits {
  const configured = limits ?? dailyLimits;
  if (time < singleUseRatingsStart) return configured;

  const max = singleUseRatingScores.length;
  // Saved values equal to the old default move to the new default once.
  const usesLegacyDefault =
    configured.vote === dailyLimits.vote &&
    (limits?.setAt ?? 0) < singleUseRatingsStart;
  return {
    ...configured,
    vote: usesLegacyDefault ? max : Math.min(configured.vote, max),
  };
}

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
  usedScores?: number[];
};

export function isRatingScore(value: unknown, time: number): value is number {
  return typeof value === "number" && ratingScoresAt(time).includes(value);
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

export type RatingBoardRequest = {
  operation: "board";
  credential: string;
};

export type RatingBoard = {
  endsAt: number | null;
  grades: { score: number; memberId: string }[];
};

export type RatingBoardResponse =
  | ({ status: "ok"; now: number } & RatingBoard)
  | { status: "invalid" | "unavailable" };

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
  | { status: "score-used"; allowance: Allowance }
  | { status: "limited"; retryAfter: number }
  | { status: "challenge" | "invalid" | "unavailable" };
