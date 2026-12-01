export type RankingMember = { id: string; name: string };
type RatingTotal = {
  memberId: string;
  sum: number;
  count: number;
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
      return name && entry.count > 0 ? [{ ...entry, name }] : [];
    })
    .sort(
      (left, right) =>
        right.sum - left.sum || byName.compare(left.name, right.name),
    );
  const ranked = [];
  let place = 0;
  for (const [index, entry] of entries.entries()) {
    if (entries[index - 1]?.sum !== entry.sum) place = index + 1;
    ranked.push({ ...entry, place });
  }

  return ranked;
}
