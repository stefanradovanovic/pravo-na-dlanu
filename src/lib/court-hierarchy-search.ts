import type { CourtMapEntry } from "./court-hierarchy";
import { normalizeCourtSearch } from "./court-search";

export function searchCourtMap(entries: CourtMapEntry[], query: string) {
  const normalized = normalizeCourtSearch(query);
  if (!normalized) return [];
  const terms = normalized.split(" ");
  return entries.filter(({ name, seat, area, places }) => {
    const text = normalizeCourtSearch(
      [name, seat, area, ...(places ?? [])].join(" "),
    );
    return terms.every((term) => text.includes(term));
  });
}
