import { normalizeCourtSearch } from "./court-search";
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

export function searchProsecutionOffices(
  offices: ProsecutionHierarchyOffice[],
  query: string,
) {
  const normalized = normalizeCourtSearch(query);
  if (!normalized) return [];

  const terms = normalized.split(" ");
  return offices.filter(({ id, label, name, seat, level }) => {
    const abbreviation = specialAbbreviations[id] ?? abbreviations[level];
    const text = normalizeCourtSearch(
      `${name} ${label} ${seat} ${abbreviation}`,
    );
    return terms.every((term) => text.includes(term));
  });
}
