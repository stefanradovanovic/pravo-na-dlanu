import {
  cardWidth,
  roomCardFooter,
  type RoomCardStats,
  paintAssemblyPortraitCard,
  paintCardBack,
  paintDeputyCard,
  traceCardShield,
  type CardArtwork,
} from "./deputy-card";
import type { HallCard } from "./hall-poll";

export function paintHallCard(
  ctx: CanvasRenderingContext2D,
  candidate: HallCard,
  artwork: CardArtwork,
  footer: RoomCardStats | "identity",
  portrait?: HTMLImageElement,
) {
  if (candidate.deputy) {
    paintDeputyCard(ctx, candidate.deputy, artwork, footer, portrait);
    return;
  }
  if (candidate.preset) {
    paintAssemblyPortraitCard(
      ctx,
      {
        id: candidate.preset.id,
        name: candidate.preset.portraitName,
        honorific: candidate.preset.honorific,
        birthDate: candidate.preset.birthDate,
        birthYear: candidate.preset.birthYear,
        city: candidate.preset.city,
        occupation: candidate.preset.occupation,
        affiliation: candidate.preset.affiliation,
      },
      artwork,
      footer,
      portrait,
    );
    return;
  }
  paintCardBack(ctx, artwork.brand);
  ctx.save();
  if (portrait) {
    ctx.beginPath();
    traceCardShield(ctx);
    ctx.clip();
    ctx.drawImage(portrait, 28, 22, 136, 171);
  }
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff9ee";
  ctx.font = portrait
    ? "700 17px Arial, sans-serif"
    : "700 21px Arial, sans-serif";
  const lines: string[] = [];
  for (const word of candidate.name.split(/\s+/)) {
    const previous = lines.at(-1);
    if (previous && ctx.measureText(previous + " " + word).width <= 145)
      lines[lines.length - 1] = previous + " " + word;
    else lines.push(word);
  }
  const lineHeight = portrait
    ? Math.min(17, 31 / lines.length)
    : Math.min(25, 150 / lines.length);
  lines.forEach((line, index) =>
    ctx.fillText(
      line,
      cardWidth / 2,
      (portrait ? 205 : 135) + (index - (lines.length - 1) / 2) * lineHeight,
      145,
    ),
  );
  if (footer !== "identity") {
    ctx.fillStyle = "#c89585";
    ctx.fillRect(26, 220, 140, 0.8);
    ctx.fillStyle = "#efd4c9";
    ctx.font = "700 12px Arial, sans-serif";
    ctx.fillText(roomCardFooter(footer), cardWidth / 2, 245, 150);
  }
  ctx.restore();
}
