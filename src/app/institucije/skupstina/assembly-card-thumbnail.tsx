"use client";

import { useEffect, useRef } from "react";
import {
  cardHeight,
  cardWidth,
  loadCardArtwork,
  loadCardImage,
  paintDeputyCard,
  type ChamberCard,
} from "./deputy-card";
import { paintHallCard } from "./hall-card-art";
import type { HallCard } from "./hall-poll";

export type AssemblyCard = ChamberCard | HallCard;

export function AssemblyCardThumbnail({ card }: { card: AssemblyCard }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    // Only allocate a drawing buffer when the card enters the scroll area.
    let active = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const portrait =
        !("seat" in card) && card.portraitUrl
          ? loadCardImage(card.portraitUrl, "anonymous")
          : undefined;
      void Promise.all([loadCardArtwork(), portrait]).then(([artwork, image]) => {
        if (!active) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.clearRect(0, 0, cardWidth, cardHeight);
        if ("seat" in card) paintDeputyCard(ctx, card, artwork, "identity");
        else paintHallCard(ctx, card, artwork, "identity", image ?? undefined);
      });
    });
    observer.observe(canvas);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [card]);
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="assembly-card-thumbnail"
      width={cardWidth}
      height={cardHeight}
    />
  );
}
