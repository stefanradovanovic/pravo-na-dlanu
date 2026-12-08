import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { createDoorwayView } from "../src/app/institucije/skupstina/doorway-view";

test("an off-center doorway culls nearby scenery without shifting the room", () => {
  const camera = new THREE.PerspectiveCamera(90, 0.5, 0.1, 100);
  camera.lookAt(0, 0, 1);
  let target: THREE.WebGLRenderTarget | null = null;
  let rendered = false;
  const renderer = {
    shadowMap: { enabled: true },
    getDrawingBufferSize: (size: THREE.Vector2) => size.set(400, 800),
    getRenderTarget: () => target,
    setRenderTarget: (next: THREE.WebGLRenderTarget | null) => (target = next),
    render(_: THREE.Scene, view: THREE.PerspectiveCamera) {
      rendered = true;
      view.updateMatrixWorld();
      const outside = new THREE.Vector3(-2, 0, 8);
      assert.ok(Math.abs(outside.clone().project(camera).x) < 1);
      assert.ok(Math.abs(outside.project(view).x) > 1);

      const point = new THREE.Vector3(2, 1, 8);
      const full = point.clone().project(camera);
      const cropped = point.clone().project(view);
      const rect = target!.viewport;
      assert.ok(
        Math.abs(rect.x + ((cropped.x + 1) * rect.z) / 2 - (full.x + 1) * 200) <
          1e-6,
      );
      assert.ok(
        Math.abs(rect.y + ((cropped.y + 1) * rect.w) / 2 - (full.y + 1) * 400) <
          1e-6,
      );
      assert.ok(cropped.unproject(view).distanceTo(point) < 1e-6);
    },
  };
  const doorway = createDoorwayView(renderer as unknown as THREE.WebGLRenderer);
  const opening = {
    x: 1,
    z: 4,
    floor: 0,
    width: 1,
    height: 2,
    entranceDepth: 0,
  };
  const source = doorway.attach(new THREE.Scene(), opening);
  const destination = doorway.attach(new THREE.Scene(), {
    ...opening,
    angle: Math.PI,
  });
  doorway.update(camera, source, () => destination);
  assert.ok(rendered);
  doorway.dispose();
});
