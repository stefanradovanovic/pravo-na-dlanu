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
  activityCards?: NonNullable<CardStandings>;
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
  if (deputies === null) return "Ранг-листа није доступна.";
  if (deputies === undefined) return "Учитавање…";
  if (deputies.length === 0) return "Ове недеље још нема гласова.";
}

export function cardStats(standings: CardStandings, id: string) {
  return standings && (standings.get(id) ?? unrated);
}

export function ratingIncreases(
  previous: CardRatingSnapshot | undefined,
  next: CardRatingSnapshot | undefined,
) {
  const increases: RatingIncrease[] = [];
  if (!previous || !next || previous.weekStart !== next.weekStart)
    return increases;
  for (const [memberId, current] of next.activityCards ?? next.cards) {
    const before = (previous.activityCards ?? previous.cards).get(memberId) ?? unrated;
    const points = current.sum - before.sum;
    const voted = points > 0 || (points === 0 && current.count > before.count);
    const warnings = Math.max(0, current.warnings - before.warnings);
    if (voted || warnings)
      increases.push({ memberId, points: voted ? points : null, warnings });
  }
  return increases;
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
    const sum = total?.sum ?? 0;
    const warnings = total?.warnings ?? 0;
    return {
      memberId: id,
      name,
      count: total?.count ?? 0,
      sum,
      warnings,
      netPoints: deputyNetPoints(sum, warnings),
    };
  });
  entries.sort((left, right) => {
    const ratedFirst = Number(right.count > 0) - Number(left.count > 0);
    const warnedFirst =
      left.count === 0 && right.count === 0
        ? Number(right.warnings > 0) - Number(left.warnings > 0)
        : 0;
    return (
      ratedFirst ||
      warnedFirst ||
      (left.count > 0 && right.count > 0
        ? right.netPoints - left.netPoints
        : 0) ||
      byName.compare(left.name, right.name)
    );
  });
  let place = 0;
  return entries.map((entry, index) => {
    if (entry.count === 0) return { ...entry, place: null };
    if (entries[index - 1]?.netPoints !== entry.netPoints) place = index + 1;
    return { ...entry, place };
  });
}
