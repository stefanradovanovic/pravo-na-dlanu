import {
  cardStats,
  type CardStandings,
  type CardStats,
} from "./deputy-ranking";
import * as THREE from "three";
import {
  cardEdge,
  cardHeight,
  cardWidth,
  loadDetailPortrait,
  paintDeputyCard,
  paintCardStats,
  paintCardBack,
  traceCardShield,
  type DeputyCard,
  type CardArtwork,
} from "./deputy-card";

export type CardPlacement = DeputyCard & {
  x: number;
  y: number;
  z: number;
  yaw: number;
  chairHeight: number;
};
// Let the lower edge overlap the chair back so the card sits in the seat.
const chairBackOverlap = 0.34;

// The sheet supplies the front. All cards share the same solid edge and printed back.
function createCardBody(width: number, height: number, halfDepth: number) {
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

function createRatingGlow(width: number, height: number, capacity: number) {
  const padding = 48;
  const canvas = document.createElement("canvas");
  canvas.width = cardWidth + 2 * padding;
  canvas.height = cardHeight + 2 * padding;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(padding, padding);
  ctx.beginPath();
  traceCardShield(ctx);
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 24;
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

type CardTile = {
  card: CardPlacement;
  index: number;
  stats?: CardStats;
};

function createSheet(scale: number) {
  const columns = Math.floor(2048 / (cardWidth * scale));
  const rows = Math.floor(2048 / (cardHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = columns * cardWidth * scale;
  canvas.height = rows * cardHeight * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    alphaTest: 0.4,
    alphaToCoverage: true,
    toneMapped: false,
  });
  return {
    scale,
    columns,
    rows,
    ctx,
    texture,
    material,
    tiles: new Map<string, CardTile>(),
  };
}
type Sheet = ReturnType<typeof createSheet>;

export function planCardView(
  cards: CardPlacement[],
  seat: DeputyCard["seat"],
  eye: THREE.Vector3,
) {
  const plan = new Map<CardPlacement, number>();
  for (const card of cards) {
    const place = card.seat;
    if (
      "bench" in seat
        ? "bench" in place && seat.bench === place.bench
        : !("bench" in place) &&
          seat.sector === place.sector &&
          seat.row === place.row &&
          seat.index === place.index
    )
      continue;
    const distance = Math.hypot(card.x - eye.x, card.z - eye.z);
    plan.set(
      card,
      distance < 1.5 ? 6 : distance < 2.8 ? 4 : distance < 4 ? 2 : 1,
    );
  }
  return plan;
}

export function chamberCardSheets(artwork: CardArtwork, redraw: () => void) {
  const pages: Sheet[] = [];
  let current = new Map<CardPlacement, number>();
  let destination = current;
  function ensure(card: CardPlacement, scale: number) {
    for (const sheet of pages) {
      const tile = sheet.scale === scale && sheet.tiles.get(card.id);
      if (tile) return { sheet, tile };
    }
    let sheet = pages.find(
      (p) => p.scale === scale && p.tiles.size < p.rows * p.columns,
    );
    let index = sheet?.tiles.size ?? 0;
    // Keep both visible and incoming faces intact until the camera lands.
    if (!sheet && scale > 1) {
      for (const page of pages) {
        if (page.scale !== scale) continue;
        const spare = Array.from(page.tiles.values()).find(
          ({ card }) =>
            current.get(card) !== scale && destination.get(card) !== scale,
        );
        if (!spare) continue;
        page.tiles.delete(spare.card.id);
        sheet = page;
        index = spare.index;
        break;
      }
    }
    if (!sheet) {
      sheet = createSheet(scale);
      pages.push(sheet);
    }
    const page = sheet;
    const tile: CardTile = { card, index };
    page.tiles.set(card.id, tile);
    const left = (index % page.columns) * cardWidth;
    const top = Math.floor(index / page.columns) * cardHeight;
    function paint(portrait?: HTMLImageElement) {
      const { ctx } = page;
      ctx.save();
      ctx.translate(left, top);
      ctx.clearRect(0, 0, cardWidth, cardHeight);
      paintDeputyCard(ctx, card, artwork, tile.stats, portrait);
      ctx.restore();
      page.texture.needsUpdate = true;
    }
    paint();
    if (scale >= 4)
      void loadDetailPortrait(card.id).then((portrait) => {
        if (!portrait || page.tiles.get(card.id) !== tile) return;
        paint(portrait);
        if (current.get(card) === scale) redraw();
      });
    return { sheet, tile };
  }
  return {
    plan(view: typeof current) {
      destination = view;
      // Prepare the largest faces first so portrait decoding overlaps travel.
      return [...view]
        .sort((a, b) => b[1] - a[1])
        .filter(
          ([card, scale]) =>
            !pages.some(
              (page) => page.scale === scale && page.tiles.has(card.id),
            ),
        );
    },
    ensure,
    commit() {
      current = destination;
    },
    dispose() {
      for (const page of pages) {
        page.tiles.clear();
        page.material.dispose();
        page.texture.dispose();
      }
      pages.length = 0;
    },
  };
}

export function addChamberCards(
  scene: THREE.Scene,
  view: Map<CardPlacement, number>,
  atlas: ReturnType<typeof chamberCardSheets>,
  viewer: THREE.Vector3,
  artwork: CardArtwork,
  redraw: () => void,
) {
  const groups = new Map<Sheet, CardTile[]>();
  for (const [card, scale] of view) {
    const { sheet, tile } = atlas.ensure(card, scale);
    const group = groups.get(sheet);
    if (group) group.push(tile);
    else groups.set(sheet, [tile]);
  }
  atlas.commit();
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
  const width = 0.55,
    height = (width * cardHeight) / cardWidth,
    halfDepth = 0.018;
  const rimMaterial = new THREE.MeshStandardMaterial({
    color: cardEdge,
    roughness: 0.58,
  });
  const bodies = new THREE.InstancedMesh(
    createCardBody(width, height, halfDepth),
    [backMaterial, rimMaterial],
    view.size,
  );
  bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(bodies);
  const up = new THREE.Vector3(0, 1, 0);
  const corners = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  const targets: {
    card: DeputyCard;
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
  for (const [sheet, batch] of groups) {
    const { ctx, columns, rows, texture } = sheet;
    const sheetWidth = cardWidth * columns;
    const sheetHeight = cardHeight * rows;
    const geometry = new THREE.BufferGeometry();
    const positions: number[] = [],
      uvs: number[] = [],
      indices: number[] = [];
    batch.forEach((tile, i) => {
      const { card, index } = tile;
      const left = (index % columns) * cardWidth;
      const top = Math.floor(index / columns) * cardHeight;
      const resting = new THREE.Quaternion().setFromAxisAngle(up, card.yaw);
      // Inside 1.5 scene units, cap the apparent size of the neighboring card.
      const cardScale = new THREE.Vector3().setScalar(
        Math.min(1, Math.hypot(card.x - viewer.x, card.z - viewer.z) / 1.5),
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
          const { stats } = tile;
          if (
            stats?.place === next?.place &&
            stats?.sum === next?.sum &&
            stats?.warnings === next?.warnings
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
    });
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(positions, 3),
    );
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    const mesh = new THREE.Mesh(geometry, sheet.material);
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
        if (!item) continue;
        if (!ratingGlow) {
          ratingGlow = createRatingGlow(width, height, view.size);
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
      if (!selected) return;
      positionCardTop(selected, position);
      return selected.card;
    },
    cardTop(memberId: string, position: THREE.Vector3) {
      const item = byId.get(memberId);
      if (!item) return false;
      positionCardTop(item, position);
      return true;
    },
    updateLift(delta: number, activity: ReadonlyMap<string, string>) {
      let moving = false;
      const reduce = reducedMotion.matches;
      for (const item of targets) {
        const goal =
          item === selected || (!reduce && activity.has(item.card.id)) ? 1 : 0;
        if (item.progress === goal) continue;
        const next =
          reduce || Math.abs(item.progress - goal) < 0.001
            ? goal
            : THREE.MathUtils.damp(item.progress, goal, 19, delta);
        rotation.slerpQuaternions(item.resting, item.facing, next);
        matrix
          .makeRotationFromQuaternion(rotation)
          .scale(item.scale)
          .setPosition(
            item.center.x,
            item.center.y + (reduce ? 0 : 0.24 * next * item.scale.y),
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
      }
    },
  };
}
