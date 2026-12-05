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
import { mountHallTicker, mountVotingTicker } from "./chamber-ticker";
import { buildCentralHall } from "./central-hall";
import {
  hallAnnouncement,
  hallDisplayPlaque,
  hallDoorOpening,
  hallDoorPlaque,
  hallEyeHeight,
  hallStartZ,
} from "./central-hall-layout";
import { createDoorwayView, positionAcrossDoor } from "./doorway-view";
import { mountDoorwaySign } from "./doorway-sign";
import { gallery, seatingCenterZ } from "./chamber-layout";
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
export type DoorwayArrival = "walk" | "portal";

export function mountChamber(
  canvas: HTMLCanvasElement,
  rows: number[][],
  occupants: ChamberOccupant[],
  artwork: CardArtwork,
  activityLayer: HTMLDivElement,
  doorwayMarker: HTMLDivElement,
  showHint: (hint: CardHint | null) => void,
  showCountdown: (countdown: string) => void,
  tickerNotice: string,
  onHallExit: (arrival: DoorwayArrival) => void,
  onEnterHall: (arrival: DoorwayArrival) => void,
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
  const doorway = createDoorwayView(renderer);
  const chamberRoom = doorway.attach(scene, interior.hallDoorOpening);
  const chamberSign = mountDoorwaySign(scene, "ГЛАВНИ ХОЛ", {
    y: 4.035,
    z: seatingCenterZ + gallery.edge - 0.04,
    corniceMount: true,
  });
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
  let hall: ReturnType<typeof buildCentralHall> | undefined;
  let hallRoom: ReturnType<typeof doorway.attach> | undefined;
  let hallTicker: ReturnType<typeof mountHallTicker> | undefined;
  const hallSigns: ReturnType<typeof mountDoorwaySign>[] = [];
  let arrivingFromDoor: "hall" | "chamber" | undefined;
  let inHall = false;
  let onBalcony = false;
  let walkingEye: THREE.Vector3 | undefined;
  let pausedWalking = false;
  const walkInputs = new Map<number | string, WalkDirection>();
  let walkingEyeHeight = viewerEyeHeight;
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
  const markerPosition = new THREE.Vector3();
  const markerTopLeft = new THREE.Vector3();
  const markerBottomRight = new THREE.Vector3();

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

  function currentWalk() {
    if (inHall && hall) return hall.walk;
    return onBalcony ? interior.balconyWalk : interior.walk;
  }

  function moveWalkingEye(forward: number, right: number, distance: number) {
    if (!walkingEye || (!forward && !right)) return;
    const previousZ = walkingEye.z;
    const viewHeading = heading + yaw;
    const stride = distance / Math.max(1, Math.hypot(forward, right));
    const sin = Math.sin(viewHeading);
    const cos = Math.cos(viewHeading);
    currentWalk().move(
      walkingEye,
      (right * cos - forward * sin) * stride,
      -(right * sin + forward * cos) * stride,
    );
    const source = inHall ? hallRoom : chamberRoom;
    if (
      source &&
      !onBalcony &&
      previousZ < source.opening.z &&
      walkingEye.z >= source.opening.z
    ) {
      crossDoorway(source, walkingEye);
      return;
    }
    walkingEyeHeight = THREE.MathUtils.lerp(
      walkingEyeHeight,
      inHall ? hallEyeHeight : viewerEyeHeight,
      Math.min(distance * 0.4, 1),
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
    if (inHall) return walkingEyeHeight;
    const floor = onBalcony ? interior.balconyFloor : interior.walkingFloor;
    return floor(position) + walkingEyeHeight;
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

  function visit(seat: ChamberPlace, animate: boolean, fromHallDoor = false) {
    if (fromHallDoor && arrivingFromDoor === "chamber") {
      arrivingFromDoor = undefined;
      return;
    }
    arrivingFromDoor = undefined;
    if (inHall) {
      hallTicker?.pause();
      renderer.shadowMap.needsUpdate = true;
    }
    inHall = false;
    walkingEyeHeight = viewerEyeHeight;
    camera.fov = 52;
    camera.updateProjectionMatrix();
    stopWalking();
    walkingEye = undefined;
    pausedWalking = false;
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
    if (fromHallDoor) {
      walkingEye = new THREE.Vector3(
        0,
        0,
        seatingCenterZ + gallery.edge + 0.44,
      );
      interior.walk.place(walkingEye);
      walkingEye.y = walkingHeight(walkingEye);
      heading = level = 0;
      pendingSeat = undefined;
      mountCards(undefined, walkingEye);
      canvas.style.cursor = "";
      lastFrame = performance.now();
      requestDraw();
      return;
    }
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

  function prepareHall() {
    if (!hallRoom) {
      hall = buildCentralHall(requestDraw);
      const hallScene = new THREE.Scene();
      hallScene.background = new THREE.Color(0xac967c);
      hallScene.add(
        hall.group,
        new THREE.HemisphereLight(0xfefaff, 0xc0ae96, 1.75),
      );
      const daylight = new THREE.DirectionalLight(0xfff3de, 1.8);
      daylight.position.set(-5, 15, 7.5);
      const reflectedLight = new THREE.DirectionalLight(0xe7efff, 0.52);
      reflectedLight.position.set(5, 4, -9);
      hallScene.add(daylight, reflectedLight);
      hallRoom = doorway.attach(hallScene, hallDoorOpening);
      for (const plaque of [hallDoorPlaque, hallDisplayPlaque]) {
        hallSigns.push(mountDoorwaySign(hallScene, "ВЕЛИКА САЛА", plaque));
      }
      hallTicker = mountHallTicker(
        hallScene,
        activityLayer,
        hallAnnouncement,
        renderer.capabilities.maxTextureSize,
        requestDraw,
      );
    }
    return hallRoom;
  }

  function prepareChamber() {
    if (!cards) {
      const { floor, z } = chamberRoom.opening;
      mountCards(undefined, new THREE.Vector3(0, floor + viewerEyeHeight, z));
    }
    return chamberRoom;
  }

  function crossDoorway(source: typeof chamberRoom, position: THREE.Vector3) {
    const destination = inHall ? prepareChamber() : prepareHall();
    positionAcrossDoor(position, source.opening, destination.opening, position);
    // Never leave the eye exactly on the shared plane after a fixed-size step.
    position.z = Math.min(position.z, destination.opening.z - 0.001);
    walkingEyeHeight = position.y - destination.opening.floor;
    heading += Math.PI;
    inHall = !inHall;
    pausedWalking = false;
    if (inHall) ticker?.pause();
    else hallTicker?.pause();
    arrivingFromDoor = inHall ? "hall" : "chamber";
    renderer.shadowMap.needsUpdate = true;
    cards?.hover(null);
    activity.clear();
    showHint(null);
    if (inHall) onEnterHall("walk");
    else onHallExit("walk");
  }

  function visitHall(fromChamberDoor = false) {
    if (fromChamberDoor && arrivingFromDoor === "hall") {
      arrivingFromDoor = undefined;
      return;
    }
    arrivingFromDoor = undefined;
    prepareHall();
    inHall = true;
    ticker?.pause();
    onBalcony = false;
    walkingEyeHeight = hallEyeHeight;
    stopWalking();
    walkingEye = pendingSeat = travel = undefined;
    pausedWalking = false;
    deferredRating = undefined;
    turning = false;
    eye.set(0, hallEyeHeight, fromChamberDoor ? hallStartZ : 0);
    if (fromChamberDoor) walkingEye = eye.clone();
    heading = yaw = pitch = targetYaw = targetPitch = 0;
    level = 0.14;
    camera.fov = 63;
    camera.updateProjectionMatrix();
    cards?.hover(null);
    activity.clear();
    showHint(null);
    canvas.style.cursor = "";
    lastFrame = performance.now();
    requestDraw();
  }

  function enterDoorway() {
    if (doorwayMarker.hidden) return false;
    doorwayMarker.hidden = true;
    if (inHall) onHallExit("portal");
    else onEnterHall("portal");
    return true;
  }

  function positionDoorwayMarker(sign: ReturnType<typeof mountDoorwaySign>) {
    const { facing, width, height, position } = sign;
    if ((camera.position.z - position.z) * facing <= 0) return false;
    markerPosition.copy(position).project(camera);
    const x = ((markerPosition.x + 1) * viewportWidth) / 2;
    const y = ((1 - markerPosition.y) * viewportHeight) / 2;
    if (
      Math.abs(markerPosition.z) >= 1 ||
      x < 68 ||
      x > viewportWidth - 68 ||
      y < 90 ||
      y > viewportHeight - 44
    )
      return false;
    markerTopLeft
      .set((-facing * width) / 2, position.y + height / 2, position.z)
      .project(camera);
    markerBottomRight
      .set((facing * width) / 2, position.y - height / 2, position.z)
      .project(camera);
    doorwayMarker.style.width = `${Math.round((Math.abs(markerTopLeft.x - markerBottomRight.x) * viewportWidth) / 2)}px`;
    doorwayMarker.style.height = `${Math.round((Math.abs(markerTopLeft.y - markerBottomRight.y) * viewportHeight) / 2)}px`;
    doorwayMarker.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    return true;
  }

  function renderFrame(inMotion: boolean) {
    const fullRatio = Math.min(window.devicePixelRatio, 2);
    const ratio = inMotion
      ? Math.min(
          fullRatio,
          Math.sqrt(1_440_000 / (viewportWidth * viewportHeight)),
        )
      : fullRatio;
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    const room = inHall && hallRoom ? hallRoom : chamberRoom;
    doorway.update(camera, room, inHall ? prepareChamber : prepareHall);
    renderer.render(room.scene, camera);
    doorwayMarker.hidden =
      onBalcony ||
      !(inHall
        ? hallSigns.some(positionDoorwayMarker)
        : positionDoorwayMarker(chamberSign));
  }

  function draw() {
    frame = 0;
    if (!cards && !inHall) return;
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
    if (inHall) {
      const moving = turning || walkingMotion;
      const tickerDelay = hallTicker?.update(now, camera, {
        settled: !moving,
        cardsMoving: false,
        reduce: reducedMotion.matches,
      });
      renderFrame(moving);
      if (moving) requestDraw();
      else if (tickerDelay !== undefined)
        tickerTimer = window.setTimeout(requestDraw, tickerDelay);
      return;
    }
    if (!cards) return;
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
    renderFrame(Boolean(travel) || turning || walkingMotion);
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
    // Keep the doorway target in layout pixels during the dialog's opening scale.
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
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
    if (document.hidden) return;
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
  function onVisibilityChange() {
    stopWalking();
    if (!assemblyVotingPaused) updateClock();
    if (document.hidden) {
      window.clearTimeout(tickerTimer);
      ticker?.pause();
      hallTicker?.pause();
    } else if (inHall) {
      requestDraw();
    }
  }
  if (!assemblyVotingPaused) updateClock();
  window.addEventListener("blur", stopWalking);
  document.addEventListener("visibilitychange", onVisibilityChange);
  reducedMotion.addEventListener("change", requestDraw);

  return {
    visit,
    visitHall,
    enterDoorway,
    pauseWalking() {
      stopWalking();
      if (!walkingEye) return;
      eye.copy(walkingEye);
      walkingEye = undefined;
      pausedWalking = true;
      level += pitch;
      pitch = targetPitch = 0;
      requestDraw();
    },
    startWalking() {
      const resuming = pausedWalking;
      pausedWalking = false;
      walkingEye = (resuming || inHall ? eye : standingPoint).clone();
      if (!resuming) {
        currentWalk().place(walkingEye);
        walkingEyeHeight = inHall ? eye.y : viewerEyeHeight;
        walkingEye.y = walkingHeight(walkingEye);
      }
      yaw = targetYaw = camera.rotation.y - heading;
      pitch = targetPitch = camera.rotation.x - level;
      turning = false;
      travel = pendingSeat = undefined;
      canvas.style.cursor = "";
      if (!inHall && !resuming) mountCards(undefined, walkingEye);
      requestDraw();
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
      if (inHall || document.hidden) return;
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
      if (inHall) return;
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
        targetPitch = THREE.MathUtils.clamp(
          targetPitch + vertical,
          Math.max(-0.37, -1.35 - level),
          Math.min(0.46, 1.35 - level),
        );
        turning = true;
      }
      requestDraw();
    },
    dispose() {
      doorwayMarker.hidden = true;
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", stopWalking);
      reducedMotion.removeEventListener("change", requestDraw);
      window.clearTimeout(clockTimer);
      window.clearTimeout(tickerTimer);
      cancelAnimationFrame(frame);
      activity.clear();
      cards?.dispose();
      doorway.dispose();
      chamberSign.dispose();
      for (const sign of hallSigns) sign.dispose();
      hallTicker?.dispose();
      hall?.dispose();
      interior.dispose();
      ticker?.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
