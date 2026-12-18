import { belgradeTimeAsUtc } from "@/lib/assembly-voting-week";
import { deputyNetPoints, type CardStats } from "./deputy-ranking";
import portraits from "./card-portraits.json";
import emblems from "./city-emblems.json";

export type DeputyCard = {
  id: string;
  name: string;
  birthYear?: number;
  city?: string;
  occupation?: string;
  affiliation: string;
  affiliationType: "Странка предлагач" | "Изборна листа" | "Посланичка група";
  office?: string;
  seat: { sector: number; row: number; index: number } | { bench: number };
};

export const balconyGuest = {
  id: "balcony-guest",
  name: "Студент",
  number: 3,
  seat: { balcony: true },
} as const;

export type ChamberCard = DeputyCard | typeof balconyGuest;

type PortraitCard = Pick<
  DeputyCard,
  "id" | "name" | "birthYear" | "city" | "occupation" | "office" | "affiliation"
> & { birthDate?: string; honorific?: string };

export function isDeputyCard(card: ChamberCard): card is DeputyCard {
  return "affiliation" in card;
}

export const cardWidth = 192;
export const cardHeight = 270;
export const cardShieldBottom = 266;
export const cardEdge = "#a45146";
const cardBase = "#602a27";
const cardLettering = "#fff9ee";
const tileById: Record<string, number> = portraits.tiles;
const portraitFrame = [
  26,
  25,
  150,
  (150 * portraits.height) / portraits.width,
] as const;
let portraitTile: HTMLCanvasElement | undefined;
export type CardArtwork = {
  brand: string;
  portraits: HTMLImageElement | null;
  emblems: HTMLImageElement | null;
};
const cityTiles: Record<string, number> = emblems.tiles;
const sheets = new Map<string, Promise<HTMLImageElement | null>>();
export function loadCardImage(src: string, crossOrigin?: "anonymous") {
  const image = new Image();
  if (crossOrigin) image.crossOrigin = crossOrigin;
  image.src = src;
  return image.decode().then(
    () => image,
    () => null,
  );
}

export function loadDetailPortrait(id: string) {
  if (tileById[id] === undefined) return Promise.resolve(null);
  // The browser can release the decoded portrait once it has been painted.
  return loadCardImage(`/assembly/card-portraits/${id}.webp`);
}

function loadSheet(src: string) {
  const cached = sheets.get(src);
  if (cached) return cached;
  const ready = loadCardImage(src).then((image) => {
    if (!image) sheets.delete(src);
    return image;
  });
  sheets.set(src, ready);
  return ready;
}
export async function loadCardArtwork(): Promise<CardArtwork> {
  const [portraits, emblems] = await Promise.all([
    loadSheet("/assembly/card-portraits.webp"),
    // A cached sheet from before a city was added has a blank tile at its index.
    loadSheet(
      `/assembly/city-emblems.webp?tiles=${Object.keys(cityTiles).length}`,
    ),
  ]);
  const brand = getComputedStyle(document.documentElement)
    .getPropertyValue("--brand")
    .trim();
  return { portraits, emblems, brand };
}

export function traceCardShield(
  ctx: Pick<CanvasPath, "moveTo" | "bezierCurveTo" | "lineTo" | "closePath">,
  bottomRadius = 6,
) {
  // Cubic control-point inset for a circular quarter arc.
  const inset = bottomRadius * (1 - (4 * (Math.SQRT2 - 1)) / 3);
  ctx.moveTo(96, 3);
  ctx.bezierCurveTo(84, 15, 77, 12, 72, 8);
  ctx.bezierCurveTo(45, 10, 28, 23, 4, 29);
  ctx.lineTo(4, cardShieldBottom - bottomRadius);
  ctx.bezierCurveTo(
    4,
    cardShieldBottom - inset,
    4 + inset,
    cardShieldBottom,
    4 + bottomRadius,
    cardShieldBottom,
  );
  ctx.lineTo(188 - bottomRadius, cardShieldBottom);
  ctx.bezierCurveTo(
    188 - inset,
    cardShieldBottom,
    188,
    cardShieldBottom - inset,
    188,
    cardShieldBottom - bottomRadius,
  );
  ctx.lineTo(188, 29);
  ctx.bezierCurveTo(164, 23, 147, 10, 120, 8);
  ctx.bezierCurveTo(115, 12, 108, 15, 96, 3);
  ctx.closePath();
}

function shield(ctx: CanvasRenderingContext2D, bottomRadius?: number) {
  ctx.beginPath();
  traceCardShield(ctx, bottomRadius);
}

export function paintCardBack(ctx: CanvasRenderingContext2D, brand: string) {
  ctx.save();
  shield(ctx);
  ctx.clip();
  const field = ctx.createLinearGradient(0, 0, cardWidth, cardHeight);
  field.addColorStop(0, brand);
  field.addColorStop(1, cardBase);
  ctx.fillStyle = field;
  ctx.fillRect(0, 0, cardWidth, cardHeight);
  shield(ctx);
  ctx.strokeStyle = "#f0cdbb";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.restore();
}

const numberFormat = new Intl.NumberFormat("sr-Cyrl-RS");
export function candidateAge({
  birthDate,
  birthYear,
}: Pick<PortraitCard, "birthDate" | "birthYear">) {
  if (!birthDate && !birthYear) return undefined;
  const today = new Date(belgradeTimeAsUtc(Date.now()))
    .toISOString()
    .slice(0, 10);
  const year = Number(today.slice(0, 4));
  if (!birthDate) return birthYear ? year - birthYear : undefined;
  const yearDifference = year - Number(birthDate.slice(0, 4));
  return yearDifference - (today.slice(5) < birthDate.slice(5) ? 1 : 0);
}

export type RoomCardStats = { votes: number; place?: number };
export function roomCardFooter({ place, votes }: RoomCardStats) {
  return `Ранг: ${formatCardStat(place)} · Гласова: ${formatCardStat(votes)}`;
}

export function formatCardStat(value?: number | null) {
  return value == null ? "—" : numberFormat.format(value);
}

export function cardStatFields(stats?: CardStats) {
  return [
    ["Ранг", formatCardStat(stats?.place)],
    [
      "Нето поени",
      formatCardStat(stats && deputyNetPoints(stats.sum, stats.warnings)),
    ],
    ["Опомене", formatCardStat(stats?.warnings)],
  ] as const;
}

export function paintCardStats(
  ctx: CanvasRenderingContext2D,
  stats?: CardStats,
) {
  ctx.save();
  ctx.fillStyle = cardBase;
  ctx.fillRect(21, 223, 150, 27);
  ctx.textAlign = "center";
  cardStatFields(stats).forEach(([label, value], i) => {
    const x = 48 + i * 48;
    ctx.font = "700 8px Arial, sans-serif";
    ctx.fillStyle = "#ebcfc3";
    ctx.fillText(label.toLocaleUpperCase("sr"), x, 231, 45);
    ctx.font = "700 15px Arial, sans-serif";
    ctx.fillStyle = cardLettering;
    ctx.fillText(value, x, 247, 45);
  });
  ctx.restore();
}

export function paintDeputyCard(
  ctx: CanvasRenderingContext2D,
  member: ChamberCard,
  artwork: CardArtwork,
  footer?: CardStats | RoomCardStats | "identity",
  detailPortrait?: HTMLImageElement,
  bottomRadius?: number,
) {
  if (!isDeputyCard(member)) {
    paintCardBack(ctx, artwork.brand);
    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = cardLettering;
    ctx.font = "700 142px Arial, sans-serif";
    ctx.fillText(String(member.number), cardWidth / 2, 174);
    ctx.font = "700 17px Arial, sans-serif";
    ctx.fillText(member.name.toLocaleUpperCase("sr"), cardWidth / 2, 221);
    ctx.restore();
    return;
  }
  paintAssemblyPortraitCard(
    ctx,
    member,
    artwork,
    footer,
    detailPortrait,
    bottomRadius,
  );
}

export function paintAssemblyPortraitCard(
  ctx: CanvasRenderingContext2D,
  member: PortraitCard,
  artwork: CardArtwork,
  footer?: CardStats | RoomCardStats | "identity",
  detailPortrait?: HTMLImageElement,
  bottomRadius?: number,
) {
  ctx.save();
  ctx.imageSmoothingQuality = "high";
  shield(ctx, bottomRadius);
  ctx.clip();
  const field = ctx.createLinearGradient(0, 0, 150, 256);
  field.addColorStop(0, "#72312c");
  field.addColorStop(0.32, "#b95849");
  field.addColorStop(0.68, artwork.brand);
  field.addColorStop(1, "#652c28");
  ctx.fillStyle = field;
  ctx.fillRect(0, 0, cardWidth, cardHeight);
  // Engraved concentric rings sit behind the portrait, like a club crest.
  ctx.strokeStyle = "rgba(78,27,23,.21)";
  for (const radius of [66, 70, 86, 103]) {
    ctx.beginPath();
    ctx.arc(111, 105, radius, 0, Math.PI * 2);
    ctx.lineWidth = radius === 86 ? 6 : 1.4;
    ctx.stroke();
  }
  const tile = tileById[member.id];
  if (detailPortrait) {
    ctx.drawImage(detailPortrait, ...portraitFrame);
  } else if (artwork.portraits && tile !== undefined) {
    // Isolate the tile before resampling so the filter cannot read adjacent portraits.
    if (!portraitTile) {
      portraitTile = document.createElement("canvas");
      portraitTile.width = portraits.width;
      portraitTile.height = portraits.height;
    }
    const tileContext = portraitTile.getContext("2d")!;
    tileContext.clearRect(0, 0, portraits.width, portraits.height);
    tileContext.drawImage(
      artwork.portraits,
      -(tile % portraits.columns) * portraits.width,
      -Math.floor(tile / portraits.columns) * portraits.height,
    );
    ctx.drawImage(portraitTile, ...portraitFrame);
  } else {
    ctx.fillStyle = "#d8a89a";
    ctx.beginPath();
    ctx.ellipse(111, 91, 29, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(111, 174, 59, 48, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  }

  const fade = ctx.createLinearGradient(0, 118, 0, 218);
  fade.addColorStop(0, "rgba(122,49,41,0)");
  fade.addColorStop(0.53, "rgba(124,51,43,.90)");
  fade.addColorStop(1, cardBase);
  ctx.fillStyle = fade;
  ctx.fillRect(4, 118, 184, 100);
  ctx.fillStyle = cardBase;
  ctx.fillRect(4, 218, 184, 52);

  function setLabelFont(
    value: string,
    size: number,
    maxWidth: number,
    weight: number,
  ) {
    ctx.font = weight + " " + size + "px Arial, sans-serif";
    const width = ctx.measureText(value).width;
    if (width > maxWidth)
      ctx.font =
        weight + " " + (size * maxWidth) / width + "px Arial, sans-serif";
  }

  function label(
    value: string,
    x: number,
    y: number,
    size: number,
    maxWidth: number,
    color = cardLettering,
    weight = 700,
  ) {
    setLabelFont(value, size, maxWidth, weight);
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  }
  ctx.textAlign = "center";
  const age = candidateAge(member);
  const ageBaseline = 68;
  const captionBaseline = 80;
  const cityCenter = 160;
  // Match the visible height of the 36px age digits.
  const emblemSize = 26;
  if (age !== undefined) {
    label(String(age), 35, ageBaseline, 36, 53);
    label("година", 35, captionBaseline, 9, 48);
  }
  if (member.city) {
    const lines =
      member.city.length > 10 ? member.city.split(/\s+/) : [member.city];
    const tile = cityTiles[member.city];
    if (artwork.emblems && tile !== undefined) {
      const size = emblems.tileSize;
      ctx.drawImage(
        artwork.emblems,
        (tile % emblems.columns) * size,
        Math.floor(tile / emblems.columns) * size,
        size,
        size,
        cityCenter - emblemSize / 2,
        ageBaseline - emblemSize,
        emblemSize,
        emblemSize,
      );
    }
    lines.forEach((line, i) =>
      label(line, cityCenter, captionBaseline + i * 10, 9, 43),
    );
  }
  const words = member.name.split(/\s+/);
  const given = words.pop() || "";
  const family = words
    .filter((w) => !["проф.", "др", "доц.", "мр"].includes(w.toLowerCase()))
    .join(" ");
  const title = member.occupation?.toLocaleUpperCase("sr") ?? "";
  ctx.font = "700 7px Arial, sans-serif";
  const titleLines =
    ctx.measureText(title).width > 156 ? splitInTwo(title) : [title];
  const nameOffset = titleLines.length === 2 ? 5 : 0;
  const titleLineHeight = 7;
  const firstTitleBaseline = 193 - (titleLines.length - 1) * titleLineHeight;
  const givenName = [member.honorific, given]
    .filter(Boolean)
    .join(" ")
    .toLocaleUpperCase("sr");
  const surname = family.toLocaleUpperCase("sr");
  const surnameBaseline = 181 - nameOffset;
  label(surname, 96, surnameBaseline, 23, 162);
  const surnameAscent = ctx.measureText(surname).actualBoundingBoxAscent;
  setLabelFont(givenName, 12, 155, 700);
  const givenNameDescent = ctx.measureText(givenName).actualBoundingBoxDescent;
  // Bring names closer when fitting the surname leaves too much visible space.
  const nameGap = 5;
  const defaultGivenNameBaseline = 158 - nameOffset;
  const givenNameBaseline = surname
    ? Math.max(
        defaultGivenNameBaseline,
        surnameBaseline - surnameAscent - nameGap - givenNameDescent,
      )
    : defaultGivenNameBaseline;
  ctx.fillStyle = "#fff4e7";
  ctx.fillText(givenName, 96, givenNameBaseline);
  titleLines.forEach((line, i) =>
    label(
      line,
      96,
      firstTitleBaseline + i * titleLineHeight,
      7,
      156,
      "#efd4c9",
    ),
  );
  const affiliation = member.affiliation;
  if (affiliation.length > 24) {
    splitInTwo(affiliation).forEach((line, i) =>
      label(line, 96, 204 + 11 * i, 10, 163),
    );
  } else {
    label(affiliation, 96, 211, 11, 163);
  }
  ctx.fillStyle = "#c89585";
  ctx.fillRect(26, 220, 140, 0.8);
  if (footer === "identity") {
    label(member.office || member.city || "", 96, 244, 12, 150, "#efd4c9");
  } else if (footer && "votes" in footer) {
    label(roomCardFooter(footer), cardWidth / 2, 245, 12, 150, "#efd4c9");
  } else {
    paintCardStats(ctx, footer);
    if (member.office) {
      label(
        member.office.toLocaleUpperCase("sr"),
        96,
        258,
        7.5,
        154,
        "#efd4c9",
      );
    }
  }
  shield(ctx, bottomRadius);
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#7b332d";
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.strokeStyle = "#f0cdbb";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = cardEdge;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
}

function splitInTwo(text: string) {
  const words = text.split(/\s+/);
  if (words.length === 1) return [text];
  let split = 1;
  let leftLength = words[0].length;
  let closest = Math.abs(leftLength - text.length / 2);
  for (let i = 1; i < words.length - 1; i++) {
    leftLength += 1 + words[i].length;
    const distance = Math.abs(leftLength - text.length / 2);
    if (distance < closest) {
      split = i + 1;
      closest = distance;
    }
  }
  return [words.slice(0, split).join(" "), words.slice(split).join(" ")];
}
