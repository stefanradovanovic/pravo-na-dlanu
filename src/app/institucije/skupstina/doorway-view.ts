import * as THREE from "three";

export type DoorOpening = {
  x?: number;
  z: number;
  angle?: number;
  entranceDepth: number;
  floor: number;
  width: number;
  height: number;
};

const up = new THREE.Vector3(0, 1, 0);

function distancePastOpening(position: THREE.Vector3, opening: DoorOpening) {
  const angle = opening.angle ?? 0;
  return (
    (position.x - (opening.x ?? 0)) * Math.sin(angle) +
    (position.z - opening.z) * Math.cos(angle)
  );
}

function acrossOpening(position: THREE.Vector3, opening: DoorOpening) {
  const angle = opening.angle ?? 0;
  return (
    (position.x - (opening.x ?? 0)) * Math.cos(angle) -
    (position.z - opening.z) * Math.sin(angle)
  );
}

export function doorwayTurn(from: DoorOpening, to: DoorOpening) {
  return Math.PI + (to.angle ?? 0) - (from.angle ?? 0);
}

export function crossedOpening(
  before: THREE.Vector3,
  after: THREE.Vector3,
  opening: DoorOpening,
) {
  const start = distancePastOpening(before, opening);
  const end = distancePastOpening(after, opening);
  if (start >= 0 || end < 0) return false;
  return (
    Math.abs(
      THREE.MathUtils.lerp(
        acrossOpening(before, opening),
        acrossOpening(after, opening),
        -start / (end - start),
      ),
    ) <=
    opening.width / 2
  );
}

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
  result
    .set(
      position.x - (from.x ?? 0),
      position.y - from.floor,
      position.z - from.z,
    )
    .applyAxisAngle(up, doorwayTurn(from, to));
  result.x += to.x ?? 0;
  result.y += to.floor;
  result.z += to.z;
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
  const rotation = new THREE.Quaternion();
  const viewProjection = new THREE.Matrix4();
  const frustum = new THREE.Frustum();
  const corner = new THREE.Vector4();
  const openingScissor = new THREE.Vector4();
  const crop = new THREE.Matrix4();
  const openingClip = new THREE.Plane(new THREE.Vector3(0, 0, -1));
  const clippingPlanes = [openingClip];
  const entrancePlane = new THREE.Plane(new THREE.Vector3(0, 0, -1));
  const entranceHit = new THREE.Vector3();
  const planePoint = new THREE.Vector3();

  function setPlane(plane: THREE.Plane, opening: DoorOpening, depth = 0) {
    const angle = opening.angle ?? 0;
    const normal = plane.normal.set(-Math.sin(angle), 0, -Math.cos(angle));
    planePoint
      .set(opening.x ?? 0, opening.floor, opening.z)
      .addScaledVector(normal, depth);
    plane.setFromNormalAndCoplanarPoint(normal, planePoint);
  }

  function projectOpening(opening: DoorOpening, width: number, height: number) {
    let left = width;
    let right = 0;
    let bottom = height;
    let top = 0;
    for (const x of [-opening.width / 2, opening.width / 2]) {
      for (const y of [opening.floor, opening.floor + opening.height]) {
        const angle = opening.angle ?? 0;
        corner
          .set(
            (opening.x ?? 0) + x * Math.cos(angle),
            y,
            opening.z - x * Math.sin(angle),
            1,
          )
          .applyMatrix4(viewProjection);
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
      window.position.set(
        opening.x ?? 0,
        opening.floor + opening.height / 2,
        opening.z,
      );
      window.rotation.y = Math.PI + (opening.angle ?? 0);
      window.scale.set(opening.width, opening.height, 1);
      scene.add(window);
      const room = { scene, opening, window };
      rooms.push(room);
      return room;
    },
    hitsOpening(ray: THREE.Ray, opening: DoorOpening) {
      const distance = distancePastOpening(ray.origin, opening);
      if (distance >= 0) return false;
      // Inside the doorway, aim at the passage ahead instead of the frame behind.
      setPlane(
        entrancePlane,
        opening,
        distance <= -opening.entranceDepth ? opening.entranceDepth : 0,
      );
      if (ray.direction.dot(entrancePlane.normal) >= 0) return false;
      const hit = ray.intersectPlane(entrancePlane, entranceHit);
      return (
        hit !== null &&
        Math.abs(acrossOpening(hit, opening)) <= opening.width / 2 &&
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
        distancePastOpening(camera.position, source.opening) >= 0 ||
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
      // Scissoring alone still submits objects across the entire camera view.
      // Crop the frustum for culling, then map it back to the same texels so
      // the screen-space doorway shader stays aligned as the viewer turns.
      buffer.scissor.copy(openingScissor);
      buffer.viewport.copy(openingScissor);

      destinationCamera.copy(camera, false);
      const { x, y, z: w, w: h } = openingScissor;
      crop.makeScale(width / w, height / h, 1);
      crop.setPosition((width - 2 * x - w) / w, (height - 2 * y - h) / h, 0);
      destinationCamera.projectionMatrix.premultiply(crop);
      destinationCamera.projectionMatrixInverse
        .copy(destinationCamera.projectionMatrix)
        .invert();
      positionAcrossDoor(
        camera.position,
        source.opening,
        destination.opening,
        destinationCamera.position,
      );
      rotation.setFromAxisAngle(
        up,
        doorwayTurn(source.opening, destination.opening),
      );
      destinationCamera.quaternion.premultiply(rotation);
      setPlane(openingClip, destination.opening);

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
