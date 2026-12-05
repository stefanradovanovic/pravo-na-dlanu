import * as THREE from "three";

import { gallery, seatingCenterZ } from "./chamber-layout";
import { mountTickerLayer } from "./chamber-ticker-layer";

const radius = gallery.edge - 0.13;
const elevation = 4.66;
const sweep = THREE.MathUtils.degToRad(21);
const displayHeight = 0.5;
const textureHeight = 15;
const displayColumns = Math.round((radius * sweep * textureHeight) / displayHeight);
const padding = 12;
const drawIntervalMs = 1_000 / 30;
const columnsPerMs = displayColumns / 4_500;
const stripCount = 6;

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

function noticeTexture(
  message: string,
  maxTextureSize: number,
  scroll: boolean,
) {
  const screen = document.createElement("canvas");
  const ctx = screen.getContext("2d")!;
  const family = getComputedStyle(document.documentElement)
    .getPropertyValue("--type-ui")
    .trim();
  const font = `650 13px ${family}`;
  const text = message.toLocaleUpperCase("sr-Cyrl");
  ctx.font = font;
  const {
    actualBoundingBoxLeft: left,
    actualBoundingBoxRight: right,
    actualBoundingBoxAscent: ascent,
    actualBoundingBoxDescent: descent,
  } = ctx.measureText(text);
  const ink = left + right;
  const columns = scroll
    ? Math.max(displayColumns, Math.ceil(ink) + 2 * padding)
    : displayColumns;
  const resolution = Math.min(5, maxTextureSize / columns);
  screen.width = Math.round(columns * resolution);
  screen.height = Math.max(1, Math.round(textureHeight * resolution));
  ctx.scale(screen.width / columns, screen.height / textureHeight);
  ctx.fillStyle = "#100609";
  ctx.fillRect(0, 0, columns, textureHeight);

  const textScale = scroll ? 1 : Math.min(1, (columns - 2 * padding) / ink);
  ctx.font = font;
  ctx.fillStyle = "#ff514b";
  ctx.save();
  ctx.translate((columns - ink * textScale) / 2 + left * textScale, 0);
  ctx.scale(textScale, 1);
  ctx.fillText(text, 0, (textureHeight + ascent - descent) / 2);
  ctx.restore();

  if (scroll) {
    // The two half dots meet across the wrap between copies of the notice.
    const dotRadius = 1.5;
    const centerY = textureHeight / 2;
    ctx.beginPath();
    for (const x of [0, columns]) {
      ctx.moveTo(x + dotRadius, centerY);
      ctx.arc(x, centerY, dotRadius, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(screen);
  texture.colorSpace = THREE.SRGBColorSpace;
  // The gallery face is viewed from inside the cylinder.
  if (scroll) texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.x = -displayColumns / columns;
  texture.offset.x = displayColumns / columns;
  texture.anisotropy = 4;
  return { texture, columns, screen };
}

export function mountVotingTicker(
  scene: THREE.Scene,
  layerParent: HTMLElement,
  notice: string,
  maxTextureSize: number,
  requestDraw: () => void,
) {
  let { texture, columns, screen } = noticeTexture(notice, maxTextureSize, true);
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
  const touchPointer = matchMedia("(pointer: coarse)");
  touchPointer.addEventListener("change", requestDraw);
  const staticPreview = new URLSearchParams(location.search).get("lcd") === "static";
  let layer: ReturnType<typeof mountTickerLayer> | undefined;
  let stillTexture: THREE.CanvasTexture | undefined;
  let mobileStartedAt: number | undefined;
  let lastDraw: number | undefined;
  let column = 0;

  function pause() {
    layer?.hide();
    mobileStartedAt = undefined;
    lastDraw = undefined;
  }

  return {
    setNotice(message: string) {
      if (custom === message) return;
      custom = message;
      texture.dispose();
      stillTexture?.dispose();
      stillTexture = undefined;
      ({ texture, columns, screen } = noticeTexture(
        custom || notice,
        maxTextureSize,
        true,
      ));
      material.map = texture;
      column = 0;
      mobileStartedAt = undefined;
      lastDraw = undefined;
    },
    setVisible(visible: boolean) {
      display.visible = bezel.visible = visible;
      if (!visible) pause();
    },
    update(
      now: number,
      camera: THREE.Camera,
      { settled, cardsMoving, reduce }: {
        settled: boolean;
        cardsMoving: boolean;
        reduce: boolean;
      },
    ) {
      if (!display.visible) return;
      const touch = touchPointer.matches;
      const chamberMoving = !settled || cardsMoving;
      const staticNotice = reduce || staticPreview || (touch && !chamberMoving);
      if (staticNotice) {
        stillTexture ??= noticeTexture(
          custom || notice,
          maxTextureSize,
          false,
        ).texture;
        material.map = stillTexture;
      } else {
        material.map = texture;
      }
      if (reduce || staticPreview || document.hidden) {
        pause();
        return;
      }
      if (touch) {
        lastDraw = undefined;
        const timelineTime = document.timeline.currentTime;
        const currentTime = typeof timelineTime === "number" ? timelineTime : now;
        // The in-scene texture and the CSS layer share the same scroll position.
        const startedAt = mobileStartedAt ??= currentTime;
        if (chamberMoving) {
          layer?.hide();
          const offset = ((currentTime - startedAt) * columnsPerMs) % columns;
          texture.offset.x = (offset + displayColumns) / columns;
          return;
        }
        // The CSS layer scrolls independently of the chamber's draw loop.
        layer ??= mountTickerLayer(
          layerParent,
          scene,
          Array.from({ length: stripCount + 1 }, (_, index) => {
            const angle = sweep * (0.5 - index / stripCount);
            const x = radius * Math.sin(angle);
            const z = seatingCenterZ + radius * Math.cos(angle);
            return {
              top: new THREE.Vector3(x, elevation + displayHeight / 2, z),
              bottom: new THREE.Vector3(x, elevation - displayHeight / 2, z),
            };
          }),
        );
        layer.show(
          camera,
          screen,
          screen.width * (displayColumns / columns),
          columns / columnsPerMs,
          startedAt,
        );
        return;
      }
      if (!settled) {
        pause();
        return;
      }
      layer?.hide();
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
    pause,
    dispose() {
      touchPointer.removeEventListener("change", requestDraw);
      layer?.dispose();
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
