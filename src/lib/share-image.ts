import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { escapeHtml } from "../reader/serialization";
import type { Preview } from "./share-preview";

let ready: Promise<void> | undefined;

function lines(value: string, max: number, count: number) {
  const result: string[] = [];
  let rest = value;
  while (rest && result.length < count) {
    const space = rest.lastIndexOf(" ", max);
    const end = rest.length <= max ? rest.length : space > 0 ? space : max;
    result.push(rest.slice(0, end));
    rest = rest.slice(end).trimStart();
  }
  if (rest) result[result.length - 1] += "…";
  return result;
}

export async function shareImage(
  wasm: WebAssembly.Module,
  fonts: Uint8Array[],
  data: Preview,
) {
  await (ready ??= initWasm(wasm));
  const title = lines(data.title, 30, 2);
  const excerpt = lines(data.opening, 46, 6 - title.length);
  const text = (value: string, y: number, size: number, color = "#292824") =>
    `<text x="600" y="${y}" font-size="${size}" fill="${color}">${escapeHtml(value)}</text>`;
  const svg = `<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
 <defs><linearGradient id="paper" x2="100%" y2="35%"><stop stop-color="#e5e9e4"/><stop offset=".5" stop-color="#faf6ed"/><stop offset="1" stop-color="#f4e7d9"/></linearGradient></defs>
 <rect width="1200" height="630" fill="url(#paper)"/>
 <path d="M80 92H1120M80 538H1120" stroke="#b9b3a6" stroke-width="2"/>
 <g text-anchor="middle" font-family="Literata">
 ${text("право на длану", 61, 30)}
 ${text(data.label, 164, 36, "#963e35")}
 ${title.map((line, i) => text(line, 239 + i * 64, 50)).join("")}
 ${excerpt.map((line, i) => text(line, 256 + title.length * 56 + i * 43, 31)).join("")}
 ${text("pravonadlanu.com", 594, 26, "#963e35")}
 </g></svg>`;
  const renderer = new Resvg(svg, {
    font: { fontBuffers: fonts, defaultFontFamily: "Literata" },
  });
  try {
    const image = renderer.render();
    try {
      return image.asPng();
    } finally {
      image.free();
    }
  } finally {
    renderer.free();
  }
}
