"use client";

import { useEffect, useRef } from "react";
import {
  cardHeight,
  cardWidth,
  loadCardArtwork,
  paintDeputyCard,
} from "./deputy-card";
import type { ChamberCard } from "./deputy-card";

export function DeputyCardThumbnail({ card }: { card: ChamberCard }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    // Only allocate a drawing buffer when the card enters the scroll area.
    let active = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      void loadCardArtwork().then((artwork) => {
        if (!active) return;
        const ctx = canvas.getContext("2d");
        if (ctx) paintDeputyCard(ctx, card, artwork, "identity");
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
