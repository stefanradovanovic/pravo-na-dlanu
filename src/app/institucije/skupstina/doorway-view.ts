import * as THREE from "three";

type DoorOpening = {
  z: number;
  entranceZ: number;
  floor: number;
  width: number;
  height: number;
};

type Room = {
  scene: THREE.Scene;
  opening: DoorOpening;
  window: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
};

export function positionAcrossDoor(
  position: THREE.Vector3,
  from: DoorOpening,
  to: DoorOpening,
  result: THREE.Vector3,
) {
  result.set(
    -position.x,
    position.y - from.floor + to.floor,
    from.z + to.z - position.z,
  );
}

export function createDoorwayView(renderer: THREE.WebGLRenderer) {
  const buffer = new THREE.WebGLRenderTarget(1, 1);
  buffer.scissorTest = true;
  const viewport = new THREE.Vector2();
  const geometry = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      doorwayView: { value: buffer.texture },
      viewport: { value: viewport },
    },
    vertexShader: /* glsl */ `
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D doorwayView;
      uniform vec2 viewport;
      void main() {
        gl_FragColor = texture2D(doorwayView, gl_FragCoord.xy / viewport);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const rooms: Room[] = [];
  const destinationCamera = new THREE.PerspectiveCamera();
  const halfTurn = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    Math.PI,
  );
  const viewProjection = new THREE.Matrix4();
  const frustum = new THREE.Frustum();
  const corner = new THREE.Vector4();
  const openingScissor = new THREE.Vector4();
  const openingClip = new THREE.Plane(new THREE.Vector3(0, 0, -1));
  const clippingPlanes = [openingClip];
  const entrancePlane = new THREE.Plane(new THREE.Vector3(0, 0, -1));
  const entranceHit = new THREE.Vector3();

  function projectOpening(opening: DoorOpening, width: number, height: number) {
    let left = width;
    let right = 0;
    let bottom = height;
    let top = 0;
    for (const x of [-opening.width / 2, opening.width / 2]) {
      for (const y of [opening.floor, opening.floor + opening.height]) {
        corner.set(x, y, opening.z, 1).applyMatrix4(viewProjection);
        if (corner.w <= 0) {
          // The opening crosses the camera plane, where projecting corners is unsafe.
          openingScissor.set(0, 0, width, height);
          return true;
        }
        const pixelX = ((corner.x / corner.w + 1) * width) / 2;
        const pixelY = ((corner.y / corner.w + 1) * height) / 2;
        left = Math.min(left, pixelX);
        right = Math.max(right, pixelX);
        bottom = Math.min(bottom, pixelY);
        top = Math.max(top, pixelY);
      }
    }
    if (right <= 0 || left >= width || top <= 0 || bottom >= height)
      return false;

    // Include one extra texel for linear filtering at the edge of the doorway.
    const x = Math.max(0, Math.floor(left) - 1);
    const y = Math.max(0, Math.floor(bottom) - 1);
    openingScissor.set(
      x,
      y,
      Math.min(width, Math.ceil(right) + 1) - x,
      Math.min(height, Math.ceil(top) + 1) - y,
    );
    return true;
  }

  return {
    attach(scene: THREE.Scene, opening: DoorOpening): Room {
      const window = new THREE.Mesh(geometry, material);
      window.position.set(0, opening.floor + opening.height / 2, opening.z);
      window.rotation.y = Math.PI;
      window.scale.set(opening.width, opening.height, 1);
      scene.add(window);
      const room = { scene, opening, window };
      rooms.push(room);
      return room;
    },
    hitsOpening(ray: THREE.Ray, opening: DoorOpening) {
      if (ray.direction.z <= 0 || ray.origin.z >= opening.z) return false;
      // Inside the doorway, aim at the passage ahead instead of the frame behind.
      entrancePlane.constant =
        ray.origin.z <= opening.entranceZ ? opening.entranceZ : opening.z;
      const hit = ray.intersectPlane(entrancePlane, entranceHit);
      return (
        hit !== null &&
        Math.abs(hit.x) <= opening.width / 2 &&
        hit.y >= opening.floor &&
        hit.y <= opening.floor + opening.height
      );
    },
    update(
      camera: THREE.PerspectiveCamera,
      source: Room,
      otherRoom: () => Room,
    ) {
      camera.updateMatrixWorld();
      source.window.updateWorldMatrix(true, false);
      viewProjection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      );
      frustum.setFromProjectionMatrix(viewProjection);
      if (
        camera.position.z >= source.opening.z ||
        !frustum.intersectsObject(source.window)
      )
        return;

      renderer.getDrawingBufferSize(viewport);
      const scale = Math.min(1, 900 / Math.max(viewport.x, viewport.y));
      const width = Math.max(1, Math.round(viewport.x * scale));
      const height = Math.max(1, Math.round(viewport.y * scale));
      if (!projectOpening(source.opening, width, height)) return;

      const destination = otherRoom();
      if (width !== buffer.width || height !== buffer.height)
        buffer.setSize(width, height);
      // Shade only across the opening. The full viewport keeps the texture
      // aligned with the screen coordinates used by the doorway shader.
      buffer.scissor.copy(openingScissor);

      // The half turn matches the two outward-facing doorways and preserves parallax.
      destinationCamera.copy(camera, false);
      positionAcrossDoor(
        camera.position,
        source.opening,
        destination.opening,
        destinationCamera.position,
      );
      destinationCamera.quaternion.premultiply(halfTurn);
      openingClip.constant = destination.opening.z;

      const oldTarget = renderer.getRenderTarget();
      const oldClipping = renderer.clippingPlanes;
      const oldShadows = renderer.shadowMap.enabled;
      destination.window.visible = false;
      try {
        renderer.shadowMap.enabled = false;
        renderer.clippingPlanes = clippingPlanes;
        renderer.setRenderTarget(buffer);
        renderer.render(destination.scene, destinationCamera);
      } finally {
        renderer.setRenderTarget(oldTarget);
        renderer.clippingPlanes = oldClipping;
        renderer.shadowMap.enabled = oldShadows;
        destination.window.visible = true;
      }
    },
    dispose() {
      for (const { window } of rooms) window.removeFromParent();
      material.dispose();
      geometry.dispose();
      buffer.dispose();
    },
  };
}
