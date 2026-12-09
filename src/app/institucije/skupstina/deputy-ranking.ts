import type { AssemblySnapshot } from "@/lib/assembly-snapshot";

export type RankingMember = { id: string; name: string };
type RatingTotal = {
  memberId: string;
  sum: number;
  count: number;
  warnings?: number;
};
export type CardStats = {
  place: number | null;
  sum: number;
  count: number;
  warnings: number;
};
export type CardStandings = ReadonlyMap<string, CardStats> | undefined;
export type CardRatingSnapshot = {
  weekStart: number;
  cards: NonNullable<CardStandings>;
};
export type RatingIncrease = {
  memberId: string;
  points: number | null;
  warnings: number;
};
type TopDeputy = {
  memberId: string;
  name: string;
  place: number;
  netPoints: number;
};
export type TopDeputies = readonly TopDeputy[] | null | undefined;
const unrated: CardStats = { place: null, sum: 0, count: 0, warnings: 0 };
const byName = new Intl.Collator("sr-Cyrl-RS");
const warningPointPenalty = 1;
const warningPointUnit =
  new Intl.PluralRules("sr-Cyrl-RS").select(warningPointPenalty) === "one"
    ? "поен"
    : "поена";
export const warningPointPenaltyLabel = `${warningPointPenalty} ${warningPointUnit}`;

export function deputyNetPoints(points: number, warnings: number) {
  return points - warningPointPenalty * warnings;
}

export function topDeputiesMessage(deputies: TopDeputies) {
  if (deputies === null) return "Табела није доступна.";
  if (deputies === undefined) return "Учитавање…";
  if (deputies.length === 0) return "Ове недеље још нема гласова.";
}

export function cardStats(standings: CardStandings, id: string) {
  return standings && (standings.get(id) ?? unrated);
}

export function mergeRatingIncreases(
  previous: RatingIncrease | undefined,
  next: RatingIncrease,
): RatingIncrease {
  if (!previous) return next;
  return {
    memberId: next.memberId,
    points:
      previous.points === null && next.points === null
        ? null
        : (previous.points ?? 0) + (next.points ?? 0),
    warnings: previous.warnings + next.warnings,
  };
}

export function rankDeputies(members: RankingMember[], totals: RatingTotal[]) {
  const totalsByMember = new Map(
    totals.map((total) => [total.memberId, total]),
  );
  const entries = members.map(({ id, name }) => {
    const total = totalsByMember.get(id);
    const count = total?.count ?? 0;
    const sum = total?.sum ?? 0;
    const warnings = total?.warnings ?? 0;
    return {
      memberId: id,
      name,
      count,
      sum,
      warnings,
      netPoints: deputyNetPoints(sum, warnings),
      hasActivity: count > 0 || warnings > 0,
    };
  });
  type Entry = (typeof entries)[number];
  function compareRank(left: Entry, right: Entry) {
    const leftAverage = left.count ? left.sum / left.count : -Infinity;
    const rightAverage = right.count ? right.sum / right.count : -Infinity;
    return (
      Number(right.hasActivity) - Number(left.hasActivity) ||
      right.netPoints - left.netPoints ||
      rightAverage - leftAverage ||
      left.warnings - right.warnings
    );
  }
  entries.sort(
    (left, right) =>
      compareRank(left, right) || byName.compare(left.name, right.name),
  );
  let place = 0;
  return entries.map(({ hasActivity, ...entry }, index) => {
    if (!hasActivity) return { ...entry, place: null };
    if (index === 0 || compareRank(entries[index - 1], entries[index]) !== 0)
      place++;
    return { ...entry, place };
  });
}

export function rankSessionDeputies(
  totals: AssemblySnapshot["totals"],
  names: ReadonlyMap<string, string>,
) {
  return rankDeputies(
    totals.map(({ memberId, memberName }) => ({
      id: memberId,
      name: memberName ?? names.get(memberId) ?? `Посланик бр. ${memberId}`,
    })),
    totals,
  );
}

export function topRankedDeputies(ranked: ReturnType<typeof rankDeputies>) {
  return ranked
    .slice(0, 5)
    .flatMap(({ memberId, name, place, netPoints }) =>
      place === null ? [] : [{ memberId, name, place, netPoints }],
    );
}
