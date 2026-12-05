import * as THREE from "three";

export function createPlaneOverlayProjection() {
  const worldToPixels = new THREE.Matrix4();
  const localToWorld = new THREE.Matrix4();
  const transform = new THREE.Matrix4();
  const normal = new THREE.Vector3(0, 0, 1);

  return {
    setViewport(viewProjection: THREE.Matrix4, width: number, height: number) {
      // Convert clip coordinates to CSS pixels and keep W for perspective.
      worldToPixels
        .set(
          width / 2,
          0,
          0,
          width / 2,
          0,
          -height / 2,
          0,
          height / 2,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          1,
        )
        .multiply(viewProjection);
    },
    cssTransform(
      topLeft: THREE.Vector3,
      across: THREE.Vector3,
      down: THREE.Vector3,
    ) {
      localToWorld.makeBasis(across, down, normal).setPosition(topLeft);
      transform.multiplyMatrices(worldToPixels, localToWorld);
      transform.elements[10] = 1;
      return `matrix3d(${transform.elements.join(",")})`;
    },
  };
}
