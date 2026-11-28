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

export type Election = {
  id: string;
  year: number;
  dateLabel?: string;
  kind: ElectionKind;
  level: ElectionLevel;
  title: string;
  outcome: string;
  details?: string;
  results?: ElectionResult[];
  sources: ElectionSource[];
  comparison?: "assembly" | "president";
  totalSeats?: number;
};

export type ElectionEra = {
  id: string;
  title: string;
  period: string;
  description: string;
  elections: Election[];
};
