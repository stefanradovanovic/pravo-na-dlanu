export type RankingMember = { id: string; name: string };
type RatingTotal = {
  memberId: string;
  sum: number;
  count: number;
  warnings?: number;
};
export type CardStats = { place: number | null; sum: number; warnings: number };
export type CardStandings = ReadonlyMap<string, CardStats> | undefined;
const unrated: CardStats = { place: null, sum: 0, warnings: 0 };
const byName = new Intl.Collator("sr-Cyrl-RS");

export function cardStats(standings: CardStandings, id: string) {
  return standings && (standings.get(id) ?? unrated);
}

export function rankDeputies(members: RankingMember[], totals: RatingTotal[]) {
  const names = new Map(members.map(({ id, name }) => [id, name]));
  const entries = totals
    .flatMap((entry) => {
      const name = names.get(entry.memberId);
      const warnings = entry.warnings ?? 0;
      return name && (entry.count > 0 || warnings > 0)
        ? [{ ...entry, name, warnings }]
        : [];
    })
    .sort(
      (left, right) =>
        right.sum - left.sum || byName.compare(left.name, right.name),
    );
  let place = 0;
  return entries.map((entry, index) => {
    if (entry.count === 0) return { ...entry, place: null };
    if (entries[index - 1]?.sum !== entry.sum) place = index + 1;
    return { ...entry, place };
  });
}
