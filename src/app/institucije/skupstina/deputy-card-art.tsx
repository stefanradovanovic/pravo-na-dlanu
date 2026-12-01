"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { useCardStandings } from "./card-ratings";
import { cardStats } from "./deputy-ranking";
import {
  cardHeight,
  cardStatFields,
  cardWidth,
  loadCardArtwork,
  loadDetailPortrait,
  paintCardStats,
  paintDeputyCard,
  type DeputyCard,
} from "./deputy-card";

export function DeputyCardArt({
  card,
  detailed = false,
  className,
}: {
  card: DeputyCard;
  detailed?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const stats = cardStats(useCardStandings(), card.id);
  const currentStats = useEffectEvent(() => stats);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let active = true;
    let observer: ResizeObserver | undefined;
    ctx.setTransform(4, 0, 0, 4, 0, 0);
    const detail = detailed ? loadDetailPortrait(card.id) : undefined;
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
      observer?.disconnect();
    };
  }, [card, detailed]);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (ctx) paintCardStats(ctx, stats);
  }, [stats]);

  return (
    <canvas
      ref={ref}
      className={className}
      role="img"
      aria-label={[
        `Картица: ${card.name}`,
        card.office,
        ...cardStatFields(stats).map(([label, value]) => `${label}: ${value}`),
        card.occupation,
        card.city,
        card.affiliation,
      ]
        .filter(Boolean)
        .join(". ")}
      width={cardWidth * 4}
      height={cardHeight * 4}
    />
  );
}
