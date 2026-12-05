import assert from "node:assert/strict";
import test from "node:test";
import {
  balconySeatAngle,
  chamberCardWidth,
  chamberHallThresholdZ,
  floorDeskTop,
  floorPassages,
  floorRadius,
  floorSector,
  gallery,
  radialPoint,
  radians,
  seatingCenterZ,
} from "../src/app/institucije/skupstina/chamber-layout";
import {
  createChamberFloorWalk,
  createChamberWalk,
} from "../src/app/institucije/skupstina/chamber-walk";
import {
  createHallWalk,
  hallExitZ,
  hallHalfLength,
  hallStartZ,
} from "../src/app/institucije/skupstina/central-hall-layout";

test("both rooms permit crossing the central threshold while keeping adjoining walls solid", () => {
  const hall = createHallWalk();
  const hallAisle = { x: 0, z: hallStartZ };
  const hallWall = { x: 2.1, z: hallStartZ };
  hall.move(hallAisle, 0, 2);
  hall.move(hallWall, 0, 2);
  assert.ok(hallAisle.z >= hallExitZ);
  assert.ok(hallWall.z < hallHalfLength);

  const chamber = createChamberFloorWalk();
  const chamberAisle = { x: 0, z: chamberHallThresholdZ - 2 };
  const chamberWall = { x: 1, z: chamberHallThresholdZ - 2 };
  chamber.move(chamberAisle, 0, 2.5);
  chamber.move(chamberWall, 0, 2.5);
  assert.ok(chamberAisle.z >= chamberHallThresholdZ);
  assert.ok(chamberWall.z < chamberHallThresholdZ - 0.54);
});

test("walking starts clear of the presidium desk and stops at its edge", () => {
  const walk = createChamberWalk(19.5, -7.95);
  walk.addBox(0, -6.37, 11.06, 0.9);
  const position = { x: 0, z: -6.39 };
  walk.place(position);
  assert.ok(position.z <= -7.04);

  walk.move(position, 0, 5);
  assert.ok(position.z <= -7.04);

  walk.move(position, 1, 1);
  assert.ok(position.x > 0.99);
  assert.ok(position.z <= -7.04);

  walk.move(position, 5, 0);
  walk.move(position, 0, 5);
  assert.ok(position.z > -6);
});

test("each aisle stays walkable while the curved desks block crossing", () => {
  const walk = createChamberFloorWalk();
  const first = floorRadius(0);
  for (let sector = 0; sector < 8; sector++) {
    const { start, sweep } = floorSector(sector);
    const middle = (start + sweep / 2) * radians;
    for (let row = 0; row < 7; row++) {
      const desk = floorDeskTop(floorRadius(row), Math.abs(sweep));
      walk.addCurvedDesk(
        seatingCenterZ,
        desk.inner,
        desk.outer,
        middle,
        desk.sweep * radians,
      );
    }
  }

  assert.deepEqual(
    floorPassages.map(({ angle }) => angle / radians),
    [-64.5, -42.75, -20.25, 0, 20.25, 42.75, 64.5],
  );
  for (const { angle, sweepDegrees } of floorPassages) {
    assert.equal(sweepDegrees, angle === 0 ? 6 : 5.5);
    const start = radialPoint(first - 1.5, angle);
    const move = radialPoint(floorRadius(6) - first + 2.5, angle);
    const position = { x: start.x, z: start.depth + seatingCenterZ };
    walk.move(position, move.x, move.depth);
    assert.ok(
      Math.hypot(position.x, position.z - seatingCenterZ) >
        floorRadius(6) + 0.99,
    );
  }

  const { start, sweep } = floorSector(3);
  const middle = (start + sweep / 2) * radians;
  const seat = radialPoint(first, middle);
  const position = { x: seat.x, z: seat.depth + seatingCenterZ };
  const towardDesk = radialPoint(-2, middle);
  walk.move(position, towardDesk.x, towardDesk.depth);
  assert.ok(Math.hypot(position.x, position.z - seatingCenterZ) > first - 0.02);
});

test("full-size deputy cards have clearance in every floor row", () => {
  // Seat counts per row on one half of the mirrored Assembly map.
  const rows = [
    [6, 7, 7, 7, 8, 8, 4],
    [3, 4, 5, 6, 7, 7, 8],
    [4, 5, 5, 6, 7, 8, 9],
    [3, 4, 5, 5, 6, 7, 8],
  ];
  rows.forEach((counts, sector) => {
    const { sweep } = floorSector(sector);
    counts.forEach((count, row) => {
      const halfSeatAngle = (sweep * radians) / (2 * count);
      const pitch = 2 * floorRadius(row) * Math.sin(halfSeatAngle);
      assert.ok(
        pitch >= chamberCardWidth + 0.06,
        `Sector ${sector + 1}, row ${row + 1}`,
      );
    });
  });
});

test("the seating row stays open for walking between desks", () => {
  const walk = createChamberWalk(19.5, -7.95);
  walk.addBox(0, 7.4, 6, 0.28);
  walk.addBox(0, 9.08, 6, 0.46);
  const position = { x: 0, z: 8 };
  walk.place(position);
  assert.deepEqual(position, { x: 0, z: 8 });
  walk.move(position, 1, 0);
  assert.ok(position.x > 0.99);
  walk.move(position, 0, -2);
  assert.ok(position.z >= 7.76);
});

test("the balcony has a front walkway and stops at both edges", () => {
  const walk = createChamberWalk(
    gallery.wall - 0.58,
    -7.95,
    gallery.edge + 0.46,
  );
  const start = radialPoint(gallery.rows[0] - 0.64, balconySeatAngle);
  const position = { x: start.x, z: start.depth + seatingCenterZ };
  walk.place(position);
  assert.deepEqual(position, { x: start.x, z: start.depth + seatingCenterZ });

  const throughRow = radialPoint(0.78, balconySeatAngle);
  walk.move(position, throughRow.x, throughRow.depth);
  assert.ok(
    Math.hypot(position.x, position.z - seatingCenterZ) > gallery.rows[0],
  );

  const towardRailing = radialPoint(-1.2, balconySeatAngle);
  walk.move(position, towardRailing.x, towardRailing.depth);
  assert.ok(
    Math.hypot(position.x, position.z - seatingCenterZ) < gallery.edge + 0.95,
  );

  const rear = { x: 0, z: gallery.rows[2] + seatingCenterZ };
  walk.move(rear, 0, -10);
  assert.ok(Math.hypot(rear.x, rear.z - seatingCenterZ) >= gallery.edge + 0.46);
  walk.move(rear, 0, 10);
  assert.ok(Math.hypot(rear.x, rear.z - seatingCenterZ) <= gallery.wall - 0.58);
});
