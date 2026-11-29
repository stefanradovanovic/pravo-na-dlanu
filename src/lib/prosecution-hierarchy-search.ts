import { searchHierarchyEntries } from "./hierarchy-search";
import type { ProsecutionHierarchyOffice } from "./prosecution-hierarchy";

const abbreviations = {
  supreme: "Врховно ЈТ",
  appeal: "АЈТ",
  higher: "ВЈТ",
  basic: "ОЈТ",
  special: "",
};

const specialAbbreviations: Readonly<Record<string, string>> = {
  "organizovani-kriminal": "ЈТОК",
  "ratni-zlocini": "ЈТРЗ",
};

export function prosecutionKeywords({
  id,
  label,
  level,
}: ProsecutionHierarchyOffice) {
  return label + " " + (specialAbbreviations[id] ?? abbreviations[level]);
}

export function searchProsecutionOffices(
  offices: ProsecutionHierarchyOffice[],
  query: string,
) {
  return searchHierarchyEntries(offices, query, prosecutionKeywords);
}
