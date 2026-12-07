import * as THREE from "three";

import { hallHalfLength, hallTickerMount } from "./central-hall-layout";
import { gallery, seatingCenterZ } from "./chamber-layout";
import { mountTickerLayer } from "./chamber-ticker-layer";

const radius = gallery.edge - 0.13;
const elevation = 4.66;
const sweep = THREE.MathUtils.degToRad(21);
const displayHeight = 0.5;
const textureHeight = 15;
const padding = 12;
const drawIntervalMs = 1_000 / 30;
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
  displayColumns: number,
  reverse: boolean,
  scroll: boolean,
) {
  const screen = document.createElement("canvas");
  const ctx = screen.getContext("2d")!;
  const family = getComputedStyle(document.documentElement)
    .getPropertyValue("--type-ui")
    .trim();
  const lines = (scroll ? message.replaceAll("\n", " ") : message)
    .toLocaleUpperCase("sr-Cyrl")
    .split("\n");
  const lineHeight = textureHeight / lines.length;
  const font = `650 ${13 / lines.length}px ${family}`;
  ctx.font = font;
  const metrics = lines.map((line) => ctx.measureText(line));
  const firstLine = metrics[0];
  const firstLineWidth =
    firstLine.actualBoundingBoxLeft + firstLine.actualBoundingBoxRight;
  const columns = scroll
    ? Math.max(displayColumns, Math.ceil(firstLineWidth) + 2 * padding)
    : displayColumns;
  const resolution = Math.min(5, maxTextureSize / columns);
  screen.width = Math.round(columns * resolution);
  screen.height = Math.max(1, Math.round(textureHeight * resolution));
  ctx.scale(screen.width / columns, screen.height / textureHeight);
  ctx.fillStyle = "#100609";
  ctx.fillRect(0, 0, columns, textureHeight);

  ctx.font = font;
  ctx.fillStyle = "#ff514b";
  lines.forEach((line, index) => {
    const {
      actualBoundingBoxLeft: left,
      actualBoundingBoxRight: right,
      actualBoundingBoxAscent: ascent,
      actualBoundingBoxDescent: descent,
    } = metrics[index];
    const ink = left + right;
    const textScale = scroll ? 1 : Math.min(1, (columns - 2 * padding) / ink);
    ctx.save();
    ctx.translate((columns - ink * textScale) / 2 + left * textScale, 0);
    ctx.scale(textScale, 1);
    ctx.fillText(
      line,
      0,
      index * lineHeight + (lineHeight + ascent - descent) / 2,
    );
    ctx.restore();
  });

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
  if (scroll) texture.wrapS = THREE.RepeatWrapping;
  // The curved screen is viewed from inside the cylinder.
  texture.repeat.x = ((reverse ? -1 : 1) * displayColumns) / columns;
  texture.offset.x = reverse ? displayColumns / columns : 0;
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
  return mountTicker(scene, layerParent, notice, maxTextureSize, requestDraw, {
    width: radius * sweep,
    displayGeometry: arc(radius, displayHeight, sweep),
    bezelGeometry: arc(radius + 0.027, displayHeight + 0.1, sweep + 0.006),
    side: THREE.BackSide,
    layerEdges: () =>
      Array.from({ length: stripCount + 1 }, (_, index) => {
        const angle = sweep * (0.5 - index / stripCount);
        const x = radius * Math.sin(angle);
        const z = seatingCenterZ + radius * Math.cos(angle);
        return {
          top: new THREE.Vector3(x, elevation + displayHeight / 2, z),
          bottom: new THREE.Vector3(x, elevation - displayHeight / 2, z),
        };
      }),
  });
}

export function mountHallTicker(
  scene: THREE.Scene,
  layerParent: HTMLElement,
  notice: string,
  maxTextureSize: number,
  requestDraw: () => void,
  {
    width,
    x = 0,
    y,
    z,
    yaw = 0,
  }: { width: number; x?: number; y: number; z: number; yaw?: number } = {
    width: hallTickerMount.width,
    y: hallTickerMount.y,
    z: -hallHalfLength + hallTickerMount.frontOfPillars + 0.155,
  },
) {
  const bezelDepth = 0.15;
  const behind = bezelDepth / 2 + 0.005;
  return mountTicker(scene, layerParent, notice, maxTextureSize, requestDraw, {
    width,
    displayGeometry: new THREE.PlaneGeometry(width, displayHeight)
      .rotateY(yaw)
      .translate(x, y, z),
    bezelGeometry: new THREE.BoxGeometry(
      width + 0.1,
      displayHeight + 0.1,
      bezelDepth,
    )
      .rotateY(yaw)
      .translate(x - behind * Math.sin(yaw), y, z - behind * Math.cos(yaw)),
    side: THREE.FrontSide,
    layerEdges: () =>
      [-width / 2, width / 2].map((offset) => ({
        top: new THREE.Vector3(
          x + offset * Math.cos(yaw),
          y + displayHeight / 2,
          z - offset * Math.sin(yaw),
        ),
        bottom: new THREE.Vector3(
          x + offset * Math.cos(yaw),
          y - displayHeight / 2,
          z - offset * Math.sin(yaw),
        ),
      })),
  });
}

function mountTicker(
  scene: THREE.Scene,
  layerParent: HTMLElement,
  notice: string,
  maxTextureSize: number,
  requestDraw: () => void,
  {
    width,
    displayGeometry,
    bezelGeometry,
    side,
    layerEdges,
  }: {
    width: number;
    displayGeometry: THREE.BufferGeometry;
    bezelGeometry: THREE.BufferGeometry;
    side: THREE.Side;
    layerEdges: () => Parameters<typeof mountTickerLayer>[2];
  },
) {
  const displayColumns = Math.round((width * textureHeight) / displayHeight);
  const reverse = side === THREE.BackSide;
  const startColumn = reverse ? displayColumns : 0;
  const columnsPerMs = displayColumns / 4_500;
  let { texture, columns, screen } = noticeTexture(
    notice,
    maxTextureSize,
    displayColumns,
    reverse,
    true,
  );
  let custom = "";
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    side,
    toneMapped: false,
  });
  const display = new THREE.Mesh(displayGeometry, material);
  const bezel = new THREE.Mesh(
    bezelGeometry,
    new THREE.MeshStandardMaterial({
      color: 0x141316,
      roughness: 0.82,
      side,
    }),
  );
  scene.add(bezel, display);
  display.geometry.computeBoundingBox();
  const bounds = display.geometry.boundingBox!;
  const viewProjection = new THREE.Matrix4();
  const view = new THREE.Frustum();
  const touchPointer = matchMedia("(pointer: coarse)");
  touchPointer.addEventListener("change", requestDraw);
  const staticPreview =
    new URLSearchParams(location.search).get("lcd") === "static";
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
        displayColumns,
        reverse,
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
      {
        settled,
        cardsMoving,
        reduce,
      }: {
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
          displayColumns,
          reverse,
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
        const currentTime =
          typeof timelineTime === "number" ? timelineTime : now;
        // The in-scene texture and the CSS layer share the same scroll position.
        const startedAt = (mobileStartedAt ??= currentTime);
        if (chamberMoving) {
          layer?.hide();
          const offset = ((currentTime - startedAt) * columnsPerMs) % columns;
          texture.offset.x = (offset + startColumn) / columns;
          return;
        }
        // The CSS layer scrolls independently of the chamber's draw loop.
        layer ??= mountTickerLayer(layerParent, scene, layerEdges());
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
      texture.offset.x = (column + startColumn) / columns;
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
