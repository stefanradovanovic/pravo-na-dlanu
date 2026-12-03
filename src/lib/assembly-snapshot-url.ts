export const snapshotPath = "/api/assembly-results";
export function snapshotUrl(
  term: number,
  weekStart: number,
  archived: boolean,
) {
  return (
    snapshotPath +
    "?" +
    new URLSearchParams({
      term: String(term),
      week: String(weekStart),
      period: archived ? "archive" : "current",
    })
  );
}
