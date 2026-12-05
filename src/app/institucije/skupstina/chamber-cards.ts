import {
  cardStats,
  type CardStandings,
  type CardStats,
} from "./deputy-ranking";
import * as THREE from "three";
import { chamberCardWidth } from "./chamber-layout";
import {
  cardEdge,
  cardHeight,
  cardWidth,
  isDeputyCard,
  loadDetailPortrait,
  paintDeputyCard,
  paintCardStats,
  paintCardBack,
  traceCardShield,
  type ChamberCard,
  type CardArtwork,
} from "./deputy-card";

export type CardPlacement = ChamberCard & {
  x: number;
  y: number;
  z: number;
  yaw: number;
  chairHeight: number;
};

export type CardTile = {
  canvas: HTMLCanvasElement;
  left: number;
  top: number;
  density: number;
  stats?: CardStats;
  portrait?: HTMLImageElement;
};
// Let the lower edge overlap the chair back so the card sits in the seat.
const chairBackOverlap = 0.34;
export const cardLiftHeight = 0.24;

export function nextCardLift(
  progress: number,
  goal: number,
  delta: number,
  reduce: boolean,
) {
  return reduce || Math.abs(progress - goal) < 0.001
    ? goal
    : THREE.MathUtils.damp(progress, goal, 19, delta);
}

// The sheet supplies the front. All cards share the same solid edge and printed back.
export function createCardBody(
  width: number,
  height: number,
  halfDepth: number,
) {
  const path = new THREE.Path();
  traceCardShield(path);
  const outline = path
    .getPoints(8)
    .map(
      ({ x, y }) =>
        new THREE.Vector2(
          (x / cardWidth - 0.5) * width,
          (0.5 - y / cardHeight) * height,
        ),
    );
  const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(outline), {
    depth: 2 * halfDepth,
    bevelEnabled: false,
  }).translate(0, 0, -halfDepth);
  const positions = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  const rear: number[] = [],
    rim: number[] = [];
  for (let i = 0; i < positions.count; i += 3) {
    const normalZ = normals.getZ(i);
    if (normalZ > 0.5) continue;
    if (normalZ < -0.5) {
      rear.push(i, i + 1, i + 2);
      for (let v = i; v < i + 3; v++) {
        uv.setXY(
          v,
          0.5 - positions.getX(v) / width,
          0.5 + positions.getY(v) / height,
        );
      }
    } else {
      rim.push(i, i + 1, i + 2);
    }
  }
  geometry.setIndex([...rear, ...rim]);
  geometry.clearGroups();
  geometry.addGroup(0, rear.length, 0);
  geometry.addGroup(rear.length, rim.length, 1);
  return geometry;
}

export function createRatingGlow(
  width: number,
  height: number,
  capacity: number,
  strokeWidth = 24,
) {
  const padding = 48;
  const canvas = document.createElement("canvas");
  canvas.width = cardWidth + 2 * padding;
  canvas.height = cardHeight + 2 * padding;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(padding, padding);
  ctx.beginPath();
  traceCardShield(ctx);
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = strokeWidth;
  ctx.shadowColor = "#fff";
  ctx.shadowBlur = 32;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.globalCompositeOperation = "destination-out";
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(
      (width * canvas.width) / cardWidth,
      (height * canvas.height) / cardHeight,
    ),
    new THREE.MeshBasicMaterial({
      map: texture,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
    capacity,
  );
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return { mesh, texture };
}

export function addChamberCards(
  scene: THREE.Scene,
  cards: CardPlacement[],
  viewer: THREE.Vector3,
  artwork: CardArtwork,
  redraw: () => void,
  walking: boolean,
  previousTiles?: ReadonlyMap<string, CardTile>,
) {
  let active = true;
  const tiles = new Map<string, CardTile>();
  const sheets: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] =
    [];
  const backArt = document.createElement("canvas");
  backArt.width = cardWidth * 4;
  backArt.height = cardHeight * 4;
  const backContext = backArt.getContext("2d")!;
  backContext.scale(4, 4);
  paintCardBack(backContext, artwork.brand);
  const backTexture = new THREE.CanvasTexture(backArt);
  backTexture.colorSpace = THREE.SRGBColorSpace;
  const backMaterial = new THREE.MeshBasicMaterial({
    map: backTexture,
    toneMapped: false,
    alphaTest: 0.4,
    alphaToCoverage: true,
  });
  const width = chamberCardWidth,
    height = (width * cardHeight) / cardWidth,
    halfDepth = 0.018;
  const rimMaterial = new THREE.MeshStandardMaterial({
    color: cardEdge,
    roughness: 0.58,
  });
  const bodies = new THREE.InstancedMesh(
    createCardBody(width, height, halfDepth),
    [backMaterial, rimMaterial],
    cards.length,
  );
  bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(bodies);
  const ordered = [...cards].sort(
    (a, b) =>
      Math.hypot(a.x - viewer.x, a.z - viewer.z) -
      Math.hypot(b.x - viewer.x, b.z - viewer.z),
  );
  function density(card: CardPlacement) {
    // Keep the desk portraits at the same detail across seat changes.
    if ("bench" in card.seat) return 4;
    const distance = Math.hypot(card.x - viewer.x, card.z - viewer.z);
    if (distance < 1.5) return 6;
    if (distance < 2.8) return 4;
    return distance < 4 ? 2 : 1;
  }
  const up = new THREE.Vector3(0, 1, 0);
  const corners = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  const targets: {
    card: ChamberCard;
    updateStats: (stats?: CardStats) => void;
    geometry: THREE.BufferGeometry;
    vertex: number;
    instance: number;
    center: THREE.Vector3;
    scale: THREE.Vector3;
    resting: THREE.Quaternion;
    facing: THREE.Quaternion;
    restInverse: THREE.Matrix4;
    inverse: THREE.Matrix4;
    progress: number;
  }[] = [];
  for (let start = 0; start < ordered.length;) {
    const scale = density(ordered[start]);
    // Keep each sheet within a 2048-pixel texture on mobile GPUs.
    const columns = Math.floor(2048 / (cardWidth * scale));
    const perSheet = columns * Math.floor(2048 / (cardHeight * scale));
    let end = start + 1;
    while (
      end < ordered.length &&
      end - start < perSheet &&
      density(ordered[end]) === scale
    )
      end++;
    const batch = ordered.slice(start, end);
    start = end;
    const canvas = document.createElement("canvas");
    const sheetWidth = cardWidth * Math.min(columns, batch.length);
    const sheetHeight = cardHeight * Math.ceil(batch.length / columns);
    canvas.width = sheetWidth * scale;
    canvas.height = sheetHeight * scale;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(scale, scale);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const geometry = new THREE.BufferGeometry();
    const positions: number[] = [],
      uvs: number[] = [],
      indices: number[] = [];
    for (const [i, card] of batch.entries()) {
      const left = (i % columns) * cardWidth,
        top = Math.floor(i / columns) * cardHeight;
      const tile: CardTile = { canvas, left, top, density: scale };
      tiles.set(card.id, tile);
      function paint() {
        ctx.save();
        ctx.translate(left, top);
        ctx.clearRect(0, 0, cardWidth, cardHeight);
        paintDeputyCard(ctx, card, artwork, tile.stats, tile.portrait);
        ctx.restore();
      }
      const previous = previousTiles?.get(card.id);
      if (previous?.density === scale) {
        tile.stats = previous.stats;
        tile.portrait = previous.portrait;
        ctx.drawImage(
          previous.canvas,
          previous.left * scale,
          previous.top * scale,
          cardWidth * scale,
          cardHeight * scale,
          left,
          top,
          cardWidth,
          cardHeight,
        );
      } else {
        paint();
      }
      if (isDeputyCard(card) && scale >= 4 && !tile.portrait) {
        void loadDetailPortrait(card.id).then((portrait) => {
          if (!active || !portrait) return;
          tile.portrait = portrait;
          paint();
          texture.needsUpdate = true;
          redraw();
        });
      }
      const resting = new THREE.Quaternion().setFromAxisAngle(up, card.yaw);
      // Inside 1.5 scene units, cap the apparent size of the neighboring card.
      const cardScale = new THREE.Vector3().setScalar(
        Math.min(
          1,
          Math.hypot(
            card.x - viewer.x,
            card.z - viewer.z,
            "balcony" in card.seat ? card.y + card.chairHeight - viewer.y : 0,
          ) / 1.5,
        ),
      );
      const center = new THREE.Vector3(
        card.x,
        card.y +
          card.chairHeight -
          chairBackOverlap +
          (height * cardScale.y) / 2,
        card.z,
      );
      const facing = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().lookAt(viewer, center, up),
      );
      const transform = new THREE.Matrix4().compose(center, resting, cardScale);
      const restInverse = transform.clone().invert();
      const instance = targets.length;
      bodies.setMatrixAt(instance, transform);
      targets.push({
        card,
        updateStats(next) {
          if (!isDeputyCard(card)) return;
          if (
            tile.stats?.place === next?.place &&
            tile.stats?.sum === next?.sum &&
            tile.stats?.warnings === next?.warnings
          )
            return;
          tile.stats = next;
          ctx.save();
          ctx.translate(left, top);
          paintCardStats(ctx, next);
          ctx.restore();
          texture.needsUpdate = true;
        },
        geometry,
        vertex: i * 4,
        instance,
        center,
        scale: cardScale,
        resting,
        facing,
        restInverse,
        inverse: restInverse.clone(),
        progress: 0,
      });
      for (const [x, y] of corners) {
        new THREE.Vector3((x * width) / 2, (y * height) / 2, halfDepth)
          .applyMatrix4(transform)
          .toArray(positions, positions.length);
        uvs.push(
          (left + ((x + 1) / 2) * cardWidth) / sheetWidth,
          1 - (top + ((1 - y) / 2) * cardHeight) / sheetHeight,
        );
      }
      const n = i * 4;
      indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(positions, 3),
    );
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      alphaTest: 0.4,
      alphaToCoverage: true,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    // A collapsed desk card can grow beyond the sheet's initial bounds.
    if (walking || batch.some((card) => "bench" in card.seat))
      mesh.frustumCulled = false;
    scene.add(mesh);
    sheets.push(mesh);
  }
  const point = new THREE.Vector3();
  let selected: (typeof targets)[number] | undefined;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const box = new THREE.Box3(
    new THREE.Vector3(-width * 0.48, -height * 0.485, -halfDepth),
    new THREE.Vector3(width * 0.48, height * 0.485, halfDepth),
  );
  const localRay = new THREE.Ray();
  const matrix = new THREE.Matrix4(),
    rotation = new THREE.Quaternion();
  const byId = new Map(targets.map((item) => [item.card.id, item]));
  let ratingGlow: ReturnType<typeof createRatingGlow> | undefined;
  const glowColor = new THREE.Color();
  function positionCardTop(
    item: (typeof targets)[number],
    position: THREE.Vector3,
  ) {
    bodies.getMatrixAt(item.instance, matrix);
    position.set(0, height / 2, halfDepth).applyMatrix4(matrix);
  }
  function hitDistance(ray: THREE.Ray, inverse: THREE.Matrix4, scale: number) {
    localRay.copy(ray).applyMatrix4(inverse);
    if (!localRay.intersectBox(box, point)) return Infinity;
    if (point.y > height * 0.39 && Math.abs(point.x) > width * 0.41)
      return Infinity;
    // Compare hits in world units, including cards with different scales.
    return point.distanceToSquared(localRay.origin) * scale * scale;
  }
  return {
    tiles,
    updateStandings(standings: CardStandings) {
      for (const item of targets)
        item.updateStats(cardStats(standings, item.card.id));
      redraw();
    },
    updateRatingGlows(
      glows: Iterable<readonly [memberId: string, color: string]>,
    ) {
      let count = 0;
      for (const [memberId, color] of glows) {
        const item = byId.get(memberId);
        if (!item || !item.scale.x) continue;
        if (!ratingGlow) {
          ratingGlow = createRatingGlow(width, height, cards.length);
          scene.add(ratingGlow.mesh);
        }
        bodies.getMatrixAt(item.instance, matrix);
        ratingGlow.mesh.setMatrixAt(count, matrix);
        ratingGlow.mesh.setColorAt(
          count,
          glowColor.setStyle(color).multiplyScalar(1.35),
        );
        count++;
      }
      if (!ratingGlow) return;
      ratingGlow.mesh.count = count;
      if (count > 0) {
        ratingGlow.mesh.instanceMatrix.needsUpdate = true;
        ratingGlow.mesh.instanceColor!.needsUpdate = true;
      }
    },
    hover(ray: THREE.Ray | null) {
      let nearest: (typeof targets)[number] | undefined;
      let distance = Infinity;
      if (ray)
        for (const item of targets) {
          if (!item.scale.x) continue;
          let d = hitDistance(ray, item.inverse, item.scale.x);
          if (item === selected && item.progress > 0)
            d = Math.min(d, hitDistance(ray, item.restInverse, item.scale.x));
          if (d >= distance) continue;
          nearest = item;
          distance = d;
        }
      selected = nearest;
      return selected?.card;
    },
    hoveredCardTop(position: THREE.Vector3) {
      if (!selected?.scale.x) return;
      positionCardTop(selected, position);
      return selected.card;
    },
    cardTop(memberId: string, position: THREE.Vector3) {
      const item = byId.get(memberId);
      if (!item?.scale.x) return false;
      positionCardTop(item, position);
      return true;
    },
    updateLift(
      delta: number,
      activity: ReadonlyMap<string, string>,
      eye: THREE.Vector3,
    ) {
      let moving = false;
      const reduce = reducedMotion.matches;
      for (const item of targets) {
        const goal =
          item === selected || (!reduce && activity.has(item.card.id)) ? 1 : 0;
        let resized = false;
        const atBench = "bench" in item.card.seat;
        if (walking || atBench) {
          // The seated camera is 0.6 units in front of its own card. Reveal
          // that card gradually on departure, keeping its base on the chair.
          const distance = Math.hypot(
            eye.x - item.center.x,
            eye.z - item.center.z,
            "balcony" in item.card.seat ? eye.y - item.center.y : 0,
          );
          const size =
            Math.min(1, distance / 1.5) *
            (atBench ? THREE.MathUtils.smoothstep(distance, 0.61, 1.15) : 1);
          if (size !== item.scale.x) {
            item.center.y += (height * (size - item.scale.x)) / 2;
            item.scale.setScalar(size);
            item.restInverse
              .compose(item.center, item.resting, item.scale)
              .invert();
            resized = true;
          }
        }
        if ((goal && walking) || resized) {
          item.facing.setFromRotationMatrix(
            matrix.lookAt(eye, item.center, up),
          );
        }
        if (!resized && item.progress === goal) continue;
        const next = nextCardLift(item.progress, goal, delta, reduce);
        rotation.slerpQuaternions(item.resting, item.facing, next);
        matrix
          .makeRotationFromQuaternion(rotation)
          .scale(item.scale)
          .setPosition(
            item.center.x,
            item.center.y + (reduce ? 0 : cardLiftHeight * next * item.scale.y),
            item.center.z,
          );
        item.inverse.copy(matrix).invert();
        bodies.setMatrixAt(item.instance, matrix);
        bodies.instanceMatrix.needsUpdate = true;
        const position = item.geometry.getAttribute("position");
        for (let i = 0; i < 4; i++) {
          const [x, y] = corners[i];
          point
            .set((x * width) / 2, (y * height) / 2, halfDepth)
            .applyMatrix4(matrix);
          position.setXYZ(item.vertex + i, point.x, point.y, point.z);
        }
        position.needsUpdate = true;
        item.progress = next;
        moving ||= next !== goal;
      }
      return moving;
    },
    dispose() {
      active = false;
      if (ratingGlow) {
        const { mesh, texture } = ratingGlow;
        scene.remove(mesh);
        mesh.dispose();
        mesh.geometry.dispose();
        mesh.material.dispose();
        texture.dispose();
      }
      scene.remove(bodies);
      bodies.dispose();
      bodies.geometry.dispose();
      rimMaterial.dispose();
      backMaterial.dispose();
      backTexture.dispose();
      for (const mesh of sheets) {
        scene.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.map?.dispose();
        mesh.material.dispose();
      }
    },
  };
}
