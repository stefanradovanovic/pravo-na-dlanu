import {
  hallPollDefaultRefreshMinutes,
  officeCandidatePresets,
  type HallPoll,
} from "../../../../convex/hallPollContract";
import { isDeputyCard, type ChamberCard, type DeputyCard } from "./deputy-card";

export const hallAnnouncement = "Ко ће бити премијер Републике Србије?";
export const hallClosedAnnouncement = "Анкета није отворена";
export const hallPausedAnnouncement = "Гласање је тренутно затворено.";
export const hallVoteInvitation =
  "Гласајте за премијера/премијерку у главном холу.";

export const officePreviewPoll: HallPoll | null =
  process.env.NODE_ENV === "development"
    ? {
        id: "office-card-preview",
        revision: 1,
        question: "Пробне картице",
        ticker: "Пробне картице",
        status: "draft",
        options: [
          ...officeCandidatePresets.map(({ id, label, portraitUrl }) => ({
            id,
            label,
            presetId: id,
            portraitUrl,
            votes: 0,
          })),
          { id: "1527", label: "Радомир Саичић", deputyId: "1527", votes: 0 },
        ],
        resultsVersion: 0,
        winnerIds: [],
        refreshMinutes: hallPollDefaultRefreshMinutes,
        refreshedAt: null,
        nextRefreshAt: null,
      }
    : null;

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
    return poll.options.map(({ id, label, deputyId, presetId, portraitUrl }) => {
      const preset = officeCandidatePresets.find(({ id }) => id === presetId);
      return {
        id,
        name: label,
        deputy: deputy(deputyId),
        preset,
        // Refresh cached portraits when preset artwork changes.
        portraitUrl: preset ? `${preset.portraitUrl}?v=5` : portraitUrl,
      };
    });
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
