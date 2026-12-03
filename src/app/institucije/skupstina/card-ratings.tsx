"use client";

import { ConvexProvider, useQuery } from "convex/react";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { api } from "../../../../convex/_generated/api";
import { ratingClient } from "./rating-client";
import { useVotingWeek } from "./use-voting-week";
import {
  rankDeputies,
  type CardStandings,
  type CardStats,
  type RankingMember,
  type TopDeputies,
} from "./deputy-ranking";

type Props = { term: number; members: RankingMember[]; children: ReactNode };
const Standings = createContext<
  { cards: CardStandings; topDeputies: TopDeputies } | undefined
>(undefined);
export function useCardStandings() {
  return useContext(Standings)?.cards;
}

export function useTopDeputies(): TopDeputies {
  const standings = useContext(Standings);
  return ratingClient ? standings?.topDeputies : null;
}

function LiveStandings({ term, members, children }: Props) {
  const weekStart = useVotingWeek();
  const totals = useQuery(
    api.ratings.ranking,
    weekStart === undefined ? "skip" : { term, weekStart },
  );
  const standings = useMemo(() => {
    if (!totals) return undefined;
    const ranked = rankDeputies(members, totals);
    const places = new Map(ranked.map((row) => [row.memberId, row.place]));
    const cards = new Map<string, CardStats>(
      totals.map((row) => [
        row.memberId,
        {
          place: places.get(row.memberId) ?? null,
          sum: row.sum,
          warnings: row.warnings ?? 0,
        },
      ]),
    );
    const topDeputies = ranked.slice(0, 5).flatMap(
      ({ memberId, name, place, sum }) =>
        place === null ? [] : [{ memberId, name, place, sum }],
    );
    return { cards, topDeputies };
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
