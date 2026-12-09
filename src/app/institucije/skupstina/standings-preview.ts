import type { AssemblySnapshot } from "@/lib/assembly-snapshot";
import type { RatingBoard } from "../../../../convex/ratingContract";

export type StandingsPreview = {
  totals: AssemblySnapshot["totals"];
  hallVotes: Readonly<Record<string, number>>;
  personalGrades: RatingBoard["grades"];
  refreshAt: number;
  endsAt: number;
};
