import * as THREE from "three";

import { gallery, seatingCenterZ } from "./chamber-layout";

const radius = gallery.edge - 0.13;
const elevation = 4.66;
const sweep = THREE.MathUtils.degToRad(24);
const displayHeight = 0.57;
const rows = 15;
const displayColumns = Math.round((radius * sweep * rows) / displayHeight);
const padding = 12;
const drawIntervalMs = 1_000 / 30;
const columnsPerMs = displayColumns / 4_500;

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

function ledTile(pitch: number, stops: readonly (readonly [number, string])[]) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = pitch;
  const ctx = tile.getContext("2d")!;
  const half = pitch / 2;
  const lens = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (const [position, color] of stops) lens.addColorStop(position, color);
  ctx.fillStyle = lens;
  ctx.fillRect(0, 0, pitch, pitch);
  return tile;
}

function noticeTexture(
  message: string,
  maxTextureSize: number,
  scroll: boolean,
) {
  const caption = document.createElement("canvas");
  const mask = caption.getContext("2d", { willReadFrequently: true })!;
  const family = getComputedStyle(document.documentElement)
    .getPropertyValue("--type-ui")
    .trim();
  const font = `650 14px ${family}`;
  const text = message.toLocaleUpperCase("sr-Cyrl");
  mask.font = font;
  const {
    actualBoundingBoxLeft: left,
    actualBoundingBoxRight: right,
    actualBoundingBoxAscent: ascent,
    actualBoundingBoxDescent: descent,
  } = mask.measureText(text);
  const ink = left + right;
  const columns = scroll
    ? Math.max(displayColumns, Math.ceil(ink) + 2 * padding)
    : displayColumns;
  const scale = scroll ? 1 : Math.min(1, (columns - 2 * padding) / ink);
  caption.width = columns;
  caption.height = rows;
  mask.font = font;
  mask.fillStyle = "#fff";
  mask.setTransform(
    scale,
    0,
    0,
    1,
    (columns - ink * scale) / 2 + left * scale,
    0,
  );
  mask.fillText(text, 0, Math.floor((rows + ascent - descent) / 2));
  mask.resetTransform();
  if (scroll) {
    // The two half dots meet across the wrap between copies of the notice.
    const dotRadius = 2.25;
    mask.beginPath();
    for (const x of [0, columns]) {
      mask.moveTo(x + dotRadius, rows / 2);
      mask.arc(x, rows / 2, dotRadius, 0, Math.PI * 2);
    }
    mask.fill();
  }

  const pitch = Math.min(5, Math.max(1, Math.floor(maxTextureSize / columns)));
  const screen = document.createElement("canvas");
  screen.width = columns * pitch;
  screen.height = rows * pitch;
  const pixels = screen.getContext("2d")!;
  const unlit = ledTile(pitch, [
    [0, "#241116"],
    [0.48, "#190b0e"],
    [1, "#100609"],
  ]);
  const lit = ledTile(pitch, [
    [0, "#fff0ef"],
    [0.26, "#ff7a74"],
    [0.53, "#ff342e"],
    [0.76, "#cb1119"],
    [0.93, "#560b17"],
    [1, "#100609"],
  ]);
  const { data } = mask.getImageData(0, 0, columns, rows);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const alpha = data[(row * columns + col) * 4 + 3];
      pixels.drawImage(alpha >= 128 ? lit : unlit, col * pitch, row * pitch);
    }
  }

  const texture = new THREE.CanvasTexture(screen);
  texture.colorSpace = THREE.SRGBColorSpace;
  // The gallery face is viewed from inside the cylinder.
  if (scroll) texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.x = -displayColumns / columns;
  texture.offset.x = displayColumns / columns;
  texture.anisotropy = 4;
  return { texture, columns };
}

export function mountVotingTicker(
  scene: THREE.Scene,
  notice: string,
  maxTextureSize: number,
) {
  let { texture, columns } = noticeTexture(notice, maxTextureSize, true);
  let custom = "";
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    side: THREE.BackSide,
    toneMapped: false,
  });
  const display = new THREE.Mesh(arc(radius, displayHeight, sweep), material);
  const bezel = new THREE.Mesh(
    arc(radius + 0.027, displayHeight + 0.1, sweep + 0.006),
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
  let stillTexture: THREE.CanvasTexture | undefined;
  let lastDraw: number | undefined;
  let column = 0;

  return {
    setNotice(message: string) {
      if (custom === message) return;
      custom = message;
      texture.dispose();
      stillTexture?.dispose();
      stillTexture = undefined;
      ({ texture, columns } = noticeTexture(
        custom || notice,
        maxTextureSize,
        true,
      ));
      material.map = texture;
      column = 0;
      lastDraw = undefined;
    },
    setVisible(visible: boolean) {
      display.visible = bezel.visible = visible;
      lastDraw = undefined;
    },
    update(
      now: number,
      camera: THREE.Camera,
      settled: boolean,
      reduce: boolean,
    ) {
      if (!display.visible) return;
      if (reduce) {
        stillTexture ??= noticeTexture(
          custom || notice,
          maxTextureSize,
          false,
        ).texture;
        material.map = stillTexture;
      } else {
        material.map = texture;
      }
      if (!settled || reduce || document.hidden) {
        lastDraw = undefined;
        return;
      }
      camera.updateMatrixWorld();
      viewProjection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      );
      if (!view.setFromProjectionMatrix(viewProjection).intersectsBox(bounds)) {
        lastDraw = undefined;
        return;
      }
      const elapsed = now - (lastDraw ?? now);
      lastDraw = now;
      column = (column + elapsed * columnsPerMs) % columns;
      texture.offset.x = (column + displayColumns) / columns;
      return drawIntervalMs - (now % drawIntervalMs);
    },
    dispose() {
      scene.remove(display, bezel);
      for (const mesh of [display, bezel]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      texture.dispose();
      stillTexture?.dispose();
    },
  };
}
