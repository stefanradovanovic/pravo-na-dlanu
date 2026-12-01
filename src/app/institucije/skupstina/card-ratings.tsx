"use client";

import { ConvexProvider, useQuery } from "convex/react";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { api } from "../../../../convex/_generated/api";
import { ratingClient } from "./rating-client";
import {
  rankDeputies,
  type CardStandings,
  type CardStats,
  type RankingMember,
} from "./deputy-ranking";

type Props = { term: number; members: RankingMember[]; children: ReactNode };
const Standings = createContext<CardStandings>(undefined);
export function useCardStandings() {
  return useContext(Standings);
}

function LiveStandings({ term, members, children }: Props) {
  const totals = useQuery(api.ratings.ranking, { term });
  const standings = useMemo(() => {
    if (!totals) return undefined;
    const places = new Map(
      rankDeputies(members, totals).map((row) => [row.memberId, row.place]),
    );
    return new Map<string, CardStats>(
      totals.map((row) => [
        row.memberId,
        {
          place: places.get(row.memberId) ?? null,
          sum: row.sum,
          warnings: row.warnings ?? 0,
        },
      ]),
    );
  }, [members, totals]);
  return <Standings value={standings}>{children}</Standings>;
}

export function CardRatings(props: Props) {
  if (!ratingClient) return props.children;
  return (
    <ConvexProvider client={ratingClient}>
      <LiveStandings {...props} />
    </ConvexProvider>
  );
}
