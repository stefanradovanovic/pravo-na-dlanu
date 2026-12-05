import { assemblyVotingPaused } from "../../../../convex/ratingContract";
import {
  mergeRatingIncreases,
  type CardRatingSnapshot,
  type RatingIncrease,
  type TopDeputies,
} from "./deputy-ranking";
import type { CardArtwork } from "./deputy-card";
import * as THREE from "three";
import {
  assemblyVotingWeek,
  formatVotingCountdown,
  minuteMs,
} from "@/lib/assembly-voting-week";
import {
  balconySeat,
  buildInterior,
  mountSeatCards,
  presidingSeat,
  seatPlacement,
  type ChamberPlace,
  type ChamberOccupant,
} from "./chamber-interior";
import { mountVotingTicker } from "./chamber-ticker";
import {
  mountChamberRatingActivity,
  type SelectedRatingCard,
} from "./chamber-rating-activity";
export type {
  ChamberSeat,
  ChamberPlace,
  ChamberOccupant,
} from "./chamber-interior";

const viewerEyeHeight = 1.54;
const sightlineTargetHeight = 1.3;
const walkSpeed = 4;
const walkDirections = {
  forward: [1, 0],
  backward: [-1, 0],
  left: [0, -1],
  right: [0, 1],
} as const;
export type WalkDirection = keyof typeof walkDirections;
export type WalkVector = readonly [forward: number, right: number];
export type CardHint = { name: string; x: number; y: number };

export function mountChamber(
  canvas: HTMLCanvasElement,
  rows: number[][],
  occupants: ChamberOccupant[],
  artwork: CardArtwork,
  activityLayer: HTMLDivElement,
  showHint: (hint: CardHint | null) => void,
  showCountdown: (countdown: string) => void,
  tickerNotice: string,
) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "low-power",
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe3d5be);
  const camera = new THREE.PerspectiveCamera(52, 1, 0.035, 100);
  scene.add(new THREE.HemisphereLight(0xfffaf4, 0xd5c7bc, 2.05));
  const sun = new THREE.DirectionalLight(0xffefd8, 1.65);
  sun.position.set(-10, 9.4, 3);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -22,
    right: 22,
    top: 17,
    bottom: -17,
    near: 0.1,
    far: 46,
  });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.025;
  scene.add(sun);

  const interior = buildInterior(scene, rows, requestDraw);
  const ticker = assemblyVotingPaused
    ? undefined
    : mountVotingTicker(
        scene,
        activityLayer,
        tickerNotice,
        renderer.capabilities.maxTextureSize,
        requestDraw,
      );
  const activity = mountChamberRatingActivity(activityLayer, requestDraw);
  let cards: ReturnType<typeof mountSeatCards> | undefined;
  const eye = new THREE.Vector3();
  const standingPoint = new THREE.Vector3();
  let onBalcony = false;
  let walkingEye: THREE.Vector3 | undefined;
  const walkInputs = new Map<number | string, WalkDirection>();
  let joystickInput: WalkVector | undefined;
  let heading = 0,
    level = 0,
    yaw = 0,
    pitch = 0,
    targetYaw = 0,
    targetPitch = 0,
    turning = false,
    frame = 0;
  let tickerTimer: number | undefined;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let travel:
    | {
        from: THREE.Vector3;
        headingOffset: number;
        pitchOffset: number;
        lift: number;
        duration: number;
        elapsed: number;
      }
    | undefined;
  let lastFrame = performance.now();
  let pendingSeat: ChamberPlace | undefined;
  let ratings: CardRatingSnapshot | undefined;
  let deferredRating:
    { increase: RatingIncrease; layer: HTMLDivElement } | undefined;
  const raycaster = new THREE.Raycaster();
  const cardTop = new THREE.Vector3();

  function mountCards(
    viewer: ChamberPlace | undefined,
    viewerEye: THREE.Vector3,
  ) {
    // The canvases remain readable after their WebGL textures are disposed.
    const previousTiles = cards?.tiles;
    cards?.dispose();
    cards = mountSeatCards(
      scene,
      rows,
      occupants,
      viewer,
      viewerEye,
      artwork,
      requestDraw,
      previousTiles,
    );
    cards.updateStandings(ratings?.cards);
  }

  function mountDestinationCards() {
    if (!pendingSeat) return;
    mountCards(pendingSeat, eye);
    pendingSeat = undefined;
  }

  function stopWalking() {
    walkInputs.clear();
    joystickInput = undefined;
  }

  function moveWalkingEye(forward: number, right: number, distance: number) {
    if (!walkingEye || (!forward && !right)) return;
    const viewHeading = heading + yaw;
    const stride = distance / Math.max(1, Math.hypot(forward, right));
    const sin = Math.sin(viewHeading);
    const cos = Math.cos(viewHeading);
    const walk = onBalcony ? interior.balconyWalk : interior.walk;
    walk.move(
      walkingEye,
      (right * cos - forward * sin) * stride,
      -(right * sin + forward * cos) * stride,
    );
    const height = walkingHeight(walkingEye);
    // Keep changes in floor height proportional to the walking step.
    walkingEye.y += THREE.MathUtils.clamp(
      height - walkingEye.y,
      -distance,
      distance,
    );
  }

  function walkingHeight(position: THREE.Vector3) {
    const floor = onBalcony ? interior.balconyFloor : interior.walkingFloor;
    return floor(position) + viewerEyeHeight;
  }

  function stepMovement([forward, right]: WalkVector) {
    if (!walkingEye) return;
    cards?.hover(null);
    canvas.style.cursor = "";
    moveWalkingEye(forward, right, 0.24);
    requestDraw();
  }

  function step(direction: WalkDirection) {
    stepMovement(walkDirections[direction]);
  }

  function visit(seat: ChamberPlace, animate: boolean) {
    stopWalking();
    walkingEye = undefined;
    deferredRating = undefined;
    onBalcony = "balcony" in seat;
    const position =
      "bench" in seat
        ? presidingSeat(seat.bench)
        : "balcony" in seat
          ? balconySeat()
          : seatPlacement(seat, rows[seat.sector][seat.row]);
    const exitDistance = onBalcony ? -0.64 : 0;
    standingPoint.set(
      position.x + Math.sin(position.yaw) * exitDistance,
      position.y + viewerEyeHeight,
      position.z + Math.cos(position.yaw) * exitDistance,
    );
    eye.set(position.x, position.y + viewerEyeHeight, position.z);
    // From the desk side, neighboring officers remain visible along the straight bench.
    if ("bench" in seat) eye.z += 0.6;
    const target = "bench" in seat ? { x: 0, y: 0.55, z: 8 } : presidingSeat(0);
    heading = Math.atan2(eye.x - target.x, eye.z - target.z);
    level = Math.atan2(
      target.y + sightlineTargetHeight - eye.y,
      Math.hypot(eye.x - target.x, eye.z - target.z),
    );
    yaw = pitch = targetYaw = targetPitch = 0;
    turning = false;
    travel = undefined;
    if (animate && !reducedMotion.matches) {
      // The map enters from just above and behind the selected desk. In the
      // chamber, a second selection departs from the pose currently on screen.
      const from = cards
        ? camera.position.clone()
        : new THREE.Vector3(
            eye.x + 1.4 * Math.sin(heading),
            eye.y + 1.8,
            eye.z + 1.4 * Math.cos(heading),
          );
      const turn = cards ? camera.rotation.y - heading : 0;
      const distance = from.distanceTo(eye);
      travel = {
        from,
        headingOffset: Math.atan2(Math.sin(turn), Math.cos(turn)),
        pitchOffset: cards ? camera.rotation.x - level : -0.24,
        lift: cards ? Math.min(1.65, distance * 0.12) : 0,
        duration: 450 + Math.min(450, distance * 20),
        elapsed: 0,
      };
    }
    cards?.hover(null);
    canvas.style.cursor = "";
    pendingSeat = seat;
    // Keep the clicked deputy in view during the approach. Swap the
    // viewer-dependent portraits once the camera reaches the new seat.
    if (!cards || !travel) mountDestinationCards();
    lastFrame = performance.now();
    requestDraw();
  }

  function draw() {
    frame = 0;
    if (!cards) return;
    const now = performance.now();
    const delta = Math.max(0, now - lastFrame);
    lastFrame = now;
    if (turning) {
      // Keep yaw continuous across full turns. Bound the first step after idle
      // so a long pause doesn't make the next drag snap to its target.
      const seconds = Math.min(delta, 32) / 1000;
      yaw = THREE.MathUtils.damp(yaw, targetYaw, 42, seconds);
      pitch = THREE.MathUtils.damp(pitch, targetPitch, 42, seconds);
      if (
        reducedMotion.matches ||
        Math.max(Math.abs(targetYaw - yaw), Math.abs(targetPitch - pitch)) <
          0.0001
      ) {
        yaw = targetYaw;
        pitch = targetPitch;
        turning = false;
      }
    }
    const walkingMotion = walkInputs.size > 0 || joystickInput !== undefined;
    if (walkingMotion) {
      let [forward, right] = joystickInput ?? [0, 0];
      for (const direction of new Set(walkInputs.values())) {
        forward += walkDirections[direction][0];
        right += walkDirections[direction][1];
      }
      moveWalkingEye(forward, right, (walkSpeed * Math.min(delta, 64)) / 1000);
    }
    camera.position.copy(walkingEye ?? eye);
    let viewHeading = heading + yaw;
    let viewPitch = level + pitch;
    if (travel) {
      // A slow first WebGL frame should not consume the entire journey.
      travel.elapsed += Math.min(delta, 64);
      if (reducedMotion.matches || travel.elapsed >= travel.duration) {
        travel = undefined;
        mountDestinationCards();
      } else {
        const t = THREE.MathUtils.smootherstep(
          travel.elapsed,
          0,
          travel.duration,
        );
        camera.position.lerpVectors(travel.from, eye, t);
        camera.position.y += 4 * t * (1 - t) * travel.lift;
        viewHeading += (1 - t) * travel.headingOffset;
        viewPitch += (1 - t) * travel.pitchOffset;
      }
    }
    camera.rotation.set(viewPitch, viewHeading, 0, "YXZ");
    const moving = cards.updateLift(
      Math.max(1 / 120, Math.min(delta / 1000, 1 / 30)),
      activity.worldGlows,
      camera.position,
    );
    cards.updateRatingGlows(activity.worldGlows);
    const tickerDelay = ticker?.update(now, camera, {
      settled: !travel && !turning && !walkingMotion,
      cardsMoving: moving,
      reduce: reducedMotion.matches,
    });
    // Limit fragment work during motion, then draw one sharp resting frame.
    // Only resize the WebGL buffer when the resolution actually changes.
    const fullRatio = Math.min(window.devicePixelRatio, 2);
    const ratio =
      travel || turning || walkingMotion
        ? Math.min(
            fullRatio,
            Math.sqrt(1_440_000 / (viewportWidth * viewportHeight)),
          )
        : fullRatio;
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    renderer.render(scene, camera);
    activity.position((memberId) => {
      if (!cards?.cardTop(memberId, cardTop)) return null;
      cardTop.project(camera);
      const { x, y, z } = cardTop;
      if (Math.abs(x) > 1 || Math.abs(y) > 1 || Math.abs(z) > 1) return null;
      return {
        x: Math.round(((x + 1) * viewportWidth) / 2),
        y: Math.round(((1 - y) * viewportHeight) / 2),
      };
    });
    const hovered = !travel && cards.hoveredCardTop(cardTop);
    if (hovered) {
      cardTop.project(camera);
      const bounds = canvas.getBoundingClientRect();
      showHint({
        name: hovered.name,
        x: Math.round(bounds.left + ((cardTop.x + 1) * bounds.width) / 2),
        y: Math.round(bounds.top + ((1 - cardTop.y) * bounds.height) / 2),
      });
    } else {
      showHint(null);
    }
    if (travel || turning || moving || walkingMotion) requestDraw();
    else if (tickerDelay !== undefined)
      tickerTimer = window.setTimeout(requestDraw, tickerDelay);
  }
  function requestDraw() {
    window.clearTimeout(tickerTimer);
    if (!frame) frame = requestAnimationFrame(draw);
  }
  let viewportWidth = 0;
  let viewportHeight = 0;
  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    viewportWidth = width;
    viewportHeight = height;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    requestDraw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  let clockTimer: number;
  let week = assemblyVotingWeek(Date.now());
  function updateClock() {
    window.clearTimeout(clockTimer);
    if (document.hidden) {
      window.clearTimeout(tickerTimer);
      ticker?.pause();
      return;
    }
    const now = Date.now();
    if (now < week.startsAt || now >= week.endsAt)
      week = assemblyVotingWeek(now);
    const countdown = formatVotingCountdown(week.endsAt, now);
    interior.paintVotingCountdown(countdown);
    showCountdown(
      countdown.map(({ value, label }) => `${value} ${label}`).join(", "),
    );
    requestDraw();
    clockTimer = window.setTimeout(updateClock, minuteMs - (now % minuteMs));
  }
  if (!assemblyVotingPaused) {
    updateClock();
    document.addEventListener("visibilitychange", updateClock);
  }
  window.addEventListener("blur", stopWalking);
  document.addEventListener("visibilitychange", stopWalking);
  reducedMotion.addEventListener("change", requestDraw);

  return {
    visit,
    startWalking() {
      walkingEye = standingPoint.clone();
      const walk = onBalcony ? interior.balconyWalk : interior.walk;
      walk.place(walkingEye);
      walkingEye.y = walkingHeight(walkingEye);
      yaw = targetYaw = camera.rotation.y - heading;
      pitch = targetPitch = camera.rotation.x - level;
      turning = false;
      travel = pendingSeat = undefined;
      canvas.style.cursor = "";
      mountCards(undefined, walkingEye);
    },
    step,
    walkInput(input: number | string, direction?: WalkDirection) {
      if (!direction) {
        walkInputs.delete(input);
      } else if (walkingEye && !walkInputs.has(input)) {
        if (!walkInputs.size && !joystickInput) lastFrame = performance.now();
        walkInputs.set(input, direction);
        step(direction);
      }
    },
    steerJoystick(direction?: WalkVector, takeStep = false) {
      if (!walkingEye) return;
      if (direction && !joystickInput && !walkInputs.size) {
        lastFrame = performance.now();
        cards?.hover(null);
      }
      joystickInput = direction;
      if (direction) {
        if (takeStep) stepMovement(direction);
        else requestDraw();
      }
    },
    showTicker(visible: boolean, notice: string) {
      ticker?.setNotice(notice);
      ticker?.setVisible(visible);
      requestDraw();
    },
    updateStandings(
      next: CardRatingSnapshot | undefined,
      topDeputies: TopDeputies,
    ) {
      if (ratings?.weekStart !== next?.weekStart) {
        deferredRating = undefined;
        activity.clear();
      }
      ratings = next;
      cards?.updateStandings(next?.cards);
      interior.paintTopDeputies(topDeputies);
      requestDraw();
    },
    showRating(increase: RatingIncrease, selected?: SelectedRatingCard) {
      if (document.hidden) return;
      if (increase.memberId !== selected?.memberId) {
        activity.show(increase);
        requestDraw();
      } else if (selected.covered) {
        deferredRating = {
          layer: selected.layer,
          increase: mergeRatingIncreases(deferredRating?.increase, increase),
        };
      } else {
        activity.show(increase, selected.layer);
      }
    },
    revealSelectedRating() {
      const pending = deferredRating;
      deferredRating = undefined;
      if (pending?.layer.isConnected && !document.hidden)
        activity.show(pending.increase, pending.layer);
    },
    hover(x?: number, y?: number) {
      const rect = canvas.getBoundingClientRect();
      if (x !== undefined && y !== undefined) {
        raycaster.setFromCamera(
          new THREE.Vector2(
            (2 * (x - rect.left)) / rect.width - 1,
            1 - (2 * (y - rect.top)) / rect.height,
          ),
          camera,
        );
      }
      const card = cards?.hover(x === undefined ? null : raycaster.ray);
      canvas.style.cursor = card ? "pointer" : "";
      requestDraw();
      return card;
    },
    turn(horizontal: number, vertical: number) {
      cards?.hover(null);
      canvas.style.cursor = "";
      targetYaw += horizontal;
      if (walkingEye) {
        yaw = targetYaw;
        pitch = targetPitch = THREE.MathUtils.clamp(
          targetPitch + vertical,
          -1.35 - level,
          1.35 - level,
        );
      } else {
        targetPitch = THREE.MathUtils.clamp(targetPitch + vertical, -0.37, 0.46);
        turning = true;
      }
      requestDraw();
    },
    dispose() {
      observer.disconnect();
      document.removeEventListener("visibilitychange", updateClock);
      document.removeEventListener("visibilitychange", stopWalking);
      window.removeEventListener("blur", stopWalking);
      reducedMotion.removeEventListener("change", requestDraw);
      window.clearTimeout(clockTimer);
      window.clearTimeout(tickerTimer);
      cancelAnimationFrame(frame);
      activity.clear();
      cards?.dispose();
      interior.dispose();
      ticker?.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
