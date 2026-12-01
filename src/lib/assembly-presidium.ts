// Elected 19 November 2026, ordered along the presiding bench.
export const speakerId = "1487";
export const presidingIds = [
  "1449",
  "1454",
  "1450",
  speakerId,
  "1508",
  "1442",
  "1525",
];

export function isPresidingOfficer(term: number, id: string) {
  return term === 15 && presidingIds.includes(id);
}
