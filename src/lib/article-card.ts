import QRCode from "qrcode";
import {
  shareReference,
  passageLink,
  type ShareArticle,
  type Passage,
} from "./article-sharing";

const serif = '"Literata Variable"';
const sans = '"IBM Plex Sans Variable"';
const ink = "#292824",
  red = "#963e35";
const width = 1080,
  anchor = 82,
  measure = width - 2 * anchor;

// Break only tokens wider than a whole line (e.g. long registry identifiers).
function wrap(ctx: CanvasRenderingContext2D, text: string, limit: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/u)) {
    const next = line ? line + " " + word : word;
    if (ctx.measureText(next).width > limit && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  const result: string[] = [];
  for (const row of [...lines, line]) {
    if (ctx.measureText(row).width <= measure) {
      result.push(row);
      continue;
    }
    let part = "";
    for (const char of row) {
      if (ctx.measureText(part + char).width > measure) {
        result.push(part);
        part = "";
      }
      part += char;
    }
    result.push(part);
  }
  return result;
}

function fit(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  max: number,
  min: number,
  available: number,
) {
  for (let size = max; size >= min; size -= 2) {
    const font = weight + " " + size + "px " + serif;
    ctx.font = font;
    const leading = Math.ceil(size * 1.34);
    let lines = wrap(ctx, text, measure);
    if (
      lines.length * leading > available ||
      lines.some((line) => ctx.measureText(line).width > measure)
    )
      continue;
    for (let limit = measure - 12; limit >= measure * 0.7; limit -= 12) {
      const balanced = wrap(ctx, text, limit);
      if (balanced.length !== lines.length) break;
      lines = balanced;
    }
    return { lines, font, leading, height: lines.length * leading };
  }
  return null;
}

export type CardFormat = "portrait" | "square" | "story";
export async function articleCards(
  article: ShareArticle,
  passage: Passage,
  format: CardFormat = "portrait",
) {
  const height = { portrait: 1350, square: 1080, story: 1920 }[format];
  const story = format === "story";
  const reference = shareReference(article, passage);
  const text = "„" + passage.text + "“";
  const footer = passage.paragraph
    ? "Прочитај став на pravonadlanu.com  ↗"
    : "Цео члан на pravonadlanu.com  ↗";
  const brand = "право на длану";
  const refFont = (story ? "italic 500 42px " : "italic 500 36px ") + serif;
  const logoFont = "600 34px " + sans;
  const footerFont = (story ? "400 32px " : "400 26px ") + sans;
  await Promise.all(
    [
      [refFont, reference],
      [logoFont, brand],
      [footerFont, footer],
      ["500 66px " + serif, article.title],
      ["400 62px " + serif, text],
    ].map(([font, sample]) => document.fonts.load(font, sample)),
  );
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas unavailable");
  const title =
    fit(ctx, article.title, 500, story ? 72 : 66, 32, 380) ??
    fit(ctx, article.title, 500, 32, 28, 540);
  if (!title) throw Error("Title does not fit");
  const inset = story ? 48 : 0;
  const gap = story ? 120 : 56;
  const available = height - 2 * inset - 414 - gap - title.height;
  const single =
    text.length < 1500
      ? fit(ctx, text, 400, story ? 80 : 62, 38, available)
      : null;
  const font = single?.font ?? "400 38px " + serif;
  ctx.font = font;
  const leading = single?.leading ?? 51;
  const lines = single?.lines ?? wrap(ctx, text, measure);
  const count = Math.ceil(lines.length / Math.floor(available / leading));
  // Spread the lines evenly so the last card never contains just one trailing line.
  const pages = Array.from({ length: count }, (_, i) =>
    lines.slice(
      Math.round((i * lines.length) / count),
      Math.round(((i + 1) * lines.length) / count),
    ),
  );

  const qr = QRCode.create(passageLink(article, passage), {
    errorCorrectionLevel: "M",
  }).modules;
  // Only encode the page the reader is looking at, even for very long passages.
  const render = (page: number) => {
    const quote = {
      font,
      leading,
      lines: pages[page],
      height: pages[page].length * leading,
    };
    ctx.textAlign = "left";
    ctx.fillStyle = "#faf6ed";
    ctx.fillRect(0, 0, width, height);
    for (const [x, color] of [
      [0, "#e5e9e4"],
      [width, "#f3dfcd"],
    ] as const) {
      ctx.save();
      ctx.translate(x, 0);
      ctx.scale(x ? 1.2 : 1, 1);
      const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 810);
      gradient.addColorStop(0, color);
      gradient.addColorStop(1, color + "00");
      ctx.fillStyle = gradient;
      ctx.fillRect(-width, 0, width * 2, height);
      ctx.restore();
    }
    ctx.fillStyle = "#b9b3a6";
    for (const y of [176 + inset, height - 112 - inset])
      ctx.fillRect(anchor, y, measure, 2);
    ctx.save();
    ctx.translate(anchor, 63 + inset);
    ctx.scale(52 / 32, 52 / 32);
    ctx.strokeStyle = red;
    ctx.lineWidth = 1.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(
      new Path2D(
        "M16 3v24M9 27h14M4 9l12-3 12 3M7 9l-5 11h10L7 9m18 0-5 11h10L25 9M2 20q5 6 10 0m8 0q5 6 10 0",
      ),
    );
    ctx.restore();
    ctx.fillStyle = ink;
    ctx.textBaseline = "middle";
    ctx.font = logoFont;
    ctx.fillText(brand, 150, 89 + inset);
    const pixel = Math.max(2, Math.floor(132 / (qr.size + 8)));
    const side = (qr.size + 8) * pixel;
    const left = 1004 - side,
      top = inset + Math.round((178 - side) / 2);
    ctx.fillStyle = "#faf6ed";
    ctx.fillRect(left, top, side, side);
    ctx.fillStyle = ink;
    for (let y = 0; y < qr.size; y++)
      for (let x = 0; x < qr.size; x++) {
        if (qr.get(y, x))
          ctx.fillRect(
            left + (x + 4) * pixel,
            top + (y + 4) * pixel,
            pixel,
            pixel,
          );
      }
    ctx.font = footerFont;
    ctx.fillStyle = "#635e54";
    ctx.fillText(
      count > 1 ? footer + "     ·     " + (page + 1) + " / " + count : footer,
      anchor,
      height - 56 - inset,
      measure,
    );
    let y = Math.max(
      225 + inset,
      height / 2 -
        (story ? 0 : 32) -
        (title.height + quote.height + 52 + gap) / 2,
    );
    ctx.fillStyle = red;
    ctx.font = refFont;
    ctx.fillText(reference, anchor, y + 25, measure);
    y += 52;
    ctx.fillStyle = ink;
    for (const block of [title, quote]) {
      ctx.font = block.font;
      for (const line of block.lines) {
        ctx.fillText(line, anchor, y + block.leading / 2);
        y += block.leading;
      }
      if (block === title) {
        ctx.fillStyle = red;
        ctx.fillRect(anchor, y + gap / 2, 96, 5);
        ctx.fillStyle = ink;
      }
      y += gap;
    }
    return new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(Error("PNG unavailable"))),
        "image/png",
      ),
    );
  };
  return {
    count,
    height,
    render,
    pageText: (page: number) =>
      count === 1 ? passage.text : pages[page].join(" "),
  };
}
export type ArticleCards = Awaited<ReturnType<typeof articleCards>>;
