import { normalizeSearch } from "./search";
import {
  electionKinds,
  electionLevels,
  type Election,
  type ElectionBallot,
  type ElectionKind,
  type ElectionResult,
} from "./elections-types";

export function voteShare(election: ElectionBallot, row: ElectionResult) {
  const total =
    election.shareBasis && election.participation?.[election.shareBasis];
  return (
    row.share ??
    (total && row.votes !== undefined ? (row.votes / total) * 100 : undefined)
  );
}

export function turnout({ participation }: ElectionBallot) {
  if (!participation) return undefined;
  const { registered, attended } = participation;
  return (
    participation.turnout ??
    (registered && attended !== undefined
      ? (attended / registered) * 100
      : undefined)
  );
}

export function matchesElection(
  election: Election,
  query: string,
  kind: ElectionKind | "all",
  era = "",
) {
  if (kind !== "all" && election.kind !== kind) return false;
  if (!query.trim()) return true;
  const searchText = [
    election.year,
    election.dateLabel,
    election.title,
    election.outcome,
    election.details,
    election.resultScope,
    election.composition?.label,
    ...(election.composition?.groups.map(({ name }) => name) ?? []),
    ...(election.portraits?.map(({ name, role }) => `${name} ${role}`) ?? []),
    electionKinds[election.kind],
    electionLevels[election.level],
    era,
    ...(election.results?.map(({ name }) => name) ?? []),
    ...(election.firstRound?.results.map(({ name }) => name) ?? []),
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
