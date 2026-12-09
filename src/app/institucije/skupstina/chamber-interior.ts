import * as THREE from "three";
import type { formatVotingCountdown } from "@/lib/assembly-voting-week";
import {
  addChamberCards,
  type CardPlacement,
  type CardTile,
} from "./chamber-cards";
import {
  balconyGuest,
  type ChamberCard,
  type CardArtwork,
} from "./deputy-card";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { assemblyFlagFabric, loadAssemblyStateFlag } from "./assembly-state-flags";
import { breccia, timber, marble, wool } from "./chamber-textures";
import type { TopDeputies } from "./deputy-ranking";
import { ratingNumber } from "./rating-display";
import {
  balconyChairHeight,
  balconyDeck,
  balconySeatAngle,
  chamberHallDoorHalfWidth,
  chamberHallDoorHeight,
  chamberHallThresholdZ,
  chamberOfficeDoorAngle,
  floorDeskTop,
  floorOuterAngle,
  floorPassages,
  floorRadius,
  floorRowDepth,
  floorSector,
  frontChord,
  frontWallZ,
  gallery,
  galleryBays,
  galleryHalfAngle,
  lowerChamberWall,
  radialPoint,
  radians,
  rowRise,
  seatingCenterZ,
} from "./chamber-layout";
import { createChamberFloorWalk, createChamberWalk } from "./chamber-walk";

export type ChamberSeat = { sector: number; row: number; index: number };
export type ChamberPlace = ChamberCard["seat"];
export type ChamberOccupant = ChamberCard;
type Placement = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  chairHeight: number;
};

// The illustration uses its own fan of benches and architectural proportions.
export function seatPlacement(seat: ChamberSeat, count: number): Placement {
  const { start, sweep } = floorSector(seat.sector);
  const angle = THREE.MathUtils.degToRad(
    start + ((seat.index + 0.5) / count) * sweep,
  );
  const radius = floorRadius(seat.row);
  const { x, depth } = radialPoint(radius, angle);
  return {
    x,
    z: depth + seatingCenterZ,
    y: seat.row * rowRise,
    yaw: angle,
    chairHeight: 1.025,
  };
}

export function presidingSeat(bench: number) {
  return {
    x: bench * 1.02,
    y: 0.91,
    z: -6.99,
    yaw: 0,
    chairHeight: bench === 0 ? 1.28 : 1.035,
  };
}

export function balconySeat(): Placement {
  const { x, depth } = radialPoint(gallery.rows[0], balconySeatAngle);
  return {
    x,
    z: depth + seatingCenterZ,
    y: balconyDeck(0),
    yaw: balconySeatAngle,
    chairHeight: balconyChairHeight,
  };
}

export function mountSeatCards(
  scene: THREE.Scene,
  rows: number[][],
  occupants: ChamberOccupant[],
  viewer: ChamberPlace | undefined,
  viewerEye: THREE.Vector3,
  artwork: CardArtwork,
  redraw: () => void,
  previousTiles?: ReadonlyMap<string, CardTile>,
) {
  const placements: CardPlacement[] = [];
  for (const member of occupants) {
    const { seat } = member;
    if ("bench" in seat) {
      // Desk cards stay mounted and shrink out of sight at the viewer's seat.
      placements.push({ ...member, ...presidingSeat(seat.bench) });
    } else if ("balcony" in seat) {
      if (!viewer || !("balcony" in viewer)) {
        const spot = balconySeat();
        placements.push({ ...balconyGuest, ...spot, yaw: spot.yaw + Math.PI });
      }
    } else if (
      !viewer ||
      "bench" in viewer ||
      "balcony" in viewer ||
      seat.sector !== viewer.sector ||
      seat.row !== viewer.row ||
      seat.index !== viewer.index
    ) {
      const count = rows[seat.sector][seat.row];
      const spot = seatPlacement(seat, count);
      placements.push({ ...member, ...spot, yaw: spot.yaw + Math.PI });
    }
  }
  return addChamberCards(
    scene,
    placements,
    viewerEye,
    artwork,
    redraw,
    !viewer,
    previousTiles,
  );
}

export function buildInterior(
  scene: THREE.Scene,
  rows: number[][],
  redraw: () => void,
) {
  let active = true;
  const texture = timber();
  const marbleTexture = marble();
  const redStoneTexture = breccia();
  const carpetTexture = wool();
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  const box = new THREE.BoxGeometry();
  const cushion = new RoundedBoxGeometry(1, 1, 1, 2, 0.16);
  const sphere = new THREE.SphereGeometry(0.5, 16, 12);
  const arch = new THREE.TorusGeometry(1, 0.085, 8, 36, Math.PI);
  const cylinder = new THREE.CylinderGeometry(0.5, 0.5, 1, 20);
  const palette = {
    walnut: 0xa07550,
    darkWood: 0x70492f,
    molding: 0xbe9769,
    desktop: 0xc2936a,
    leather: 0xa5836b,
    rug: 0x913f57,
    brass: 0xb99763,
    stone: 0xe9e3d8,
    ivory: 0xfff9ec,
    marble: 0xc69b91,
    porphyry: 0xa96453,
    ochre: 0xc3925c,
    plaster: 0xe6cdb1,
    galleryLeather: 0x61473d,
    shade: 0xa38b7d,
    glass: 0xfff1c7,
    black: 0x20232a,
    screen: 0x344451,
    blueLight: 0x9fc0cb,
    crestPanel: 0x493934,
  };
  type Finish = keyof typeof palette;
  const batches = new Map<THREE.BufferGeometry, Map<Finish, THREE.Matrix4[]>>();
  const part = new THREE.Object3D();
  const base = new THREE.Object3D();
  function shape(
    geometry: THREE.BufferGeometry,
    finish: Finish,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
  ) {
    part.position.set(x, y, z);
    part.scale.set(width, height, depth);
    part.updateMatrix();
    let finishes = batches.get(geometry);
    if (!finishes) batches.set(geometry, (finishes = new Map()));
    let matrices = finishes.get(finish);
    if (!matrices) finishes.set(finish, (matrices = []));
    matrices.push(
      new THREE.Matrix4().multiplyMatrices(base.matrix, part.matrix),
    );
  }
  function block(
    finish: Finish,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    shape(box, finish, x, y, z, w, h, d);
  }
  function origin(x: number, y: number, z: number, yaw = 0, scale = 1) {
    base.position.set(x, y, z);
    base.rotation.y = yaw;
    base.scale.setScalar(scale);
    base.updateMatrix();
  }

  function raisedPanel(x: number, y: number, z: number, w: number, h: number) {
    block("darkWood", x, y, z, w, h, 0.13);
    block("molding", x, y, z + 0.046, w - 0.065, h - 0.065, 0.09);
    block("darkWood", x, y, z + 0.088, w - 0.14, h - 0.14, 0.055);
    block("walnut", x, y, z + 0.117, w - 0.225, h - 0.225, 0.04);
  }

  function chair(width: number, height: number) {
    const backHeight = height - 0.47;
    const centerY = 0.47 + backHeight / 2;
    shape(cushion, "walnut", 0, centerY, 0.235, width, backHeight, 0.095);
    shape(
      cushion,
      "leather",
      0,
      centerY,
      0.18,
      width * 0.9,
      backHeight * 0.94,
      0.065,
    );
    shape(
      cushion,
      "leather",
      0,
      centerY,
      0.288,
      width * 0.86,
      backHeight * 0.9,
      0.035,
    );
    shape(cushion, "leather", 0, 0.424, 0.005, width, 0.092, 0.478);
    for (const side of [-1, 1]) {
      block("darkWood", side * width * 0.44, 0.305, 0.035, 0.049, 0.61, 0.395);
      shape(
        cushion,
        "walnut",
        side * width * 0.5,
        0.644,
        0.01,
        0.065,
        0.065,
        0.48,
      );
    }
  }

  function consoleUnit(x: number, y: number, z: number, width: number) {
    block("black", x, y, z, width, 0.03, 0.22);
    part.rotation.x = -0.32;
    block("black", x, y + 0.099, z - 0.05, width * 0.96, 0.19, 0.023);
    block("screen", x, y + 0.102, z - 0.035, width * 0.86, 0.155, 0.008);
    block("blueLight", x, y + 0.1, z - 0.029, width * 0.065, 0.029, 0.004);
    part.rotation.x = -0.19;
    shape(
      cylinder,
      "black",
      x - width * 0.54,
      y + 0.127,
      z - 0.07,
      0.012,
      0.26,
      0.012,
    );
    shape(
      sphere,
      "black",
      x - width * 0.54,
      y + 0.273,
      z - 0.098,
      0.028,
      0.069,
      0.028,
    );
    part.rotation.x = 0;
  }

  // Rounded shoulders, concentric mouldings and fluted timber define the front surround.
  function surround(
    halfWidth: number,
    height: number,
    radius: number,
    thickness: number,
    depth: number,
  ) {
    const path = new THREE.Shape();
    path.moveTo(-halfWidth, 0);
    path.lineTo(-halfWidth, height - radius);
    path.absarc(
      -halfWidth + radius,
      height - radius,
      radius,
      Math.PI,
      Math.PI / 2,
      true,
    );
    path.lineTo(halfWidth - radius, height);
    path.absarc(
      halfWidth - radius,
      height - radius,
      radius,
      Math.PI / 2,
      0,
      true,
    );
    path.lineTo(halfWidth, 0);
    if (thickness < radius) {
      const inner = radius - thickness;
      path.lineTo(halfWidth - thickness, 0);
      path.lineTo(halfWidth - thickness, height - radius);
      path.absarc(
        halfWidth - radius,
        height - radius,
        inner,
        0,
        Math.PI / 2,
        false,
      );
      path.lineTo(-halfWidth + radius, height - thickness);
      path.absarc(
        -halfWidth + radius,
        height - radius,
        inner,
        Math.PI / 2,
        Math.PI,
        false,
      );
      path.lineTo(-halfWidth + thickness, 0);
    }
    path.closePath();
    return new THREE.ExtrudeGeometry(path, {
      depth,
      bevelEnabled: false,
      curveSegments: 20,
    });
  }

  const disc = new THREE.CylinderGeometry(1, 1, 1, 144);
  const outerRadius = gallery.wall + 0.4;
  const frontWidth = 2 * Math.sqrt(outerRadius ** 2 - frontChord ** 2);
  const panelPitch = 1.28;
  const sidePanelCount = Math.floor(frontWidth / (2 * panelPitch)) - 3;
  origin(0, 0, seatingCenterZ);
  shape(disc, "rug", 0, -0.22, 0, outerRadius, 0.4, outerRadius);
  shape(disc, "ivory", 0, 12.64, 0, outerRadius, 0.4, outerRadius);
  origin(0, 0, frontWallZ);
  block("ivory", 0, 6.6, -0.32, frontWidth, 13.2, 0.5);
  block("walnut", 0, 2.15, 0.035, frontWidth, 4.34, 0.32);
  for (let i = -sidePanelCount; i <= sidePanelCount; i++) {
    const x = i * panelPitch;
    raisedPanel(x, 1.61, 0.19, 1.12, 2.72);
    raisedPanel(x, 3.61, 0.19, 1.12, 0.92);
  }
  block("molding", 0, 4.33, 0.18, frontWidth, 0.14, 0.42);
  shape(surround(7.54, 8.36, 1.35, 1.35, 0.25), "walnut", 0, 0, 0.25, 1, 1, 1);
  for (let i = -6; i <= 6; i++) {
    const x = i * 1.08;
    raisedPanel(x, 1.98, 0.5, 0.99, 3.37);
    raisedPanel(x, 4.33, 0.5, 0.99, 0.89);
    raisedPanel(x, 6.13, 0.5, 0.99, 2.37);
  }
  shape(surround(7.96, 8.69, 1.66, 0.75, 0.8), "darkWood", 0, 0, 0.4, 1, 1, 1);
  for (const [edge, z] of [
    [0, 1.19],
    [0.1, 1.24],
    [0.57, 1.24],
    [0.68, 1.19],
  ]) {
    shape(
      surround(7.96 - edge, 8.69 - edge, 1.66 - edge, 0.06, 0.09),
      "molding",
      0,
      0,
      z,
      1,
      1,
      1,
    );
  }
  function rosette(x: number, y: number) {
    shape(cushion, "darkWood", x, y, 1.22, 0.51, 0.47, 0.1);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      shape(
        sphere,
        "molding",
        x + Math.cos(a) * 0.14,
        y + Math.sin(a) * 0.14,
        1.3,
        0.12,
        0.12,
        0.065,
      );
    }
    shape(sphere, "molding", x, y, 1.32, 0.14, 0.14, 0.08);
  }
  for (const side of [-1, 1]) {
    for (let y = 0.18; y < 7; y += 0.1)
      block("walnut", side * 7.59, y, 1.22, 0.47, 0.032, 0.052);
    for (const y of [1.2, 3, 4.8, 6.6]) rosette(side * 7.59, y);
    block("black", side * 10.15, 5.42, 0.1, 2.16, 1.17, 0.12);
    block("screen", side * 10.15, 5.42, 0.18, 2.06, 1.07, 0.04);
  }
  for (let x = -6.18; x <= 6.18; x += 0.1)
    block("walnut", x, 8.32, 1.22, 0.031, 0.47, 0.05);
  for (const x of [-5.7, -3.8, -1.9, 0, 1.9, 3.8, 5.7]) rosette(x, 8.32);

  // Continuous radial sections keep the wall, stepped balcony and pale lip
  // concentric. Individual bays carry the flat joinery and springing arches.
  const sweep = THREE.MathUtils.radToDeg(galleryHalfAngle * 2);
  const lowerWall = lowerChamberWall;
  const walk = createChamberFloorWalk();
  const balconyWalk = createChamberWalk(
    gallery.wall - 0.58,
    frontWallZ + 1.6,
    gallery.edge + 0.46,
  );
  const arcade = gallery.edge + 0.34;
  const rearRow = Math.max(...rows.map((sector) => sector.length)) - 1;
  const landingHeight = rearRow * rowRise + 0.01;
  const rearLanding = floorRadius(rearRow) + floorRowDepth / 2;
  origin(0, 0, seatingCenterZ);
  function band(
    finish: Finish,
    inner: number,
    outer: number,
    bottom: number,
    height: number,
  ) {
    shape(
      curvedSlab(inner, outer, sweep, height),
      finish,
      0,
      bottom,
      0,
      1,
      1,
      1,
    );
  }
  const doorHalfAngle = THREE.MathUtils.radToDeg(
    Math.asin(chamberHallDoorHalfWidth / lowerWall),
  );
  function bandAroundDoors(
    finish: Finish,
    inner: number,
    outer: number,
    bottom: number,
    height: number,
  ) {
    const officeAngle = THREE.MathUtils.radToDeg(chamberOfficeDoorAngle);
    for (const [start, end] of [
      [-sweep / 2, -doorHalfAngle],
      [doorHalfAngle, officeAngle - doorHalfAngle],
      [officeAngle + doorHalfAngle, sweep / 2],
    ]) {
      origin(0, 0, seatingCenterZ, ((start + end) / 2) * radians);
      shape(
        curvedSlab(inner, outer, end - start, height),
        finish,
        0,
        bottom,
        0,
        1,
        1,
        1,
      );
    }
    origin(0, 0, seatingCenterZ);
  }
  band("plaster", gallery.wall, outerRadius, 0, 12.5);
  band("walnut", rearLanding, lowerWall + 0.02, -0.02, landingHeight);
  band("rug", rearLanding, lowerWall + 0.02, landingHeight - 0.02, 0.02);
  bandAroundDoors("porphyry", lowerWall, gallery.wall, 0, 4.39);
  bandAroundDoors(
    "darkWood",
    lowerWall - 0.16,
    lowerWall + 0.02,
    landingHeight,
    0.23,
  );
  band("ivory", lowerWall - 0.07, lowerWall + 0.02, 3.78, 0.55);
  band("stone", lowerWall - 0.3, lowerWall + 0.02, 3.67, 0.18);
  band("stone", gallery.edge - 0.03, gallery.wall + 0.02, 4.31, 0.21);
  band("ivory", gallery.edge, gallery.edge + 0.19, 4.52, 0.46);
  band("stone", gallery.edge - 0.065, gallery.edge + 0.24, 4.94, 0.09);
  band("darkWood", gallery.edge + 0.035, gallery.edge + 0.11, 5.17, 0.067);
  gallery.rows.forEach((radius, row) => {
    const inner = row === 0 ? gallery.edge + 0.03 : radius - 0.39;
    const outer = gallery.rows[row + 1]
      ? gallery.rows[row + 1] - 0.39
      : gallery.wall;
    band("walnut", inner, outer, 4.5, 0.13 + row * 0.39);
  });
  band("stone", arcade - 0.11, gallery.wall, 10.97, 0.21);
  band("ivory", arcade - 0.21, gallery.wall, 11.18, 0.14);
  band("stone", arcade, gallery.wall, 11.32, 1.13);

  function faceAisle(radius: number, angle: number, y = 0, scale = 1) {
    const { x, depth } = radialPoint(radius, angle);
    origin(x, y, seatingCenterZ + depth, angle + Math.PI, scale);
  }

  // Profile of the carved brackets under the overhanging gallery floor.
  const profile = new THREE.Shape();
  profile.moveTo(0, 0);
  profile.lineTo(0.27, 0);
  profile.bezierCurveTo(0.48, 0, 0.32, 0.32, 0.68, 0.4);
  profile.bezierCurveTo(0.97, 0.45, 0.82, 0.62, 1.03, 0.62);
  profile.lineTo(1.03, 0.75);
  profile.lineTo(0, 0.75);
  profile.closePath();
  const corbel = new THREE.ExtrudeGeometry(profile, {
    depth: 0.32,
    bevelEnabled: false,
    curveSegments: 8,
  })
    .rotateY(-Math.PI / 2)
    .translate(0.16, 0, 0);

  const vault = new THREE.Shape();
  vault.moveTo(-1.85, 0);
  vault.lineTo(-1.78, 0);
  vault.absarc(0, 0, 1.78, Math.PI, 0, true);
  vault.lineTo(1.85, 0);
  vault.lineTo(1.85, 2.41);
  vault.lineTo(-1.85, 2.41);
  vault.closePath();
  const spandrel = new THREE.ExtrudeGeometry(vault, {
    depth: 0.45,
    bevelEnabled: false,
    curveSegments: 24,
  });
  function doubleDoors(
    radius: number,
    angle: number,
    threshold: number,
    scale: number,
    depthScale = 1,
  ) {
    faceAisle(radius, angle, threshold, scale);
    base.scale.z *= depthScale;
    base.updateMatrix();
    block("darkWood", 0, 1.49, 0.12, 2.18, 3, 0.22);
    for (const side of [-1, 1]) {
      block("walnut", side * 1.09, 1.49, 0.17, 0.13, 3, 0.27);
      raisedPanel(side * 0.45, 0.72, 0.24, 0.82, 1.16);
      raisedPanel(side * 0.45, 2.08, 0.24, 0.82, 1.37);
      shape(sphere, "brass", side * 0.12, 1.26, 0.4, 0.07, 0.07, 0.055);
    }
    block("walnut", 0, 3.05, 0.18, 2.4, 0.16, 0.42);
    block("darkWood", 0, 3.17, 0.21, 2.56, 0.09, 0.46);
  }

  function openDoorway(angle: number) {
    const width = chamberHallDoorHalfWidth * 2;
    const floor = landingHeight;
    const height = chamberHallDoorHeight;
    const depth = 1.9;
    faceAisle(lowerWall, angle, floor);
    block("rug", 0, -0.022, -0.91, width, 0.04, depth + 0.12);
    block("plaster", 0, height + 0.12, -0.87, width, 0.24, depth);
    block("darkWood", 0, height + 0.045, 0.147, width + 0.24, 0.15, 0.3);
    block(
      "porphyry",
      0,
      (4.39 - floor + height) / 2,
      -0.08,
      width,
      4.39 - floor - height,
      0.21,
    );
    for (const side of [-1, 1]) {
      block(
        "plaster",
        (side * width) / 2,
        height / 2,
        -0.94,
        0.17,
        height,
        depth,
      );
      block("walnut", (side * width) / 2, height / 2, 0.12, 0.12, height, 0.23);
    }
    for (const side of [-1, 1]) {
      const leafWidth = width / 2 - 0.07;
      const hinge = side * (width / 2 - 0.05);
      const { x, depth: z } = radialPoint(lowerWall, angle);
      origin(
        x + hinge * Math.cos(angle),
        floor,
        seatingCenterZ + z - hinge * Math.sin(angle),
        angle + Math.PI / 2 - side * 0.2,
      );
      block(
        "darkWood",
        -leafWidth / 2,
        height / 2,
        0,
        leafWidth,
        height,
        0.082,
      );
      for (const panel of [0.5, 1.48]) {
        raisedPanel(-leafWidth / 2, panel, -0.065, leafWidth - 0.16, 0.79);
      }
      shape(
        sphere,
        "brass",
        -leafWidth + 0.12,
        0.94,
        side * 0.07,
        0.07,
        0.07,
        0.055,
      );
    }
  }

  const bays = galleryBays(floorPassages.map(({ angle }) => angle));
  const balconyTreads = gallery.rows.map((radius, row) =>
    row === 0 ? null : curvedSlab(radius - 0.62, radius - 0.39, 4.2, 0.195),
  );
  for (const { start, end, doorway } of bays) {
    const bayAngle = end - start;
    const angle = (start + end) / 2;
    const archWidth = 2 * arcade * Math.sin(bayAngle / 2);
    if (doorway) {
      // Keep the cap below the stone trim and the door face ahead of the
      // curved skirting, where the overlapping surfaces can flicker.
      if (
        Math.abs(angle) < 0.0001 ||
        Math.abs(angle - chamberOfficeDoorAngle) < 0.0001
      )
        openDoorway(angle);
      else doubleDoors(lowerWall, angle, landingHeight, 0.69, 1.55);
      doubleDoors(gallery.wall, angle, balconyDeck(2), 0.88);
    }
    faceAisle(lowerWall, angle);
    if (!doorway) {
      block("porphyry", 0, 2.64, 0.14, archWidth * 0.9, 2.03, 0.12);
    }
    shape(cylinder, "brass", 0, 4.22, 0.52, 0.24, 0.2, 0.24);
    shape(sphere, "glass", 0, 4.04, 0.52, 0.26, 0.23, 0.26);

    faceAisle(arcade * Math.cos(bayAngle / 2), angle);
    shape(spandrel, "plaster", 0, 8.65, -0.38, archWidth / 3.7, 1, 1);
    shape(arch, "ivory", 0, 8.65, 0.1, archWidth * 0.48, 1.78, 1.55);
    block("stone", 0, 10.46, 0.12, 0.19, 0.28, 0.31);

    gallery.rows.forEach((radius, row) => {
      const deck = balconyDeck(row);
      const tread = balconyTreads[row];
      if (doorway && tread) {
        // Half-height tread between terraces inside the clear door aisle.
        origin(0, deck - 0.39, seatingCenterZ, angle);
        shape(tread, "walnut", 0, 0, 0, 1, 1, 1);
      }
      const count = Math.floor((radius * bayAngle) / 0.72);
      for (let seat = 0; seat < count; seat++) {
        const offset = ((seat + 0.5) / count - 0.5) * bayAngle;
        if (doorway && Math.abs(offset) * radius < 1.02) continue;
        const seatAngle = angle + offset;
        faceAisle(radius, seatAngle, deck);
        block("darkWood", 0, 0.23, -0.035, 0.54, 0.46, 0.32);
        block("galleryLeather", 0, 0.45, 0.03, 0.61, 0.11, 0.41);
        block("walnut", 0, 0.73, -0.19, 0.65, 0.63, 0.115);
        block("galleryLeather", 0, 0.76, -0.119, 0.55, 0.44, 0.045);
        block(
          "molding",
          0,
          balconyChairHeight - 0.025,
          -0.18,
          0.66,
          0.05,
          0.14,
        );
      }
    });
  }
  for (const angle of [...bays.map(({ start }) => start), galleryHalfAngle]) {
    faceAisle(lowerWall - 0.14, angle);
    shape(
      cylinder,
      "ochre",
      0,
      (3.7 + landingHeight) / 2,
      0,
      0.53,
      3.7 - landingHeight,
      0.53,
    );
    block("stone", 0, landingHeight + 0.1, 0, 0.62, 0.2, 0.53);
    block("ivory", 0, 3.68, 0, 0.72, 0.2, 0.65);
    shape(corbel, "stone", 0, 3.57, 0, 1, 1, 1);
    faceAisle(arcade, angle);
    balconyWalk.addColumn(base.position.x, base.position.z, 0.47);
    shape(cylinder, "marble", 0, 6.73, 0, 0.38, 3.56, 0.38);
    shape(cylinder, "stone", 0, 5.02, 0, 0.47, 0.2, 0.47);
    shape(cylinder, "ivory", 0, 8.42, 0, 0.5, 0.23, 0.5);
    block("ivory", 0, 8.59, 0, 0.59, 0.15, 0.59);
    faceAisle(gallery.edge + 0.07, angle);
    shape(cylinder, "brass", 0, 5.09, 0, 0.045, 0.18, 0.045);
  }
  origin(0, 0, 0);

  // The stepped presidium has pale desk tops and a separate curved rostrum below it.
  const presidiumTiers = Array.from({ length: 3 }, (_, tier) => ({
    front: -2.76 - 1.55 * tier,
    width: 14.3 - tier * 0.28,
    deck: 0.31 + tier * 0.3,
  }));
  presidiumTiers.forEach(({ front, width }, tier) => {
    const depth = 8.72 + front;
    const centerZ = front - depth / 2;
    block("darkWood", 0, 0.15 + tier * 0.3, centerZ, width, 0.3, depth);
    block(
      "rug",
      0,
      0.308 + tier * 0.3,
      centerZ,
      width - 0.09,
      0.022,
      depth - 0.04,
    );
  });

  function desk(
    x: number,
    y: number,
    z: number,
    width: number,
    height = 0.775,
  ) {
    const topWidth = width + 0.16;
    const topDepth = 0.9;
    walk.addBox(x, z, topWidth, topDepth);
    origin(x, y, z);
    block("walnut", 0, height * 0.47, 0, width, height * 0.94, 0.66);
    block("darkWood", 0, 0.066, 0.01, width + 0.12, 0.13, 0.75);
    block("molding", 0, height - 0.087, 0, width + 0.13, 0.05, 0.82);
    block("desktop", 0, height - 0.032, 0, topWidth, 0.064, topDepth);
    const panels = Math.max(1, Math.round(width / 1.05));
    for (let i = 0; i < panels; i++)
      raisedPanel(
        ((i - (panels - 1) / 2) * width) / panels,
        height * 0.48,
        0.31,
        width / panels - 0.07,
        height * 0.61,
      );
  }
  desk(0, 0.91, -6.37, 10.9);
  for (let i = -5; i <= 5; i++) {
    const p = presidingSeat(i);
    origin(p.x, p.y, p.z, Math.PI);
    chair(0.56, p.chairHeight);
    origin(p.x, p.y + 0.793, -6.34, Math.PI);
    consoleUnit(0, 0, 0, 0.32);
  }
  // Both tiers have matching five-seat desks on either side of the center steps.
  for (const { front, deck } of presidiumTiers.slice(0, 2)) {
    const deskZ = front - 0.5;
    for (const centerX of [-3.92, 3.92]) {
      desk(centerX, deck, deskZ, 4.6);
      for (let seat = -2; seat <= 2; seat++) {
        const x = centerX + seat * 0.92;
        origin(x, deck, deskZ - 0.74, Math.PI);
        chair(0.54, 1.035);
        origin(x, deck + 0.793, deskZ, Math.PI);
        consoleUnit(0, 0, 0, 0.37);
      }
    }
  }

  function curvedSlab(
    inner: number,
    outer: number,
    sweep: number,
    height: number,
  ) {
    const angle = THREE.MathUtils.degToRad(sweep / 2);
    const start = -Math.PI / 2 - angle,
      end = -Math.PI / 2 + angle;
    const path = new THREE.Shape();
    path.absarc(0, 0, outer, start, end, false);
    path.absarc(0, 0, inner, end, start, true);
    path.closePath();
    return new THREE.ExtrudeGeometry(path, {
      depth: height,
      bevelEnabled: false,
      curveSegments: sweep <= 6 ? 2 : Math.max(24, Math.ceil(sweep / 3)),
    }).rotateX(-Math.PI / 2);
  }
  origin(0, 0, -4.05);
  shape(curvedSlab(2.97, 3.21, 100, 0.18), "darkWood", 0, 0, 0, 1, 1, 1);
  shape(curvedSlab(3.03, 3.16, 100, 0.06), "molding", 0, 0.18, 0, 1, 1, 1);
  desk(0, 0.24, -2.08, 1.89, 1.255);
  const rostrum = { z: -2.41, inner: 0.67, outer: 1.09, sweep: 116 };
  origin(0, 0, rostrum.z);
  shape(
    curvedSlab(rostrum.inner, 1.04, rostrum.sweep, 1.12),
    "darkWood",
    0,
    0.27,
    0,
    1,
    1,
    1,
  );
  shape(
    curvedSlab(rostrum.inner, rostrum.outer, rostrum.sweep, 0.08),
    "molding",
    0,
    1.39,
    0,
    1,
    1,
    1,
  );
  walk.addCurvedDesk(
    rostrum.z,
    rostrum.inner,
    rostrum.outer,
    0,
    rostrum.sweep * radians,
  );
  for (const x of [-0.49, 0.49]) {
    shape(cylinder, "black", x, 1.7, 0.4, 0.024, 0.42, 0.024);
    shape(cushion, "black", x, 1.94, 0.4, 0.043, 0.1, 0.047);
  }
  origin(0, 0, 0);
  // Locally rasterized public-domain state symbols: Wikimedia Commons,
  // File:Coat of arms of Serbia.svg and File:Flag of Serbia.svg.
  const loader = new THREE.TextureLoader();
  function art(name: string) {
    const map = loader.load("/assembly/" + name + ".webp", () => {
      if (active) redraw();
    });
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  }
  const arms = art("great-arms");
  const { texture: flag, silk } = loadAssemblyStateFlag(() => {
    if (active) redraw();
  });
  const emblem = new THREE.MeshBasicMaterial({
    map: arms,
    transparent: true,
    toneMapped: false,
  });
  const styles = getComputedStyle(document.documentElement);
  const labelFont = styles.getPropertyValue("--type-ui").trim();
  const digitsFont = styles.getPropertyValue("--type-code").trim();
  const lcdWidth = 768;
  const lcdHeight = 320;
  const screenWidth = 3.24;
  const screenHeight = 1.35;
  const lcdLabel = "#c8d8d9";
  const lcdText = "#eef9f8";
  const decorations: THREE.Mesh[] = [];
  function decoration(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
  ) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    decorations.push(mesh);
    return mesh;
  }
  function addLcd(x: number) {
    const canvas = document.createElement("canvas");
    canvas.width = lcdWidth;
    canvas.height = lcdHeight;
    const ctx = canvas.getContext("2d");
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    const material = new THREE.MeshBasicMaterial({ map, toneMapped: false });
    block("black", x, 6.11, -8.85, 3.38, 1.51, 0.18);
    const mesh = decoration(
      new THREE.PlaneGeometry(screenWidth, screenHeight),
      material,
      x,
      6.11,
      -8.754,
    );
    return {
      mesh,
      paint(content: (ctx: CanvasRenderingContext2D) => void) {
        if (!ctx) return;
        ctx.fillStyle = "#101820";
        ctx.fillRect(0, 0, lcdWidth, lcdHeight);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = lcdLabel;
        content(ctx);
        map.needsUpdate = true;
      },
      dispose() {
        material.dispose();
        map.dispose();
      },
    };
  }

  block("molding", 0, 5.02, -8.68, 2.41, 3.36, 0.22);
  block("darkWood", 0, 5.02, -8.54, 2.31, 3.26, 0.09);
  block("crestPanel", 0, 5.02, -8.47, 2.19, 3.14, 0.08);
  decoration(new THREE.PlaneGeometry(1.39, 1.67), emblem, 0, 5.05, -8.416);
  const votingLcd = addLcd(-4.15);
  const rankingLcd = addLcd(4.15);
  for (const side of [-1, 1]) {
    const x = side * 2.09;
    shape(cylinder, "brass", x, 2.7, -7.78, 0.05, 3.58, 0.05);
    shape(sphere, "brass", x, 4.52, -7.78, 0.095, 0.15, 0.095);
    decoration(assemblyFlagFabric(side), silk, x, 4.43, -7.78);
  }

  const benchRows = new Map<
    string,
    {
      step: THREE.BufferGeometry;
      apron: THREE.BufferGeometry;
      top: THREE.BufferGeometry;
      edge: THREE.BufferGeometry;
    }
  >();
  // Treads fill the angular gaps between bench platforms. The last tread
  // meets the continuous rear landing at the height of the door thresholds.
  for (const width of new Set(
    floorPassages.map((aisle) => aisle.sweepDegrees),
  )) {
    const aisles = floorPassages.filter(
      (aisle) => aisle.sweepDegrees === width,
    );
    for (let row = 0; row <= rearRow; row++) {
      const radius = floorRadius(row);
      const y = row * rowRise;
      const inner = radius - floorRowDepth / 2;
      const tread = inner - floorRowDepth / 4;
      const landing = curvedSlab(inner, inner + floorRowDepth, width, y + 0.05);
      const halfStep = row > 0 && curvedSlab(tread, inner, width, rowRise / 2);
      const nosing = row > 0 && curvedSlab(tread, tread + 0.05, width, 0.018);
      for (const { angle } of aisles) {
        origin(0, 0, seatingCenterZ, angle);
        shape(landing, "rug", 0, -0.04, 0, 1, 1, 1);
        if (halfStep && nosing) {
          shape(halfStep, "rug", 0, y + 0.01 - rowRise, 0, 1, 1, 1);
          shape(nosing, "molding", 0, y + 0.01 - rowRise / 2, 0, 1, 1, 1);
        }
      }
    }
  }
  rows.forEach((sector, s) =>
    sector.forEach((count, r) => {
      const radius = floorRadius(r);
      const sectorAngles = floorSector(s);
      const sweep = Math.abs(sectorAngles.sweep);
      const desktop = floorDeskTop(radius, sweep);
      const key = r + ":" + sweep;
      let bench = benchRows.get(key);
      if (!bench) {
        bench = {
          step: curvedSlab(
            radius - floorRowDepth / 2,
            radius + floorRowDepth / 2,
            sweep,
            r * rowRise + 0.05,
          ),
          apron: curvedSlab(radius - 0.63, radius - 0.47, sweep, 0.65),
          top: curvedSlab(desktop.inner, desktop.outer, desktop.sweep, 0.067),
          edge: curvedSlab(radius - 0.78, radius - 0.25, desktop.sweep, 0.06),
        };
        benchRows.set(key, bench);
      }
      const middle = (sectorAngles.start + sectorAngles.sweep / 2) * radians;
      origin(0, 0, seatingCenterZ, middle);
      walk.addCurvedDesk(
        seatingCenterZ,
        desktop.inner,
        desktop.outer,
        middle,
        desktop.sweep * radians,
      );
      const y = r * rowRise;
      shape(bench.step, "rug", 0, -0.04, 0, 1, 1, 1);
      shape(bench.apron, "walnut", 0, y + 0.03, 0, 1, 1, 1);
      shape(bench.edge, "darkWood", 0, y + 0.655, 0, 1, 1, 1);
      shape(bench.top, "desktop", 0, y + 0.708, 0, 1, 1, 1);
      for (let index = 0; index < count; index++) {
        const p = seatPlacement({ sector: s, row: r, index }, count);
        const width = (radius * THREE.MathUtils.degToRad(sweep)) / count;
        origin(p.x, p.y, p.z, p.yaw);
        chair(Math.min(0.54, width * 0.94), p.chairHeight);
        consoleUnit(0, 0.795, -0.6, Math.min(0.34, width * 0.58));
      }
    }),
  );
  const materials = new Map<Finish, THREE.MeshStandardMaterial>();
  const surfaces: Partial<Record<Finish, THREE.Texture>> = {
    walnut: texture,
    darkWood: texture,
    molding: texture,
    desktop: texture,
    marble: marbleTexture,
    ochre: marbleTexture,
    porphyry: redStoneTexture,
    rug: carpetTexture,
  };
  for (const [geometry, finishes] of batches) {
    for (const [finish, matrices] of finishes) {
      let material = materials.get(finish);
      if (!material) {
        material = new THREE.MeshStandardMaterial({
          color: palette[finish],
          emissive: finish === "glass" ? 0xffe8ab : 0,
          roughness: finish === "desktop" || finish === "marble" ? 0.44 : 0.78,
          map: surfaces[finish] ?? null,
        });
        materials.set(finish, material);
      }
      const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
      mesh.castShadow =
        finish !== "stone" && finish !== "ivory" && finish !== "rug";
      mesh.receiveShadow = true;
      matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
      scene.add(mesh);
    }
  }
  const officeThreshold = radialPoint(
    chamberHallThresholdZ + 0.14 - seatingCenterZ,
    chamberOfficeDoorAngle,
  );
  return {
    walk,
    balconyWalk,
    displays: { countdown: votingLcd.mesh, ranking: rankingLcd.mesh },
    displaySize: { width: screenWidth, height: screenHeight },
    hallDoorOpening: {
      z: chamberHallThresholdZ + 0.14,
      entranceDepth: chamberHallThresholdZ + 0.14 - seatingCenterZ - lowerWall,
      floor: landingHeight,
      width: chamberHallDoorHalfWidth * 2,
      height: chamberHallDoorHeight,
    },
    officeDoorOpening: {
      x: officeThreshold.x,
      z: seatingCenterZ + officeThreshold.depth,
      angle: chamberOfficeDoorAngle,
      entranceDepth: chamberHallThresholdZ + 0.14 - seatingCenterZ - lowerWall,
      floor: landingHeight,
      width: chamberHallDoorHalfWidth * 2,
      height: chamberHallDoorHeight,
    },
    balconyFloor(position: THREE.Vector3) {
      const radius = Math.hypot(position.x, position.z - seatingCenterZ);
      let height = balconyDeck(0);
      for (const rowRadius of gallery.rows.slice(1)) {
        height +=
          0.39 *
          THREE.MathUtils.smoothstep(
            radius,
            rowRadius - 0.57,
            rowRadius - 0.31,
          );
      }
      return height;
    },
    walkingFloor(position: THREE.Vector3) {
      const depth = position.z - seatingCenterZ;
      const radius = Math.hypot(position.x, depth);
      const angle = Math.atan2(position.x, depth);

      if (radius >= rearLanding) return landingHeight;
      const aisles =
        1 -
        THREE.MathUtils.smoothstep(
          Math.abs(angle) / radians,
          floorOuterAngle - 2,
          floorOuterAngle + 1,
        );
      const row = THREE.MathUtils.clamp(
        (radius - floorRadius(0)) / floorRowDepth,
        0,
        rearRow,
      );
      let dais = 0;
      for (const { front, width } of presidiumTiers) {
        const edge = Math.min(
          front - position.z,
          width / 2 - Math.abs(position.x),
        );
        dais += 0.3 * THREE.MathUtils.smoothstep(edge, -0.2, 0.2);
      }
      return Math.max(row * rowRise * aisles, dais);
    },
    paintVotingCountdown(
      title: string,
      countdown: ReturnType<typeof formatVotingCountdown>,
    ) {
      votingLcd.paint((ctx) => {
        ctx.font = `600 52px ${labelFont}`;
        ctx.fillText(title, lcdWidth / 2, 60, lcdWidth - 80);
        countdown.forEach(({ label, value }, index) => {
          const x = lcdWidth / 2 + (index - 1) * 210;
          ctx.fillStyle = lcdLabel;
          ctx.font = `600 36px ${labelFont}`;
          ctx.fillText(label, x, 149);
          ctx.fillStyle = lcdText;
          ctx.font = `bold 112px ${digitsFont}`;
          ctx.fillText(value, x, 240);
        });
      });
    },
    paintTopDeputies(deputies: TopDeputies, title: string, message?: string) {
      rankingLcd.paint((ctx) => {
        if (title) {
          ctx.font = `600 40px ${labelFont}`;
          ctx.fillText(title, lcdWidth / 2, 48);
        }

        const center = title ? 188 : lcdHeight / 2;
        if (!deputies?.length) {
          if (message) {
            ctx.font = `500 36px ${labelFont}`;
            ctx.fillText(message, lcdWidth / 2, center, lcdWidth - 80);
          }
          return;
        }

        const rowHeight = title ? 44 : 50;
        const firstRow = center - ((deputies.length - 1) * rowHeight) / 2;
        ctx.fillStyle = lcdText;
        deputies.forEach(({ place, name, netPoints }, index) => {
          const y = firstRow + index * rowHeight;
          ctx.textAlign = "left";
          ctx.font = `600 36px ${labelFont}`;
          ctx.fillText(`${place}.`, 43, y);
          ctx.fillText(name, 106, y, 482);
          ctx.textAlign = "right";
          ctx.font = `bold 37px ${digitsFont}`;
          ctx.fillText(ratingNumber.format(netPoints), 728, y, 120);
        });
      });
    },
    dispose() {
      active = false;
      scene.traverse((object) => {
        if (object instanceof THREE.InstancedMesh) object.dispose();
      });
      for (const geometry of batches.keys()) geometry.dispose();
      for (const material of materials.values()) material.dispose();
      for (const { geometry } of decorations) geometry.dispose();
      for (const asset of [
        emblem,
        silk,
        votingLcd,
        rankingLcd,
        texture,
        marbleTexture,
        redStoneTexture,
        carpetTexture,
        arms,
        flag,
      ])
        asset.dispose();
    },
  };
}
