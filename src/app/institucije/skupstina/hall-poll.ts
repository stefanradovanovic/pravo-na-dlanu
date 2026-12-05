import type { HallPoll } from "../../../../convex/hallPollContract";
import { isDeputyCard, type ChamberCard, type DeputyCard } from "./deputy-card";

export const hallAnnouncement = "Ко ће бити премијер Републике Србије?";
export const hallClosedAnnouncement = "Анкета није отворена";

const candidateIds = ["1559", "1532", "1561", "1476"];

export type HallCard = { id: string; name: string; deputy?: DeputyCard };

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
    return poll.options.map(({ id, label, deputyId }) => ({
      id,
      name: label,
      deputy: deputy(deputyId),
    }));
  return candidateIds.flatMap((id) => {
    const card = deputy(id);
    return card ? [{ id, name: card.name, deputy: card }] : [];
  });
}
