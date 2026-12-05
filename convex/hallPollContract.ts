export const hallVotePath = "/hall-vote";
export const hallPollControlPath = "/hall-poll-control";
export const hallVoteAction = "hall_vote";
export const hallVoteIntervalMs = 60 * 60 * 1000;
export const hallPollMaxOptions = 8;
export const hallPollTextLimit = 200;
export const hallPollDefaultRefreshMinutes = 15;
export const hallPollMaxRefreshMinutes = 180;
export const hallInitialTicker =
  "Гласање за премијера/премијерку Републике Србије";

export type HallPollStatus = "draft" | "open" | "paused" | "finished";
export type HallPollOptionInput = { label: string; deputyId?: string };
export type HallPollOption = HallPollOptionInput & {
  id: string;
  votes: number;
};
export type HallPoll = {
  id: string;
  revision: number;
  question: string;
  ticker: string;
  status: HallPollStatus;
  options: HallPollOption[];
  resultsVersion: number;
  winnerIds: string[];
  refreshMinutes: number;
  refreshedAt: number | null;
  nextRefreshAt: number | null;
};

export type HallPollCommand =
  | {
      operation: "create";
      question: string;
      ticker: string;
      options: HallPollOptionInput[];
      refreshMinutes: number;
    }
  | {
      operation: "open" | "pause" | "resume" | "finish" | "publish";
      pollId: string;
      revision: number;
    }
  | {
      operation: "refresh-interval";
      pollId: string;
      revision: number;
      refreshMinutes: number;
    }
  | { operation: "ticker"; pollId: string; revision: number; ticker: string };

export type HallPollAdminState = {
  currentId: string | null;
  polls: HallPoll[];
};
export type HallOwnVote = {
  pollId: string;
  optionId: string;
  recordedAt?: number;
  resultsVersion?: number;
};
export type HallCooldown = {
  until: number;
  source: "browser" | "network";
  ownVote: HallOwnVote | null;
};

export type HallVoteResult =
  | { status: "ok"; cooldown: HallCooldown | null }
  | { status: "cooldown"; cooldown: HallCooldown }
  | { status: "challenge" | "closed" | "invalid" | "limited" | "unavailable" };
