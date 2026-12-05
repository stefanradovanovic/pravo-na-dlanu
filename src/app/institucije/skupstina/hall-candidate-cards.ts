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
  paintCardBack,
  paintDeputyCard,
  type CardArtwork,
} from "./deputy-card";

function cardFace(paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  const density = 2;
  canvas.width = cardWidth * density;
  canvas.height = cardHeight * density;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(density, density);
  paint(ctx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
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
) {
  const width = 1.08;
  const height = (width * cardHeight) / cardWidth;
  const halfDepth = 0.026;
  const spacing = width + 0.25;
  const clearance = 0.46;
  const rowCenterY = clearance + height / 2;
  const closeupDrop = 0.2;
  const row = new THREE.Group();
  row.position.set(0, rowCenterY, hallDisplayZ + 1.86);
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
  ) {
    if (candidate.deputy) {
      paintDeputyCard(ctx, candidate.deputy, artwork, { votes });
      return;
    }
    paintCardBack(ctx, artwork.brand);
    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff9ee";
    ctx.font = "700 21px Arial, sans-serif";
    const lines: string[] = [];
    for (const word of candidate.name.split(/\s+/)) {
      const previous = lines.at(-1);
      if (previous && ctx.measureText(previous + " " + word).width <= 145)
        lines[lines.length - 1] = previous + " " + word;
      else lines.push(word);
    }
    const lineHeight = Math.min(25, 150 / lines.length);
    lines.forEach((line, index) =>
      ctx.fillText(
        line,
        cardWidth / 2,
        135 + (index - (lines.length - 1) / 2) * lineHeight,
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

  const targets = candidates.map((candidate, index) => {
    const votes = counts[candidate.id] ?? 0;
    const front = cardFace((ctx) => paintChoice(ctx, candidate, votes));
    const face = new THREE.Mesh(frontGeometry, front);
    face.position.z = halfDepth;
    const card = new THREE.Mesh(bodyGeometry, [back, rim]);
    card.position.x = (index - (candidates.length - 1) / 2) * spacing;
    card.add(face);
    row.add(card);
    return { candidate, card, front, lift: 0, votes };
  });
  scene.add(row);
  const byId = new Map(targets.map((target) => [target.candidate.id, target]));
  const faceZ = row.position.z + halfDepth;
  const faces = new THREE.Plane(new THREE.Vector3(0, 0, 1), -faceZ);
  const point = new THREE.Vector3();
  let hovered: (typeof targets)[number] | undefined;
  let dropProgress = 0;
  let voteEffect: ReturnType<typeof createHallVoteEffect> | undefined;

  return {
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
        const map = target.front.map!;
        const ctx = (map.image as HTMLCanvasElement).getContext("2d")!;
        ctx.clearRect(0, 0, cardWidth, cardHeight);
        paintChoice(ctx, target.candidate, votes);
        target.votes = votes;
        map.needsUpdate = true;
      }
    },
    hover(ray: THREE.Ray | null, selectedId?: string) {
      const hit =
        ray && ray.direction.z < 0 && ray.intersectPlane(faces, point);
      const previous = hovered;
      const target = hit
        ? targets.find((target) => {
            const y = point.y - row.position.y;
            return (
              Math.abs(point.x - target.card.position.x) < width / 2 &&
              (Math.abs(y - target.card.position.y) < height / 2 ||
                (target === previous && Math.abs(y) < height / 2))
            );
          })
        : undefined;
      hovered = target?.candidate.id === selectedId ? undefined : target;
      return target?.candidate;
    },
    hoveredCardTop(position: THREE.Vector3) {
      if (!hovered) return;
      const { x, y } = hovered.card.position;
      position.set(x, row.position.y + y + height / 2, faceZ);
      return hovered.candidate;
    },
    cardCameraTarget(candidateId: string, position: THREE.Vector3) {
      const target = byId.get(candidateId);
      if (!target) return false;
      position.set(target.card.position.x, rowCenterY, faceZ);
      return true;
    },
    cardTop(candidateId: string, position: THREE.Vector3) {
      const target = byId.get(candidateId);
      if (!target) return false;
      const { x, y } = target.card.position;
      position.set(x, row.position.y + y + height / 2, faceZ);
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
      const backZ = row.position.z + min.z;
      left.set(x + min.x, top, backZ);
      right.set(x + max.x, top, backZ);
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
      for (const material of [back, ...targets.map(({ front }) => front)]) {
        material.map?.dispose();
        material.dispose();
      }
    },
  };
}
