import * as THREE from "three";
import { createChamberLcd } from "./chamber-lcd";

const signHeight = 0.4;
export const doorwaySignFrameHeight = signHeight + 0.06;

export function mountVotingSign(
  scene: THREE.Scene,
  label: string,
  {
    x = 0,
    y = 4.035,
    z,
    angle = 0,
    scale = 1,
  }: { x?: number; y?: number; z: number; angle?: number; scale?: number },
) {
  const width = 3.16;
  const height = signHeight;
  const lcd = createChamberLcd(width, height);
  const { frame, screen, canvas, ink } = lcd;
  frame.rotation.y = angle + Math.PI;
  frame.position.set(x, y, z);
  frame.scale.setScalar(scale);
  frame.visible = true;
  scene.add(frame);

  ink.fillStyle = "#000";
  ink.fillRect(0, 0, canvas.width, canvas.height);
  ink.fillStyle = "#fff";
  ink.font = "bold 100px Arial, sans-serif";
  ink.textAlign = "center";
  ink.textBaseline = "middle";
  ink.fillText(
    label,
    canvas.width / 2,
    canvas.height / 2 + 4,
    canvas.width - 76,
  );

  function setOpen(open: boolean) {
    screen.material.color.setHex(open ? 0x55f58b : 0xff514b);
  }
  setOpen(false);
  return {
    position: frame.position,
    width: (width + 0.06) * scale,
    height: doorwaySignFrameHeight * scale,
    right: new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle)),
    normal: new THREE.Vector3(-Math.sin(angle), 0, -Math.cos(angle)),
    setOpen,
    dispose: lcd.dispose,
  };
}
