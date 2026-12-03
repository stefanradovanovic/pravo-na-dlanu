import * as THREE from "three";
import type { formatVotingCountdown } from "@/lib/assembly-voting-week";
import { gallery, seatingCenterZ } from "./chamber-layout";

const radius = gallery.edge - 0.13;
const elevation = 4.66;
const sweep = THREE.MathUtils.degToRad(27);
const displayHeight = 0.56;
const rows = 16;
const displayColumns = Math.round((radius * sweep * rows) / displayHeight);
const loopColumns = 336;
const separatorGap = 12;
const stillInset = 5;
const dotPitch = 5;
const plural = new Intl.PluralRules("sr");
export const tickerStepMs = 1_000 / 18;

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
  caption.width = loopColumns;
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
  screen.width = loopColumns * dotPitch;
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
  texture.wrapS = THREE.RepeatWrapping;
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
  display.geometry.computeBoundingBox();
  const bounds = display.geometry.boundingBox!;
  const viewProjection = new THREE.Matrix4();
  const view = new THREE.Frustum();

  return {
    paint(countdown: ReturnType<typeof formatVotingCountdown>) {
      const [days, hours, minutes] = countdown.map(({ value }) => value);
      const message = [
        "РЕСЕТ ГЛАСАЊА ЗА",
        duration(days, "ДАН", "ДАНА"),
        duration(hours, "САТ", "САТА", "САТИ"),
        duration(minutes, "МИНУТ", "МИНУТА"),
      ].join("   ");
      const { actualBoundingBoxLeft, actualBoundingBoxRight } =
        mask.measureText(message);
      const inkWidth = actualBoundingBoxLeft + actualBoundingBoxRight;
      const scale = Math.min(1, (loopColumns - 2 * separatorGap) / inkWidth);
      const start = (loopColumns - inkWidth * scale) / 2;
      mask.clearRect(0, 0, loopColumns, rows);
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

      // Both halves of the dot meet at the wrap, midway between the ink edges.
      const dotRadius = 1.45;
      mask.beginPath();
      for (const x of [0, loopColumns]) {
        mask.moveTo(x + dotRadius, rows / 2);
        mask.arc(x, rows / 2, dotRadius, 0, Math.PI * 2);
      }
      mask.fill();

      const { data } = mask.getImageData(0, 0, loopColumns, rows);
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < loopColumns; col++) {
          const alpha = data[(row * loopColumns + col) * 4 + 3];
          pixels.drawImage(alpha >= 128 ? lit : unlit, col * dotPitch, row * dotPitch);
        }
      }
      texture.needsUpdate = true;
    },
    setElapsed(elapsed: number | null) {
      const width =
        elapsed === null ? loopColumns - 2 * stillInset : displayColumns;
      const start =
        elapsed === null
          ? stillInset
          : Math.floor(elapsed / tickerStepMs) % loopColumns;
      // The gallery face is viewed from inside the cylinder.
      texture.repeat.x = -width / loopColumns;
      texture.offset.x = (start + width) / loopColumns;
    },
    isVisible(camera: THREE.Camera) {
      viewProjection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      );
      return view.setFromProjectionMatrix(viewProjection).intersectsBox(bounds);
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
