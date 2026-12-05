import * as THREE from "three";

type StripEdge = { top: THREE.Vector3; bottom: THREE.Vector3 };

export function mountTickerLayer(
  parent: HTMLElement,
  scene: THREE.Scene,
  edges: StripEdge[],
) {
  const layer = document.createElement("div");
  layer.className = "assembly-ticker-layer";
  layer.hidden = true;
  const strips = edges.slice(0, -1).map((left, index) => {
    const frame = document.createElement("div");
    frame.className = "assembly-ticker-strip";
    const scroll = document.createElement("div");
    scroll.className = "assembly-ticker-scroll";
    frame.append(scroll);
    layer.append(frame);
    return { left, right: edges[index + 1], frame, scroll };
  });
  parent.prepend(layer);

  const viewProjection = new THREE.Matrix4();
  const previousProjection = new THREE.Matrix4();
  const toPixels = new THREE.Matrix4();
  const fromStrip = new THREE.Matrix4();
  const transform = new THREE.Matrix4();
  const across = new THREE.Vector3();
  const down = new THREE.Vector3();
  const normal = new THREE.Vector3(0, 0, 1);
  const projected = new THREE.Vector3();
  const projectedBounds = new THREE.Box3();
  const clipBounds = new THREE.Box3(
    new THREE.Vector3(-1, -1, -1),
    new THREE.Vector3(1, 1, 1),
  );
  const midpoint = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  let projectedWidth = 0;
  let projectedHeight = 0;
  let canProject = false;
  let image: HTMLCanvasElement | undefined;
  let styledImage: HTMLCanvasElement | undefined;
  let stripWidth = 0;

  function project(
    camera: THREE.Camera,
    width: number,
    height: number,
    imageHeight: number,
  ) {
    // The layer clips the horizontal and vertical edges. Check depth before
    // projecting the strips and only animate when some of the screen is visible.
    projectedBounds.makeEmpty();
    let previousX = -Infinity;
    for (const { top, bottom } of edges) {
      projected.copy(top).project(camera);
      if (projected.x <= previousX || !(Math.abs(projected.z) < 1)) {
        return false;
      }
      previousX = projected.x;
      projectedBounds.expandByPoint(projected);
      projected.copy(bottom).project(camera);
      if (!(Math.abs(projected.z) < 1)) return false;
      projectedBounds.expandByPoint(projected);
    }
    if (!projectedBounds.intersectsBox(clipBounds)) return false;

    // Leave the LCD in the 3D scene when an object blocks it.
    scene.updateMatrixWorld();
    const meshes: THREE.Mesh[] = [];
    scene.traverseVisible((object) => {
      if (object instanceof THREE.Mesh) meshes.push(object);
    });
    raycaster.ray.origin.copy(camera.position);
    const hits: THREE.Intersection[] = [];
    for (const { left, right } of strips) {
      for (const point of [
        left.top,
        left.bottom,
        midpoint.copy(left.top).lerp(right.bottom, 0.5),
      ]) {
        raycaster.ray.direction.subVectors(point, camera.position);
        // End just in front of the LED surface so it cannot occlude itself.
        raycaster.far = raycaster.ray.direction.length() - 0.025;
        raycaster.ray.direction.normalize();
        if (raycaster.intersectObjects(meshes, false, hits).length) return false;
      }
    }

    // Map each section of the curved screen from local pixels to the camera's
    // clip space, then to CSS pixels. Keep the perspective divisor in W.
    toPixels.set(
      width / 2, 0, 0, width / 2,
      0, -height / 2, 0, height / 2,
      0, 0, 0, 0,
      0, 0, 0, 1,
    );
    for (const { left, right, frame } of strips) {
      across.subVectors(right.top, left.top).divideScalar(stripWidth);
      down.subVectors(left.bottom, left.top).divideScalar(imageHeight);
      fromStrip.makeBasis(across, down, normal).setPosition(left.top);
      transform.multiplyMatrices(toPixels, viewProjection).multiply(fromStrip);
      transform.elements[10] = 1;
      frame.style.transform = `matrix3d(${transform.elements.join(",")})`;
      if (!frame.style.transform) return false;
    }
    return true;
  }

  return {
    show(
      camera: THREE.Camera,
      nextImage: HTMLCanvasElement,
      screenWidth: number,
      duration: number,
      startedAt: number,
    ) {
      const width = parent.clientWidth;
      const height = parent.clientHeight;
      if (!width || !height) {
        layer.hidden = true;
        return;
      }
      const imageChanged = image !== nextImage;
      if (imageChanged) {
        image = nextImage;
        stripWidth = screenWidth / strips.length;
      }
      camera.updateMatrixWorld();
      viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (
        imageChanged ||
        width !== projectedWidth ||
        height !== projectedHeight ||
        !viewProjection.equals(previousProjection)
      ) {
        projectedWidth = width;
        projectedHeight = height;
        previousProjection.copy(viewProjection);
        canProject = project(camera, width, height, nextImage.height);
      }
      const synchronize = layer.hidden || styledImage !== nextImage;
      if (canProject && styledImage !== nextImage) {
        styledImage = nextImage;
        const url = nextImage.toDataURL();
        layer.style.setProperty("--assembly-ticker-travel", `${-nextImage.width}px`);
        layer.style.setProperty("--assembly-ticker-duration", `${duration}ms`);
        strips.forEach(({ frame, scroll }, index) => {
          frame.style.width = `${stripWidth}px`;
          frame.style.height = `${nextImage.height}px`;
          scroll.style.width = `${nextImage.width + stripWidth}px`;
          scroll.style.backgroundImage = `url(${url})`;
          scroll.style.backgroundPositionX = `${-index * stripWidth}px`;
        });
      }
      layer.hidden = !canProject;
      if (canProject && synchronize) {
        for (const animation of layer.getAnimations?.({ subtree: true }) ?? []) {
          animation.startTime = startedAt;
        }
      }
    },
    hide() {
      layer.hidden = true;
      projectedWidth = 0;
    },
    dispose() {
      layer.remove();
    },
  };
}
