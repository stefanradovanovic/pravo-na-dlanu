import type { CourtMapEntry } from "./court-hierarchy";
import { searchHierarchyEntries } from "./hierarchy-search";

export function courtKeywords({ area, places }: CourtMapEntry) {
  return [area, ...(places ?? [])].join(" ");
}

export function searchCourtMap(entries: CourtMapEntry[], query: string) {
  return searchHierarchyEntries(entries, query, courtKeywords);
}
