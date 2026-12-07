// The plan measures down the central aisle from (0, 0). The same origin
// sits two units behind world zero in the seat view.
export const seatingCenterZ = -2;
export const frontWallZ = -9.55;
export const frontChord = frontWallZ - seatingCenterZ;

export const gallery = {
  edge: 21.45,
  rows: [23.35, 24.65, 25.95],
  wall: 27.4,
};

export const lowerChamberWall = gallery.edge + 1.22;
export const chamberHallDoorHalfWidth = 0.88;
export const chamberHallDoorHeight = 2.14;
export const chamberHallThresholdZ = seatingCenterZ + lowerChamberWall + 0.54;

// The circular gallery returns to the flat architectural screen at the dais.
export const galleryHalfAngle = Math.acos(frontChord / gallery.edge);
export const radians = Math.PI / 180;

// One half of the floor, from the lateral seats to the central aisle.
const sectorBounds = [
  [67.25, 90],
  [45.5, 61.75],
  [23, 40],
  [3, 17.5],
];
export const floorOuterAngle = sectorBounds[0][1];
export const floorRowDepth = 1.8;
export const chamberCardWidth = 0.55;

// Signed angles follow the index order on both sides of the central aisle.
export function floorSector(sector: number) {
  const side = sector < 4 ? 1 : -1;
  const [inner, outer] = sectorBounds[Math.min(sector, 7 - sector)];
  return { start: side * inner, sweep: side * (outer - inner) };
}

export function floorRadius(row: number) {
  return 9.25 + row * floorRowDepth;
}
export const rowRise = 0.23;

export function floorDeskTop(radius: number, sectorSweep: number) {
  return {
    inner: radius - 0.8,
    outer: radius - 0.23,
    sweep: sectorSweep + 0.2,
  };
}

const sectors = Array.from({ length: 8 }, (_, index) => {
  const { start, sweep } = floorSector(index);
  return [Math.min(start, start + sweep), Math.max(start, start + sweep)];
}).sort((a, b) => a[0] - b[0]);

export const floorPassages = sectors.slice(1).map(([nextStart], index) => {
  const end = sectors[index][1];
  return {
    angle: ((end + nextStart) / 2) * radians,
    sweepDegrees: nextStart - end,
  };
});

// Facing the rear wall from the dais, positive world X is on the viewer's left.
export const chamberOfficeDoorAngle = floorPassages[4].angle;

export function chamberDoorCoordinates(x: number, z: number, angle: number) {
  const depth = z - seatingCenterZ;
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  return { across: x * cos - depth * sin, depth: x * sin + depth * cos };
}

// Give each aisle a door bay on its axis, then fill the intervening spans
// with blind arcades. Each view supplies angles from its actual seat layout.
export function galleryBays(passageAngles: number[]) {
  const halfBay = 5 * radians;
  const bays: { start: number; end: number; doorway: boolean }[] = [];
  let start = -galleryHalfAngle;
  function fillTo(end: number) {
    const count = Math.max(1, Math.round((end - start) / (2 * halfBay)));
    const span = (end - start) / count;
    for (let i = 0; i < count; i++)
      bays.push({
        start: start + i * span,
        end: start + (i + 1) * span,
        doorway: false,
      });
  }
  for (const angle of passageAngles) {
    fillTo(angle - halfBay);
    bays.push({ start: angle - halfBay, end: angle + halfBay, doorway: true });
    start = angle + halfBay;
  }
  fillTo(galleryHalfAngle);
  return bays;
}

// The middle chair in the first bay to the viewer's left of the central door.
export const balconySeatAngle = floorPassages[4].angle / 2;
export const balconyChairHeight = 1.065;
export const balconyDeck = (row: number) => 4.63 + row * 0.39;

export function radialPoint(radius: number, angle: number) {
  return { x: radius * Math.sin(angle), depth: radius * Math.cos(angle) };
}
