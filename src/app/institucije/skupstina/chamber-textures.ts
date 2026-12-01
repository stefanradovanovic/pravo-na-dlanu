import * as THREE from "three";

function surface(sample: (x: number, y: number) => number) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const pixels = ctx.createImageData(canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const offset = (y * canvas.width + x) * 4;
      const tone = sample(x, y);
      pixels.data.set([tone, tone, tone, 255], offset);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export function timber() {
  return surface((x, y) => {
    const grain =
      x + 5 * Math.sin(y / 85 + x / 41) + 1.4 * Math.sin(y / 63 - x / 9);
    const rings = Math.sin(grain * 0.26 + Math.sin(grain / 13)) * 0.5 + 0.5;
    return (
      228 +
      9 * Math.sin(grain / 8) -
      33 * rings ** 7 +
      5 * Math.sin(grain * 2.3)
    );
  });
}

export function marble() {
  return surface((x, y) => {
    const bands =
      (x + y * 0.53) / 8 +
      1.6 * Math.sin(y / 26 + x / 33) +
      0.27 * Math.sin(x / 4);
    return 217 + 7 * Math.sin(bands / 3) + 23 * Math.abs(Math.sin(bands)) ** 26;
  });
}

// Veined red stone panels between the lower piers.
export function breccia() {
  return surface((x, y) => {
    const fleck = Math.sin(x * 83.1 + y * 97.2) * 43758.5;
    const fold = Math.sin(x / 23 + Math.sin(y / 19)) + Math.sin(y / 13);
    const vein = Math.sin(
      x / 12 - y / 18 + 1.7 * fold + 0.28 * Math.sin((x + y) / 4),
    );
    return (
      211 +
      9 * fold +
      27 * (1 - Math.abs(vein)) ** 7 +
      14 * (fleck - Math.floor(fleck))
    );
  });
}

export function wool() {
  return surface((x, y) => {
    const grain = Math.sin(x * 121.7 + y * 47.3) * 43758.54;
    return (
      219 + (grain - Math.floor(grain)) * 33 + 3 * Math.sin(x * 0.08 + y * 0.12)
    );
  });
}
