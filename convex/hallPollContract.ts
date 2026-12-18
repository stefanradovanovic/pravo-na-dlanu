export const hallVotePath = "/hall-vote";
export const hallPollControlPath = "/hall-poll-control";
export const hallVoteAction = "hall_vote";
export const hallVoteIntervalMs = 60 * 60 * 1000;
export const hallPollMaxOptions = 8;
export const pollPortraitLimit = 40_000;
export const pollRequestLimit = 8192 + hallPollMaxOptions * pollPortraitLimit;
export const hallPollTextLimit = 200;
export const hallPollDefaultRefreshMinutes = 15;
export const hallPollMaxRefreshMinutes = 180;
export const hallInitialTicker =
  "Гласање за премијера/премијерку Републике Србије";

export const officeCandidatePresets = [
  {
    id: "bogoljub-karic",
    givenName: "Богољуб",
    surname: "Карић",
    birthDate: "1954-01-17",
    city: "Пећ",
    occupation: "Предузетник и политичар",
    affiliation: "Покрет снага Србије – БК",
  },
  {
    id: "ivica-dacic",
    givenName: "Ивица",
    surname: "Дачић",
    birthDate: "1966-01-01",
    city: "Житорађа",
    occupation: "Политичар",
    affiliation: "Социјалистичка партија Србије",
  },
  {
    id: "zorana-mihajlovic",
    givenName: "Зорана",
    surname: "Михајловић",
    birthDate: "1970-05-05",
    city: "Тузла",
    occupation: "Економисткиња и политичарка",
    affiliation: "Независна кандидаткиња",
  },
  {
    id: "branimir-nestorovic",
    givenName: "Бранимир",
    surname: "Несторовић",
    birthDate: "1954-12-16",
    city: "Београд",
    occupation: "Лекар и политичар",
    affiliation: "Ми – снага народа",
  },
  {
    id: "milos-pavlovic-fdu",
    givenName: "Милош",
    surname: "Павловић",
    honorific: "Проф.",
    birthYear: 1960,
    city: "Београд",
    occupation: "Редовни професор на Факултету драмских уметности у Београду",
    affiliation: "Студентска листа – Студенти побеђују",
  },
].map(({ id, givenName, surname, ...details }) => ({
  id,
  ...details,
  label: [details.honorific, givenName, surname].filter(Boolean).join(" "),
  portraitName: `${surname} ${givenName}`,
  portraitUrl: `/assembly/office-candidates/${id}.webp`,
}));

export type HallPollStatus = "draft" | "open" | "paused" | "finished";
export type PollRoom = "hall" | "office";
export type HallPollOptionInput = {
  label: string;
  deputyId?: string;
  presetId?: string;
  portraitJpeg?: string;
};
export type HallPollOption = Omit<HallPollOptionInput, "portraitJpeg"> & {
  id: string;
  votes: number;
  portraitUrl?: string;
  hidden?: boolean;
};

export function isPollRoom(value: unknown): value is PollRoom {
  return value === "hall" || value === "office";
}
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
  openedAt?: number;
  endsAt?: number;
  scheduledAt?: number;
  nextRefreshAt: number | null;
};

export type HallPollCommand =
  | {
      operation: "schedule";
      pollId: string;
      revision: number;
      endsAt?: number;
      scheduledAt: number | null;
    }
  | {
      operation: "create";
      timing?: { scheduledAt: number; endsAt: number };
      question: string;
      ticker: string;
      options: HallPollOptionInput[];
      refreshMinutes: number;
    }
  | {
      operation:
        | "show-candidates"
        | "open"
        | "pause"
        | "resume"
        | "reopen"
        | "reset-votes"
        | "finish"
        | "publish";
      pollId: string;
      revision: number;
    }
  | {
      operation: "add-card";
      pollId: string;
      revision: number;
      option: HallPollOptionInput;
    }
  | {
      operation: "set-card-visibility";
      pollId: string;
      revision: number;
      optionId: string;
      visible: boolean;
    }
  | {
      operation: "refresh-interval";
      pollId: string;
      revision: number;
      refreshMinutes: number;
    }
  | {
      operation: "question";
      pollId: string;
      revision: number;
      question: string;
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
