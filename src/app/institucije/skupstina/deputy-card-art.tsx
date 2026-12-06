"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { useCardStandings } from "./card-ratings";
import { cardStats } from "./deputy-ranking";
import {
  cardHeight,
  cardStatFields,
  cardWidth,
  isDeputyCard,
  loadCardArtwork,
  loadDetailPortrait,
  paintCardStats,
  paintDeputyCard,
  type ChamberCard,
} from "./deputy-card";

export function DeputyCardArt({
  card,
  detailed = false,
  className,
}: {
  card: ChamberCard;
  detailed?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const paintedCard = useRef<CanvasRenderingContext2D | null>(null);
  const stats = cardStats(useCardStandings(), card.id);
  const currentStats = useEffectEvent(() => stats);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let active = true;
    let observer: ResizeObserver | undefined;
    ctx.setTransform(4, 0, 0, 4, 0, 0);
    const detail = detailed && isDeputyCard(card) ? loadDetailPortrait(card.id) : undefined;
    void loadCardArtwork().then((artwork) => {
      if (!active) return;
      let portrait: HTMLImageElement | undefined;
      const draw = () => {
        const style = getComputedStyle(canvas);
        const width = parseFloat(style.width);
        if (!width) return;
        const cssRadius = parseFloat(style.borderBottomLeftRadius);
        const bottomRadius = (cssRadius * cardWidth) / width;
        ctx.clearRect(0, 0, cardWidth, cardHeight);
        paintDeputyCard(
          ctx,
          card,
          artwork,
          currentStats(),
          portrait,
          bottomRadius,
        );
        paintedCard.current = ctx;
      };
      observer = new ResizeObserver(draw);
      observer.observe(canvas);
      void detail?.then((image) => {
        if (active && image) {
          portrait = image;
          draw();
        }
      });
    });
    return () => {
      active = false;
      paintedCard.current = null;
      observer?.disconnect();
    };
  }, [card, detailed]);
  useEffect(() => {
    const ctx = paintedCard.current;
    if (ctx && isDeputyCard(card)) paintCardStats(ctx, stats);
  }, [card, stats]);

  return (
    <canvas
      key={card.id}
      ref={ref}
      className={className}
      role="img"
      aria-label={
        isDeputyCard(card)
          ? [
              `Картица: ${card.name}`,
              card.office,
              ...cardStatFields(stats).map(([label, value]) => `${label}: ${value}`),
              card.occupation,
              card.city,
              card.affiliation,
            ].filter(Boolean).join(". ")
          : `Картица: ${card.name} · ${card.number}`
      }
      width={cardWidth * 4}
      height={cardHeight * 4}
    />
  );
}
