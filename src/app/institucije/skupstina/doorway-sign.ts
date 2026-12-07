import * as THREE from "three";

const signHeight = 0.45;
export const doorwaySignFrameHeight = signHeight + 0.04;

export function mountDoorwaySign(
  scene: THREE.Scene,
  label: string,
  {
    x = 0,
    y,
    z,
    scale = 1,
    corniceMount = false,
    facing = -1,
    angle = 0,
  }: {
    x?: number;
    y: number;
    z: number;
    scale?: number;
    corniceMount?: boolean;
    facing?: -1 | 1;
    angle?: number;
  },
) {
  const width = 3.16;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = Math.round((canvas.width * signHeight) / width);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Cannot paint a doorway sign");

  const { width: pixels, height: rows } = canvas;
  context.fillStyle = "#533820";
  context.fillRect(0, 0, pixels, rows);
  context.strokeStyle = "#a3834e";
  context.lineWidth = 5;
  context.strokeRect(8, 8, pixels - 16, rows - 16);
  context.fillStyle = "#f3e0b3";
  const fontSize = Math.round(rows * 0.67);
  context.font = `bold ${fontSize}px Georgia, serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  const textLimit = pixels - 48;
  const textWidth = context.measureText(label).width;
  if (textWidth > textLimit) {
    context.font = `bold ${Math.floor((fontSize * textLimit) / textWidth)}px Georgia, serif`;
  }
  context.fillText(label, pixels / 2, rows * 0.52);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const wood = new THREE.MeshStandardMaterial({
    color: 0x523721,
    roughness: 0.83,
  });
  const lettering = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.75,
  });
  const back = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.04, doorwaySignFrameHeight, 0.085),
    wood,
  );
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(width, signHeight),
    lettering,
  );
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = angle + (facing === 1 ? Math.PI : 0);
  group.scale.setScalar(scale);
  back.position.z = 0.043;
  face.rotation.y = Math.PI;
  face.position.z = -0.001;
  group.add(back, face);

  const support = corniceMount
    ? new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.18, signHeight + 0.19, 0.32),
        new THREE.MeshStandardMaterial({ color: 0xe9e3d8, roughness: 0.82 }),
      )
    : undefined;
  if (support) {
    support.position.set(0, 0.066, 0.205);
    group.add(support);
  }
  scene.add(group);

  return {
    width: width * scale,
    height: signHeight * scale,
    position: group.position,
    right: new THREE.Vector3(
      Math.cos(angle),
      0,
      -Math.sin(angle),
    ).multiplyScalar(-facing),
    normal: new THREE.Vector3(
      Math.sin(angle),
      0,
      Math.cos(angle),
    ).multiplyScalar(facing),
    dispose() {
      group.removeFromParent();
      back.geometry.dispose();
      face.geometry.dispose();
      wood.dispose();
      lettering.dispose();
      texture.dispose();
      support?.geometry.dispose();
      support?.material.dispose();
    },
  };
}
