"use client";

import { useAssemblySnapshot } from "./use-assembly-snapshot";
import { useLocalStandings } from "./local-standings";
import { createContext, useContext, useMemo, type ReactNode } from "react";

import { pausedRanking } from "./rating-client";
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
  return standings?.topDeputies ?? (pausedRanking ? null : undefined);
}

function LiveStandings({ term, members, children }: Props) {
  const weekStart = useVotingWeek();
  const { data } = useAssemblySnapshot(term, weekStart);
  const { totals, confirmed } = useLocalStandings(data);
  return (
    <StandingsData
      members={members}
      totals={totals}
      confirmed={confirmed}
      weekStart={weekStart}
    >
      {children}
    </StandingsData>
  );
}

function StandingsData({
  members,
  totals,
  confirmed,
  weekStart,
  children,
}: Omit<Props, "term"> & {
  totals: Parameters<typeof rankDeputies>[1] | undefined;
  confirmed?: Parameters<typeof rankDeputies>[1];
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
    // Animate only accepted changes. A rejected preview must never flash a success.
    const activityCards =
      confirmed && confirmed !== totals
        ? new Map(
            rankDeputies(members, confirmed).map(
              (row) => [row.memberId, row] as const,
            ),
          )
        : cards;
    return { cards, activityCards, topDeputies, weekStart };
  }, [members, totals, confirmed, weekStart]);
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
  if (pausedRanking) return props.children;
  return <LiveStandings {...props} />;
}
