import { normalizeCourtSearch } from "./court-search";
import type { HierarchyEntry } from "./institution-hierarchy";

export function searchHierarchyEntries<T extends HierarchyEntry>(
  entries: T[],
  query: string,
  keywords: (entry: T) => string = (entry) => entry.searchKeywords ?? "",
) {
  const normalized = normalizeCourtSearch(query);
  if (!normalized) return [];
  const terms = normalized.split(" ");
  return entries.filter((entry) => {
    const text = normalizeCourtSearch(
      [entry.name, entry.seat, keywords(entry)].join(" "),
    );
    return terms.every((term) => text.includes(term));
  });
}
