import * as THREE from "three";
import { hallDisplayZ } from "./central-hall-layout";
import { cardLiftHeight, createCardBody, nextCardLift } from "./chamber-cards";
import { createHallVoteEffect } from "./hall-vote-effect";
import { rankHallCandidates } from "./hall-poll";
import { paintHallCard } from "./hall-card-art";
import type { HallCard } from "./hall-poll";
import {
  cardEdge,
  cardHeight,
  cardWidth,
  loadCardImage,
  loadDetailPortrait,
  paintCardBack,
  type CardArtwork,
} from "./deputy-card";

const mainHallCloseupPortraits = new Set(["1476", "1532", "1559", "1561"]);

function cardTexture(density: number) {
  const canvas = document.createElement("canvas");
  canvas.width = cardWidth * density;
  canvas.height = cardHeight * density;
  canvas.getContext("2d")!.scale(density, density);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function cardFace(map: THREE.CanvasTexture) {
  return new THREE.MeshBasicMaterial({
    map,
    alphaTest: 0.4,
    alphaToCoverage: true,
    toneMapped: false,
  });
}

export function mountHallCandidateCards(
  scene: THREE.Scene,
  candidates: readonly HallCard[],
  artwork: CardArtwork,
  counts: Readonly<Record<string, number>>,
  requestDraw: () => void,
  {
    width,
    gap,
    x = 0,
    z,
    yaw = 0,
    faceDensity = 3,
    closeupPortraits,
  }: {
    width: number;
    gap: number;
    x?: number;
    z: number;
    yaw?: number;
    faceDensity?: number;
    closeupPortraits?: ReadonlySet<string>;
  } = {
    width: 1.08,
    gap: 0.25,
    z: hallDisplayZ + 1.86,
    closeupPortraits: mainHallCloseupPortraits,
  },
) {
  const height = (width * cardHeight) / cardWidth;
  const halfDepth = 0.026;
  const spacing = width + gap;
  const clearance = 0.46;
  const rowCenterY = clearance + height / 2;
  const closeupDrop = 0.2;
  const row = new THREE.Group();
  row.position.set(x, rowCenterY, z);
  row.rotation.y = yaw;
  const front = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  function placePoint(
    offset: number,
    y: number,
    depth: number,
    point: THREE.Vector3,
  ) {
    return point
      .set(row.position.x, y, row.position.z)
      .addScaledVector(right, offset)
      .addScaledVector(front, depth);
  }
  const bodyGeometry = createCardBody(width, height, halfDepth);
  bodyGeometry.computeBoundingBox();
  const cardBounds = bodyGeometry.boundingBox!;
  const frontGeometry = new THREE.PlaneGeometry(width, height);
  const backMap = cardTexture(2);
  paintCardBack(backMap.image.getContext("2d")!, artwork.brand);
  const back = cardFace(backMap);
  const rim = new THREE.MeshStandardMaterial({
    color: cardEdge,
    roughness: 0.58,
  });

  function ranks(totals: Readonly<Record<string, number>>) {
    return new Map(
      rankHallCandidates(
        candidates.map(({ id, name }) => ({
          id,
          name,
          portraitId: id,
          votes: totals[id] ?? 0,
        })),
      ).map(({ id, place }) => [id, place]),
    );
  }
  let places = ranks(counts);

  function repaint(
    map: THREE.CanvasTexture,
    candidate: HallCard,
    votes: number,
    portrait?: HTMLImageElement,
  ) {
    const ctx = (map.image as HTMLCanvasElement).getContext("2d")!;
    ctx.clearRect(0, 0, cardWidth, cardHeight);
    paintHallCard(
      ctx,
      candidate,
      artwork,
      { votes, place: places.get(candidate.id) },
      portrait,
    );
    map.needsUpdate = true;
  }

  let active = true;
  const targets = candidates.map((candidate, index) => {
    const votes = counts[candidate.id] ?? 0;
    const overview = cardTexture(faceDensity);
    const front = cardFace(overview);
    repaint(overview, candidate, votes);
    const face = new THREE.Mesh(frontGeometry, front);
    face.position.z = halfDepth;
    const card = new THREE.Mesh(bodyGeometry, [back, rim]);
    card.position.x = (index - (candidates.length - 1) / 2) * spacing;
    card.add(face);
    row.add(card);
    const target = {
      candidate,
      card,
      front,
      overview,
      lift: 0,
      votes,
      portrait: undefined as HTMLImageElement | undefined,
      closeupPortrait: undefined as HTMLImageElement | undefined,
      loadingCloseup: false,
    };
    const portrait = candidate.deputy
      ? loadDetailPortrait(candidate.deputy.id)
      : candidate.portraitUrl
        ? loadCardImage(candidate.portraitUrl, "anonymous")
        : undefined;
    void portrait?.then((image) => {
      if (!active || !image) return;
      target.portrait = image;
      repaintOverview(target);
      requestDraw();
    });
    return target;
  });
  scene.add(row);
  const byId = new Map(targets.map((target) => [target.candidate.id, target]));
  const faces = new THREE.Plane().setFromNormalAndCoplanarPoint(
    front,
    placePoint(0, 0, halfDepth, new THREE.Vector3()),
  );
  const point = new THREE.Vector3();
  let hovered: (typeof targets)[number] | undefined;
  let focused: (typeof targets)[number] | undefined;
  let focusMap: THREE.CanvasTexture | undefined;
  let focusDirty = false;
  let dropProgress = 0;
  let voteEffect: ReturnType<typeof createHallVoteEffect> | undefined;

  function repaintOverview(target: (typeof targets)[number]) {
    repaint(target.overview, target.candidate, target.votes, target.portrait);
    if (target === focused) focusDirty = true;
  }

  return {
    front,
    right,
    prepareCloseup(candidateId: string) {
      const target = byId.get(candidateId);
      const deputyId = target?.candidate.deputy?.id;
      if (
        !target ||
        !deputyId ||
        !closeupPortraits?.has(deputyId) ||
        target.closeupPortrait ||
        target.loadingCloseup
      )
        return;
      target.loadingCloseup = true;
      void loadCardImage(
        `/assembly/hall-candidate-portraits/${deputyId}.webp`,
      ).then((image) => {
        target.loadingCloseup = false;
        if (!active || !image) return;
        target.closeupPortrait = image;
        if (focused !== target) return;
        focusDirty = true;
        requestDraw();
      });
    },
    focus(candidateId?: string) {
      const target = candidateId ? byId.get(candidateId) : undefined;
      const changed = focused !== target;
      if (!changed && !focusDirty) return;
      if (changed && focused) focused.front.map = focused.overview;
      focused = target;
      focusDirty = false;
      if (!target) {
        focusMap?.dispose();
        focusMap = undefined;
        return;
      }
      // Keep the close-up texture within the 2048px card budget used in the chamber.
      focusMap ??= cardTexture(6);
      target.front.map = focusMap;
      repaint(
        focusMap,
        target.candidate,
        target.votes,
        target.closeupPortrait ?? target.portrait,
      );
    },
    isInFront(viewer: THREE.Vector3, anchor: THREE.Vector3) {
      return (
        (viewer.x - anchor.x) * front.x + (viewer.z - anchor.z) * front.z > 0
      );
    },
    overviewZ(defaultZ: number, halfField: number) {
      if (targets.length <= 4) return defaultZ;
      const rowWidth = width + (targets.length - 1) * spacing;
      return Math.max(
        defaultZ,
        row.position.z + (rowWidth + 0.9) / (2 * halfField),
      );
    },
    updateVoteCounts(counts: Readonly<Record<string, number>>) {
      const previous = places;
      places = ranks(counts);
      for (const target of targets) {
        const votes = counts[target.candidate.id] ?? 0;
        if (
          target.votes === votes &&
          previous.get(target.candidate.id) === places.get(target.candidate.id)
        )
          continue;
        target.votes = votes;
        repaintOverview(target);
      }
    },
    hover(ray: THREE.Ray | null, selectedId?: string) {
      const hit =
        ray && ray.direction.dot(front) < 0 && ray.intersectPlane(faces, point);
      const across =
        (point.x - row.position.x) * right.x +
        (point.z - row.position.z) * right.z;
      const previous = hovered;
      const target = hit
        ? targets.find((target) => {
            const y = point.y - row.position.y;
            return (
              Math.abs(across - target.card.position.x) < width / 2 &&
              (Math.abs(y - target.card.position.y) < height / 2 ||
                (target === previous && Math.abs(y) < height / 2))
            );
          })
        : undefined;
      hovered = target?.candidate.id === selectedId ? undefined : target;
      return target?.candidate;
    },
    hoveredCardAnchor(position: THREE.Vector3, edge: "top" | "bottom") {
      if (!hovered) return;
      const { x, y } = hovered.card.position;
      const offset = edge === "top" ? height / 2 : -height / 2;
      placePoint(x, row.position.y + y + offset, halfDepth, position);
      return hovered.candidate;
    },
    cardCameraTarget(candidateId: string, position: THREE.Vector3) {
      const target = byId.get(candidateId);
      if (!target) return false;
      placePoint(target.card.position.x, rowCenterY, halfDepth, position);
      return true;
    },
    cardTop(candidateId: string, position: THREE.Vector3) {
      const target = byId.get(candidateId);
      if (!target) return false;
      const { x, y } = target.card.position;
      placePoint(x, row.position.y + y + height / 2, halfDepth, position);
      return true;
    },
    voteButtonTopEdge(
      candidateId: string,
      left: THREE.Vector3,
      right: THREE.Vector3,
    ) {
      const target = byId.get(candidateId);
      if (!target) return false;
      const { x, y } = target.card.position;
      const { min, max } = cardBounds;
      const top = row.position.y + y + min.y - 0.055;
      placePoint(x + min.x, top, min.z, left);
      placePoint(x + max.x, top, min.z, right);
      return true;
    },
    updateLift(delta: number, reduce: boolean, closeup: boolean) {
      const dropGoal = closeup ? 1 : 0;
      dropProgress = nextCardLift(dropProgress, dropGoal, delta, reduce);
      row.position.y = rowCenterY - closeupDrop * dropProgress;
      let moving = dropProgress !== dropGoal;
      for (const target of targets) {
        const goal = target === hovered ? 1 : 0;
        target.lift = nextCardLift(target.lift, goal, delta, reduce);
        target.card.position.y = reduce ? 0 : cardLiftHeight * target.lift;
        moving ||= target.lift !== goal;
      }
      return moving;
    },
    updateVoteEffect(
      candidateId: string | undefined,
      elapsed: number | undefined,
    ) {
      const target = candidateId ? byId.get(candidateId) : undefined;
      if (!target) {
        voteEffect?.group.removeFromParent();
        return false;
      }
      voteEffect ??= createHallVoteEffect(width, height, halfDepth);
      if (voteEffect.group.parent !== target.card)
        target.card.add(voteEffect.group);
      return voteEffect.update(elapsed);
    },
    dispose() {
      active = false;
      row.removeFromParent();
      voteEffect?.dispose();
      bodyGeometry.dispose();
      frontGeometry.dispose();
      rim.dispose();
      backMap.dispose();
      back.dispose();
      focusMap?.dispose();
      for (const { front, overview } of targets) {
        overview.dispose();
        front.dispose();
      }
    },
  };
}
