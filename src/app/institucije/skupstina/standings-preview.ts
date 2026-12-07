import type { AssemblySnapshot } from "@/lib/assembly-snapshot";
import type { RatingBoard } from "../../../../convex/ratingContract";
import { isDeputyCard, type ChamberCard } from "./deputy-card";

export type StandingsPreview = {
  totals: AssemblySnapshot["totals"];
  hallResults: {
    id: string;
    name: string;
    portraitId: string;
    votes: number;
  }[];
  personalGrades: RatingBoard["grades"];
  refreshAt: number;
  endsAt: number;
};

export function readStandingsPreview(
  occupants: readonly ChamberCard[],
): StandingsPreview | undefined {
  if (
    process.env.NODE_ENV !== "development" ||
    typeof window === "undefined" ||
    !new URLSearchParams(window.location.search).has("standings-preview")
  ) {
    return;
  }

  const leadingTotals: StandingsPreview["totals"] = [
    {
      memberId: "1581",
      count: 148,
      sum: 1358,
      warnings: 7,
      memberName: null,
    },
    {
      memberId: "1561",
      count: 115,
      sum: 1096,
      warnings: 2,
      memberName: null,
    },
    {
      memberId: "1476",
      count: 126,
      sum: 1083,
      warnings: 5,
      memberName: null,
    },
    { memberId: "1487", count: 84, sum: 731, warnings: 0, memberName: null },
    { memberId: "1559", count: 57, sum: 406, warnings: 12, memberName: null },
    { memberId: "1532", count: 21, sum: 140, warnings: 1, memberName: null },
  ];
  const leadingHallVotes = new Map([
    ["1559", 1264],
    ["1532", 937],
    ["1561", 814],
    ["1476", 382],
  ]);
  const deputies = occupants.filter(isDeputyCard);
  const additionalDeputies = deputies
    .filter(
      ({ id }) =>
        !leadingHallVotes.has(id) &&
        !leadingTotals.some(({ memberId }) => memberId === id),
    )
    .slice(0, 24);
  const now = Date.now();
  return {
    totals: [
      ...leadingTotals,
      ...additionalDeputies.map(({ id }, index) => ({
        memberId: id,
        count: 16 - Math.floor(index / 2),
        sum: 120 - 4 * index,
        warnings: index % 3,
        memberName: null,
      })),
    ],
    hallResults: [
      ...deputies.flatMap(({ id, name }) => {
        const votes = leadingHallVotes.get(id);
        return votes ? [{ id, name, portraitId: id, votes }] : [];
      }),
      ...additionalDeputies.map(({ id, name }, index) => ({
        id,
        name,
        portraitId: id,
        votes: 360 - 11 * index,
      })),
    ],
    personalGrades: [
      { memberId: "1581", score: 12 },
      { memberId: "1561", score: 11 },
      { memberId: "1476", score: 9 },
    ],
    refreshAt: now + 7 * 60_000,
    endsAt: now + 48 * 60_000,
  };
}
