import * as THREE from "three";

export function createChamberLcd(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * 400);
  canvas.height = Math.round(height * 400);
  const ink = canvas.getContext("2d");
  if (!ink) throw new Error("Cannot paint the chamber display");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.06, height + 0.06, 0.1),
    new THREE.MeshStandardMaterial({ color: 0x141316 }),
  );
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }),
  );
  screen.position.z = 0.055;
  frame.add(screen);
  frame.visible = false;
  return {
    frame,
    screen,
    canvas,
    ink,
    texture,
    dispose() {
      frame.removeFromParent();
      frame.geometry.dispose();
      frame.material.dispose();
      screen.geometry.dispose();
      screen.material.dispose();
      texture.dispose();
    },
  };
}
