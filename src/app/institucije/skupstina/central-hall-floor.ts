import { CanvasTexture, SRGBColorSpace } from "three";

function paint(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Cannot paint the central hall floor");
  return { canvas, context };
}

function floorTexture(canvas: HTMLCanvasElement) {
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

export function centralHallParquet() {
  const { canvas, context } = paint(1536, 2432);
  let seed = 1921;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  }

  // Narrow, staggered oak boards run the length of the hall.
  for (let x = 0; x < canvas.width; x += 12) {
    for (let y = -Math.floor(random() * 100); y < canvas.height;) {
      const length = 65 + Math.floor(random() * 115);
      const light = 49 + random() * 13;
      context.fillStyle = `hsl(${32 + random() * 8} 38% ${light}%)`;
      context.fillRect(x, y, 12, length);
      context.fillStyle = "#53341c33";
      context.fillRect(x, y, 1, length);
      context.fillRect(x, y, 12, 1);
      for (let grain = 0; grain < 4; grain++) {
        context.fillStyle = grain % 2 ? "#5e3a221f" : "#fff0c526";
        context.fillRect(
          x + 2 + random() * 9,
          y + random() * 20,
          1,
          length - 24,
        );
      }
      y += length;
    }
  }

  function inlay(x: number, y: number, width: number, height: number) {
    for (const [offset, weight, color] of [
      [0, 5, "#68482d"],
      [7, 2, "#e2bd7a"],
      [13, 2, "#785334"],
    ] as const) {
      context.lineWidth = weight;
      context.strokeStyle = color;
      context.strokeRect(
        x + offset,
        y + offset,
        width - 2 * offset,
        height - 2 * offset,
      );
    }
  }

  inlay(65, 84, 1406, 2264);
  inlay(298, 343, 940, 1746);
  for (const y of [420, 950, 1480]) {
    inlay(96, y, 156, 480);
    inlay(1284, y, 156, 480);
  }
  return floorTexture(canvas);
}

export function centralHallRug() {
  const { canvas, context } = paint(512, 768);
  const { width, height } = canvas;
  context.fillStyle = "#252c44";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#57343e";
  context.fillRect(58, 58, width - 116, height - 116);

  for (const inset of [6, 15, 45, 52, 62]) {
    context.strokeStyle = inset % 2 ? "#ad8f73" : "#827569";
    context.lineWidth = 2;
    context.strokeRect(inset, inset, width - 2 * inset, height - 2 * inset);
  }

  function diamond(x: number, y: number, size: number, fill: string) {
    context.fillStyle = fill;
    context.beginPath();
    context.moveTo(x, y - size);
    context.lineTo(x + size * 0.7, y);
    context.lineTo(x, y + size);
    context.lineTo(x - size * 0.7, y);
    context.closePath();
    context.fill();
  }

  for (let x = 30; x < width; x += 28) {
    diamond(x, 30, 9, "#ae9177");
    diamond(x, height - 30, 9, "#ae9177");
  }
  for (let y = 58; y < height - 42; y += 28) {
    diamond(30, y, 9, "#ae9177");
    diamond(width - 30, y, 9, "#ae9177");
  }
  for (let row = 0; row < 15; row++) {
    for (let column = 0; column < 9; column++) {
      const x = 81 + column * 43 + (row % 2) * 6;
      const y = 83 + row * 43;
      diamond(x, y, 14, "#a88975");
      diamond(x, y, 11, "#36364c");
      diamond(x, y, 4, "#b6987c");
    }
  }
  diamond(width / 2, height / 2, 122, "#a58a76");
  diamond(width / 2, height / 2, 115, "#313a54");
  diamond(width / 2, height / 2, 85, "#ab907e");
  diamond(width / 2, height / 2, 76, "#5a3540");
  diamond(width / 2, height / 2, 22, "#b69a83");
  return floorTexture(canvas);
}
