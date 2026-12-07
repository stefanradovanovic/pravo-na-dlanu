import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  chamberHallDoorHalfWidth,
  chamberHallDoorHeight,
} from "./chamber-layout";
import {
  assemblyFlagFabric,
  loadAssemblyStateFlag,
} from "./assembly-state-flags";
import { timber } from "./chamber-textures";
import { createWalkArea } from "./chamber-walk";
import { createChamberLcd } from "./chamber-lcd";

const halfWidth = 6;
const entranceWallZ = 3.85;
const roomDepth = 12.7;
const backWallZ = entranceWallZ - roomDepth;
const roomCenterZ = entranceWallZ - roomDepth / 2;
const ceilingHeight = 3.48;
const doorWidth = chamberHallDoorHalfWidth * 2;
const rugWidth = 5.2;
const rugFrontZ = entranceWallZ - 0.74;
const rugBackZ = backWallZ + 1.62;
const rugDepth = rugFrontZ - rugBackZ;
export const officeEyeHeight = 1.66;
export const officeStartingView = {
  maxX: halfWidth - 0.6,
  x: 0.57,
  z: roomCenterZ + 0.8,
  heading: Math.PI / 2,
  pitch: -0.04,
};
export const officeCardLayout = {
  // Preserve the 512px portraits and fine lettering when a card fills the view.
  faceDensity: 4,
  width: 1.08,
  gap: 0.2,
  x: -3.5,
  z: officeStartingView.z,
  yaw: officeStartingView.heading,
};
export const officeTickerMount = {
  width: 4.4,
  x: officeCardLayout.x - 0.24,
  y: 3.01,
  z: officeCardLayout.z,
  yaw: officeStartingView.heading,
};
export const officeDoorOpening = {
  z: entranceWallZ + 0.32,
  entranceDepth: 0.32,
  floor: 0,
  width: doorWidth,
  height: chamberHallDoorHeight,
};

function surface(
  width: number,
  height: number,
  draw: (ink: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ink = canvas.getContext("2d");
  if (!ink) throw new Error("Cannot paint the President’s Office");
  draw(ink);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function parquet() {
  const width = 1024;
  const height = Math.round((width * (roomDepth + 0.6)) / (2 * halfWidth));
  const rows = Math.ceil(Math.hypot(width / 2, height / 2) / 12) + 4;
  return surface(width, height, (ink) => {
    ink.translate(width / 2, height / 2);
    ink.rotate(Math.PI / 4);
    function plank(x: number, y: number, turn: boolean) {
      const grain = Math.sin(x * 74.3 + y * 122.4) * 3284.7;
      const tone = grain - Math.floor(grain);
      ink.save();
      ink.translate(x, turn ? y + 48 : y);
      if (turn) ink.rotate(-Math.PI / 2);
      ink.fillStyle = `hsl(${32 + tone * 6} 48% ${39 + tone * 18}%)`;
      ink.fillRect(0, 0, 48, 12);
      ink.fillStyle = "#51311950";
      ink.fillRect(0, 0, 48, 0.8);
      ink.fillRect(0, 0, 0.8, 12);
      ink.fillStyle = "#f9d39645";
      ink.fillRect(1, 2 + tone * 5, 44, 0.7);
      ink.fillRect(9, 9, 35, 0.45);
      ink.restore();
    }
    for (let row = -rows; row < rows; row++) {
      for (let column = -18; column < 18; column++) {
        const across = (column * 8 + row) * 12;
        plank(across, row * 12, false);
        plank(across + 48, (row - 3) * 12, true);
      }
    }
  });
}

function rug() {
  const height = Math.round((512 * rugDepth) / rugWidth);
  return surface(512, height, (ink) => {
    ink.fillStyle = "#243d3a";
    ink.fillRect(0, 0, 512, height);
    ink.fillStyle = "#c0ac82";
    ink.fillRect(49, 49, 414, height - 98);
    for (const [inset, color] of [
      [7, "#ba9a66"],
      [15, "#8c997c"],
      [39, "#a77b5a"],
      [47, "#d3c29d"],
    ] as const) {
      ink.strokeStyle = color;
      ink.lineWidth = 3;
      ink.strokeRect(inset, inset, 512 - 2 * inset, height - 2 * inset);
    }
    function motif(x: number, y: number, size: number, color: string) {
      ink.beginPath();
      ink.moveTo(x, y - size);
      ink.lineTo(x + size * 0.68, y);
      ink.lineTo(x, y + size);
      ink.lineTo(x - size * 0.68, y);
      ink.closePath();
      ink.fillStyle = color;
      ink.fill();
    }
    for (let y = 66, row = 0; y < height - 59; y += 15, row++)
      for (let x = 65 + (row % 2) * 8; x < 451; x += 16) {
        motif(x, y, 5.5, "#52685b");
        motif(x, y, 2, "#8f6346");
      }
    for (let y = 44; y < height - 43; y += 17)
      for (const x of [27, 485]) motif(x, y, 7, "#bba177");
    for (let x = 44; x < 484; x += 17)
      for (const y of [27, height - 27]) motif(x, y, 7, "#bba177");
  });
}

function leadedGlass() {
  return surface(256, 512, (ink) => {
    const daylight = ink.createLinearGradient(0, 0, 256, 512);
    daylight.addColorStop(0, "#fff8df");
    daylight.addColorStop(1, "#a8b5a4");
    ink.fillStyle = daylight;
    ink.fillRect(0, 0, 256, 512);
    ink.lineWidth = 2.4;
    ink.strokeStyle = "#545747";
    for (let x = -384; x < 640; x += 48) {
      ink.beginPath();
      ink.moveTo(x, 0);
      ink.lineTo(x + 256, 512);
      ink.moveTo(x, 0);
      ink.lineTo(x - 256, 512);
      ink.stroke();
    }
  });
}

function landscape() {
  return surface(256, 168, (ink) => {
    ink.fillStyle = "#bfb297";
    ink.fillRect(0, 0, 256, 168);
    function hill(color: string, left: number, ridge: number, right: number) {
      ink.fillStyle = color;
      ink.beginPath();
      ink.moveTo(0, left);
      ink.bezierCurveTo(86, ridge, 143, left, 256, right);
      ink.lineTo(256, 168);
      ink.lineTo(0, 168);
      ink.fill();
    }
    hill("#82927d", 85, 22, 74);
    hill("#6a7755", 91, 64, 103);
    hill("#a68b50", 111, 146, 93);
    hill("#8c8851", 141, 121, 135);
    for (let i = 0; i < 1200; i++) {
      const x = (i * 137) % 256;
      const y = (i * 107) % 168;
      ink.fillStyle = i % 2 ? "#231b1911" : "#fffed919";
      ink.fillRect(x, y, 2 + (i % 5), 1);
    }
  });
}

function mountRefreshDisplay(scene: THREE.Scene, requestDraw: () => void) {
  const { x, y, z, yaw } = officeTickerMount;
  const lcd = createChamberLcd(officeTickerMount.width * 0.6, 0.28);
  const { frame, canvas, ink, texture } = lcd;
  frame.position.set(x - 0.055, y - 0.56, z);
  frame.rotation.y = yaw;
  scene.add(frame);

  return {
    dispose: lcd.dispose,
    setTimer(timer: string | null) {
      frame.visible = !!timer;
      if (timer) {
        ink.fillStyle = "#100609";
        ink.fillRect(0, 0, canvas.width, canvas.height);
        ink.textBaseline = "middle";
        ink.textAlign = "left";
        ink.font = "600 65px Arial, sans-serif";
        ink.fillStyle = "#efaaa4";
        ink.fillText("ПРЕСЕК ГЛАСАЊА", 40, 59, 668);
        ink.textAlign = "right";
        ink.font = "bold 86px monospace";
        ink.fillStyle = "#ff514b";
        ink.fillText(timer, canvas.width - 40, 58, 288);
        texture.needsUpdate = true;
      }
      requestDraw();
    },
  };
}

export function buildPresidentsOffice(requestDraw: () => void) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x343028);
  scene.add(new THREE.HemisphereLight(0xfff1d9, 0x988777, 1.8));
  const daylight = new THREE.DirectionalLight(0xfff2d5, 1.55);
  daylight.position.set(-4.8, 3.8, 2);
  scene.add(daylight);
  const fill = new THREE.DirectionalLight(0xffdec2, 0.56);
  fill.position.set(2.2, 2.8, 3.7);
  scene.add(fill);

  const textures = new Set<THREE.Texture>();
  function trackTexture(texture: THREE.Texture) {
    textures.add(texture);
    return texture;
  }
  const refreshDisplay = mountRefreshDisplay(scene, requestDraw);
  const woodgrain = trackTexture(timber());
  const standard = (
    color: number,
    map: THREE.Texture | null = null,
    roughness = 0.77,
  ) => new THREE.MeshStandardMaterial({ color, map, roughness });
  const walnut = standard(0x603b26, woodgrain, 0.53);
  const darkWood = standard(0x3d261b, woodgrain, 0.66);
  const trim = standard(0x805435, woodgrain, 0.56);
  const shadow = standard(0x332218);
  const plaster = standard(0xd4c1a2);
  const brass = standard(0xae8041, null, 0.36);
  const leather = standard(0x643c34, null, 0.49);
  const velvet = standard(0x999b83);
  const black = standard(0x262824);
  const paper = standard(0xe3d7b6);
  const amber = new THREE.MeshStandardMaterial({
    color: 0xf0cb80,
    emissive: 0xffba61,
    emissiveIntensity: 0.76,
  });
  const green = new THREE.MeshStandardMaterial({
    color: 0x1b7b47,
    emissive: 0x276847,
    emissiveIntensity: 0.31,
    roughness: 0.32,
  });
  const boxGeometry = new THREE.BoxGeometry();
  const cushionGeometry = new RoundedBoxGeometry(1, 1, 1, 2, 0.18);
  const cylinderGeometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
  const legGeometry = new THREE.LatheGeometry(
    [
      [0, 0],
      [0.19, 0],
      [0.21, 0.08],
      [0.12, 0.15],
      [0.09, 0.39],
      [0.18, 0.58],
      [0.17, 0.76],
      [0.24, 0.88],
      [0.24, 1],
    ].map(([radius, height]) => new THREE.Vector2(radius, height)),
    10,
  );
  const planeGeometry = new THREE.PlaneGeometry();
  const contactShade = new THREE.MeshBasicMaterial({
    map: trackTexture(
      surface(96, 96, (ink) => {
        const gradient = ink.createRadialGradient(48, 48, 5, 48, 48, 47);
        gradient.addColorStop(0, "#241a1399");
        gradient.addColorStop(0.55, "#241a1366");
        gradient.addColorStop(1, "#241a1300");
        ink.fillStyle = gradient;
        ink.fillRect(0, 0, 96, 96);
      }),
    ),
    transparent: true,
    depthWrite: false,
  });
  const boxes = new Map<THREE.Material, THREE.Matrix4[]>();
  const transform = new THREE.Object3D();
  const walk = createWalkArea(
    (x, z) => {
      if (Math.abs(x) > halfWidth - 0.31 || z < backWallZ + 0.35) return false;
      return (
        z <= entranceWallZ - 0.31 ||
        (Math.abs(x) < doorWidth / 2 - 0.24 && z <= officeDoorOpening.z + 0.2)
      );
    },
    { x: 0, z: entranceWallZ - 0.77 },
  );

  function box(
    finish: THREE.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    turn = 0,
  ) {
    transform.position.set(x, y, z);
    transform.scale.set(w, h, d);
    transform.rotation.set(0, turn, 0);
    transform.updateMatrix();
    const instances = boxes.get(finish);
    if (instances) instances.push(transform.matrix.clone());
    else boxes.set(finish, [transform.matrix.clone()]);
  }

  function shape(
    geometry: THREE.BufferGeometry,
    finish: THREE.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    parent: THREE.Object3D = scene,
  ) {
    const mesh = new THREE.Mesh(geometry, finish);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }

  function shadeBelow(
    x: number,
    z: number,
    width: number,
    depth: number,
    yaw = 0,
  ) {
    shape(
      planeGeometry,
      contactShade,
      x,
      0.02,
      z,
      width,
      depth,
      1,
    ).rotation.set(-Math.PI / 2, 0, yaw);
  }

  const width = halfWidth * 2;
  shape(
    planeGeometry,
    standard(0xffffff, trackTexture(parquet()), 0.62),
    0,
    0.003,
    roomCenterZ,
    width,
    roomDepth + 0.6,
    1,
  ).rotation.x = -Math.PI / 2;
  shape(
    planeGeometry,
    standard(0xffffff, trackTexture(rug())),
    0,
    0.013,
    (rugFrontZ + rugBackZ) / 2,
    rugWidth,
    rugDepth,
    1,
  ).rotation.x = -Math.PI / 2;
  box(plaster, 0, ceilingHeight / 2, backWallZ, width, ceilingHeight, 0.17);
  box(plaster, 0, ceilingHeight + 0.1, roomCenterZ, width, 0.2, roomDepth);
  const panelCount = Math.round(roomDepth / 1.3);
  const panelWidth = roomDepth / panelCount;
  for (const side of [-1, 1]) {
    box(
      plaster,
      side * halfWidth,
      ceilingHeight / 2,
      roomCenterZ,
      0.17,
      ceilingHeight,
      roomDepth,
    );
    box(
      walnut,
      side * halfWidth * 0.985,
      0.51,
      roomCenterZ,
      0.13,
      1.02,
      roomDepth,
    );
    box(
      trim,
      side * (halfWidth - 0.14),
      1.03,
      roomCenterZ,
      0.13,
      0.07,
      roomDepth,
    );
    box(
      trim,
      side * (halfWidth - 0.13),
      3.27,
      roomCenterZ,
      0.13,
      0.15,
      roomDepth,
    );
    for (let panel = 0; panel < panelCount; panel++) {
      const z = backWallZ + (panel + 0.5) * panelWidth;
      box(
        darkWood,
        side * (halfWidth - 0.12),
        0.52,
        z,
        0.05,
        0.79,
        panelWidth - 0.16,
      );
      box(
        walnut,
        side * (halfWidth - 0.153),
        0.52,
        z,
        0.055,
        0.66,
        panelWidth - 0.29,
      );
    }
    const rearPanelWidth = halfWidth - doorWidth / 2;
    const rearPanelX = (side * (halfWidth + doorWidth / 2)) / 2;
    box(
      plaster,
      rearPanelX,
      ceilingHeight / 2,
      entranceWallZ,
      rearPanelWidth,
      ceilingHeight,
      0.2,
    );
    box(
      walnut,
      rearPanelX,
      0.51,
      entranceWallZ - 0.12,
      rearPanelWidth,
      1.02,
      0.14,
    );
    box(
      darkWood,
      side * (doorWidth / 2 + 0.03),
      chamberHallDoorHeight / 2,
      entranceWallZ + 0.09,
      0.15,
      chamberHallDoorHeight,
      0.56,
    );
    box(
      trim,
      side * (doorWidth / 2 + 0.1),
      chamberHallDoorHeight / 2,
      entranceWallZ - 0.105,
      0.085,
      chamberHallDoorHeight + 0.08,
      0.09,
    );
  }
  const lintelHeight = ceilingHeight - chamberHallDoorHeight;
  box(
    plaster,
    0,
    chamberHallDoorHeight + lintelHeight / 2,
    entranceWallZ,
    doorWidth,
    lintelHeight,
    0.2,
  );
  box(
    darkWood,
    0,
    chamberHallDoorHeight + 0.08,
    entranceWallZ + 0.08,
    doorWidth + 0.28,
    0.16,
    0.56,
  );

  for (let x = -halfWidth + 0.23; x <= halfWidth - 0.22; x += 0.49)
    box(darkWood, x, 3.396, roomCenterZ, 0.059, 0.11, roomDepth);
  for (let z = backWallZ + 0.23; z < entranceWallZ - 0.2; z += 0.48)
    box(walnut, 0, 3.402, z, width, 0.13, 0.064);
  for (const x of [-halfWidth * 0.52, 0, halfWidth * 0.52])
    for (const z of [
      backWallZ + 2.61,
      roomCenterZ + 0.1,
      entranceWallZ - 2.43,
    ]) {
      box(trim, x, 3.44, z, 1.64, 0.13, 0.83);
      for (const offset of [-0.51, 0, 0.51])
        box(amber, x + offset, 3.367, z, 0.46, 0.027, 0.72);
    }

  const panes = new THREE.MeshStandardMaterial({
    map: trackTexture(leadedGlass()),
    emissive: 0xe5dbb7,
    emissiveIntensity: 0.38,
  });
  const firstWindowZ = backWallZ + 1.87;
  const lastWindowZ = entranceWallZ - 1.13;
  const windowIntervals = Math.round((lastWindowZ - firstWindowZ) / 2.7);
  for (let i = 0; i <= windowIntervals; i++) {
    const z = THREE.MathUtils.lerp(
      firstWindowZ,
      lastWindowZ,
      i / windowIntervals,
    );
    box(darkWood, -halfWidth + 0.165, 1.93, z, 0.17, 2.61, 1.87);
    for (const offset of [-0.43, 0.43])
      shape(
        planeGeometry,
        panes,
        -halfWidth + 0.262,
        1.93,
        z + offset,
        0.77,
        2.36,
        1,
      ).rotation.y = Math.PI / 2;
    box(trim, -halfWidth + 0.3, 1.21, z, 0.055, 0.052, 1.67);
    box(darkWood, -halfWidth + 0.3, 0.665, z, 0.22, 0.1, 1.92);
  }

  const bookCovers = [
    0x364f44, 0x4c2b26, 0x26374a, 0x65513a, 0x584c42, 0x843e32,
  ].map((color) => standard(color));
  const bookcaseZ = backWallZ + 0.31;
  const bookcaseWidth = 11.34;
  const bookcaseBays = [-4.96, -3.72, -2.48, -1.24, 0, 1.24, 2.48, 3.72, 4.96];
  for (const [bay, x] of bookcaseBays.entries()) {
    const z = bookcaseZ;
    box(shadow, x, 1.66, z - 0.18, 1.3, 3.32, 0.14);
    box(walnut, x - 0.62, 1.66, z, 0.095, 3.32, 0.55);
    box(trim, x + 0.61, 1.66, z, 0.08, 3.32, 0.57);
    box(walnut, x, 0.48, z, 1.15, 0.93, 0.58);
    box(darkWood, x, 0.52, z + 0.304, 1.0, 0.66, 0.045);
    box(walnut, x, 0.52, z + 0.337, 0.89, 0.56, 0.065);
    box(brass, x + 0.33, 0.6, z + 0.382, 0.024, 0.09, 0.035);
    const tiers = x === 0 ? [0.93, 2.7, 3.23] : [0.93, 1.48, 2.03, 2.59, 3.23];
    for (const [tier, shelf] of tiers.entries()) {
      box(walnut, x, shelf, z, 1.23, 0.075, 0.57);
      if (tier === tiers.length - 1 || (x === 0 && tier === 0)) continue;
      for (let i = 0, offset = -0.53; offset < 0.46; i++) {
        const slot = bay * 13 + tier * 7 + i;
        const w = 0.049 + (slot % 7) * 0.008;
        const h = 0.25 + ((slot * 11) % 17) * 0.012;
        const front = z + 0.19 - (slot % 4) * 0.012;
        box(
          bookCovers[slot % bookCovers.length],
          x + offset + w / 2,
          shelf + 0.035 + h / 2,
          front - 0.12,
          w,
          h,
          0.24,
        );
        for (const band of [0.075, h - 0.062])
          box(
            brass,
            x + offset + w / 2,
            shelf + band,
            front + 0.001,
            w * 0.75,
            0.008,
            0.004,
          );
        offset += w + 0.012 + (slot % 8 === 0 ? 0.08 : 0);
      }
    }
  }
  box(trim, 0, 3.267, bookcaseZ + 0.08, bookcaseWidth, 0.13, 0.68);
  const painting = standard(0xffffff, trackTexture(landscape()));
  box(darkWood, 0, 1.99, bookcaseZ - 0.025, 0.96, 0.73, 0.11);
  box(brass, 0, 1.99, bookcaseZ + 0.038, 0.86, 0.63, 0.067);
  shape(planeGeometry, painting, 0, 1.99, bookcaseZ + 0.076, 0.78, 0.54, 1);
  box(brass, 0, 2.49, bookcaseZ + 0.11, 0.49, 0.062, 0.17);
  box(amber, 0, 2.461, bookcaseZ + 0.126, 0.44, 0.027, 0.1);
  const pictureLight = new THREE.PointLight(0xffb158, 2.8, 2.3, 2);
  pictureLight.position.set(0, 2.37, bookcaseZ + 0.39);
  scene.add(pictureLight);
  walk.addBox(0, bookcaseZ - 0.01, bookcaseWidth, 0.61);

  function legs(
    x: number,
    y: number,
    z: number,
    width: number,
    depth: number,
    height: number,
    heavy = false,
  ) {
    for (const side of [-1, 1])
      for (const end of [-1, 1])
        shape(
          legGeometry,
          darkWood,
          x + (side * width) / 2,
          y,
          z + (end * depth) / 2,
          heavy ? 0.54 : 0.3,
          height,
          heavy ? 0.54 : 0.3,
        );
  }

  const deskZ = backWallZ + 2.43;
  const deskWidth = 3.48;
  const deskDepth = 1.54;
  const deskFront = deskZ + deskDepth / 2;
  const deskPanelWidth = deskWidth / 3 - 0.22;
  const panelSpacing = deskPanelWidth + 0.14;
  box(darkWood, 0, 0.84, deskZ, deskWidth, 0.16, deskDepth);
  box(walnut, 0, 0.926, deskZ, deskWidth - 0.07, 0.052, deskDepth - 0.06);
  box(walnut, 0, 0.633, deskZ, deskWidth - 0.24, 0.27, deskDepth - 0.18);
  for (const x of [-panelSpacing, 0, panelSpacing]) {
    box(darkWood, x, 0.65, deskFront - 0.08, deskPanelWidth, 0.23, 0.065);
    box(trim, x, 0.65, deskFront - 0.04, deskPanelWidth - 0.11, 0.157, 0.04);
    box(walnut, x, 0.65, deskFront - 0.01, deskPanelWidth - 0.16, 0.109, 0.029);
  }
  legs(0, 0, deskZ, deskWidth - 0.55, deskDepth - 0.41, 0.71, true);
  walk.addBox(0, deskZ, deskWidth, deskDepth);
  shadeBelow(0, deskZ, deskWidth + 0.67, deskDepth + 0.53);
  box(leather, -0.26, 0.966, deskZ - 0.18, 0.74, 0.025, 0.53);
  box(paper, -0.35, 0.986, deskZ - 0.16, 0.38, 0.012, 0.31, 0.13);
  box(black, -0.4, 1.0, deskZ - 0.03, 0.14, 0.012, 0.013, 0.65 - Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const x = -0.92 - i * 0.065;
    box(bookCovers[2], x, 1.07, deskZ + 0.37, 0.061, 0.23, 0.23);
    box(brass, x, 1.003, deskZ + 0.485, 0.046, 0.012, 0.008);
  }
  box(leather, 0.36, 0.973, deskZ - 0.14, 0.47, 0.05, 0.35, -0.15);

  const lampX = 1.12;
  const lampZ = deskZ + 0.27;
  shape(cylinderGeometry, brass, lampX, 0.975, lampZ, 0.22, 0.05, 0.22);
  shape(cylinderGeometry, brass, lampX, 1.13, lampZ, 0.033, 0.33, 0.033);
  shape(cushionGeometry, green, lampX, 1.3, lampZ, 0.43, 0.13, 0.25);
  box(amber, lampX, 1.237, lampZ, 0.34, 0.018, 0.18);
  const deskLight = new THREE.PointLight(0xffdd9c, 1.12, 1.45, 2);
  deskLight.position.set(lampX, 1.22, lampZ + 0.12);
  scene.add(deskLight);

  function seat(
    x: number,
    z: number,
    width: number,
    depth: number,
    yaw: number,
    upholstery: THREE.Material,
    highBack = false,
  ) {
    shadeBelow(x, z, width + 0.32, depth + 0.42, yaw);
    const chair = new THREE.Group();
    chair.position.set(x, 0, z);
    chair.rotation.y = yaw;
    scene.add(chair);
    const cushion = (
      material: THREE.Material,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
    ) => shape(cushionGeometry, material, x, y, z, w, h, d, chair);
    cushion(darkWood, 0, 0.37, 0, width, 0.21, depth);
    cushion(upholstery, 0, 0.49, 0.032, width - 0.14, 0.18, depth - 0.14);
    cushion(
      darkWood,
      0,
      highBack ? 0.94 : 0.83,
      -depth * 0.38,
      width,
      highBack ? 0.87 : 0.56,
      0.17,
    ).rotation.x = -0.12;
    cushion(
      upholstery,
      0,
      highBack ? 0.96 : 0.85,
      -depth * 0.3,
      width - 0.13,
      highBack ? 0.73 : 0.45,
      0.19,
    ).rotation.x = -0.12;
    for (const side of [-1, 1]) {
      const arm = side * (width / 2 - 0.045);
      cushion(darkWood, arm, 0.67, 0.03, 0.105, 0.12, depth * 0.86);
      cushion(upholstery, arm, 0.71, -0.01, 0.141, 0.1, depth * 0.73);
      for (const end of [-1, 1])
        shape(
          legGeometry,
          darkWood,
          side * (width / 2 - 0.11),
          0,
          end * (depth / 2 - 0.13),
          0.28,
          0.39,
          0.28,
          chair,
        );
    }
    walk.addBox(
      x,
      z,
      Math.abs(Math.cos(yaw)) * width + Math.abs(Math.sin(yaw)) * depth,
      Math.abs(Math.sin(yaw)) * width + Math.abs(Math.cos(yaw)) * depth,
    );
  }
  const deskChairZ = deskZ - 1.12;
  seat(0, deskChairZ, 0.7, 0.71, 0, leather, true);
  const seatingZ = officeCardLayout.z;
  const faceCandidates = -Math.PI / 2;
  const armchairX = halfWidth - 0.99;
  seat(halfWidth - 0.6, seatingZ, 1.85, 0.77, faceCandidates, velvet);
  seat(armchairX, seatingZ - 1.6, 0.79, 0.74, faceCandidates + 0.68, velvet);
  seat(armchairX, seatingZ + 1.6, 0.82, 0.74, faceCandidates - 0.68, velvet);
  seat(halfWidth - 0.87, 1.49, 0.89, 0.86, faceCandidates, leather);

  const coffeeTableX = halfWidth - 1.62;
  box(darkWood, coffeeTableX, 0.48, seatingZ, 0.68, 0.105, 1.62);
  box(walnut, coffeeTableX, 0.539, seatingZ, 0.65, 0.032, 1.59);
  legs(coffeeTableX, 0, seatingZ, 0.48, 1.36, 0.48);
  walk.addBox(coffeeTableX, seatingZ, 0.68, 1.62);
  shadeBelow(coffeeTableX, seatingZ, 0.99, 1.88);
  box(
    bookCovers[0],
    coffeeTableX + 0.01,
    0.574,
    seatingZ + 0.24,
    0.31,
    0.038,
    0.23,
    faceCandidates - 0.23,
  );
  box(
    paper,
    coffeeTableX + 0.01,
    0.58,
    seatingZ + 0.25,
    0.26,
    0.022,
    0.241,
    faceCandidates - 0.23,
  );

  const floorLampX = halfWidth - 0.74;
  const floorLampZ = seatingZ - 2.6;
  const shadeGeometry = new THREE.CylinderGeometry(
    0.21,
    0.37,
    0.37,
    32,
    1,
    true,
  );
  shape(
    shadeGeometry,
    new THREE.MeshStandardMaterial({
      color: 0xf2d5a0,
      emissive: 0xffc976,
      emissiveIntensity: 0.64,
      side: THREE.DoubleSide,
    }),
    floorLampX,
    1.8,
    floorLampZ,
    1,
    1,
    1,
  );
  shape(
    cylinderGeometry,
    brass,
    floorLampX,
    1.64,
    floorLampZ,
    0.039,
    0.3,
    0.039,
  );
  for (const angle of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
    const foot = new THREE.Vector3(
      floorLampX + Math.sin(angle) * 0.36,
      0.055,
      floorLampZ + Math.cos(angle) * 0.36,
    );
    const axis = new THREE.Vector3(floorLampX, 1.63, floorLampZ).sub(foot);
    const middle = foot.addScaledVector(axis, 0.5);
    shape(
      cylinderGeometry,
      darkWood,
      middle.x,
      middle.y,
      middle.z,
      0.066,
      axis.length(),
      0.066,
    ).quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      axis.normalize(),
    );
  }
  walk.addColumn(floorLampX, floorLampZ, 0.38);
  const floorLamp = new THREE.PointLight(0xffba70, 8, 3.5, 2);
  floorLamp.position.set(floorLampX, 1.63, floorLampZ);
  scene.add(floorLamp);

  const { texture: flag, silk } = loadAssemblyStateFlag(requestDraw);
  trackTexture(flag);
  const flagBrass = standard(0xb99763);
  const flagFinial = new THREE.SphereGeometry(0.5, 16, 12);
  const poleZ = deskChairZ - 0.44;
  const fabricScale = 0.84;
  for (const side of [-1, 1]) {
    const x = side * 1.6;
    shadeBelow(x, poleZ, 0.65, 0.65);
    shape(cylinderGeometry, flagBrass, x, 0.052, poleZ, 0.44, 0.104, 0.44);
    shape(cylinderGeometry, flagBrass, x, 1.54, poleZ, 0.042, 3.02, 0.042);
    shape(flagFinial, flagBrass, x, 3.08, poleZ, 0.08, 0.126, 0.08);
    shape(
      assemblyFlagFabric(side),
      silk,
      x,
      3,
      poleZ,
      fabricScale,
      fabricScale,
      fabricScale,
    );
    walk.addColumn(x, poleZ, 0.22);
  }

  for (const [material, matrices] of boxes) {
    const mesh = new THREE.InstancedMesh(
      boxGeometry,
      material,
      matrices.length,
    );
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    scene.add(mesh);
  }
  return {
    scene,
    walk,
    setRefreshTimer: refreshDisplay.setTimer,
    dispose() {
      refreshDisplay.dispose();
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        if (object instanceof THREE.InstancedMesh) object.dispose();
        geometries.add(object.geometry);
        materials.add(object.material);
      });
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      for (const texture of textures) texture.dispose();
    },
  };
}
