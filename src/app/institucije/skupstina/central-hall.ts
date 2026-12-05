import * as THREE from "three";
import { centralHallDisplay } from "./central-hall-display";
import { breccia, marble, timber } from "./chamber-textures";
import { centralHallParquet, centralHallRug } from "./central-hall-floor";
import { doorwaySignFrameHeight } from "./doorway-sign";
import {
  createHallWalk,
  hallDisplayZ,
  hallDoorOpening,
  hallDoorPillars,
  hallDoorPlaque,
  hallDoorWidth,
  hallHalfLength as halfLength,
  hallHalfWidth as halfWidth,
  hallTickerMount,
} from "./central-hall-layout";

const ceilingHeight = 11.35;
const quarterTurn = Math.PI / 2;
const doorColumnOffset = 1.38;

function archRing(innerRadius: number) {
  const outline = new THREE.Shape();
  outline.absarc(0, 0, 1, 0, Math.PI, false);
  outline.lineTo(-innerRadius, 0);
  outline.absarc(0, 0, innerRadius, Math.PI, 0, true);
  outline.closePath();
  return new THREE.ExtrudeGeometry(outline, {
    depth: 1,
    bevelEnabled: false,
    curveSegments: 28,
  });
}

function archSpandrel() {
  const outline = new THREE.Shape();
  outline.absarc(0, 0, 1, 0, Math.PI, false);
  outline.lineTo(-1, 1.38);
  outline.lineTo(1, 1.38);
  outline.closePath();
  return new THREE.ShapeGeometry(outline, 28);
}

function robe() {
  const profile = [
    [0, 0],
    [0.24, 0.02],
    [0.24, 0.12],
    [0.2, 0.42],
    [0.16, 0.75],
    [0.18, 0.93],
    [0.13, 1.07],
    [0.19, 1.26],
    [0.17, 1.35],
    [0.06, 1.42],
  ];
  const geometry = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    28,
  );
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const y = position.getY(i);
    const fold =
      1 + 0.1 * Math.cos(11 * Math.atan2(x, z) + y * 3) * (1 - y / 1.7);
    position.setXYZ(i, x * fold + 0.08 * Math.sin(y * 2.1), y, z * fold);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** A standalone interior in the same units as the chamber. The floor is at y=0. */
export function buildCentralHall(redraw: () => void) {
  const group = new THREE.Group();
  group.name = "Central hall";
  let active = true;
  const ochreMarble = marble();
  const redMarble = breccia();
  const woodGrain = timber();
  const parquet = centralHallParquet();
  const rug = centralHallRug();
  const display = centralHallDisplay(redraw);
  const walk = createHallWalk();
  const flag = new THREE.TextureLoader().load(
    "/assembly/state-flag.webp",
    () => {
      if (active) redraw();
    },
  );
  flag.colorSpace = THREE.SRGBColorSpace;

  const finishes = {
    plaster: new THREE.MeshStandardMaterial({
      color: 0xd3c5ad,
      roughness: 0.92,
    }),
    cream: new THREE.MeshStandardMaterial({ color: 0xe9dfcb, roughness: 0.76 }),
    stone: new THREE.MeshStandardMaterial({
      color: 0xf2dcba,
      map: ochreMarble,
      roughness: 0.48,
    }),
    redStone: new THREE.MeshStandardMaterial({
      color: 0xb16862,
      map: redMarble,
      roughness: 0.43,
    }),
    pinkStone: new THREE.MeshStandardMaterial({
      color: 0xd1a598,
      map: ochreMarble,
      roughness: 0.4,
    }),
    shadow: new THREE.MeshStandardMaterial({ color: 0x6c5f49, roughness: 1 }),
    gallery: new THREE.MeshStandardMaterial({
      color: 0xa29672,
      roughness: 0.95,
    }),
    bronze: new THREE.MeshStandardMaterial({
      color: 0x846243,
      roughness: 0.34,
      metalness: 0.45,
    }),
    darkWood: new THREE.MeshStandardMaterial({
      color: 0x513625,
      map: woodGrain,
      roughness: 0.62,
    }),
    walnut: new THREE.MeshStandardMaterial({
      color: 0x845632,
      map: woodGrain,
      roughness: 0.51,
    }),
    burgundy: new THREE.MeshStandardMaterial({
      color: 0x762a3d,
      roughness: 0.9,
    }),
    velvet: new THREE.MeshStandardMaterial({ color: 0x501626, roughness: 0.9 }),
    glass: new THREE.MeshStandardMaterial({
      color: 0x524e41,
      roughness: 0.34,
      metalness: 0.12,
    }),
    litGlass: new THREE.MeshStandardMaterial({
      color: 0x8c9392,
      emissive: 0x829aa4,
      emissiveIntensity: 0.19,
      roughness: 0.28,
    }),
    bulb: new THREE.MeshStandardMaterial({
      color: 0xffebbf,
      emissive: 0xffd997,
      emissiveIntensity: 1.65,
    }),
    skylight: new THREE.MeshBasicMaterial({
      color: 0xe4efff,
      toneMapped: false,
    }),
    skylightShade: new THREE.MeshBasicMaterial({
      color: 0xcadcf7,
      toneMapped: false,
    }),
    skylightFrame: new THREE.MeshStandardMaterial({
      color: 0x494750,
      roughness: 0.54,
    }),
    floor: new THREE.MeshStandardMaterial({ map: parquet, roughness: 0.47 }),
    carpet: new THREE.MeshStandardMaterial({ map: rug, roughness: 1 }),
    screenCase: new THREE.MeshStandardMaterial({
      color: 0x18181d,
      roughness: 0.57,
    }),
    screen: new THREE.MeshBasicMaterial({
      map: display.texture,
      toneMapped: false,
    }),
    silk: new THREE.MeshStandardMaterial({
      map: flag,
      side: THREE.DoubleSide,
      roughness: 0.78,
    }),
  };
  type Finish = keyof typeof finishes;

  const box = new THREE.BoxGeometry();
  const plane = new THREE.PlaneGeometry();
  const shaft = new THREE.CylinderGeometry(0.46, 0.5, 1, 24);
  const sphere = new THREE.SphereGeometry(0.5, 14, 10);
  const baluster = new THREE.LatheGeometry(
    [
      [0.5, 0],
      [0.5, 0.08],
      [0.3, 0.21],
      [0.42, 0.42],
      [0.38, 0.55],
      [0.23, 0.72],
      [0.25, 0.88],
      [0.47, 0.94],
      [0.47, 1],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    10,
  );
  const ring = archRing(0.86);
  const bead = archRing(0.96);
  const spandrel = archSpandrel();
  const figure = robe();
  const flagCloth = new THREE.PlaneGeometry(1, 1, 24, 12);
  const vertices = flagCloth.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const along = vertices.getX(i) + 0.5;
    const fall = 0.5 - vertices.getY(i);
    vertices.setXYZ(
      i,
      vertices.getX(i) * (1 - 0.24 * fall),
      vertices.getY(i) - 0.34 * along,
      0.1 * (Math.sin(along * 20 - fall * 4) + Math.sin(along * 9)) * along,
    );
  }
  flagCloth.computeVertexNormals();

  // Batch repeated moldings and balusters in the same way as the chamber.
  const batches = new Map<THREE.BufferGeometry, Map<Finish, THREE.Matrix4[]>>();
  const frame = new THREE.Object3D();
  const part = new THREE.Object3D();

  function origin(x: number, z: number, yaw = 0) {
    frame.position.set(x, 0, z);
    frame.rotation.y = yaw;
    frame.updateMatrix();
  }

  function shape(
    geometry: THREE.BufferGeometry,
    finish: Finish,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rotateX = 0,
    rotateZ = 0,
  ) {
    part.position.set(x, y, z);
    part.scale.set(w, h, d);
    part.rotation.set(rotateX, 0, rotateZ);
    part.updateMatrix();
    let byFinish = batches.get(geometry);
    if (!byFinish) batches.set(geometry, (byFinish = new Map()));
    let instances = byFinish.get(finish);
    if (!instances) byFinish.set(finish, (instances = []));
    instances.push(
      new THREE.Matrix4().multiplyMatrices(frame.matrix, part.matrix),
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

  function panel(x: number, y: number, w: number, h: number, z = 0.1) {
    block("stone", x, y, z, w, h, 0.18);
    block("cream", x, y, z + 0.11, w - 0.13, h - 0.13, 0.06);
    block("plaster", x, y, z + 0.15, w - 0.27, h - 0.27, 0.04);
  }

  function cornice(w: number) {
    for (const [y, h, depth] of [
      [9.96, 0.12, 0.21],
      [10.12, 0.18, 0.27],
      [10.37, 0.18, 0.42],
      [10.65, 0.19, 0.5],
      [10.89, 0.18, 0.63],
      [11.18, 0.25, 0.5],
    ]) {
      block("cream", 0, y, depth * 0.34, w, h, depth);
    }
    for (let x = -w / 2 + 0.28; x < w / 2 - 0.15; x += 0.33) {
      block("stone", x, 10.53, 0.23, 0.15, 0.17, 0.24);
      block("cream", x, 10.76, 0.32, 0.13, 0.07, 0.27);
    }
    block("plaster", 0, 10.65, -0.08, w, 1.5, 0.24);
  }

  function pier(x: number, width: number) {
    block("redStone", x, 0.99, 0.17, width, 1.8, 0.34);
    for (const [y, h, extra, depth] of [
      [0.13, 0.2, 0.18, 0.53],
      [0.3, 0.13, 0.06, 0.46],
      [1.92, 0.18, 0.18, 0.52],
      [2.04, 0.11, 0.28, 0.57],
      [2.17, 0.14, 0.13, 0.44],
    ]) {
      block("cream", x, y, depth * 0.38, width + extra, h, depth);
    }
    block("stone", x, 5.82, 0.16, width, 7.24, 0.38);
    block("cream", x, 5.83, 0.36, width * 0.7, 7.21, 0.1);
    block("stone", x, 5.83, 0.42, width * 0.56, 7.13, 0.04);
    block("cream", x, 9.76, 0.18, width + 0.27, 0.18, 0.56);
    block("stone", x, 9.48, 0.14, width + 0.09, 0.4, 0.42);
    for (const offset of [-0.37, -0.13, 0.13, 0.37]) {
      shape(
        sphere,
        "cream",
        x + offset * width,
        9.52,
        0.39,
        0.19,
        0.38,
        0.16,
        0,
        -offset,
      );
      shape(
        sphere,
        "cream",
        x + offset * width,
        9.37,
        0.38,
        0.11,
        0.23,
        0.11,
        0,
        offset,
      );
    }
  }

  function column(
    x: number,
    top: number,
    z: number,
    diameter: number,
    base = 0,
  ) {
    const height = top - base;
    block("cream", x, base + 0.1, z, diameter + 0.23, 0.2, diameter + 0.23);
    shape(
      shaft,
      "pinkStone",
      x,
      base + height / 2,
      z,
      diameter,
      height - 0.27,
      diameter,
    );
    shape(
      shaft,
      "cream",
      x,
      base + 0.27,
      z,
      diameter + 0.13,
      0.11,
      diameter + 0.13,
    );
    shape(
      shaft,
      "cream",
      x,
      top - 0.16,
      z,
      diameter + 0.09,
      0.13,
      diameter + 0.09,
    );
    block("cream", x, top, z, diameter + 0.22, 0.17, diameter + 0.19);
    for (const sign of [-1, 1]) {
      shape(
        shaft,
        "cream",
        x + sign * diameter * 0.42,
        top - 0.11,
        z + diameter * 0.34,
        0.22,
        0.12,
        0.22,
        quarterTurn,
      );
    }
  }

  function sconce(x: number, y: number) {
    shape(shaft, "bronze", x, y, 0.43, 0.25, 0.1, 0.25, quarterTurn);
    block("bronze", x, y - 0.075, 0.52, 0.08, 0.1, 0.22);
    shape(sphere, "bronze", x, y, 0.62, 0.2, 0.12, 0.21);
    shape(sphere, "bulb", x, y + 0.12, 0.62, 0.15, 0.22, 0.15);
  }

  function doorway(x: number, width: number, glazed: boolean) {
    const height = 4.25;
    const inner = width - 0.13;
    block("shadow", x, height / 2, -0.09, width, height, 0.18);
    block("darkWood", x, height / 2, 0.024, inner, height - 0.025, 0.1);
    for (const side of [-1, 1]) {
      const leaf = x + (side * inner) / 4;
      block("walnut", leaf, 1.45, 0.09, inner / 2 - 0.068, 2.9, 0.06);
      for (const y of [0.58, 1.92, 3.58]) {
        const panelWidth = inner / 2 - 0.23;
        const panelHeight = y === 0.58 ? 0.86 : 1.21;
        block(
          "darkWood",
          leaf,
          y,
          0.127,
          panelWidth + 0.08,
          panelHeight + 0.08,
          0.05,
        );
        block(
          glazed ? (y === 1.92 ? "litGlass" : "glass") : "walnut",
          leaf,
          y,
          0.156,
          panelWidth,
          panelHeight,
          0.018,
        );
        if (glazed) block("walnut", leaf, y, 0.172, 0.038, panelHeight, 0.024);
      }
      shape(sphere, "bronze", x + side * 0.1, 1.15, 0.2, 0.077, 0.105, 0.073);
    }
    block("darkWood", x, 2.95, 0.13, width + 0.04, 0.087, 0.13);
    block("cream", x, 4.31, 0.22, width + 0.46, 0.15, 0.43);
    block("stone", x, 4.44, 0.21, width + 0.62, 0.13, 0.49);
  }

  function chamberDoorway() {
    const { width, height } = hallDoorOpening;
    const flankWidth = (hallDoorWidth - width) / 2;
    const outerHeight = 4.24;
    const corniceY = 4.31;
    const corniceHeight = 0.15;
    block("walnut", 0, -0.072, -0.56, width, 0.13, 1.22);
    block("velvet", 0, 0, -0.55, width - 0.08, 0.025, 1.17);
    block("plaster", 0, height + 0.11, -0.54, width, 0.22, 1.15);
    block(
      "stone",
      0,
      (outerHeight + height) / 2,
      -0.07,
      hallDoorWidth,
      outerHeight - height,
      0.32,
    );
    block(
      "cream",
      0,
      corniceY,
      0.22,
      hallDoorWidth + 0.46,
      corniceHeight,
      0.43,
    );
    block("stone", 0, 4.44, 0.21, hallDoorWidth + 0.62, 0.13, 0.49);
    block("darkWood", 0, height + 0.045, 0.14, width + 0.24, 0.15, 0.3);
    const plaqueTop =
      hallDoorPlaque.y + (doorwaySignFrameHeight * hallDoorPlaque.scale) / 2;
    const corniceBottom = corniceY - corniceHeight / 2;
    const panelGap = 0.11;
    panel(
      0,
      (plaqueTop + corniceBottom) / 2,
      2 * doorColumnOffset - hallDoorPillars.diameter - 2 * panelGap,
      corniceBottom - plaqueTop - 2 * panelGap,
    );
    for (const side of [-1, 1]) {
      const flankX = (side * (width + flankWidth)) / 2;
      block(
        "redStone",
        flankX,
        height / 2,
        -0.49,
        flankWidth + 0.016,
        height,
        1.2,
      );
      block("cream", flankX, 0.14, 0.16, flankWidth, 0.21, 0.18);
      block("walnut", (side * width) / 2, height / 2, 0.12, 0.12, height, 0.23);
    }
    for (const side of [-1, 1]) {
      const leaf = width / 2 - 0.07;
      origin(side * (width / 2 - 0.05), halfLength, Math.PI / 2 - side * 0.2);
      block("darkWood", -leaf / 2, height / 2, 0, leaf, height, 0.082);
      for (const y of [0.5, 1.48]) {
        block("walnut", -leaf / 2, y, 0, leaf - 0.16, 0.79, 0.13);
        block("darkWood", -leaf / 2, y, 0, leaf - 0.28, 0.65, 0.15);
      }
      shape(
        sphere,
        "bronze",
        -leaf + 0.12,
        0.94,
        side * 0.07,
        0.07,
        0.07,
        0.055,
      );
    }
    origin(0, halfLength, Math.PI);
  }

  function galleryOpening(x: number, radius: number, width: number) {
    const sill = 5.48;
    const spring = 7.36;
    const top = 10.43;
    const sideWidth = (width - 2 * radius) / 2;
    block("gallery", x, 7.83, -1.43, 2 * radius + 0.2, 4.85, 0.16);
    for (const side of [-1, 1]) {
      block("shadow", x + side * radius, 7.8, -0.65, 0.1, 4.8, 1.6);
      block(
        "stone",
        x + side * (radius + sideWidth / 2),
        (sill + top) / 2,
        -0.07,
        sideWidth,
        top - sill,
        0.16,
      );
      block(
        "cream",
        x + side * radius,
        (sill + spring) / 2,
        0.1,
        0.18,
        spring - sill,
        0.42,
      );
      column(x + side * radius * 0.62, 7.59, -0.85, 0.22, sill);
    }
    block("shadow", x, 7.0, -1.32, radius * 0.9, 2.82, 0.13);
    shape(spandrel, "stone", x, spring, 0.014, radius, radius, 1);
    const infillTop = spring + radius * 1.38;
    if (infillTop < top)
      block(
        "stone",
        x,
        (infillTop + top) / 2,
        -0.064,
        radius * 2,
        top - infillTop,
        0.16,
      );
    shape(ring, "cream", x, spring, 0.042, radius * 1.1, radius * 1.1, 0.3);
    shape(bead, "stone", x, spring, 0.355, radius * 1.09, radius * 1.09, 0.07);
    shape(bead, "cream", x, spring, 0.35, radius * 0.99, radius * 0.99, 0.1);
    block("cream", x, spring + radius * 1.07, 0.39, 0.24, 0.3, 0.24);
    block("stone", x, sill - 0.12, -0.55, width, 0.22, 1.66);
    block("cream", x, sill + 0.01, 0.32, 2 * radius + 0.15, 0.12, 0.4);
    block("cream", x, sill + 0.68, 0.32, 2 * radius + 0.19, 0.13, 0.39);
    for (let dx = -radius + 0.13; dx < radius; dx += 0.235) {
      shape(baluster, "cream", x + dx, sill + 0.065, 0.32, 0.145, 0.56, 0.145);
    }
  }

  function niche(x: number, turn: number) {
    const y = 3.77;
    block("gallery", x, y, 0.118, 1.41, 2.44, 0.045);
    shape(sphere, "gallery", x, 4.88, 0.127, 1.42, 1.4, 0.045);
    shape(ring, "cream", x, 4.86, 0.16, 0.81, 0.81, 0.19);
    for (const sign of [-1, 1])
      block("cream", x + sign * 0.75, y, 0.23, 0.13, 2.17, 0.2);
    shape(shaft, "stone", x, 2.63, 0.2, 1.48, 0.27, 1.03);
    block("cream", x, 2.79, 0.23, 1.59, 0.14, 0.96);
    shape(figure, "cream", x, 2.9, 0.43, 1.12, 1.09, 0.95, 0, turn * 0.055);
    shape(
      sphere,
      "cream",
      x - turn * 0.065,
      4.48,
      0.44,
      0.22,
      0.29,
      0.22,
      0,
      turn * 0.12,
    );
    shape(sphere, "cream", x - turn * 0.074, 4.54, 0.39, 0.22, 0.21, 0.25);
    shape(sphere, "cream", x - 0.22, 4.16, 0.44, 0.13, 0.5, 0.14, 0, -0.19);
    shape(sphere, "cream", x + 0.22, 4.13, 0.45, 0.13, 0.48, 0.14, 0, 0.26);
    shape(
      sphere,
      "cream",
      x + turn * 0.13,
      4.02,
      0.54,
      0.12,
      0.4,
      0.14,
      0,
      turn * -1.1,
    );
  }

  block("walnut", 0, -0.12, 0, halfWidth * 2 + 0.4, 0.2, halfLength * 2 + 0.4);
  shape(
    plane,
    "floor",
    0,
    0,
    0,
    halfWidth * 2 + 0.06,
    halfLength * 2 + 0.06,
    1,
    -quarterTurn,
  );
  shape(plane, "carpet", 0, 0.012, 2.32, 3.18, 4.5, 1, -quarterTurn);

  for (const side of [-1, 1]) {
    origin(side * halfWidth, 0, -side * quarterTurn);
    const bayWidth = (halfLength * 2) / 3;
    for (const bay of [-1, 0, 1]) {
      const x = bay * bayWidth;
      const entranceWidth = 3.65;
      for (const sign of [-1, 1]) {
        const flankWidth = (bayWidth - entranceWidth) / 2;
        const offset = (entranceWidth + flankWidth) / 2;
        block(
          "redStone",
          x + sign * offset,
          0.96,
          -0.04,
          flankWidth,
          1.91,
          0.22,
        );
        block("cream", x + sign * offset, 0.16, 0.08, flankWidth, 0.22, 0.27);
        block("stone", x + sign * offset, 3.22, -0.05, flankWidth, 2.64, 0.24);
        column(x + sign * 1.91, 4.22, 0.31, 0.45);
        sconce(x + sign * 2.67, 3.72);
      }
      doorway(x, 3.38, true);
      // Narrow jambs fill the wall between the splayed columns and the timber frames.
      for (const sign of [-1, 1])
        block("shadow", x + sign * 1.76, 2.12, -0.05, 0.17, 4.24, 0.24);
      block("plaster", x, 4.9, -0.01, bayWidth, 0.91, 0.26);
      block("cream", x, 5.06, 0.19, bayWidth, 0.14, 0.38);
      galleryOpening(x, 2.29, bayWidth);
      pier(x - bayWidth / 2 + 0.16, 0.86);
    }
    pier(halfLength - 0.16, 0.86);
    cornice(halfLength * 2);

    origin(0, side * halfLength, side === 1 ? Math.PI : 0);
    const portalWidth = hallDoorWidth;
    if (side === 1) chamberDoorway();
    else doorway(0, portalWidth, true);
    const flankWidth = halfWidth - portalWidth / 2;
    for (const sign of [-1, 1]) {
      const x = sign * (portalWidth / 2 + flankWidth / 2);
      block("redStone", x, 1.01, -0.038, flankWidth, 2.02, 0.23);
      block("cream", x, 0.14, 0.05, flankWidth, 0.23, 0.26);
      block("stone", x, 6.19, -0.03, flankWidth, 8.35, 0.23);
      block("cream", x, 2.06, 0.1, flankWidth, 0.16, 0.32);
      panel(sign * 4.77, 7.65, 1.66, 2.69);
      niche(sign * 4.77, sign);
      pier(sign * 3.01, 0.88);
      pier(sign * 6.59, 0.98);
      column(
        sign *
          (side === 1 ? doorColumnOffset : hallDoorPillars.displaySideOffset),
        4.26,
        hallDoorPillars.depth,
        hallDoorPillars.diameter,
      );
      if (side === -1) {
        block(
          "screenCase",
          sign * hallDoorPillars.displaySideOffset,
          hallTickerMount.y + 0.13,
          hallTickerMount.frontOfPillars - 0.01,
          0.24,
          0.49,
          0.18,
        );
      }
      sconce(sign * 2.5, 3.84);
    }
    block("plaster", 0, 4.89, -0.016, portalWidth, 0.96, 0.22);
    block("cream", 0, 5.1, 0.19, 5.26, 0.14, 0.38);
    galleryOpening(0, 2.14, 5.26);
    if (side === 1) {
      shape(shaft, "bronze", 0, 4.77, 0.17, 0.27, 0.075, 0.27, quarterTurn);
      shape(shaft, "cream", 0, 4.77, 0.215, 0.22, 0.022, 0.22, quarterTurn);
      block("darkWood", 0, 4.8, 0.233, 0.014, 0.075, 0.014);
      shape(box, "darkWood", 0.024, 4.765, 0.233, 0.055, 0.014, 0.014, 0, -0.3);
    }
    cornice(halfWidth * 2);
  }

  origin(0, 0);
  block(
    "plaster",
    0,
    ceilingHeight + 0.24,
    0,
    halfWidth * 2,
    0.24,
    halfLength * 2,
  );
  for (const z of [-4.86, 4.86]) {
    block("cream", 0, ceilingHeight + 0.03, z, 6.88, 0.12, 7.22);
    block("stone", 0, ceilingHeight - 0.033, z, 6.43, 0.1, 6.76);
    block("shadow", 0, ceilingHeight - 0.094, z, 5.96, 0.07, 6.31);
    const paneWidth = 5.76 / 8;
    const paneLength = 6.13 / 9;
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 8; col++) {
        block(
          (row + col * 3) % 7 === 0 ? "skylightShade" : "skylight",
          (col - 3.5) * paneWidth,
          ceilingHeight - 0.146,
          z + (row - 4) * paneLength,
          paneWidth - 0.024,
          0.047,
          paneLength - 0.024,
        );
      }
    }
    for (let col = 0; col <= 8; col++) {
      block(
        "skylightFrame",
        (col - 4) * paneWidth,
        ceilingHeight - 0.18,
        z,
        0.037,
        0.07,
        6.19,
      );
    }
    for (let row = 0; row <= 9; row++) {
      block(
        "skylightFrame",
        0,
        ceilingHeight - 0.18,
        z + (row - 4.5) * paneLength,
        5.8,
        0.07,
        0.035,
      );
    }
  }
  for (const side of [-1, 1]) {
    const x = side * 5.16;
    for (const z of [-8.0, -2.7, 2.7, 8.0]) {
      block("cream", x, ceilingHeight + 0.04, z, 2.37, 0.15, 3.18);
      block("stone", x, ceilingHeight - 0.037, z, 1.98, 0.09, 2.8);
      block("plaster", x, ceilingHeight - 0.095, z, 1.83, 0.055, 2.65);
      shape(shaft, "bronze", x, ceilingHeight - 0.13, z, 0.56, 0.09, 0.56);
      shape(shaft, "bronze", x, ceilingHeight - 0.48, z, 0.038, 0.7, 0.038);
      shape(sphere, "bulb", x, ceilingHeight - 0.93, z, 0.25, 0.29, 0.25);
    }
  }

  function bench(width: number) {
    block("darkWood", 0, 0.36, 0, width, 0.26, 0.64);
    block("burgundy", 0, 0.52, -0.04, width - 0.13, 0.17, 0.58);
    block("darkWood", 0, 0.84, 0.25, width, 0.86, 0.12);
    block("burgundy", 0, 0.92, 0.17, width - 0.15, 0.55, 0.13);
    for (const sign of [-1, 1]) {
      block("walnut", sign * (width / 2 - 0.045), 0.67, -0.02, 0.07, 0.1, 0.61);
      for (const z of [-0.26, 0.25])
        block(
          "darkWood",
          sign * (width / 2 - 0.1),
          0.19,
          z,
          0.085,
          0.36,
          0.085,
        );
    }
  }

  function table(length: number) {
    block("darkWood", 0, 0.76, 0, length, 0.11, 0.82);
    block("burgundy", 0, 0.826, 0, length - 0.07, 0.035, 0.75);
    for (const side of [-1, 1]) {
      for (const z of [-0.3, 0.3]) {
        block(
          "walnut",
          side * (length / 2 - 0.16),
          0.365,
          z,
          0.086,
          0.73,
          0.086,
        );
        block("velvet", 0, 0.7, z, length - 0.26, 0.1, 0.085);
      }
    }
  }

  for (const side of [-1, 1]) {
    origin(side * 4.86, -10.34);
    bench(2.18);
    walk.addBox(side * 4.86, -10.34, 2.18, 0.66);
    origin(side * 4.86, -9.19);
    table(1.15);
    walk.addBox(side * 4.86, -9.19, 1.15, 0.82);
    for (const z of [-4.9, 4.9]) {
      origin(side * 6.35, z, -side * quarterTurn);
      table(2.65);
      walk.addBox(side * 6.35, z, 0.82, 2.65);
      origin(side * 7.02, z, -side * quarterTurn);
      bench(2.42);
    }
    origin(side * 2.72, -10.15, side * 0.23);
    walk.addColumn(side * 2.72, -10.15, 0.22);
    shape(shaft, "bronze", 0, 0.05, 0, 0.44, 0.1, 0.44);
    shape(shaft, "bronze", 0, 1.38, 0, 0.042, 2.74, 0.042);
    shape(sphere, "bronze", 0, 2.77, 0, 0.09, 0.13, 0.09);
    shape(flagCloth, "silk", 0.39, 1.92, 0, 0.92, 1.44, 1);
  }

  // Freestanding display in front of the far doors, between the two flagpoles.
  origin(0, hallDisplayZ);
  block("screenCase", 0, 0.053, 0, 4.7, 0.106, 0.36);
  block("screenCase", 0, 1.363, 0, 4.66, 2.52, 0.11);
  shape(plane, "screen", 0, 1.389, 0.056, 4.61, 2.44, 1);
  walk.addBox(0, hallDisplayZ, 4.7, 0.36);

  for (const [geometry, byFinish] of batches) {
    for (const [finish, instances] of byFinish) {
      const mesh = new THREE.InstancedMesh(
        geometry,
        finishes[finish],
        instances.length,
      );
      instances.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.receiveShadow = true;
      mesh.castShadow =
        ["darkWood", "walnut", "burgundy"].includes(finish) && geometry === box;
      group.add(mesh);
    }
  }

  return {
    group,
    walk,
    setRefreshCaption: display.setRefreshCaption,
    dispose() {
      active = false;
      group.removeFromParent();
      for (const child of group.children)
        if (child instanceof THREE.InstancedMesh) child.dispose();
      for (const geometry of batches.keys()) geometry.dispose();
      for (const material of Object.values(finishes)) material.dispose();
      display.dispose();
      for (const texture of [
        ochreMarble,
        redMarble,
        woodGrain,
        parquet,
        rug,
        flag,
      ])
        texture.dispose();
    },
  };
}
