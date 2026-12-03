export type RankingMember = { id: string; name: string };
type RatingTotal = {
  memberId: string;
  sum: number;
  count: number;
  warnings?: number;
};
export type CardStats = { place: number | null; sum: number; warnings: number };
export type CardStandings = ReadonlyMap<string, CardStats> | undefined;
type TopDeputy = {
  memberId: string;
  name: string;
  place: number;
  sum: number;
};
export type TopDeputies = readonly TopDeputy[] | null | undefined;
const unrated: CardStats = { place: null, sum: 0, warnings: 0 };
const byName = new Intl.Collator("sr-Cyrl-RS");

export function topDeputiesMessage(deputies: TopDeputies) {
  if (deputies === null) return "Ранг-листа није доступна.";
  if (deputies === undefined) return "Учитавање…";
  if (deputies.length === 0) return "Ове недеље још нема гласова.";
}

export function cardStats(standings: CardStandings, id: string) {
  return standings && (standings.get(id) ?? unrated);
}

export function rankDeputies(members: RankingMember[], totals: RatingTotal[]) {
  const totalsByMember = new Map(
    totals.map((total) => [total.memberId, total]),
  );
  const entries = members.map(({ id, name }) => {
    const total = totalsByMember.get(id);
    return {
      memberId: id,
      name,
      count: total?.count ?? 0,
      sum: total?.sum ?? 0,
      warnings: total?.warnings ?? 0,
    };
  });
  entries.sort((left, right) => {
    const ratedFirst = Number(right.count > 0) - Number(left.count > 0);
    const points = right.sum - left.sum;
    const warnedFirst =
      left.count === 0 && right.count === 0
        ? Number(right.warnings > 0) - Number(left.warnings > 0)
        : 0;
    return (
      ratedFirst ||
      points ||
      warnedFirst ||
      byName.compare(left.name, right.name)
    );
  });
  let place = 0;
  return entries.map((entry, index) => {
    if (entry.count === 0) return { ...entry, place: null };
    if (entries[index - 1]?.sum !== entry.sum) place = index + 1;
    return { ...entry, place };
  });
}
