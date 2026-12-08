import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { ChamberCard } from "../deputy-card";
import { DeputyCardThumbnail } from "../deputy-card-thumbnail";
import { UserRound } from "lucide-react";
import portraits from "../card-portraits.json";

const RankingCards = createContext<ReadonlyMap<string, ChamberCard> | null>(
  null,
);

export function ChamberRankingCards({
  cards,
  children,
}: {
  cards: readonly ChamberCard[];
  children: ReactNode;
}) {
  const byId = useMemo(
    () => new Map(cards.map((card) => [card.id, card])),
    [cards],
  );
  return <RankingCards value={byId}>{children}</RankingCards>;
}

export function rankingPortraitSrc(id?: string) {
  return id && Object.hasOwn(portraits.tiles, id)
    ? `/assembly/portraits/${id}.jpg`
    : undefined;
}

export function RankingPortrait({
  id,
  portraitUrl,
}: {
  id?: string | null;
  portraitUrl?: string;
}) {
  const cards = useContext(RankingCards);
  const card = id && cards?.get(id);
  if (card) return <DeputyCardThumbnail card={card} />;
  if (id === null) {
    return (
      <span
        className="assembly-ranking-portrait assembly-ranking-portrait-empty"
        aria-hidden="true"
      >
        —
      </span>
    );
  }
  const src = portraitUrl ?? rankingPortraitSrc(id);
  return (
    <span className="assembly-ranking-portrait" aria-hidden="true">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- Static and uploaded portrait thumbnails.
        <img src={src} alt="" width={150} height={209} loading="lazy" />
      ) : (
        <UserRound />
      )}
    </span>
  );
}
