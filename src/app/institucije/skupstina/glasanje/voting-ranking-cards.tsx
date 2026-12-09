import { useMemo, type ReactNode } from "react";
import directory from "../../../../../content/assembly-directory.json";
import { hallPollCandidates } from "../hall-poll";
import { assemblyModelSeating } from "../member-map";
import { AssemblyRankingCards } from "../rang-lista/ranking-portrait";

const { deputies } = assemblyModelSeating(
  directory.members.map(({ academicTitle, ...member }) => ({
    ...member,
    occupation: academicTitle?.title ?? member.occupation,
  })),
  directory.groups,
);

export default function VotingRankingCards({
  poll,
  children,
}: {
  poll?: Parameters<typeof hallPollCandidates>[1];
  children: ReactNode;
}) {
  const cards = useMemo(
    () => (poll ? hallPollCandidates(deputies, poll) : deputies),
    [poll],
  );
  return <AssemblyRankingCards cards={cards}>{children}</AssemblyRankingCards>;
}
