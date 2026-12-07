import {
  officeCandidatePresets,
  type HallPoll,
} from "../../../../convex/hallPollContract";
import { isDeputyCard, type ChamberCard, type DeputyCard } from "./deputy-card";

export const hallAnnouncement = "Ко ће бити премијер Републике Србије?";
export const hallClosedAnnouncement = "Анкета није отворена";
export const hallPausedAnnouncement = "Гласање је тренутно затворено.";
export const hallVoteInvitation =
  "Гласајте за премијера/премијерку у главном холу.";

const candidateIds = ["1559", "1532", "1561", "1476"];

export type HallCard = {
  id: string;
  name: string;
  deputy?: DeputyCard;
  preset?: (typeof officeCandidatePresets)[number];
  portraitUrl?: string;
};
type HallCandidateResult = Pick<HallCard, "id" | "name"> & {
  votes: number;
  portraitId?: string;
  portraitUrl?: string;
};

export function hallPollCandidates(
  occupants: readonly ChamberCard[],
  poll?: HallPoll | null,
): HallCard[] {
  const deputy = (id: string | undefined) => {
    const card = occupants.find((occupant) => occupant.id === id);
    return card && isDeputyCard(card) ? card : undefined;
  };
  if (poll === null) return [];
  if (poll)
    return poll.options.map(({ id, label, deputyId, presetId, portraitUrl }) => ({
      id,
      name: label,
      deputy: deputy(deputyId),
      preset: officeCandidatePresets.find(({ id }) => id === presetId),
      portraitUrl,
    }));
  return candidateIds.flatMap((id) => {
    const card = deputy(id);
    return card ? [{ id, name: card.name, deputy: card }] : [];
  });
}

export function rankHallCandidates(candidates: readonly HallCandidateResult[]) {
  const voted = candidates
    .filter(({ votes }) => votes > 0)
    .sort((a, b) => b.votes - a.votes);
  let place = 0;
  return voted.map((candidate, index) => {
    if (candidate.votes !== voted[index - 1]?.votes) place = index + 1;
    return { ...candidate, place };
  });
}
