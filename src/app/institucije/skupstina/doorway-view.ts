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
  const openingClip = new THREE.Plane(new THREE.Vector3(0, 0, -1));
  const clippingPlanes = [openingClip];
  const entrancePlane = new THREE.Plane(new THREE.Vector3(0, 0, -1));
  const entranceHit = new THREE.Vector3();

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

      const destination = otherRoom();
      renderer.getDrawingBufferSize(viewport);
      const scale = Math.min(1, 900 / Math.max(viewport.x, viewport.y));
      const width = Math.max(1, Math.round(viewport.x * scale));
      const height = Math.max(1, Math.round(viewport.y * scale));
      if (width !== buffer.width || height !== buffer.height)
        buffer.setSize(width, height);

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
