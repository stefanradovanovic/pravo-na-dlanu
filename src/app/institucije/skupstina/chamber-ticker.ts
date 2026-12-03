import * as THREE from "three";
import type { formatVotingCountdown } from "@/lib/assembly-voting-week";
import { gallery, seatingCenterZ } from "./chamber-layout";

const radius = gallery.edge - 0.13;
const elevation = 4.66;
const sweep = THREE.MathUtils.degToRad(27);
const displayHeight = 0.56;
const rows = 16;
const columns = 336;
const padding = 12;
const dotPitch = 5;
const plural = new Intl.PluralRules("sr");

function duration(value: string, one: string, few: string, other = few) {
  const form = plural.select(Number(value));
  return `${value} ${form === "one" ? one : form === "few" ? few : other}`;
}

function arc(radius: number, height: number, angle: number) {
  return new THREE.CylinderGeometry(
    radius,
    radius,
    height,
    48,
    1,
    true,
    -angle / 2,
    angle,
  ).translate(0, elevation, seatingCenterZ);
}

function ledTile(stops: readonly (readonly [number, string])[]) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = dotPitch;
  const ctx = tile.getContext("2d")!;
  const half = dotPitch / 2;
  const lens = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (const [position, color] of stops) lens.addColorStop(position, color);
  ctx.fillStyle = lens;
  ctx.fillRect(0, 0, dotPitch, dotPitch);
  return tile;
}

export function mountVotingTicker(scene: THREE.Scene) {
  const caption = document.createElement("canvas");
  caption.width = columns;
  caption.height = rows;
  const mask = caption.getContext("2d", { willReadFrequently: true })!;
  const font = getComputedStyle(document.documentElement)
    .getPropertyValue("--type-ui")
    .trim();
  mask.font = `700 14.5px ${font}`;
  mask.textAlign = "left";
  mask.textBaseline = "alphabetic";
  mask.fillStyle = "#fff";

  const screen = document.createElement("canvas");
  screen.width = columns * dotPitch;
  screen.height = rows * dotPitch;
  const pixels = screen.getContext("2d")!;
  const unlit = ledTile([
    [0, "#32151b"],
    [0.48, "#210f14"],
    [1, "#11090b"],
  ]);
  const lit = ledTile([
    [0, "#fff6e6"],
    [0.22, "#ffd4bf"],
    [0.45, "#ff553d"],
    [0.7, "#c12126"],
    [0.9, "#51121a"],
    [1, "#11090b"],
  ]);

  const texture = new THREE.CanvasTexture(screen);
  texture.colorSpace = THREE.SRGBColorSpace;
  // The gallery face is viewed from inside the cylinder.
  texture.repeat.x = -1;
  texture.offset.x = 1;
  texture.anisotropy = 4;
  const display = new THREE.Mesh(
    arc(radius, displayHeight, sweep),
    new THREE.MeshBasicMaterial({
      map: texture,
      side: THREE.BackSide,
      toneMapped: false,
    }),
  );
  const bezel = new THREE.Mesh(
    arc(radius + 0.027, 0.69, sweep + 0.006),
    new THREE.MeshStandardMaterial({
      color: 0x141316,
      roughness: 0.82,
      side: THREE.BackSide,
    }),
  );
  scene.add(bezel, display);
  let previousMessage: string | undefined;

  return {
    paint(countdown: ReturnType<typeof formatVotingCountdown>) {
      const [days, hours, minutes] = countdown.map(({ value }) => value);
      const message = [
        "РЕСЕТ ГЛАСАЊА ЗА",
        duration(days, "ДАН", "ДАНА"),
        duration(hours, "САТ", "САТА", "САТИ"),
        duration(minutes, "МИНУТ", "МИНУТА"),
      ].join("   ");
      if (message === previousMessage) return;
      previousMessage = message;
      const { actualBoundingBoxLeft, actualBoundingBoxRight } =
        mask.measureText(message);
      const inkWidth = actualBoundingBoxLeft + actualBoundingBoxRight;
      const scale = Math.min(1, (columns - 2 * padding) / inkWidth);
      const start = (columns - inkWidth * scale) / 2;
      mask.clearRect(0, 0, columns, rows);
      mask.setTransform(
        scale,
        0,
        0,
        1,
        start + actualBoundingBoxLeft * scale,
        0,
      );
      mask.fillText(message, 0, 13);
      mask.resetTransform();

      const { data } = mask.getImageData(0, 0, columns, rows);
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < columns; col++) {
          const alpha = data[(row * columns + col) * 4 + 3];
          pixels.drawImage(alpha >= 128 ? lit : unlit, col * dotPitch, row * dotPitch);
        }
      }
      texture.needsUpdate = true;
    },
    dispose() {
      scene.remove(display, bezel);
      for (const mesh of [display, bezel]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      texture.dispose();
    },
  };
}
