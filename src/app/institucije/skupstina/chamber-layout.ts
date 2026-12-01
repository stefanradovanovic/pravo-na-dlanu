// The plan measures down the central aisle from (0, 0). The same origin
// sits two units behind world zero in the seat view.
export const seatingCenterZ = -2;
export const frontWallZ = -9.55;
export const frontChord = frontWallZ - seatingCenterZ;

export const gallery = {
  edge: 18.75,
  rows: [19.18, 19.93, 20.68],
  wall: 21.35,
};

// The circular gallery returns to the flat architectural screen at the dais.
export const galleryHalfAngle = Math.acos(frontChord / gallery.edge);
export const radians = Math.PI / 180;

// Signed angles follow the index order on both sides of the central aisle.
export function floorSector(sector: number) {
  const side = sector < 4 ? 1 : -1;
  const start = 63 - Math.min(sector, 7 - sector) * 20;
  const sweep = sector === 0 || sector === 7 ? 26 : 17;
  return { start: side * start, sweep: side * sweep };
}

export function floorRadius(row: number) {
  return 7.6 + row * 1.65;
}
export const rowRise = 0.23;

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

export function radialPoint(radius: number, angle: number) {
  return { x: radius * Math.sin(angle), depth: radius * Math.cos(angle) };
}
