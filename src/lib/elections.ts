import { normalizeSearch } from "./search";
import {
  electionKinds,
  electionLevels,
  type Election,
  type ElectionKind,
} from "./elections-types";

export function matchesElection(
  election: Election,
  query: string,
  kind: ElectionKind | "all",
  era = "",
) {
  if (kind !== "all" && election.kind !== kind) return false;
  const searchText = [
    election.year,
    election.dateLabel,
    election.title,
    election.outcome,
    electionKinds[election.kind],
    electionLevels[election.level],
    era,
    ...(election.results?.map(({ name }) => name) ?? []),
  ].join(" ");
  const normalized = normalizeElectionSearch(searchText);
  return normalizeElectionSearch(query)
    .split(" ")
    .every((word) => normalized.includes(word));
}

function normalizeElectionSearch(value: string) {
  return normalizeSearch(value).replaceAll("dj", "d");
}

export function canCompareElections(first: Election, second: Election) {
  return Boolean(
    first.id !== second.id &&
    first.comparison &&
    first.comparison === second.comparison &&
    first.level === second.level,
  );
}
