import { radialPoint, seatingCenterZ } from "./chamber-layout";

type Position = { x: number; z: number };

const clearance = 0.22;

export function createChamberWalk(
  outerRadius: number,
  front: number,
  innerRadius = 0,
) {
  const obstacles: ((x: number, z: number) => boolean)[] = [];

  function canStand(x: number, z: number) {
    const radius = Math.hypot(x, z - seatingCenterZ);
    return (
      z >= front &&
      radius >= innerRadius &&
      radius <= outerRadius &&
      !obstacles.some((overlaps) => overlaps(x, z))
    );
  }

  return {
    addBox(x: number, z: number, width: number, depth: number) {
      const halfWidth = width / 2;
      const halfDepth = depth / 2;
      obstacles.push((pointX, pointZ) => {
        const across = Math.max(0, Math.abs(pointX - x) - halfWidth);
        const along = Math.max(0, Math.abs(pointZ - z) - halfDepth);
        return across * across + along * along < clearance * clearance;
      });
    },
    addColumn(x: number, z: number, radius: number) {
      const limit = (radius + clearance) ** 2;
      obstacles.push((pointX, pointZ) => (pointX - x) ** 2 + (pointZ - z) ** 2 < limit);
    },
    addCurvedDesk(
      z: number,
      inner: number,
      outer: number,
      centerAngle: number,
      sweep: number,
    ) {
      obstacles.push((x, pointZ) => {
        const depth = pointZ - z;
        const radius = Math.hypot(x, depth);
        if (radius < inner - clearance || radius > outer + clearance)
          return false;
        const angle = Math.atan2(x, depth) - centerAngle;
        const separation = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
        return separation < sweep / 2 + Math.asin(clearance / radius);
      });
    },
    place(position: Position) {
      if (canStand(position.x, position.z)) return;
      // A seated camera can start over a desk, especially at the presidium.
      for (let ring = 1; ring <= 16; ring++) {
        for (let direction = 0; direction < 16; direction++) {
          const angle = Math.PI + (direction * Math.PI) / 8;
          const offset = radialPoint((ring * clearance) / 2, angle);
          const x = position.x + offset.x;
          const z = position.z + offset.depth;
          if (!canStand(x, z)) continue;
          position.x = x;
          position.z = z;
          return;
        }
      }
      position.x = 0;
      position.z = innerRadius ? seatingCenterZ + (innerRadius + outerRadius) / 2 : 0;
    },
    move(position: Position, dx: number, dz: number) {
      // Subdivide fast moves so they cannot cross a desk between checks.
      const steps = Math.ceil(Math.hypot(dx, dz) / clearance);
      if (!steps) return;
      dx /= steps;
      dz /= steps;
      for (let step = 0; step < steps; step++) {
        const x = position.x + dx;
        const z = position.z + dz;
        if (canStand(x, z)) {
          position.x = x;
          position.z = z;
        } else {
          // Preserve the open component of a diagonal move along an edge.
          if (dx && canStand(x, position.z)) position.x = x;
          if (dz && canStand(position.x, z)) position.z = z;
        }
      }
    },
  };
}
