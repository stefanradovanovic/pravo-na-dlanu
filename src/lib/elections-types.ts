export const electionKinds = {
  assembly: "Парламентарни",
  president: "Председнички",
  delegates: "Делегатски",
  provincial: "Покрајински",
  local: "Локални",
} as const;

export const electionLevels = {
  republic: "Републички ниво",
  federal: "Савезни ниво",
  provincial: "Покрајински ниво",
  local: "Локални ниво",
  mixed: "Више нивоа",
  historical: "Историјска држава",
} as const;

export type ElectionKind = keyof typeof electionKinds;
export type ElectionLevel = keyof typeof electionLevels;
export type ElectionSource = { title: string; href: string };
export type ElectionResult = {
  name: string;
  votes?: number;
  seats?: number;
  share?: number;
};

export type ElectionParticipation = {
  registered?: number;
  attended?: number;
  ballotsCast?: number;
  validBallots?: number;
  turnout?: number;
  label?: string;
};

export type ElectionPortrait = {
  name: string;
  src: string;
  credit: string;
  sourceUrl: string;
  license: string;
  licenseUrl?: string;
  dateLabel?: string;
};

export const voteShareLabels = {
  attended: "Од бирача који су приступили гласању",
  ballotsCast: "Од свих датих гласова",
  validBallots: "Од важећих гласова",
} as const;

export type ElectionBallot = {
  results?: ElectionResult[];
  participation?: ElectionParticipation;
  shareBasis?: keyof typeof voteShareLabels;
  resultScope?: string;
  resultCoverage?: "all" | "seated";
  totalSeats?: number;
};

export type Election = ElectionBallot & {
  id: string;
  year: number;
  dateLabel?: string;
  kind: ElectionKind;
  level: ElectionLevel;
  title: string;
  outcome: string;
  details?: string;
  firstRound?: ElectionBallot & { results: ElectionResult[] };
  resultNameLabel?: string;
  composition?: {
    label: string;
    total: number;
    groups: { name: string; count: number }[];
  };
  portraits?: (ElectionPortrait & { role: string })[];
  sources: ElectionSource[];
  comparison?: "assembly" | "president";
};

export type ElectionEra = {
  id: string;
  title: string;
  period: string;
  description: string;
  elections: Election[];
};
