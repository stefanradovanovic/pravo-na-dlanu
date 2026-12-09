import * as THREE from "three";
import { createRatingGlow } from "./chamber-cards";
import {
  createVoteSparkImage,
  voteBurstMs,
  voteGlowColor,
  voteSparkOpacity,
  voteSparkSize,
  voteSparks,
  voteSparkTravel,
} from "./vote-sparks";

export function createHallVoteEffect(
  width: number,
  height: number,
  depth: number,
) {
  const group = new THREE.Group();
  const { mesh: aura, texture: auraTexture } = createRatingGlow(
    width,
    height,
    1,
    10,
  );
  aura.count = 1;
  aura.position.z = -depth - 0.005;
  aura.setColorAt(0, new THREE.Color(voteGlowColor));
  aura.material.opacity = 0.78;
  group.add(aura);

  const sparkTexture = new THREE.CanvasTexture(createVoteSparkImage());
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(
    new Float32Array(voteSparks.length * 3),
    3,
  );
  const colors = new THREE.BufferAttribute(
    new Float32Array(voteSparks.length * 4),
    4,
  );
  positions.setUsage(THREE.DynamicDrawUsage);
  colors.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", positions);
  geometry.setAttribute("color", colors);
  const material = new THREE.PointsMaterial({
    map: sparkTexture,
    size: voteSparkSize,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const sparks = new THREE.Points(geometry, material);
  sparks.frustumCulled = false;
  sparks.visible = false;
  group.add(sparks);

  const particles = voteSparks.map((spark) => ({
    ...spark,
    color: new THREE.Color(spark.color),
  }));

  return {
    group,
    update(elapsed: number | undefined) {
      const bursting = elapsed !== undefined && elapsed < voteBurstMs;
      sparks.visible = bursting;
      const fade = elapsed === undefined
        ? 1
        : THREE.MathUtils.smoothstep(elapsed, voteBurstMs - 200, voteBurstMs);
      aura.material.opacity = THREE.MathUtils.lerp(1, 0.78, fade);
      if (!bursting) return false;
      particles.forEach(
        ({ x, y, edgeX, edgeY, reach, delay, color }, index) => {
          const progress = THREE.MathUtils.clamp(
            (elapsed - delay) / (voteBurstMs - delay),
            0,
            1,
          );
          const travel = reach * voteSparkTravel(progress);
          positions.setXYZ(
            index,
            edgeX * width + x * travel,
            edgeY * height + y * travel + progress * 0.24,
            depth + travel * 0.35,
          );
          colors.setXYZW(
            index,
            color.r,
            color.g,
            color.b,
            voteSparkOpacity(progress),
          );
        },
      );
      positions.needsUpdate = true;
      colors.needsUpdate = true;
      return true;
    },
    dispose() {
      group.removeFromParent();
      aura.dispose();
      aura.geometry.dispose();
      aura.material.dispose();
      auraTexture.dispose();
      geometry.dispose();
      material.dispose();
      sparkTexture.dispose();
    },
  };
}
