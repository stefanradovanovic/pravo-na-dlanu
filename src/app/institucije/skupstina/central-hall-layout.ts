import { createWalkArea } from "./chamber-walk";
import {
  chamberHallDoorHalfWidth,
  chamberHallDoorHeight,
} from "./chamber-layout";

export const hallHalfWidth = 7.45;
export const hallHalfLength = 11.65;
export const hallDisplayZ = -10.51;
export const hallDoorWidth = 3.57;
export const hallDoorPillars = {
  displaySideOffset: 1.94,
  depth: 0.32,
  diameter: 0.51,
};
export const hallTickerMount = {
  y: 3.27,
  frontOfPillars: hallDoorPillars.depth + hallDoorPillars.diameter / 2,
  width: 2 * hallDoorPillars.displaySideOffset + hallDoorPillars.diameter,
};
export const hallEyeHeight = 1.84;
export const hallStartZ = 10.75;
export const hallExitZ = hallHalfLength + 0.52;
export const hallDoorOpening = {
  z: hallExitZ + 0.14,
  entranceDepth: hallExitZ + 0.14 - hallHalfLength,
  floor: 0,
  width: chamberHallDoorHalfWidth * 2,
  height: chamberHallDoorHeight,
};
export const hallDoorPlaque = {
  y: hallDoorOpening.height + 0.36,
  z: hallHalfLength - 0.14,
  scale: 0.64,
};
export const hallDisplayPlaque = {
  y: 4.77,
  z: -hallDoorPlaque.z,
  scale: hallDoorPlaque.scale,
  facing: 1 as const,
};

export function createHallWalk() {
  const wallClearance = 0.58;
  return createWalkArea(
    (x, z) => {
      if (
        Math.abs(x) > hallHalfWidth - wallClearance ||
        z < -hallHalfLength + wallClearance
      )
        return false;
      if (z <= hallHalfLength - wallClearance) return true;
      return (
        Math.abs(x) < chamberHallDoorHalfWidth - 0.26 && z <= hallExitZ + 0.4
      );
    },
    { x: 0, z: hallStartZ },
  );
}
