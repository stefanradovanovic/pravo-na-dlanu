import * as THREE from "three";

export function loadAssemblyStateFlag(redraw: () => void) {
  const texture = new THREE.TextureLoader().load(
    "/assembly/state-flag.webp",
    redraw,
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  const silk = new THREE.MeshStandardMaterial({
    map: texture,
    side: THREE.DoubleSide,
    roughness: 0.87,
  });
  return { texture, silk };
}

export function assemblyFlagFabric(side: number) {
  const fabric = new THREE.PlaneGeometry(1, 1, 24, 16);
  const { position, uv } = fabric.attributes;
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i);
    const fall = 1 - uv.getY(i);
    const spread = 0.44 + 0.41 * fall;
    position.setXYZ(
      i,
      side * (u * spread + 0.09 * fall),
      -1.83 * fall - u * 0.77,
      Math.sin(u * Math.PI * 4.5 + fall * 1.3) * (0.055 + fall * 0.105) +
        fall * 0.12,
    );
  }
  fabric.computeVertexNormals();
  return fabric;
}
