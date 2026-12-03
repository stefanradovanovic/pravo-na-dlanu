"use client";

import { ConvexProvider, useQuery } from "convex/react";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { api } from "../../../../convex/_generated/api";
import { pausedRanking, ratingClient } from "./rating-client";
import { useVotingWeek } from "./use-voting-week";
import {
  rankDeputies,
  type CardRatingSnapshot,
  type CardStats,
  type RankingMember,
  type TopDeputies,
} from "./deputy-ranking";

type Props = { term: number; members: RankingMember[]; children: ReactNode };
const Standings = createContext<
  (CardRatingSnapshot & { topDeputies: TopDeputies }) | undefined
>(undefined);
export function useCardRatings() {
  return useContext(Standings);
}

export function useCardStandings() {
  return useCardRatings()?.cards;
}

export function useTopDeputies(): TopDeputies {
  const standings = useContext(Standings);
  return standings?.topDeputies ?? (ratingClient ? undefined : null);
}

function LiveStandings({ term, members, children }: Props) {
  const weekStart = useVotingWeek();
  const totals = useQuery(
    api.ratings.ranking,
    weekStart === undefined ? "skip" : { term, weekStart },
  );
  return (
    <StandingsData members={members} totals={totals} weekStart={weekStart}>
      {children}
    </StandingsData>
  );
}

function StandingsData({
  members,
  totals,
  weekStart,
  children,
}: Omit<Props, "term"> & {
  totals: Parameters<typeof rankDeputies>[1] | undefined;
  weekStart: number | undefined;
}) {
  const standings = useMemo(() => {
    if (weekStart === undefined || !totals) return undefined;
    const ranked = rankDeputies(members, totals);
    const cards = new Map<string, CardStats>(
      ranked.map(({ memberId, place, sum, count, warnings }) => [
        memberId,
        { place, sum, count, warnings },
      ]),
    );
    const topDeputies = ranked
      .slice(0, 5)
      .flatMap(({ memberId, name, place, netPoints }) =>
        place === null ? [] : [{ memberId, name, place, netPoints }],
      );
    return { cards, topDeputies, weekStart };
  }, [members, totals, weekStart]);
  return <Standings value={standings}>{children}</Standings>;
}

export function CardRatings(props: Props) {
  if (pausedRanking?.term === props.term)
    return (
      <StandingsData
        members={props.members}
        totals={pausedRanking.totals}
        weekStart={pausedRanking.weekStart}
      >
        {props.children}
      </StandingsData>
    );
  if (!ratingClient) return props.children;
  return (
    <ConvexProvider client={ratingClient}>
      <LiveStandings {...props} />
    </ConvexProvider>
  );
}
