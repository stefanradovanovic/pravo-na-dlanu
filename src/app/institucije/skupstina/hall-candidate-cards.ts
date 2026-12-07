import * as THREE from "three";
import { hallDisplayZ } from "./central-hall-layout";
import { cardLiftHeight, createCardBody, nextCardLift } from "./chamber-cards";
import { createHallVoteEffect } from "./hall-vote-effect";
import type { HallCard } from "./hall-poll";
import {
  cardEdge,
  cardHeight,
  cardWidth,
  formatCardStat,
  paintAssemblyPortraitCard,
  paintCardBack,
  paintDeputyCard,
  traceCardShield,
  type CardArtwork,
} from "./deputy-card";

function cardFace(paint: (ctx: CanvasRenderingContext2D) => void, density = 2) {
  const canvas = document.createElement("canvas");
  canvas.width = cardWidth * density;
  canvas.height = cardHeight * density;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(density, density);
  paint(ctx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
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
  {
    width,
    gap,
    x = 0,
    z,
    yaw = 0,
    faceDensity = 2,
  }: {
    width: number;
    gap: number;
    x?: number;
    z: number;
    yaw?: number;
    faceDensity?: number;
  } = {
    width: 1.08,
    gap: 0.25,
    z: hallDisplayZ + 1.86,
  },
  requestDraw?: () => void,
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
  const back = cardFace((ctx) => paintCardBack(ctx, artwork.brand));
  const rim = new THREE.MeshStandardMaterial({
    color: cardEdge,
    roughness: 0.58,
  });

  function paintChoice(
    ctx: CanvasRenderingContext2D,
    candidate: HallCard,
    votes: number,
    portrait?: HTMLImageElement,
  ) {
    if (candidate.deputy) {
      paintDeputyCard(ctx, candidate.deputy, artwork, { votes });
      return;
    }
    if (candidate.preset) {
      paintAssemblyPortraitCard(
        ctx,
        {
          id: candidate.preset.id,
          name: candidate.preset.portraitName,
          birthDate: candidate.preset.birthDate,
          city: candidate.preset.city,
          occupation: candidate.preset.occupation,
          affiliation: candidate.preset.affiliation,
        },
        artwork,
        { votes },
        portrait,
      );
      return;
    }
    paintCardBack(ctx, artwork.brand);
    ctx.save();
    if (portrait) {
      ctx.beginPath();
      traceCardShield(ctx);
      ctx.clip();
      ctx.drawImage(portrait, 28, 22, 136, 171);
    }
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff9ee";
    ctx.font = portrait
      ? "700 17px Arial, sans-serif"
      : "700 21px Arial, sans-serif";
    const lines: string[] = [];
    for (const word of candidate.name.split(/\s+/)) {
      const previous = lines.at(-1);
      if (previous && ctx.measureText(previous + " " + word).width <= 145)
        lines[lines.length - 1] = previous + " " + word;
      else lines.push(word);
    }
    const lineHeight = portrait
      ? Math.min(17, 31 / lines.length)
      : Math.min(25, 150 / lines.length);
    lines.forEach((line, index) =>
      ctx.fillText(
        line,
        cardWidth / 2,
        (portrait ? 205 : 135) + (index - (lines.length - 1) / 2) * lineHeight,
        145,
      ),
    );
    ctx.fillStyle = "#c89585";
    ctx.fillRect(26, 220, 140, 0.8);
    ctx.fillStyle = "#efd4c9";
    ctx.font = "700 12px Arial, sans-serif";
    ctx.fillText(`Гласова: ${formatCardStat(votes)}`, cardWidth / 2, 245);
    ctx.restore();
  }

  function repaint(
    front: THREE.MeshBasicMaterial,
    candidate: HallCard,
    votes: number,
    portrait?: HTMLImageElement,
  ) {
    const map = front.map!;
    const ctx = (map.image as HTMLCanvasElement).getContext("2d")!;
    ctx.clearRect(0, 0, cardWidth, cardHeight);
    paintChoice(ctx, candidate, votes, portrait);
    map.needsUpdate = true;
  }

  const targets = candidates.map((candidate, index) => {
    const votes = counts[candidate.id] ?? 0;
    const front = cardFace(
      (ctx) => paintChoice(ctx, candidate, votes),
      faceDensity,
    );
    const face = new THREE.Mesh(frontGeometry, front);
    face.position.z = halfDepth;
    const card = new THREE.Mesh(bodyGeometry, [back, rim]);
    card.position.x = (index - (candidates.length - 1) / 2) * spacing;
    card.add(face);
    row.add(card);
    const image = candidate.portraitUrl ? new Image() : undefined;
    const target = {
      candidate,
      card,
      front,
      lift: 0,
      votes,
      image,
      portrait: undefined as HTMLImageElement | undefined,
    };
    if (image && candidate.portraitUrl) {
      image.crossOrigin = "anonymous";
      image.onload = () => {
        target.portrait = image;
        repaint(front, candidate, target.votes, image);
        requestDraw?.();
      };
      image.src = candidate.portraitUrl;
    }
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
  let dropProgress = 0;
  let voteEffect: ReturnType<typeof createHallVoteEffect> | undefined;

  return {
    front,
    right,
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
      for (const target of targets) {
        const votes = counts[target.candidate.id] ?? 0;
        if (target.votes === votes) continue;
        repaint(target.front, target.candidate, votes, target.portrait);
        target.votes = votes;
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
      row.removeFromParent();
      voteEffect?.dispose();
      bodyGeometry.dispose();
      frontGeometry.dispose();
      rim.dispose();
      for (const { image } of targets) if (image) image.onload = null;
      for (const material of [back, ...targets.map(({ front }) => front)]) {
        material.map?.dispose();
        material.dispose();
      }
    },
  };
}
