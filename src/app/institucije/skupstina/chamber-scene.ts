import {
  assemblyVotingPaused,
  type RatingKind,
} from "../../../../convex/ratingContract";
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
  hallDoorOpening,
  hallReturnSign,
  hallEyeHeight,
  hallStartZ,
} from "./central-hall-layout";
import { mountHallCandidateCards } from "./hall-candidate-cards";
import {
  hallPausedAnnouncement,
  hallPollCandidates,
  type HallCard,
} from "./hall-poll";
import {
  hallInitialTicker,
  type HallPoll,
} from "../../../../convex/hallPollContract";
import { voteGlowColor } from "./vote-sparks";
import {
  createDoorwayView,
  crossedOpening,
  doorwayTurn,
  positionAcrossDoor,
} from "./doorway-view";
import { mountVotingSign } from "./doorway-sign";
import { createPlaneOverlayProjection } from "./plane-overlay";
import {
  chamberOfficeDoorAngle,
  gallery,
  radialPoint,
  seatingCenterZ,
} from "./chamber-layout";
import {
  buildPresidentsOffice,
  officeCardLayout,
  officeDoorOpening,
  officeEyeHeight,
  officeStartingView,
  officeTickerMount,
} from "./presidents-office";
import {
  mountChamberRatingActivity,
  subtractRatingIncrease,
  type SelectedRatingCard,
} from "./chamber-rating-activity";
import { votingNow } from "./use-voting-hours";
export type {
  ChamberSeat,
  ChamberPlace,
  ChamberOccupant,
} from "./chamber-interior";

const viewerEyeHeight = 1.54;
const sightlineTargetHeight = 1.3;
const defaultHallOverviewZ = -2.2;
const hallOverviewPitch = 0.07;
const overviewMinHorizontalFov = 48;
const roomFov = 52;
const candidateFov = 63;
const hallSwipeSettleMs = 300;
const hallSwipeDamping = 25;
const hallSwipePixelBudget = 640_000;
const walkSpeed = 4;
const walkLookSettleMs = 120;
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
export type DoorwayTarget = "doorway" | "office-doorway";
const displayNames = ["countdown", "ranking"] as const;
export type ChamberDisplay = (typeof displayNames)[number];

function cardLineupChanged(
  cards: readonly HallCard[],
  options: HallPoll["options"],
) {
  return (
    cards.length !== options.length ||
    options.some(({ id }, index) => id !== cards[index].id)
  );
}

export function mountChamber(
  canvas: HTMLCanvasElement,
  rows: number[][],
  occupants: ChamberOccupant[],
  artwork: CardArtwork,
  activityLayer: HTMLDivElement,
  doorwayMarker: HTMLDivElement,
  officeDoorwayMarker: HTMLDivElement,
  hallVoteMarker: HTMLDivElement,
  showHint: (hint: CardHint | null) => void,
  showCountdown: (countdown: string) => void,
  showHallCandidate: (name: string | undefined) => void,
  tickerNotice: string,
  onHallExit: (arrival: DoorwayArrival) => void,
  onEnterHall: (arrival: DoorwayArrival) => void,
  onOfficeDoor: (arrival: DoorwayArrival) => void,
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
  const camera = new THREE.PerspectiveCamera(roomFov, 1, 0.035, 100);
  scene.add(new THREE.HemisphereLight(0xfffaf4, 0xd5c7bc, 2.05));
  const sun = new THREE.DirectionalLight(0xffefd8, 1.65);
  sun.position.set(-10, 9.4, 3);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -gallery.edge - 3.25,
    right: gallery.edge + 3.25,
    top: gallery.edge - 1.75,
    bottom: 1.75 - gallery.edge,
    near: 0.1,
    far: 46,
  });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.025;
  scene.add(sun);

  const interior = buildInterior(scene, rows, requestDraw);
  const panelDuration = getComputedStyle(canvas)
    .getPropertyValue("--motion-duration-panel")
    .trim();
  const displayTravelMs =
    parseFloat(panelDuration) * (panelDuration.endsWith("ms") ? 1 : 1000);
  const doorway = createDoorwayView(renderer);
  const chamberRoom = doorway.attach(scene, interior.hallDoorOpening);
  const officeDoorway = createDoorwayView(renderer);
  const chamberOfficeDoor = officeDoorway.attach(
    scene,
    interior.officeDoorOpening,
  );
  const chamberSign = mountVotingSign(scene, "ГЛАВНИ ХОЛ", {
    z: seatingCenterZ + gallery.edge - 0.04,
  });
  const officeSignPosition = radialPoint(
    gallery.edge - 0.04,
    chamberOfficeDoorAngle,
  );
  const chamberOfficeSign = mountVotingSign(scene, "КАБИНЕТ ПРЕДСЕДНИКА", {
    x: officeSignPosition.x,
    z: seatingCenterZ + officeSignPosition.depth,
    angle: chamberOfficeDoorAngle,
  });
  const ticker = mountVotingTicker(
    scene,
    activityLayer,
    tickerNotice,
    renderer.capabilities.maxTextureSize,
    requestDraw,
  );
  const activity = mountChamberRatingActivity(activityLayer, requestDraw);
  const warningColorProbe = document.createElement("span");
  warningColorProbe.hidden = true;
  warningColorProbe.style.color = "var(--chart-1)";
  activityLayer.append(warningColorProbe);
  const warningGlowColor = getComputedStyle(warningColorProbe).color;
  warningColorProbe.remove();
  let cards: ReturnType<typeof mountSeatCards> | undefined;
  const eye = new THREE.Vector3();
  const standingPoint = new THREE.Vector3();
  let hall: ReturnType<typeof buildCentralHall> | undefined;
  let hallRoom: ReturnType<typeof doorway.attach> | undefined;
  let hallCandidateCards:
    ReturnType<typeof mountHallCandidateCards> | undefined;
  let hallTicker: ReturnType<typeof mountHallTicker> | undefined;
  let hallSign: ReturnType<typeof mountVotingSign> | undefined;
  let office: ReturnType<typeof buildPresidentsOffice> | undefined;
  let officeCandidateCards: typeof hallCandidateCards;
  let officeTicker: typeof hallTicker;
  let officePoll: HallPoll | null | undefined;
  let officeVoteCounts: Readonly<Record<string, number>> = {};
  let officeOptions: typeof hallOptions = [];
  let officeRoom: ReturnType<typeof officeDoorway.attach> | undefined;
  let officeSign: ReturnType<typeof mountVotingSign> | undefined;
  let arrivingFromDoor: "hall" | "office" | "chamber" | undefined;
  let inHall = false;
  let inOffice = false;
  let candidateView = false;
  let selectedHallCandidate: string | undefined;
  let hallSwipe:
    { index: number; origin: THREE.Vector3; worldPerPixel: number } | undefined;
  let votedHallCandidate: string | undefined;
  let hallVoteStartedAt: number | undefined;
  let hallVoteCounts: Readonly<Record<string, number>> = {};
  let hallOptions = hallPollCandidates(occupants);
  let hallPollKey: string | null | undefined;
  let hallNotice = hallInitialTicker;
  let hallRefreshCaption = "";
  let officeRefreshTimer: string | null = null;
  let recordedRatingGlows = new Map<string, string>();
  let onBalcony = false;
  let walkingEye: THREE.Vector3 | undefined;
  const previousWalkingEye = new THREE.Vector3();
  let pausedWalking = false;
  const walkInputs = new Map<number | string, WalkDirection>();
  let walkingEyeHeight = viewerEyeHeight;
  let walkLookChanged = false;
  let walkLookUntil = 0;
  let joystickInput: WalkVector | undefined;
  let heading = 0,
    level = 0,
    yaw = 0,
    pitch = 0,
    targetYaw = 0,
    targetPitch = 0,
    turning = false,
    frame = 0;
  let idleDrawTimer: number | undefined;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let zoomedDisplay: ChamberDisplay | undefined;
  let displayTravel:
    | { from: THREE.Vector3; heading: number; pitch: number; started: number }
    | undefined;
  let travel:
    | {
        from: THREE.Vector3;
        headingOffset: number;
        pitchOffset: number;
        lift: number;
        duration: number;
        elapsed: number;
        swipeVelocityX?: number;
      }
    | undefined;
  let lastFrame = performance.now();
  let pendingSeat: ChamberPlace | undefined;
  let ratings: CardRatingSnapshot | undefined;
  let activityWeek: number | undefined;
  let deferredRating:
    { increase: RatingIncrease; layer: HTMLDivElement } | undefined;
  const raycaster = new THREE.Raycaster();
  const cardTop = new THREE.Vector3();
  const markerPosition = new THREE.Vector3();
  const markerTopLeft = new THREE.Vector3();
  const markerBottomRight = new THREE.Vector3();
  const hallVoteTopLeft = new THREE.Vector3();
  const hallVoteTopRight = new THREE.Vector3();
  const hallVoteAcross = new THREE.Vector3();
  const hallVoteDown = new THREE.Vector3();
  const swayOffset = new THREE.Vector3();
  const hallViewProjection = new THREE.Matrix4();
  const hallVoteProjection = createPlaneOverlayProjection();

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
    walkLookChanged = false;
    walkLookUntil = 0;
  }

  function resetDisplayZoom() {
    zoomedDisplay = displayTravel = undefined;
    delete canvas.dataset.zoomedDisplay;
  }

  function toggleDisplay(
    display: ChamberDisplay | undefined,
    animate: boolean,
  ) {
    if (inHall || inOffice || !cards || (!display && !zoomedDisplay))
      return false;
    const next = display === zoomedDisplay ? undefined : display;
    resetDisplayZoom();
    if (next) {
      zoomedDisplay = next;
      canvas.dataset.zoomedDisplay = next;
      stopWalking();
    }
    if (animate && !reducedMotion.matches && displayTravelMs > 0) {
      displayTravel = {
        from: camera.position.clone(),
        heading: camera.rotation.y,
        pitch: camera.rotation.x,
        started: performance.now(),
      };
    }
    cards.hover(null);
    showHint(null);
    canvas.style.cursor = "";
    requestDraw();
    return true;
  }

  function displayAt() {
    const display = displayNames.find(
      (name) => raycaster.intersectObject(interior.displays[name]).length > 0,
    );
    if (!display) return undefined;
    // A balcony, wall, or other part of the chamber can obscure the display.
    const [hit] = raycaster.intersectObjects(scene.children, false);
    return hit?.object === interior.displays[display] ? display : undefined;
  }

  function startCameraTravel(
    from: THREE.Vector3,
    turn: number,
    tilt: number,
    liftFromSeat = false,
    swipeVelocityX?: number,
  ) {
    const distance = from.distanceTo(eye);
    travel = {
      from,
      headingOffset: Math.atan2(Math.sin(turn), Math.cos(turn)),
      pitchOffset: tilt,
      lift: liftFromSeat ? Math.min(1.65, distance * 0.12) : 0,
      duration:
        swipeVelocityX === undefined
          ? 450 + Math.min(450, distance * 20)
          : hallSwipeSettleMs,
      elapsed: 0,
      swipeVelocityX,
    };
  }

  function interruptHallTravel() {
    if ((!inHall && !inOffice) || !travel) return;
    eye.copy(camera.position);
    heading = camera.rotation.y;
    level = camera.rotation.x;
    yaw = pitch = targetYaw = targetPitch = 0;
    travel = undefined;
  }

  function currentWalk() {
    if (inHall && hall) return hall.walk;
    if (inOffice && office) return office.walk;
    return onBalcony ? interior.balconyWalk : interior.walk;
  }

  function moveWalkingEye(forward: number, right: number, distance: number) {
    if (!walkingEye || (!forward && !right)) return;
    previousWalkingEye.copy(walkingEye);
    const viewHeading = heading + yaw;
    const stride = distance / Math.max(1, Math.hypot(forward, right));
    const sin = Math.sin(viewHeading);
    const cos = Math.cos(viewHeading);
    currentWalk().move(
      walkingEye,
      (right * cos - forward * sin) * stride,
      -(right * sin + forward * cos) * stride,
    );
    if (!onBalcony) {
      const hallSource = inHall ? hallRoom : chamberRoom;
      const officeSource = inOffice ? officeRoom : chamberOfficeDoor;
      if (
        !inOffice &&
        hallSource &&
        crossedOpening(previousWalkingEye, walkingEye, hallSource.opening)
      ) {
        crossDoorway(hallSource, walkingEye, "hall");
        return;
      }
      if (
        !inHall &&
        officeSource &&
        crossedOpening(previousWalkingEye, walkingEye, officeSource.opening)
      ) {
        crossDoorway(officeSource, walkingEye, "office");
        return;
      }
    }
    walkingEyeHeight = THREE.MathUtils.lerp(
      walkingEyeHeight,
      inHall ? hallEyeHeight : inOffice ? officeEyeHeight : viewerEyeHeight,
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
    if (inHall || inOffice) return walkingEyeHeight;
    const floor = onBalcony ? interior.balconyFloor : interior.walkingFloor;
    return floor(position) + walkingEyeHeight;
  }

  function stepMovement([forward, right]: WalkVector) {
    if (!walkingEye || zoomedDisplay) return;
    cards?.hover(null);
    votingCards()?.hover(null);
    canvas.style.cursor = "";
    moveWalkingEye(forward, right, 0.24);
    requestDraw();
  }

  function step(direction: WalkDirection) {
    stepMovement(walkDirections[direction]);
  }

  function visit(
    seat: ChamberPlace,
    animate: boolean,
    fromDoor?: "hall" | "office",
  ) {
    if (fromDoor && arrivingFromDoor === "chamber") {
      arrivingFromDoor = undefined;
      return;
    }
    arrivingFromDoor = undefined;
    resetDisplayZoom();
    if (inHall || inOffice) {
      clearRoomVoteEffect();
      hallTicker?.pause();
      officeTicker?.pause();
      activity.clear();
      renderer.shadowMap.needsUpdate = true;
    }
    inHall = false;
    inOffice = false;
    candidateView = false;
    selectHallCandidate(undefined);
    walkingEyeHeight = viewerEyeHeight;
    updateProjection();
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
    if (fromDoor) {
      const angle = fromDoor === "office" ? chamberOfficeDoorAngle : 0;
      const { x, depth } = radialPoint(gallery.edge + 0.44, angle);
      walkingEye = new THREE.Vector3(x, 0, seatingCenterZ + depth);
      interior.walk.place(walkingEye);
      walkingEye.y = walkingHeight(walkingEye);
      heading = angle;
      level = 0;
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
      startCameraTravel(
        from,
        cards ? camera.rotation.y - heading : 0,
        cards ? camera.rotation.x - level : -0.24,
        !!cards,
      );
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

  function hallCandidateDistance() {
    const halfWidth =
      (camera.aspect * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) /
      camera.zoom;
    return Math.max(inOffice ? 2 : 2.65, 0.72 / halfWidth);
  }

  function hallOverviewZ() {
    const halfField = Math.tan(
      THREE.MathUtils.degToRad(overviewMinHorizontalFov / 2),
    );
    return (
      hallCandidateCards?.overviewZ(defaultHallOverviewZ, halfField) ??
      defaultHallOverviewZ
    );
  }

  function votingCards() {
    return inOffice
      ? officeCandidateCards
      : inHall
        ? hallCandidateCards
        : undefined;
  }

  function clearRoomVoteEffect() {
    votingCards()?.updateVoteEffect(undefined, undefined);
    votedHallCandidate = undefined;
    hallVoteStartedAt = undefined;
  }

  function votingOptions() {
    return inOffice ? officeOptions : hallOptions;
  }

  function selectHallCandidate(candidateId: string | undefined) {
    hallSwipe = undefined;
    if (candidateId === selectedHallCandidate) return;
    selectedHallCandidate = candidateId;
    if (candidateId) {
      votingCards()?.prepareCloseup(candidateId);
    } else {
      hallCandidateCards?.focus();
      officeCandidateCards?.focus();
    }
    showHallCandidate(
      votingOptions().find(({ id }) => id === candidateId)?.name,
    );
  }

  function focusHallCandidate(
    candidateId: string | undefined,
    animate: boolean,
    swipe?: { from: THREE.Vector3; velocityX: number },
  ) {
    const candidates = votingCards();
    if (!candidates) return false;
    if (
      candidateId
        ? !candidates.cardCameraTarget(candidateId, cardTop)
        : !selectedHallCandidate
    )
      return false;
    selectHallCandidate(candidateId);
    candidateView = true;
    if (candidateId) {
      updateProjection();
      const distance = hallCandidateDistance();
      eye.copy(cardTop).addScaledVector(candidates.front, distance);
      level = inOffice ? -0.1 : 0;
    } else {
      eye.set(
        inOffice ? officeStartingView.x : 0,
        inOffice ? officeEyeHeight : hallEyeHeight,
        inOffice ? officeStartingView.z : hallOverviewZ(),
      );
      updateProjection();
      level = inOffice ? officeStartingView.pitch : hallOverviewPitch;
    }
    heading = inOffice ? officeStartingView.heading : 0;
    yaw = pitch = targetYaw = targetPitch = 0;
    turning = false;
    stopWalking();
    walkingEye = undefined;
    pausedWalking = false;
    travel = undefined;
    if (animate && !reducedMotion.matches) {
      startCameraTravel(
        swipe?.from ?? camera.position.clone(),
        camera.rotation.y - heading,
        camera.rotation.x - level,
        false,
        swipe?.velocityX,
      );
    }
    candidates.hover(null);
    showHint(null);
    canvas.style.cursor = "";
    lastFrame = performance.now();
    requestDraw();
    return true;
  }

  function canSwipeHallCandidates() {
    return (
      (inHall || inOffice) &&
      selectedHallCandidate !== undefined &&
      votingOptions().length > 1
    );
  }

  function startHallCandidateSwipe() {
    if (!canSwipeHallCandidates() || !selectedHallCandidate) return false;
    const index = votingOptions().findIndex(
      ({ id }) => id === selectedHallCandidate,
    );
    if (
      index === -1 ||
      !votingCards()?.cardCameraTarget(selectedHallCandidate, cardTop)
    )
      return false;
    // Pick up a swipe from the pose that is already on screen.
    interruptHallTravel();
    targetYaw = yaw;
    targetPitch = pitch;
    turning = false;
    hallSwipe = {
      index,
      origin: eye.clone(),
      worldPerPixel:
        (2 * eye.distanceTo(cardTop)) /
        (viewportWidth * camera.projectionMatrix.elements[0]),
    };
    return true;
  }

  function moveHallCandidateSwipe(offsetX: number) {
    const candidates = votingCards();
    if (!hallSwipe || !candidates) return;
    const { index, origin, worldPerPixel } = hallSwipe;
    const neighbor = votingOptions()[index - Math.sign(offsetX)];
    eye
      .copy(origin)
      .addScaledVector(
        candidates.right,
        -offsetX * worldPerPixel * (neighbor ? 1 : 0.2),
      );
    requestDraw();
  }

  function endHallCandidateSwipe(direction: number, velocity: number) {
    if (!hallSwipe) return;
    const next = votingOptions()[hallSwipe.index + direction];
    focusHallCandidate(next?.id ?? selectedHallCandidate, true, {
      from: eye.clone(),
      velocityX:
        next && direction ? -velocity * hallSwipe.worldPerPixel * 1000 : 0,
    });
  }

  function prepareHall() {
    if (!hallRoom) {
      hall = buildCentralHall(requestDraw);
      hall.setRefreshCaption(hallRefreshCaption);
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
      hallCandidateCards = mountHallCandidateCards(
        hallScene,
        hallOptions,
        artwork,
        hallVoteCounts,
        requestDraw,
      );
      hallSign = mountVotingSign(hallScene, "ВЕЛИКА САЛА", hallReturnSign);
      hallSign.setOpen(votingEndsAt !== undefined);
      hallTicker = mountHallTicker(
        hallScene,
        activityLayer,
        hallNotice,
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

  function prepareOffice() {
    if (!officeRoom) {
      office = buildPresidentsOffice(requestDraw);
      office.setRefreshTimer(officeRefreshTimer);
      officeRoom = officeDoorway.attach(office.scene, officeDoorOpening);
      officeSign = mountVotingSign(office.scene, "ВЕЛИКА САЛА", {
        y: officeDoorOpening.height + 0.36,
        z: officeDoorOpening.z - 0.45,
        scale: 0.64,
      });
      officeSign.setOpen(votingEndsAt !== undefined);
      mountOfficePoll();
    }
    return officeRoom;
  }

  function mountOfficePoll() {
    officeCandidateCards?.dispose();
    officeTicker?.dispose();
    officeCandidateCards = officeTicker = undefined;
    if (!officeRoom || !officePoll) return;
    if (officeOptions.length) {
      officeCandidateCards = mountHallCandidateCards(
        officeRoom.scene,
        officeOptions,
        artwork,
        officeVoteCounts,
        requestDraw,
        officeCardLayout,
      );
    }
    officeTicker = mountHallTicker(
      officeRoom.scene,
      activityLayer,
      officePoll.status === "paused"
        ? hallPausedAnnouncement
        : officePoll.ticker,
      renderer.capabilities.maxTextureSize,
      requestDraw,
      officeTickerMount,
    );
  }

  function prepareOfficeDoorInChamber() {
    prepareChamber();
    return chamberOfficeDoor;
  }

  function crossDoorway(
    source: typeof chamberRoom,
    position: THREE.Vector3,
    connectedRoom: "hall" | "office",
  ) {
    const nextRoom = inHall || inOffice ? "chamber" : connectedRoom;
    const destination =
      nextRoom === "hall"
        ? prepareHall()
        : nextRoom === "office"
          ? prepareOffice()
          : connectedRoom === "hall"
            ? prepareChamber()
            : prepareOfficeDoorInChamber();
    positionAcrossDoor(position, source.opening, destination.opening, position);
    // Never leave the eye exactly on the shared plane after a fixed-size step.
    position.x -= 0.001 * Math.sin(destination.opening.angle ?? 0);
    position.z -= 0.001 * Math.cos(destination.opening.angle ?? 0);
    walkingEyeHeight = position.y - destination.opening.floor;
    heading += doorwayTurn(source.opening, destination.opening);
    clearRoomVoteEffect();
    inHall = nextRoom === "hall";
    inOffice = nextRoom === "office";
    candidateView = false;
    selectHallCandidate(undefined);
    updateProjection();
    pausedWalking = false;
    if (inHall || inOffice) ticker.pause();
    if (!inHall) {
      hallTicker?.pause();
      hallCandidateCards?.hover(null);
    }
    if (!inOffice) {
      officeTicker?.pause();
      officeCandidateCards?.hover(null);
    }
    arrivingFromDoor = nextRoom;
    renderer.shadowMap.needsUpdate = true;
    cards?.hover(null);
    activity.clear();
    showHint(null);
    if (connectedRoom === "office") onOfficeDoor("walk");
    else if (inHall) onEnterHall("walk");
    else onHallExit("walk");
  }

  function visitHall(fromChamberDoor = false) {
    if (fromChamberDoor && arrivingFromDoor === "hall") {
      arrivingFromDoor = undefined;
      return;
    }
    arrivingFromDoor = undefined;
    resetDisplayZoom();
    prepareHall();
    if (!inHall) clearRoomVoteEffect();
    officeTicker?.pause();
    inHall = true;
    inOffice = false;
    candidateView = !fromChamberDoor;
    selectHallCandidate(undefined);
    ticker.pause();
    onBalcony = false;
    walkingEyeHeight = hallEyeHeight;
    stopWalking();
    walkingEye = pendingSeat = travel = undefined;
    pausedWalking = false;
    deferredRating = undefined;
    turning = false;
    eye.set(0, hallEyeHeight, fromChamberDoor ? hallStartZ : hallOverviewZ());
    if (fromChamberDoor) walkingEye = eye.clone();
    heading = yaw = pitch = targetYaw = targetPitch = 0;
    level = fromChamberDoor ? 0.14 : hallOverviewPitch;
    updateProjection();
    cards?.hover(null);
    hallCandidateCards?.hover(null);
    activity.clear();
    showHint(null);
    canvas.style.cursor = "";
    lastFrame = performance.now();
    requestDraw();
  }

  function visitOffice(fromWalk = false) {
    if (fromWalk && arrivingFromDoor === "office") {
      arrivingFromDoor = undefined;
      return;
    }
    arrivingFromDoor = undefined;
    resetDisplayZoom();
    prepareOffice();
    if (!inOffice) clearRoomVoteEffect();
    inHall = false;
    inOffice = true;
    candidateView = !fromWalk;
    onBalcony = pausedWalking = turning = false;
    selectHallCandidate(undefined);
    ticker.pause();
    hallTicker?.pause();
    officeCandidateCards?.hover(null);
    stopWalking();
    walkingEye = pendingSeat = travel = undefined;
    deferredRating = undefined;
    walkingEyeHeight = officeEyeHeight;
    eye.set(officeStartingView.x, officeEyeHeight, officeStartingView.z);
    heading = officeStartingView.heading;
    yaw = pitch = targetYaw = targetPitch = 0;
    level = officeStartingView.pitch;
    updateProjection();
    cards?.hover(null);
    activity.clear();
    showHint(null);
    canvas.style.cursor = "";
    lastFrame = performance.now();
    requestDraw();
  }

  function enterDoorway(target: DoorwayTarget) {
    if (onBalcony) return false;
    if (target === "office-doorway") {
      if (inHall) return false;
      officeDoorwayMarker.hidden = true;
      onOfficeDoor("portal");
      return true;
    }
    if (inOffice) return false;
    doorwayMarker.hidden = true;
    if (inHall) onHallExit("portal");
    else onEnterHall("portal");
    return true;
  }

  function showHallVote(candidateId: string, pollId?: string) {
    if (
      (pollId !== undefined &&
        pollId !== (inOffice ? officePoll?.id : hallPollKey)) ||
      !votingCards()?.cardTop(candidateId, cardTop)
    )
      return;
    votedHallCandidate = candidateId;
    hallVoteStartedAt = performance.now();
    activity.show({ memberId: candidateId, points: 1, warnings: 0 });
    requestDraw();
  }

  function positionDoorwayMarker(
    sign: ReturnType<typeof mountVotingSign>,
    marker: HTMLDivElement,
  ) {
    const { normal, right, width, height, position } = sign;
    if (markerPosition.copy(camera.position).sub(position).dot(normal) <= 0)
      return false;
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
    markerTopLeft.copy(position).addScaledVector(right, width / 2);
    markerTopLeft.y += height / 2;
    markerTopLeft.project(camera);
    markerBottomRight.copy(position).addScaledVector(right, -width / 2);
    markerBottomRight.y -= height / 2;
    markerBottomRight.project(camera);
    marker.style.width = `${Math.round((Math.abs(markerTopLeft.x - markerBottomRight.x) * viewportWidth) / 2)}px`;
    marker.style.height = `${Math.round((Math.abs(markerTopLeft.y - markerBottomRight.y) * viewportHeight) / 2)}px`;
    marker.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    return true;
  }

  function positionHallVoteMarker() {
    const candidates = votingCards();
    if (
      (!inHall && !inOffice) ||
      travel ||
      hallSwipe ||
      !selectedHallCandidate ||
      !candidates?.voteButtonTopEdge(
        selectedHallCandidate,
        hallVoteTopLeft,
        hallVoteTopRight,
      ) ||
      !candidates.isInFront(camera.position, hallVoteTopLeft)
    )
      return false;

    const worldWidth = hallVoteTopRight.distanceTo(hallVoteTopLeft);
    markerTopLeft.copy(hallVoteTopLeft).project(camera);
    markerBottomRight.copy(hallVoteTopRight).project(camera);
    const x =
      ((1 + (markerTopLeft.x + markerBottomRight.x) / 2) * viewportWidth) / 2;
    const y =
      ((1 - Math.min(markerTopLeft.y, markerBottomRight.y)) * viewportHeight) /
      2;
    const width =
      (Math.abs(markerTopLeft.x - markerBottomRight.x) * viewportWidth) / 2;
    if (
      Math.abs(markerTopLeft.z) >= 1 ||
      Math.abs(markerBottomRight.z) >= 1 ||
      width < 44 ||
      x < 44 ||
      x > viewportWidth - 44 ||
      y < 0 ||
      y > viewportHeight - 56
    )
      return false;

    // Use the close-up size for layout so the whole surface scales as the
    // viewer moves, with its horizontal edges parallel to the card face.
    const layoutWidth = Math.round(
      (worldWidth * viewportWidth * camera.projectionMatrix.elements[0]) /
        (2 * hallCandidateDistance()),
    );
    const worldPerPixel = worldWidth / layoutWidth;
    hallVoteAcross.copy(candidates.right).multiplyScalar(worldPerPixel);
    hallVoteDown.set(0, -worldPerPixel, 0);
    hallViewProjection.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    hallVoteProjection.setViewport(
      hallViewProjection,
      viewportWidth,
      viewportHeight,
    );
    hallVoteMarker.style.width = `${layoutWidth}px`;
    hallVoteMarker.style.transform = hallVoteProjection.cssTransform(
      hallVoteTopLeft,
      hallVoteAcross,
      hallVoteDown,
    );
    return true;
  }

  function renderFrame(inMotion: boolean, pixelBudget = 1_440_000) {
    const fullRatio = Math.min(window.devicePixelRatio, 2);
    const ratio = inMotion
      ? Math.min(
          fullRatio,
          Math.sqrt(pixelBudget / (viewportWidth * viewportHeight)),
        )
      : fullRatio;
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    const room =
      inHall && hallRoom
        ? hallRoom
        : inOffice && officeRoom
          ? officeRoom
          : chamberRoom;
    if (!inOffice)
      doorway.update(camera, room, inHall ? prepareChamber : prepareHall);
    if (!inHall)
      officeDoorway.update(
        camera,
        inOffice ? room : chamberOfficeDoor,
        inOffice ? prepareOfficeDoorInChamber : prepareOffice,
      );
    renderer.render(room.scene, camera);
    const hallMarkerSign = inHall ? hallSign : chamberSign;
    doorwayMarker.hidden =
      onBalcony ||
      inOffice ||
      !hallMarkerSign ||
      !positionDoorwayMarker(hallMarkerSign, doorwayMarker);
    const officeMarkerSign = inOffice ? officeSign : chamberOfficeSign;
    officeDoorwayMarker.hidden =
      onBalcony ||
      inHall ||
      !officeMarkerSign ||
      !positionDoorwayMarker(officeMarkerSign, officeDoorwayMarker);
    hallVoteMarker.hidden = !positionHallVoteMarker();
    activity.position((memberId) => {
      if (inHall || inOffice) {
        const candidates = votingCards();
        if (
          !candidates?.cardTop(memberId, cardTop) ||
          !candidates.isInFront(camera.position, cardTop)
        )
          return null;
      } else if (!cards?.cardTop(memberId, cardTop)) return null;
      cardTop.project(camera);
      const { x, y, z } = cardTop;
      if (Math.abs(x) > 1 || Math.abs(y) > 1 || Math.abs(z) > 1) return null;
      return {
        x: Math.round(((x + 1) * viewportWidth) / 2),
        y: Math.round(((1 - y) * viewportHeight) / 2),
      };
    });
  }

  function draw() {
    frame = 0;
    if (!cards && !inHall && !inOffice) return;
    const now = performance.now();
    if (walkLookChanged) {
      walkLookUntil = now + walkLookSettleMs;
      walkLookChanged = false;
    }
    const walkLookDelay = walkLookUntil - now;
    const delta = Math.max(0, now - lastFrame);
    const cardMotionSeconds = Math.max(1 / 120, Math.min(delta / 1000, 1 / 30));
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
        const swipeAxis = votingCards()?.right;
        if (travel.swipeVelocityX !== undefined && swipeAxis) {
          // Critically damped spring with the finger's release velocity.
          const seconds = travel.elapsed / 1000;
          const displacement = swayOffset
            .copy(travel.from)
            .sub(eye)
            .dot(swipeAxis);
          const easedDisplacement =
            (displacement +
              (travel.swipeVelocityX + hallSwipeDamping * displacement) *
                seconds) *
            Math.exp(-hallSwipeDamping * seconds);
          const currentDisplacement = swayOffset
            .copy(camera.position)
            .sub(eye)
            .dot(swipeAxis);
          camera.position.addScaledVector(
            swipeAxis,
            easedDisplacement - currentDisplacement,
          );
        }
        camera.position.y += 4 * t * (1 - t) * travel.lift;
        viewHeading += (1 - t) * travel.headingOffset;
        viewPitch += (1 - t) * travel.pitchOffset;
      }
    }
    if (zoomedDisplay) {
      const halfField = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const { width, height } = interior.displaySize;
      const distance = Math.max(
        width / (2 * halfField * camera.aspect * 0.82),
        height / (2 * halfField * 0.48),
      );
      camera.position.copy(interior.displays[zoomedDisplay].position);
      camera.position.z += distance;
      viewHeading = viewPitch = 0;
    }
    if (displayTravel) {
      const elapsed = now - displayTravel.started;
      if (elapsed >= displayTravelMs || reducedMotion.matches) {
        displayTravel = undefined;
      } else {
        const t = THREE.MathUtils.smootherstep(elapsed, 0, displayTravelMs);
        const turn = displayTravel.heading - viewHeading;
        camera.position.lerp(displayTravel.from, 1 - t);
        viewHeading += (1 - t) * Math.atan2(Math.sin(turn), Math.cos(turn));
        viewPitch = THREE.MathUtils.lerp(displayTravel.pitch, viewPitch, t);
      }
    }
    camera.rotation.set(viewPitch, viewHeading, 0, "YXZ");
    if (inHall || inOffice) {
      const candidates = votingCards();
      const moving = Boolean(travel) || turning || walkingMotion;
      const swiping = !!hallSwipe || travel?.swipeVelocityX !== undefined;
      // Keep the previous close-up sharp until the new card settles.
      if (!moving && !hallSwipe) candidates?.focus(selectedHallCandidate);
      const lifting =
        candidates?.updateLift(
          cardMotionSeconds,
          reducedMotion.matches,
          selectedHallCandidate !== undefined && !walkingEye,
        ) ?? false;
      const bursting =
        candidates?.updateVoteEffect(
          votedHallCandidate,
          hallVoteStartedAt === undefined || reducedMotion.matches
            ? undefined
            : now - hallVoteStartedAt,
        ) ?? false;
      const tickerDelay = (inOffice ? officeTicker : hallTicker)?.update(
        now,
        camera,
        {
          settled: !moving && !hallSwipe && walkLookDelay <= 0,
          cardsMoving: lifting || bursting,
          reduce: reducedMotion.matches,
        },
      );
      renderFrame(
        moving || swiping || bursting || walkLookDelay > 0,
        swiping ? hallSwipePixelBudget : undefined,
      );
      positionCardHint(
        travel
          ? undefined
          : candidates?.hoveredCardAnchor(cardTop, inOffice ? "bottom" : "top"),
      );
      if (moving || lifting || bursting) requestDraw();
      else scheduleIdleFrame(tickerDelay, walkLookDelay);
      return;
    }
    if (!cards) return;
    const glows = recordedRatingGlows.size
      ? new Map([...recordedRatingGlows, ...activity.worldGlows])
      : activity.worldGlows;
    const moving = cards.updateLift(
      cardMotionSeconds,
      activity.worldGlows,
      camera.position,
    );
    cards.updateRatingGlows(glows);
    const cameraMoving = Boolean(
      travel || displayTravel || turning || walkingMotion,
    );
    const tickerDelay = ticker.update(now, camera, {
      settled: !cameraMoving && walkLookDelay <= 0,
      cardsMoving: moving,
      reduce: reducedMotion.matches,
    });
    // Limit fragment work during motion, then draw one sharp resting frame.
    // Only resize the WebGL buffer when the resolution actually changes.
    renderFrame(cameraMoving || walkLookDelay > 0);
    positionCardHint(
      travel || zoomedDisplay || displayTravel
        ? undefined
        : cards.hoveredCardTop(cardTop),
    );
    if (cameraMoving || moving) requestDraw();
    else scheduleIdleFrame(tickerDelay, walkLookDelay);
  }

  function scheduleIdleFrame(
    tickerDelay: number | undefined,
    walkLookDelay: number,
  ) {
    // Restore full resolution after a pause in look input even if the ticker is idle.
    const delay =
      walkLookDelay > 0
        ? Math.min(tickerDelay ?? walkLookDelay, walkLookDelay)
        : tickerDelay;
    if (delay !== undefined)
      idleDrawTimer = window.setTimeout(requestDraw, delay);
  }

  function positionCardHint(hovered?: { name: string }) {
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
  }
  function requestDraw() {
    window.clearTimeout(idleDrawTimer);
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function updateProjection() {
    camera.fov = candidateView ? candidateFov : roomFov;
    const halfWidth =
      camera.aspect * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    let minimumHalfWidth = candidateView
      ? Math.tan(THREE.MathUtils.degToRad(overviewMinHorizontalFov / 2))
      : 0;
    if (candidateView && inOffice && !selectedHallCandidate) {
      // Back up before widening the lens. Only oversized rows need extra
      // coverage once the camera reaches the opposite wall.
      const { width, gap, x } = officeCardLayout;
      const rowWidth = officeOptions.length * (width + gap) - gap;
      const padding = 0.65;
      const halfRow = officeOptions.length
        ? Math.max(rowWidth + padding, officeTickerMount.width) / 2
        : 0;
      eye.x = THREE.MathUtils.clamp(
        x + halfRow / Math.max(halfWidth, minimumHalfWidth),
        officeStartingView.x,
        officeStartingView.maxX,
      );
      minimumHalfWidth = Math.max(minimumHalfWidth, halfRow / (eye.x - x));
    }
    camera.zoom = minimumHalfWidth
      ? Math.min(1, halfWidth / minimumHalfWidth)
      : 1;
    camera.updateProjectionMatrix();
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
    updateProjection();
    requestDraw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  let clockTimer: number;
  let week = assemblyVotingWeek(Date.now());
  let votingEndsAt: number | undefined;
  function updateClock() {
    window.clearTimeout(clockTimer);
    if (document.hidden) return;
    const now = votingEndsAt === undefined ? Date.now() : votingNow();
    if (now < week.startsAt || now >= week.endsAt)
      week = assemblyVotingWeek(now);
    const title =
      votingEndsAt === undefined ? "Ресет табеле за:" : "Крај гласања за:";
    const seconds = Math.max(
      0,
      Math.ceil(((votingEndsAt ?? now) - now) / 1000),
    );
    const timePart = (part: number) => String(part).padStart(2, "0");
    const countdown =
      votingEndsAt === undefined
        ? formatVotingCountdown(week.endsAt, now)
        : [
            { label: "сати", value: timePart(Math.floor(seconds / 3600)) },
            { label: "минута", value: timePart(Math.floor(seconds / 60) % 60) },
            { label: "секунди", value: timePart(seconds % 60) },
          ];
    interior.paintVotingCountdown(title, countdown);
    showCountdown(
      `${title} ${countdown.map(({ value, label }) => `${value} ${label}`).join(", ")}`,
    );
    requestDraw();
    const interval = votingEndsAt === undefined ? minuteMs : 1000;
    if (votingEndsAt === undefined || seconds > 0)
      clockTimer = window.setTimeout(updateClock, interval - (now % interval));
  }
  function onVisibilityChange() {
    stopWalking();
    if (!assemblyVotingPaused) updateClock();
    if (document.hidden) {
      window.clearTimeout(idleDrawTimer);
      ticker.pause();
      hallTicker?.pause();
      officeTicker?.pause();
    } else {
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
    visitOffice,
    toggleDisplay,
    setVotingDeadline(endsAt: number | undefined) {
      if (votingEndsAt === endsAt) return;
      votingEndsAt = endsAt;
      hallSign?.setOpen(endsAt !== undefined);
      officeSign?.setOpen(endsAt !== undefined);
      updateClock();
    },
    visitHallCandidate(candidateId: string | undefined, animate: boolean) {
      return focusHallCandidate(
        candidateId === selectedHallCandidate ? undefined : candidateId,
        animate,
      );
    },
    focusHallCandidate,
    canSwipeHallCandidates,
    startHallCandidateSwipe,
    moveHallCandidateSwipe,
    endHallCandidateSwipe,
    showHallVote,
    rollbackHallVote(pollId: string, ownOptionId?: string) {
      if (
        (!inHall && !inOffice) ||
        pollId !== (inOffice ? officePoll?.id : hallPollKey)
      )
        return;
      activity.clear();
      votedHallCandidate = ownOptionId;
      hallVoteStartedAt = undefined;
      requestDraw();
    },
    setOfficeRefreshTimer(timer: string | null) {
      officeRefreshTimer = timer;
      office?.setRefreshTimer(timer);
    },
    setHallRefreshCaption(caption: string) {
      hallRefreshCaption = caption;
      hall?.setRefreshCaption(caption);
    },
    hallSelection() {
      return (inHall || inOffice) && !travel && !hallSwipe
        ? selectedHallCandidate
        : undefined;
    },
    updateHallPoll(
      poll: HallPoll | null | undefined,
      counts?: Readonly<Record<string, number>>,
    ) {
      const key = poll === null ? null : poll?.id;
      const newPoll = key !== hallPollKey;
      hallNotice =
        poll?.status === "paused"
          ? hallPausedAnnouncement
          : (poll?.ticker ?? hallInitialTicker);
      hallTicker?.setNotice(hallNotice);
      if (poll !== undefined) hallVoteCounts = counts ?? {};
      if (newPoll || (poll && cardLineupChanged(hallOptions, poll.options))) {
        if (inHall && selectedHallCandidate)
          focusHallCandidate(undefined, false);
        hallPollKey = key;
        hallOptions = hallPollCandidates(occupants, poll);
        if (hallRoom) {
          hallCandidateCards?.dispose();
          hallCandidateCards = mountHallCandidateCards(
            hallRoom.scene,
            hallOptions,
            artwork,
            hallVoteCounts,
            requestDraw,
          );
        }
        if (inHall && newPoll) visitHall();
        else if (inHall && candidateView) eye.z = hallOverviewZ();
      } else {
        hallCandidateCards?.updateVoteCounts(hallVoteCounts);
      }
      requestDraw();
    },
    updateOfficePoll(
      poll: HallPoll | null | undefined,
      counts: Readonly<Record<string, number>> | undefined,
    ) {
      const changed =
        poll?.id !== officePoll?.id ||
        (poll && cardLineupChanged(officeOptions, poll.options));
      officePoll = poll;
      officeVoteCounts = counts ?? {};
      if (changed) {
        if (inOffice) clearRoomVoteEffect();
        if (inOffice && selectedHallCandidate)
          focusHallCandidate(undefined, false);
        officeOptions = hallPollCandidates(occupants, poll ?? null);
        mountOfficePoll();
        if (inOffice) updateProjection();
      } else officeCandidateCards?.updateVoteCounts(officeVoteCounts);
      if (poll)
        officeTicker?.setNotice(
          poll.status === "paused" ? hallPausedAnnouncement : poll.ticker,
        );
      requestDraw();
    },
    highlightHallVote(candidateId: string | undefined) {
      if (votedHallCandidate === candidateId) return;
      votedHallCandidate = candidateId;
      hallVoteStartedAt = undefined;
      if (!candidateId) votingCards()?.updateVoteEffect(undefined, undefined);
      requestDraw();
    },
    enterDoorway,
    pauseWalking() {
      resetDisplayZoom();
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
      resetDisplayZoom();
      interruptHallTravel();
      hallSwipe = undefined;
      votingCards()?.hover(null);
      // The overview can back up to fit the ballot. Start walking from
      // the same clear spot near the doorway on every screen.
      if (candidateView && inOffice && !selectedHallCandidate)
        eye.x = officeStartingView.x;
      candidateView = false;
      updateProjection();
      const resuming = pausedWalking;
      pausedWalking = false;
      walkingEye = (
        resuming || inHall || inOffice ? eye : standingPoint
      ).clone();
      if (!resuming) {
        currentWalk().place(walkingEye);
        walkingEyeHeight = inHall || inOffice ? eye.y : viewerEyeHeight;
        walkingEye.y = walkingHeight(walkingEye);
      }
      yaw = targetYaw = camera.rotation.y - heading;
      pitch = targetPitch = camera.rotation.x - level;
      turning = false;
      travel = pendingSeat = undefined;
      canvas.style.cursor = "";
      if (!inHall && !inOffice && !resuming) mountCards(undefined, walkingEye);
      requestDraw();
    },
    step,
    walkInput(input: number | string, direction?: WalkDirection) {
      if (!direction) {
        walkInputs.delete(input);
      } else if (walkingEye && !zoomedDisplay && !walkInputs.has(input)) {
        if (!walkInputs.size && !joystickInput) lastFrame = performance.now();
        walkInputs.set(input, direction);
        step(direction);
      }
    },
    steerJoystick(direction?: WalkVector, takeStep = false) {
      if (!walkingEye || zoomedDisplay) return;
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
    showAnnouncements(notice: string, hallOpen: boolean, officeOpen: boolean) {
      chamberSign.setOpen(hallOpen);
      chamberOfficeSign.setOpen(officeOpen);
      ticker.setNotice(notice);
      ticker.setVisible(Boolean(notice));
      requestDraw();
    },
    updateStandings(next: CardRatingSnapshot | undefined) {
      if (next && activityWeek !== undefined && activityWeek !== next.weekStart) {
        deferredRating = undefined;
        if (!inHall && !inOffice) activity.clear();
      }
      if (next) activityWeek = next.weekStart;
      ratings = next;
      cards?.updateStandings(next?.cards);
      requestDraw();
    },
    updateDisplayRanking(
      deputies: TopDeputies,
      title: string,
      message?: string,
    ) {
      interior.paintTopDeputies(deputies, title, message);
      requestDraw();
    },
    updateRatingHighlights(highlights: ReadonlyMap<string, RatingKind>) {
      recordedRatingGlows = new Map(
        Array.from(highlights, ([id, kind]) => [
          id,
          kind === "warning" ? warningGlowColor : voteGlowColor,
        ]),
      );
      requestDraw();
    },
    showRating(increase: RatingIncrease, selected?: SelectedRatingCard) {
      if (inHall || inOffice || document.hidden) return;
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
    retractRating(increase: RatingIncrease) {
      if (deferredRating?.increase.memberId === increase.memberId) {
        const remaining = subtractRatingIncrease(deferredRating.increase, increase);
        deferredRating = remaining ? { ...deferredRating, increase: remaining } : undefined;
      }
      activity.retract(increase);
      requestDraw();
    },
    hover(x?: number, y?: number) {
      const hasPointer = x !== undefined && y !== undefined;
      if (hasPointer) {
        const rect = canvas.getBoundingClientRect();
        raycaster.setFromCamera(
          new THREE.Vector2(
            (2 * (x - rect.left)) / rect.width - 1,
            1 - (2 * (y - rect.top)) / rect.height,
          ),
          camera,
        );
      }
      const ray = hasPointer ? raycaster.ray : null;
      const display =
        ray && !inHall && !inOffice && (zoomedDisplay ?? displayAt());
      if (display) {
        cards?.hover(null);
        canvas.style.cursor = zoomedDisplay ? "" : "zoom-in";
        showHint(null);
        requestDraw();
        return display;
      }
      const card =
        inHall || inOffice
          ? votingCards()?.hover(ray, selectedHallCandidate)
          : cards?.hover(ray);
      let doorHit: DoorwayTarget | undefined;
      if (ray && !card && !onBalcony) {
        const hallSource = inHall ? hallRoom : chamberRoom;
        const officeSource = inOffice ? officeRoom : chamberOfficeDoor;
        if (
          !inOffice &&
          hallSource &&
          doorway.hitsOpening(ray, hallSource.opening)
        )
          doorHit = "doorway";
        else if (
          !inHall &&
          officeSource &&
          officeDoorway.hitsOpening(ray, officeSource.opening)
        )
          doorHit = "office-doorway";
      }
      canvas.style.cursor = card || doorHit ? "pointer" : "";
      requestDraw();
      return doorHit ?? card;
    },
    turn(horizontal: number, vertical: number) {
      if (zoomedDisplay) return;
      interruptHallTravel();
      cards?.hover(null);
      votingCards()?.hover(null);
      canvas.style.cursor = "";
      targetYaw += horizontal;
      if (walkingEye) {
        targetPitch = THREE.MathUtils.clamp(
          targetPitch + vertical,
          -1.35 - level,
          1.35 - level,
        );
        walkLookChanged ||= yaw !== targetYaw || pitch !== targetPitch;
        yaw = targetYaw;
        pitch = targetPitch;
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
      resetDisplayZoom();
      doorwayMarker.hidden = true;
      officeDoorwayMarker.hidden = true;
      hallVoteMarker.hidden = true;
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", stopWalking);
      reducedMotion.removeEventListener("change", requestDraw);
      window.clearTimeout(clockTimer);
      window.clearTimeout(idleDrawTimer);
      cancelAnimationFrame(frame);
      activity.clear();
      cards?.dispose();
      doorway.dispose();
      officeDoorway.dispose();
      chamberSign.dispose();
      chamberOfficeSign.dispose();
      officeSign?.dispose();
      hallSign?.dispose();
      hallCandidateCards?.dispose();
      hallTicker?.dispose();
      officeCandidateCards?.dispose();
      officeTicker?.dispose();
      office?.dispose();
      hall?.dispose();
      interior.dispose();
      ticker.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
