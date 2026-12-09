"use client";

import { ArrowLeft, Footprints, House, ListOrdered } from "lucide-react";
import { assemblyViewOnly, liveAssemblyHref } from "@/lib/assembly-site";
import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from "react";
import { useCardRatings, useTopDeputies } from "./card-ratings";
import { DeputyCardArt } from "./deputy-card-art";
import { ChamberTouchControls } from "./chamber-touch-controls";
import {
  ChamberSessionResults,
  ChamberVotingNotice,
  useChamberSessionResults,
} from "./chamber-session-results";
import {
  assemblyVotingPaused,
  type RatingKind,
} from "../../../../convex/ratingContract";
import { CardRatingActions, PausedVotingNotice } from "./member-rating";
import type { Member } from "./member-map";
import { PersonalGrades } from "./personal-rating-board";
import { AssemblyVotingAction, RoomVoteAction } from "./assembly-voting-action";
import { subscribeRatingActivity } from "./local-standings";
import { useVotingWindow } from "./use-voting-hours";
import {
  centralHallHash,
  deputyCameraHref,
  isHallView,
  isOfficeView,
  presidentsOfficeHash,
} from "./use-chamber-view";
import {
  hallAnnouncement,
  hallClosedAnnouncement,
  hallPausedAnnouncement,
  hallPollCandidates,
  hallVoteInvitation,
  officePreviewPoll,
  rankHallCandidates,
  type HallCard,
} from "./hall-poll";
import {
  hallResultsConfigured,
  hallTurnstileKey,
  hallVotingConfigured,
  useHallVoting,
} from "./use-hall-voting";
import { hallVoteAction } from "../../../../convex/hallPollContract";
import { Turnstile } from "./turnstile";
import { SeatSearch } from "./seat-search";
import { readStandingsPreview } from "./standings-preview";
import { AssemblyRankingCards } from "./rang-lista/ranking-portrait";
import { RatingRanking } from "./rang-lista/rating-ranking";
import { StandingsDialog } from "./rang-lista/standings-dialog";
import { RoomStandingsTable } from "./rang-lista/standings-table";
import { topDeputiesMessage } from "./deputy-ranking";
import { ratingNumber, ratingConfiguration } from "./rating-client";
import { useRecordedRatingHighlights } from "./recorded-rating-highlights";
import { voteGlowColor } from "./vote-sparks";
import {
  candidateAge,
  cardHeight,
  cardWidth,
  isDeputyCard,
  loadCardArtwork,
  traceCardShield,
} from "./deputy-card";
import { SupportBanner } from "@/components/support-banner";
import { ProjectSupport } from "@/components/project-support";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type {
  CardHint,
  ChamberDisplay,
  ChamberOccupant,
  ChamberPlace,
  DoorwayArrival,
  DoorwayTarget,
  mountChamber,
  WalkDirection,
} from "./chamber-scene";

const tickerNotice = "Гласање";
const hallPreviewLockMs = 12_000;
const hallPreviewStorageKey = "assembly-hall-vote-preview";
const voteGlowStyle = {
  "--assembly-vote-green": voteGlowColor,
} as CSSProperties;
type HallPreviewVote = {
  candidateId: string;
  expiresAt: number;
  counts: Record<string, number>;
};
let lastHallPreviewVote: HallPreviewVote | null = null;

function readHallPreviewVote() {
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(hallPreviewStorageKey) ?? "null",
    );
    if (
      saved &&
      typeof saved.candidateId === "string" &&
      Number.isSafeInteger(saved.expiresAt)
    ) {
      const counts = Object.fromEntries(
        Object.entries(saved.counts ?? {}).filter(
          (entry): entry is [string, number] =>
            typeof entry[1] === "number" &&
            Number.isSafeInteger(entry[1]) &&
            entry[1] >= 0,
        ),
      );
      lastHallPreviewVote = {
        candidateId: saved.candidateId,
        expiresAt: saved.expiresAt,
        counts,
      };
    }
  } catch {
    // Keep the in-page preview working when session storage is unavailable.
  }
  return (
    lastHallPreviewVote && {
      ...lastHallPreviewVote,
      expiresAt:
        lastHallPreviewVote.expiresAt > Date.now()
          ? lastHallPreviewVote.expiresAt
          : 0,
    }
  );
}

function recordHallPreviewVote(
  candidateId: string,
  counts: HallPreviewVote["counts"] | undefined,
) {
  const vote: HallPreviewVote = {
    candidateId,
    expiresAt: Date.now() + hallPreviewLockMs,
    counts: { ...counts, [candidateId]: (counts?.[candidateId] ?? 0) + 1 },
  };
  lastHallPreviewVote = vote;
  try {
    sessionStorage.setItem(hallPreviewStorageKey, JSON.stringify(vote));
  } catch {
    // The preview still locks voting for this page.
  }
  return vote;
}

const lookPerPixel = 0.004;
const hallSwipeIntentPx = 8;
const hallSwipeDistancePx = 48;
const hallSwipeFlickDistancePx = 20;
const hallSwipeFlickSpeed = 0.45;
const hallSwipeFlickWindowMs = 80;
const arrowDirections: Partial<Record<string, WalkDirection>> = {
  ArrowUp: "forward",
  ArrowLeft: "left",
  ArrowDown: "backward",
  ArrowRight: "right",
};
const walkKeys: Partial<Record<string, WalkDirection>> = {
  KeyW: "forward",
  KeyA: "left",
  KeyS: "backward",
  KeyD: "right",
};
const lookSteps: Record<WalkDirection, [number, number]> = {
  left: [Math.PI / 36, 0],
  right: [-Math.PI / 36, 0],
  forward: [0, 0.07],
  backward: [0, -0.07],
};
const walkButtons = [
  { direction: "forward", label: "Напред", keycap: "W" },
  { direction: "left", label: "Улево", keycap: "A" },
  { direction: "backward", label: "Назад", keycap: "S" },
  { direction: "right", label: "Удесно", keycap: "D" },
] as const;

export type SeatViewSelection = ChamberPlace & {
  memberId?: string;
  trigger: HTMLElement | SVGRectElement;
  animateEntry: boolean;
  location?:
    | "hall"
    | "hall-entrance"
    | "rear-entrance"
    | "office"
    | "office-entrance"
    | "office-return";
};

function visitRoom(
  engine: ReturnType<typeof mountChamber> | null,
  seat: SeatViewSelection,
) {
  if (!engine) return;
  if (isHallView(seat)) engine.visitHall(seat.location === "hall-entrance");
  else if (isOfficeView(seat))
    engine.visitOffice(seat.location === "office-entrance");
  else
    engine.visit(
      seat,
      seat.animateEntry,
      seat.location === "rear-entrance"
        ? "hall"
        : seat.location === "office-return"
          ? "office"
          : undefined,
    );
}

function paintGlowMask(canvas: HTMLCanvasElement | null) {
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return;
  ctx.fillStyle = getComputedStyle(canvas).getPropertyValue("--brand").trim();
  ctx.beginPath();
  traceCardShield(ctx);
  ctx.fill();
}

function SelectedCardArtwork({
  ref,
  activityRef,
  member,
  expanded,
  highlight,
  onToggle,
}: {
  ref: Ref<HTMLDivElement>;
  activityRef: Ref<HTMLDivElement>;
  member: ChamberOccupant;
  expanded: boolean;
  highlight: RatingKind | undefined;
  onToggle: (animate: boolean) => void;
}) {
  return (
    <div
      className="assembly-seat-artwork"
      data-assembly-voted={highlight === "vote" || undefined}
      data-assembly-warned={highlight === "warning" || undefined}
      ref={ref}
    >
      <canvas
        aria-hidden="true"
        className="assembly-seat-glow"
        width={cardWidth}
        height={cardHeight}
        ref={paintGlowMask}
      />
      <DeputyCardArt
        card={member}
        detailed
        className="assembly-seat-portrait"
      />
      <div
        ref={activityRef}
        className="assembly-selected-rating-activity"
        aria-hidden="true"
      />
      <Button
        variant="ghost"
        className="assembly-seat-size-toggle"
        aria-label={`${expanded ? "Смањи" : "Увећај"} картицу: ${member.name}`}
        aria-expanded={expanded}
        onClick={(event) => onToggle(event.detail > 0)}
      />
    </div>
  );
}

export function SeatView({
  seat,
  rows,
  occupants,
  members,
  term,
  onClose,
  onVisit,
  onHallExit,
  onEnterHall,
  onOfficeDoor,
}: {
  seat: SeatViewSelection;
  rows: number[][];
  occupants: ChamberOccupant[];
  members: Pick<Member, "id" | "name" | "photoUrl">[];
  term: number;
  onClose: () => void;
  onVisit: (card: ChamberOccupant, animateEntry: boolean) => void;
  onHallExit: (arrival: DoorwayArrival) => void;
  onEnterHall: (arrival: DoorwayArrival) => void;
  onOfficeDoor: (arrival: DoorwayArrival) => void;
}) {
  const ratings = useCardRatings();
  const topDeputies = useTopDeputies();
  const recordedRatings = useRecordedRatingHighlights(term);
  const inHall = isHallView(seat);
  const inOffice = isOfficeView(seat);
  const inChamber = !inHall && !inOffice;
  const fromDoor =
    seat.location === "rear-entrance" ||
    seat.location === "hall-entrance" ||
    seat.location === "office-return" ||
    seat.location === "office-entrance";
  const member = inChamber
    ? occupants.find(({ id }) => id === seat.memberId)
    : undefined;
  const deputy = member && isDeputyCard(member) ? member : undefined;
  const selectedMemberId = deputy?.id;
  const [expandedSeat, setExpandedSeat] = useState<SeatViewSelection | null>(
    null,
  );
  const expanded = expandedSeat === seat;
  const artwork = useRef<HTMLDivElement>(null);
  const previousCardBounds = useRef<DOMRect | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const doorwayMarker = useRef<HTMLDivElement>(null);
  const officeDoorwayMarker = useRef<HTMLDivElement>(null);
  const [roomOverlay, setRoomOverlay] = useState<HTMLDivElement | null>(null);
  const hallVoteMarker = useRef<HTMLDivElement>(null);
  const [standingsPreview] = useState(() =>
    assemblyViewOnly ? undefined : readStandingsPreview(occupants),
  );
  const [hallVotePreview] = useState(
    () =>
      !assemblyViewOnly &&
      process.env.NODE_ENV === "development" &&
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).has("hall-vote-preview"),
  );
  const [hallPreviewVote, setHallPreviewVote] = useState(() =>
    hallVotePreview ? readHallPreviewVote() : null,
  );
  const hallVoteLocked = (hallPreviewVote?.expiresAt ?? 0) > 0;
  const hallVoteCounts = hallPreviewVote?.counts;
  const publicPolls = assemblyViewOnly
    ? hallResultsConfigured
    : hallVotingConfigured;
  const liveHall = publicPolls && !hallVotePreview && !standingsPreview;
  const liveOffice = publicPolls && !standingsPreview;
  const mainHallVoting = useHallVoting(liveHall, inHall);
  // Load the cards before the doorway comes into view. Voting stays room-local.
  const officeVoting = useHallVoting(liveOffice, inOffice, "office");
  const liveRoomPoll = inOffice ? liveOffice : liveHall;
  const hallVoting = inOffice ? officeVoting : mainHallVoting;
  const mainHallPoll = liveHall ? (mainHallVoting.poll ?? null) : undefined;
  const officePoll = liveOffice ? officeVoting.poll : officePreviewPoll;
  const hallPoll = inOffice ? (officePoll ?? null) : mainHallPoll;
  const activeRoomPoll =
    !inChamber && liveRoomPoll && !hallVoting.unavailable && hallVoting.open
      ? hallPoll
      : null;
  const [embeddedCounts, setEmbeddedCounts] = useState<{
    pollId: string;
    version: number;
    counts: Record<string, number>;
  }>();
  const mainHallCounts = embeddedCounts && mainHallPoll?.status === "open" && embeddedCounts.pollId === mainHallPoll.id &&
    embeddedCounts.version === mainHallPoll.resultsVersion
    ? embeddedCounts.counts
    : mainHallVoting.voteCounts;
  const officeCounts = embeddedCounts && officePoll?.status === "open" && embeddedCounts.pollId === officePoll.id &&
    embeddedCounts.version === officePoll.resultsVersion
    ? embeddedCounts.counts
    : officeVoting.voteCounts;
  const hallDescription =
    hallPoll?.status === "paused"
      ? hallPausedAnnouncement
      : (hallPoll?.question ??
        (hallPoll === null ? hallClosedAnnouncement : hallAnnouncement));
  const hallCards = useMemo(
    () => hallPollCandidates(occupants, hallPoll),
    [occupants, hallPoll],
  );
  const hallResults = hallCards.map(({ id, name, preset }) => ({
    id,
    name,
    portraitId: id,
    preset,
    votes: standingsPreview
      ? (standingsPreview.hallVotes[id] ?? 0)
      : ((inOffice ? officeCounts : mainHallCounts)?.[id] ??
        (inOffice ? 0 : hallVoteCounts?.[id]) ??
        0),
  }));
  const hallCountdown =
    hallVoting.locked &&
    hallPoll &&
    (hallPoll.status === "open" || hallPoll.status === "paused");
  const hallRefreshCaption =
    !inChamber && hallVoting.refreshTimer
      ? `Пресек гласања: ${hallVoting.refreshTimer}`
      : "";
  const activityLayer = useRef<HTMLDivElement>(null);
  const selectedActivity = useRef<HTMLDivElement>(null);
  const ratingDialogOpen = useRef(false);
  const countdown = useRef<HTMLSpanElement>(null);
  const countdownId = useId();
  const tickerNoticeId = useId();
  const voting = useVotingWindow();
  const votingEndsAt =
    !assemblyVotingPaused && voting?.open ? voting.until : undefined;
  const rankingTitle = "Ова недеља";
  const rankingMessage = topDeputiesMessage(topDeputies);
  const hallOpen =
    hallVotePreview ||
    (!mainHallVoting.unavailable && mainHallPoll?.status === "open");
  const officeOpen = !officeVoting.unavailable && officePoll?.status === "open";
  const returnAnnouncement =
    votingEndsAt !== undefined ? "Гласање за посланике је у току" : undefined;
  const hallAnnouncementText = hallOpen ? "гласање за премијера је у току" : "";
  const officeAnnouncementText = officeOpen ? "гласање је у току" : "";
  const checkingHall =
    liveHall &&
    mainHallVoting.poll === undefined &&
    !mainHallVoting.unavailable;

  const sessionResults = useChamberSessionResults(
    term,
    assemblyVotingPaused ? null : voting,
    checkingHall ? null : hallOpen,
    canvas,
  );
  const showSessionResults =
    inChamber && !fromDoor && !standingsPreview && sessionResults.visible;
  const assemblyFinished = !assemblyVotingPaused && voting?.finished;
  const assemblyNotice = assemblyVotingPaused
    ? ""
    : (voting?.message.replace(
        /^Гласање је отворено до /,
        "Гласање у овој сали је отворено до ",
      ) ?? "");
  const invitations = [
    hallOpen && hallVoteInvitation,
    officeOpen && "Гласајте за председника Србије у Кабинету председника.",
  ].filter(Boolean);
  let notice = assemblyNotice;
  if (assemblyFinished) {
    notice = invitations.length
      ? `Гласање за посланике је затворено ·\n${invitations.join("\n")}`
      : "Гласање је завршено.";
  } else if (invitations.length) {
    const chamberNotice = officeOpen
      ? assemblyNotice
          .replace(
            "Тренутно нема заказаног гласања.",
            "Гласање за посланике није заказано.",
          )
          .replace(/^Гласање је /, "Гласање за посланике је ")
      : assemblyNotice;
    notice = [
      chamberNotice.trimEnd().replace(/[^.!?…]$/, "$&."),
      ...invitations,
    ]
      .filter(Boolean)
      .join("\n");
  }
  const showTicker = Boolean(notice);
  const sceneDescription = !inChamber
    ? tickerNoticeId
    : [!assemblyVotingPaused && countdownId, showTicker && tickerNoticeId]
        .filter(Boolean)
        .join(" ") || undefined;
  const engine = useRef<ReturnType<typeof mountChamber> | null>(null);
  const [hint, setHint] = useState<CardHint | null>(null);
  const [hallCandidate, setHallCandidate] = useState<string>();
  const pendingCardClick = useRef(false);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    travel: number;
    hallSwipe?: {
      startX: number;
      startY: number;
      lastMove: number;
      velocity: number;
      axis?: "swipe" | "look";
    };
  } | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "unavailable">(
    "loading",
  );
  const [rankingOpen, setRankingOpen] = useState(false);
  const hallRanking = !inChamber ? rankHallCandidates(hallResults) : [];
  const hallRankingMessage = hallVoting.unavailable
    ? "Табела није доступна."
    : liveRoomPoll && hallVoting.poll === undefined
      ? "Учитавање…"
      : "Још нема гласова.";
  const [walkChoice, setWalkChoice] = useState<{
    selection: SeatViewSelection;
    mode: "seated" | "walking" | "paused";
  }>();
  const walkMode =
    walkChoice?.selection === seat
      ? walkChoice.mode
      : fromDoor
        ? "walking"
        : "seated";
  const walking = state === "ready" && walkMode === "walking";
  const hideRoomDetails =
    !inChamber || Boolean(member) || walkMode === "paused";
  const hadMouseLock = useRef(false);
  const mouseLockAttempt = useRef(0);
  const [mouseCapture, setMouseCapture] = useState<
    "idle" | "pending" | "locked" | "unavailable"
  >("idle");
  const mousePosition = useRef<{ x: number; y: number } | null>(null);

  function leaveWalking(mode: "paused" | "seated") {
    setWalkChoice({ selection: seat, mode });
    hadMouseLock.current = false;
    mouseLockAttempt.current++;
    setMouseCapture("idle");
    mousePosition.current = null;
    if (canvas.current && document.pointerLockElement === canvas.current)
      document.exitPointerLock();
  }

  function captureMouse(element: HTMLCanvasElement | null) {
    const attempt = ++mouseLockAttempt.current;
    const unavailable = () => {
      if (mouseLockAttempt.current === attempt) setMouseCapture("unavailable");
    };
    if (!element?.requestPointerLock) {
      unavailable();
      return;
    }
    setMouseCapture("pending");
    try {
      void element.requestPointerLock()?.catch(unavailable);
    } catch {
      unavailable();
    }
  }

  function pauseWalking() {
    leaveWalking("paused");
    engine.current?.pauseWalking();
  }

  function previewHallVote() {
    if (!hallVotePreview || hallVoteLocked) return;
    const candidateId = engine.current?.previewHallVote();
    if (!candidateId) return;
    setHallPreviewVote(recordHallPreviewVote(candidateId, hallVoteCounts));
  }

  function visitCard(card: ChamberOccupant, animate: boolean) {
    if (!inHall && card.id === seat.memberId) {
      if (walkMode !== "seated") leaveWalking("seated");
      engine.current?.visit(seat, animate);
      return;
    }
    if (walking) leaveWalking("seated");
    onVisit(card, animate);
  }

  function rankedName(id: string, name: string) {
    const occupant = occupants.find((card) => card.id === id);
    if (!occupant) return name;
    return (
      <a
        className="text-link underline"
        href={deputyCameraHref(id)}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
            return;
          event.preventDefault();
          setRankingOpen(false);
          visitCard(occupant, event.detail > 0);
        }}
      >
        {name}
      </a>
    );
  }

  function visitRankedCandidate(id: string, animate: boolean) {
    if (!engine.current?.focusHallCandidate(id, animate)) return;
    if (walkMode !== "seated") leaveWalking("seated");
    setRankingOpen(false);
  }

  function visitSceneCard(
    card: ChamberOccupant | HallCard | undefined,
    animate: boolean,
  ) {
    if (!inChamber) {
      if (
        engine.current?.visitHallCandidate(card?.id, animate) &&
        walkMode !== "seated"
      )
        leaveWalking("seated");
      return;
    }
    if (card && "seat" in card) visitCard(card, animate);
  }

  function voteInHall() {
    if (assemblyViewOnly) return;
    if (!liveRoomPoll) {
      if (inHall) previewHallVote();
      return;
    }
    const optionId = engine.current?.hallSelection();
    if (!optionId) return;
    hallVoting.vote(
      optionId,
      (target) => engine.current?.showHallVote(target.optionId, target.pollId),
      (target, ownOptionId) =>
        engine.current?.rollbackHallVote(target.pollId, ownOptionId),
    );
  }

  function enterDoorway(target: DoorwayTarget = "doorway") {
    if (state !== "ready" || !engine.current?.enterDoorway(target))
      return false;
    if (walking) pauseWalking();
    canvas.current?.focus({ preventScroll: true });
    return true;
  }

  function activateSceneAt(x: number, y: number, animate: boolean) {
    for (const [marker, target] of [
      [doorwayMarker.current, "doorway"],
      [officeDoorwayMarker.current, "office-doorway"],
    ] as const) {
      if (!marker || marker.hidden) continue;
      const { left, right, top, bottom } = marker.getBoundingClientRect();
      if (x >= left && x <= right && y >= top && y <= bottom)
        return enterDoorway(target);
    }
    const target = engine.current?.hover(x, y);
    if (target === "doorway" || target === "office-doorway")
      return enterDoorway(target);
    if (target === "countdown" || target === "ranking")
      return engine.current?.toggleDisplay(target, animate) ?? false;
    if (target || animate) visitSceneCard(target, animate);
    return Boolean(target);
  }

  const syncMouseLock = useEffectEvent(() => {
    const locked =
      canvas.current !== null && document.pointerLockElement === canvas.current;
    if (locked && !walking) {
      document.exitPointerLock();
      return;
    }
    if (!locked && hadMouseLock.current) {
      pauseWalking();
      return;
    }
    hadMouseLock.current = locked;
    if (locked) setMouseCapture("locked");
  });

  const handleMouseLockError = useEffectEvent(() => {
    if (walking && mouseCapture === "pending") setMouseCapture("unavailable");
  });

  useEffect(() => {
    const element = canvas.current;
    function handleMouseLockChange() {
      syncMouseLock();
    }
    function handleMouseLockFailure() {
      handleMouseLockError();
    }
    document.addEventListener("pointerlockchange", handleMouseLockChange);
    document.addEventListener("pointerlockerror", handleMouseLockFailure);
    return () => {
      document.removeEventListener("pointerlockchange", handleMouseLockChange);
      document.removeEventListener("pointerlockerror", handleMouseLockFailure);
      if (element && document.pointerLockElement === element)
        document.exitPointerLock();
    };
  }, []);

  function toggleCardSize(animate: boolean) {
    previousCardBounds.current =
      animate &&
      window.matchMedia("(prefers-reduced-motion: no-preference)").matches
        ? (artwork.current?.getBoundingClientRect() ?? null)
        : null;
    setExpandedSeat(expanded ? null : seat);
  }

  useLayoutEffect(() => {
    const card = artwork.current;
    const from = previousCardBounds.current;
    previousCardBounds.current = null;
    if (!card || !from) return;

    // The landscape layouts have different anchors. Start at the visible
    // bounds, including any unfinished motion, then move to the new layout.
    const to = card.getBoundingClientRect();
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    const scale = from.width / to.width;
    const style = getComputedStyle(card);
    const duration = style.getPropertyValue("--motion-duration-panel").trim();
    const animation = card.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
        { transform: "none" },
      ],
      {
        duration: parseFloat(duration) * (duration.endsWith("ms") ? 1 : 1000),
        easing: style.getPropertyValue("--motion-ease-out").trim(),
      },
    );
    return () => animation.cancel();
  }, [expanded, seat]);

  const enterChamber = useEffectEvent(onHallExit);
  const enterHall = useEffectEvent(onEnterHall);
  const travelThroughOfficeDoor = useEffectEvent(onOfficeDoor);
  const initializeView = useEffectEvent(
    (mountedEngine: ReturnType<typeof mountChamber>) => {
      mountedEngine.showAnnouncements(notice, hallOpen, officeOpen);
      mountedEngine.updateStandings(ratings);
      mountedEngine.setVotingDeadline(votingEndsAt);
      mountedEngine.updateDisplayRanking(
        topDeputies,
        rankingTitle,
        rankingMessage,
      );
      mountedEngine.updateRatingHighlights(recordedRatings);
      mountedEngine.updateHallPoll(mainHallPoll, mainHallCounts);
      mountedEngine.updateOfficePoll(officePoll, officeCounts);
      mountedEngine.setOfficeRefreshTimer(officeVoting.refreshTimer);
      if (inHall) mountedEngine.setHallRefreshCaption(hallRefreshCaption);
      if (!liveHall) mountedEngine.updateHallVoteCounts(hallVoteCounts);
      visitRoom(mountedEngine, seat);
      mountedEngine.highlightHallVote(
        liveRoomPoll
          ? hallVoting.ownVote
          : inHall && hallVoteLocked
            ? hallPreviewVote?.candidateId
            : undefined,
      );
    },
  );
  useEffect(() => {
    engine.current?.showAnnouncements(notice, hallOpen, officeOpen);
  }, [hallOpen, officeOpen, notice]);
  useEffect(() => {
    engine.current?.updateHallPoll(mainHallPoll, mainHallCounts);
  }, [mainHallPoll, mainHallCounts]);
  useEffect(() => {
    engine.current?.updateOfficePoll(officePoll, officeCounts);
  }, [officePoll, officeCounts]);
  useEffect(() => {
    engine.current?.setOfficeRefreshTimer(officeVoting.refreshTimer);
  }, [officeVoting.refreshTimer]);
  useEffect(() => {
    if (inHall) engine.current?.setHallRefreshCaption(hallRefreshCaption);
  }, [inHall, hallRefreshCaption]);
  useEffect(() => {
    visitRoom(engine.current, seat);
    ratingDialogOpen.current = false;
  }, [seat]);
  useEffect(() => {
    if (liveRoomPoll && !inChamber && !assemblyViewOnly)
      engine.current?.highlightHallVote(
        hallVoting.pendingVote?.optionId ?? hallVoting.ownVote,
      );
    else if (!liveHall && !inOffice)
      engine.current?.updateHallVoteCounts(hallVoteCounts);
  }, [
    liveRoomPoll,
    liveHall,
    inOffice,
    inChamber,
    seat,
    hallPoll?.id,
    hallVoting.ownVote,
    hallVoting.pendingVote,
    hallVoteCounts,
  ]);
  useEffect(() => {
    if (liveHall || inOffice) return;
    engine.current?.highlightHallVote(
      hallVoteLocked ? hallPreviewVote?.candidateId : undefined,
    );
    if (!hallVoteLocked || !hallPreviewVote) return;
    const timeout = window.setTimeout(
      () => setHallPreviewVote((vote) => vote && { ...vote, expiresAt: 0 }),
      Math.max(0, hallPreviewVote.expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timeout);
  }, [hallPreviewVote, hallVoteLocked, liveHall, inOffice, inHall]);

  useEffect(() => {
    let mounted = true;
    const element = canvas.current;
    const activity = activityLayer.current;
    const marker = doorwayMarker.current;
    const officeMarker = officeDoorwayMarker.current;
    const voteMarker = hallVoteMarker.current;
    if (!element || !activity || !marker || !officeMarker || !voteMarker)
      return;
    function lost(event: Event) {
      event.preventDefault();
      if (marker) marker.hidden = true;
      if (officeMarker) officeMarker.hidden = true;
      if (voteMarker) voteMarker.hidden = true;
      setState("unavailable");
    }
    element.addEventListener("webglcontextlost", lost);
    Promise.all([import("./chamber-scene"), loadCardArtwork()])
      .then(([{ mountChamber }, artwork]) => {
        if (!mounted) return;
        engine.current = mountChamber(
          element,
          rows,
          occupants,
          artwork,
          activity,
          marker,
          officeMarker,
          voteMarker,
          (next) =>
            setHint((previous) =>
              previous?.name === next?.name &&
              previous?.x === next?.x &&
              previous?.y === next?.y
                ? previous
                : next,
            ),
          (remaining) => {
            if (countdown.current) countdown.current.textContent = remaining;
          },
          setHallCandidate,
          tickerNotice,
          (arrival) => enterChamber(arrival),
          (arrival) => enterHall(arrival),
          (arrival) => travelThroughOfficeDoor(arrival),
        );
        initializeView(engine.current);
        setState("ready");
      })
      .catch(() => {
        if (mounted) setState("unavailable");
      });
    return () => {
      mounted = false;
      element.removeEventListener("webglcontextlost", lost);
      engine.current?.dispose();
      engine.current = null;
    };
  }, [rows, occupants]);

  useEffect(() => {
    engine.current?.updateStandings(ratings);
  }, [ratings]);
  useEffect(() => {
    engine.current?.setVotingDeadline(votingEndsAt);
  }, [votingEndsAt]);
  useEffect(() => {
    engine.current?.updateDisplayRanking(
      topDeputies,
      rankingTitle,
      rankingMessage,
    );
  }, [topDeputies, rankingTitle, rankingMessage]);
  useEffect(() => {
    engine.current?.updateRatingHighlights(recordedRatings);
  }, [recordedRatings]);

  useEffect(
    () =>
      subscribeRatingActivity(({ term: ratingTerm, memberId, score }, canceled) => {
        if (ratingTerm !== term) return;
        const increase = {
          memberId,
          points: score === "warning" ? null : score,
          warnings: score === "warning" ? 1 : 0,
        };
        if (canceled) {
          engine.current?.retractRating(increase);
          return;
        }
        const layer = selectedActivity.current;
        engine.current?.showRating(
          increase,
          selectedMemberId && layer
            ? {
                memberId: selectedMemberId,
                layer,
                covered: ratingDialogOpen.current,
              }
            : undefined,
        );
      }),
    [term, selectedMemberId],
  );

  return (
    <Dialog
      open
      onOpenChange={(open, details) => {
        if (!open && details.reason === "escape-key") {
          if (rankingOpen) {
            details.cancel();
            setRankingOpen(false);
            return;
          }
          if (showSessionResults && !sessionResults.showNotice) {
            details.cancel();
            sessionResults.dismiss();
            return;
          }
          if (engine.current?.toggleDisplay(undefined, false)) {
            details.cancel();
            return;
          }
          if (walking) {
            details.cancel();
            pauseWalking();
            return;
          }
        }
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="assembly-seat-view"
        data-nosnippet=""
        style={voteGlowStyle}
        data-theme="light"
        data-seat-view=""
        data-room={
          inHall ? "central-hall" : inOffice ? "presidents-office" : "chamber"
        }
        showCloseButton={false}
        initialFocus="content"
        onClickCapture={(event) => {
          const target = event.target;
          if (!expanded || !(target instanceof Element)) return;
          if (
            target.closest(".assembly-seat-size-toggle, [data-session-results]")
          )
            return;
          if (target === canvas.current) {
            if (!pendingCardClick.current) return;
            // This tap dismisses the artwork before the scene can pick a seat.
            pendingCardClick.current = false;
          }
          toggleCardSize(event.detail > 0);
        }}
      >
        <canvas
          className="assembly-seat-scene"
          data-walking={walking || undefined}
          data-mouse-capture={walking ? mouseCapture : undefined}
          ref={canvas}
          tabIndex={state === "ready" ? 0 : -1}
          aria-label={
            inOffice
              ? `Кабинет председника. Стрелицама окрените поглед. У режиму шетње крећите се палицом или тастерима W, A, S и D.${officePoll ? " Изаберите картицу тастерима Page Up и Page Down." : ""}`
              : inHall
                ? walking
                  ? "Шетња по централном холу. Крећите се палицом или тастерима W, A, S и D. Отворена врата наспрам застава воде у Велику салу."
                  : "Поглед на централни хол. Отворена врата наспрам застава воде у Велику салу."
                : walking
                  ? "Шетња по сали. Крећите се палицом или тастерима W, A, S и D. Померајте миш, превуците сцену или користите стрелице за окретање. Притисните Escape или дугме Шетња да станете на тренутном месту. Кликните на картицу или притисните Enter за поглед са тог седишта."
                  : walkMode === "paused"
                    ? "Поглед са места где сте завршили шетњу. Стрелицама окрените поглед или притисните дугме Шетња да наставите."
                    : "Поглед са изабраног седишта. Пређите показивачем преко картице да се окрене ка вама. Стрелицама окрените поглед. Кликните на картицу или притисните Enter за поглед са седишта тог посланика."
          }
          aria-describedby={state === "ready" ? sceneDescription : undefined}
          aria-keyshortcuts={
            inChamber
              ? "1 2"
              : inOffice && officePoll
                ? "PageUp PageDown"
                : undefined
          }
          onKeyDown={(event) => {
            if (
              event.key === "Escape" &&
              engine.current?.toggleDisplay(undefined, false)
            ) {
              event.preventDefault();
              event.stopPropagation();
              return;
            }
            if (walking && event.key === "Escape" && !showSessionResults) {
              event.preventDefault();
              event.stopPropagation();
              pauseWalking();
              return;
            }
            if (event.key === "Enter") {
              const rect = event.currentTarget.getBoundingClientRect();
              const x = rect.left + rect.width / 2;
              const y = rect.top + rect.height / 2;
              if (activateSceneAt(x, y, false)) event.preventDefault();
              return;
            }
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            if (
              inOffice &&
              hallResults.length &&
              (event.key === "PageUp" || event.key === "PageDown")
            ) {
              event.preventDefault();
              const index = hallResults.findIndex(
                ({ name }) => name === hallCandidate,
              );
              const count = hallResults.length;
              const step = event.key === "PageUp" ? -1 : 1;
              const next =
                index < 0
                  ? step < 0
                    ? count - 1
                    : 0
                  : (index + step + count) % count;
              visitSceneCard(hallResults[next], false);
              return;
            }
            const display: ChamberDisplay | undefined =
              event.key === "1"
                ? "countdown"
                : event.key === "2"
                  ? "ranking"
                  : undefined;
            if (display && inChamber) {
              event.preventDefault();
              if (!event.repeat) engine.current?.toggleDisplay(display, false);
              return;
            }
            const direction = walkKeys[event.code];
            if (walking && direction) {
              event.preventDefault();
              if (!event.repeat)
                engine.current?.walkInput(event.code, direction);
              return;
            }
            const look = arrowDirections[event.key];
            if (look) {
              event.preventDefault();
              engine.current?.turn(...lookSteps[look]);
            }
          }}
          onKeyUp={(event) => {
            if (walkKeys[event.code]) engine.current?.walkInput(event.code);
          }}
          onBlur={() => {
            for (const code of Object.keys(walkKeys))
              engine.current?.walkInput(code);
          }}
          onPointerDown={(event) => {
            if (
              (!event.isPrimary && !walking) ||
              event.button !== 0 ||
              drag.current
            )
              return;
            pendingCardClick.current = false;
            if (walking && event.pointerType === "mouse") return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = {
              id: event.pointerId,
              travel: 0,
              x: event.clientX,
              y: event.clientY,
              hallSwipe:
                !inChamber &&
                walkMode === "seated" &&
                event.pointerType === "touch" &&
                engine.current?.canSwipeHallCandidates()
                  ? {
                      startX: event.clientX,
                      startY: event.clientY,
                      lastMove: event.timeStamp,
                      velocity: 0,
                    }
                  : undefined,
            };
          }}
          onMouseMove={(event) => {
            if (!walking || document.pointerLockElement !== event.currentTarget)
              return;
            engine.current?.turn(
              -event.movementX * lookPerPixel,
              -event.movementY * lookPerPixel,
            );
          }}
          onPointerMove={(event) => {
            if (walking && event.pointerType === "mouse") {
              if (document.pointerLockElement === event.currentTarget) return;
              const previous = mousePosition.current;
              mousePosition.current = { x: event.clientX, y: event.clientY };
              if (previous) {
                engine.current?.turn(
                  (previous.x - event.clientX) * lookPerPixel,
                  (previous.y - event.clientY) * lookPerPixel,
                );
              }
              return;
            }
            const prev = drag.current;
            if (!prev) {
              if (event.pointerType !== "touch")
                engine.current?.hover(event.clientX, event.clientY);
              return;
            }
            if (prev.id !== event.pointerId) return;
            const dx = event.clientX - prev.x;
            const dy = event.clientY - prev.y;
            prev.travel += Math.hypot(dx, dy);
            prev.x = event.clientX;
            prev.y = event.clientY;
            const swipe = prev.hallSwipe;
            if (swipe && swipe.axis !== "look") {
              const offsetX = event.clientX - swipe.startX;
              const offsetY = event.clientY - swipe.startY;
              const elapsed = event.timeStamp - swipe.lastMove;
              if (elapsed > 0) swipe.velocity = dx / elapsed;
              swipe.lastMove = event.timeStamp;
              if (!swipe.axis) {
                if (Math.hypot(offsetX, offsetY) < hallSwipeIntentPx) return;
                swipe.axis =
                  Math.abs(offsetX) > Math.abs(offsetY) &&
                  engine.current?.startHallCandidateSwipe()
                    ? "swipe"
                    : "look";
              }
              if (swipe.axis === "swipe") {
                engine.current?.moveHallCandidateSwipe(offsetX);
                return;
              }
              engine.current?.turn(
                offsetX * lookPerPixel,
                offsetY * lookPerPixel,
              );
              return;
            }
            engine.current?.turn(dx * lookPerPixel, dy * lookPerPixel);
          }}
          onPointerLeave={() => {
            mousePosition.current = null;
            engine.current?.hover();
          }}
          onPointerUp={(event) => {
            if (walking && event.pointerType === "mouse") {
              pendingCardClick.current = event.button === 0;
              return;
            }
            const prev = drag.current;
            if (prev?.id !== event.pointerId) return;
            drag.current = null;
            const swipe = prev.hallSwipe;
            if (swipe?.axis === "swipe") {
              const offset = event.clientX - swipe.startX;
              const speed =
                event.timeStamp - swipe.lastMove <= hallSwipeFlickWindowMs
                  ? Math.max(-2, Math.min(2, swipe.velocity))
                  : 0;
              const flick =
                Math.abs(offset) >= hallSwipeFlickDistancePx &&
                speed * Math.sign(offset) >= hallSwipeFlickSpeed;
              const direction =
                Math.abs(offset) >= hallSwipeDistancePx || flick
                  ? -Math.sign(offset)
                  : 0;
              engine.current?.endHallCandidateSwipe(direction, speed);
              return;
            }
            const tapped = prev.travel < 5;
            if (
              tapped &&
              event.pointerType === "touch" &&
              !inChamber &&
              walkMode === "seated"
            ) {
              // A preceding swipe can suppress the browser's synthesized click.
              pendingCardClick.current = false;
              activateSceneAt(event.clientX, event.clientY, true);
              return;
            }
            pendingCardClick.current = tapped;
          }}
          onClick={(event) => {
            const locked = document.pointerLockElement === event.currentTarget;
            if (!locked && !pendingCardClick.current) return;
            pendingCardClick.current = false;
            const bounds =
              locked && event.currentTarget.getBoundingClientRect();
            const x = bounds ? bounds.left + bounds.width / 2 : event.clientX;
            const y = bounds ? bounds.top + bounds.height / 2 : event.clientY;
            activateSceneAt(x, y, true);
          }}
          onLostPointerCapture={(event) => {
            const prev = drag.current;
            if (prev?.id !== event.pointerId) return;
            drag.current = null;
            if (prev.hallSwipe?.axis === "swipe")
              engine.current?.endHallCandidateSwipe(0, 0);
          }}
        />
        {!inChamber && assemblyViewOnly && (
          <div ref={setRoomOverlay} className="assembly-hall-turnstile" />
        )}
        <div ref={hallVoteMarker} className="assembly-hall-vote-marker" hidden>
          {assemblyViewOnly && activeRoomPoll ? (
            process.env.NEXT_PUBLIC_ASSEMBLY_VOTING_ORIGIN ? (
              <RoomVoteAction
                room={inOffice ? "office" : "hall"}
                key={activeRoomPoll.id}
                pollId={activeRoomPoll.id}
                overlay={roomOverlay}
                selection={() => engine.current?.hallSelection()}
                highlight={(id) => engine.current?.highlightHallVote(id)}
                onOptimistic={(id) => engine.current?.showHallVote(id, activeRoomPoll.id)}
                onRollback={(id) => engine.current?.rollbackHallVote(activeRoomPoll.id, id)}
                onCounts={(version, counts) => {
                  setEmbeddedCounts((previous) => {
                    if (version === undefined || !counts)
                      return previous?.pollId === activeRoomPoll.id ? undefined : previous;
                    if (
                      previous?.pollId === activeRoomPoll.id && previous.version === version &&
                      Object.keys(previous.counts).length === Object.keys(counts).length &&
                      Object.entries(counts).every(([id, count]) => previous.counts[id] === count)
                    ) return previous;
                    return { pollId: activeRoomPoll.id, version, counts };
                  });
                }}
              />
            ) : (
              <AssemblyVotingAction
                className="w-full whitespace-normal"
                target={{ view: inOffice ? "office" : "hall" }}
                getTarget={() => ({
                  view: inOffice ? "office" : "hall",
                  candidate: engine.current?.hallSelection(),
                })}
                fallback={liveAssemblyHref(
                  inOffice ? presidentsOfficeHash : centralHallHash,
                )}
                label={inOffice ? "Кабинет председника" : "Централни хол"}
              >
                Гласај
              </AssemblyVotingAction>
            )
          ) : (
            !assemblyViewOnly &&
            !hallVoting.pendingVote &&
            (activeRoomPoll || (inHall && hallVotePreview && !hallVoteLocked)) && (
              <Button
                variant="outline"
                className="w-full whitespace-normal disabled:opacity-100"
                disabled={Boolean(hallCountdown)}
                onClick={voteInHall}
              >
                {hallCountdown ? hallVoting.timer : "Гласај"}
              </Button>
            )
          )}
        </div>
        {inHall && hallVotePreview && (
          <span className="sr-only" role="status">
            {hallVoteLocked ? "Пробни глас је забележен." : ""}
          </span>
        )}
        {!inChamber &&
          liveRoomPoll &&
          hallVoting.verifying &&
          hallTurnstileKey && (
            <div className="assembly-hall-turnstile">
              <Turnstile
                siteKey={hallTurnstileKey}
                action={hallVoteAction}
                onFailure={hallVoting.failChallenge}
                onToken={hallVoting.confirmChallenge}
              />
            </div>
          )}
        <Dialog
          open={Boolean(activeRoomPoll && hallVoting.notice)}
          onOpenChange={(open) => {
            if (!open) hallVoting.setNotice(null);
          }}
        >
          {hallVoting.notice && (
            <DialogContent className="text-center" initialFocus="content">
              {hallVoting.notice.kind === "cooldown" ? (
                <>
                  <DialogTitle className="px-5">
                    {hallVoting.notice.cooldown.source === "network"
                      ? "Са ове мреже већ је забележен глас"
                      : "Ваш глас је већ забележен"}
                  </DialogTitle>
                  <DialogDescription>
                    {hallVoting.locked
                      ? `Можете поново гласати за ${hallVoting.timer}.`
                      : "Сада можете поново гласати."}
                  </DialogDescription>
                </>
              ) : (
                <>
                  <DialogTitle>Глас није забележен</DialogTitle>
                  <DialogDescription>
                    {hallVoting.notice.message}
                  </DialogDescription>
                </>
              )}
            </DialogContent>
          )}
        </Dialog>
        <div ref={doorwayMarker} className="assembly-doorway-marker" hidden>
          <Button
            variant="ghost"
            aria-label={inHall ? "Велика сала" : "Главни хол"}
            aria-description={
              inHall ? returnAnnouncement : hallAnnouncementText || undefined
            }
            onClick={() => enterDoorway()}
          />
        </div>
        <div
          ref={officeDoorwayMarker}
          className="assembly-doorway-marker"
          hidden
        >
          <Button
            variant="ghost"
            aria-label={inOffice ? "Велика сала" : "Кабинет председника"}
            aria-description={
              inOffice
                ? returnAnnouncement
                : officeAnnouncementText || undefined
            }
            onClick={() => enterDoorway("office-doorway")}
          />
        </div>
        <div
          ref={activityLayer}
          className="assembly-chamber-rating-activity"
          aria-hidden="true"
        />
        {!inChamber && (
          <>
            <p id={tickerNoticeId} className="sr-only">
              {hallDescription}
            </p>
            <p className="sr-only" role="status">
              {hallCandidate && `Изабрана картица: ${hallCandidate}`}
            </p>
            {hallRefreshCaption && (
              <p className="sr-only">{hallRefreshCaption}</p>
            )}
            <ul className="sr-only" aria-label="Кандидати у анкети">
              {hallResults.map(({ id, name, votes, preset }) => (
                <li key={id}>
                  {name}
                  {preset &&
                    ` · Старост: ${candidateAge(preset.birthDate)} · ${preset.city} · ${preset.occupation} · ${preset.affiliation}`}
                  {` · Ранг: ${hallRanking.find((row) => row.id === id)?.place ?? "—"} · Гласова: ${ratingNumber.format(votes)}`}
                </li>
              ))}
            </ul>
          </>
        )}
        {inChamber && !assemblyVotingPaused && (
          <>
            {!fromDoor && !standingsPreview && (
              <>
                <ChamberVotingNotice
                  session={sessionResults}
                  returnFocus={canvas}
                  onEnterHall={() => {
                    if (walking) pauseWalking();
                    onEnterHall("portal");
                    requestAnimationFrame(() =>
                      canvas.current?.focus({ preventScroll: true }),
                    );
                  }}
                />
                <ChamberSessionResults
                  members={members}
                  session={sessionResults}
                />
              </>
            )}
            <span
              id={countdownId}
              ref={countdown}
              role="timer"
              className="sr-only"
            />
          </>
        )}
        {inChamber && showTicker && (
          <p id={tickerNoticeId} className="sr-only">
            {notice}
          </p>
        )}
        {inChamber && state === "ready" && (
          <section
            aria-label={rankingTitle ? `Топ 5 · ${rankingTitle}` : "Топ 5"}
            className="sr-only"
          >
            <p>
              Притисните 1 за приближавање бројача или 2 за табелу. Поновите
              тастер за повратак.
            </p>
            {topDeputies?.length ? (
              <ul>
                {topDeputies.map(({ memberId, name, place, netPoints }) => (
                  <li key={memberId}>
                    {place}. {name} · Нето поени{" "}
                    {ratingNumber.format(netPoints)}
                  </li>
                ))}
              </ul>
            ) : (
              <p>{rankingMessage}</p>
            )}
          </section>
        )}
        {hint && state === "ready" && (
          <Tooltip
            open
            onOpenChange={(open) => {
              if (!open) engine.current?.hover();
            }}
          >
            <TooltipContent
              anchor={hint}
              side={inOffice ? "bottom" : "top"}
              className="pointer-events-none"
            >
              {hint.name}
            </TooltipContent>
          </Tooltip>
        )}
        {state !== "ready" && (
          <p role="status" className="assembly-seat-status">
            {state === "loading"
              ? "Учитавање погледа…"
              : inOffice
                ? "Прегледач не може да прикаже 3Д кабинет."
                : "Прегледач не може да прикаже 3Д салу."}
          </p>
        )}
        <div
          className="assembly-seat-view-header"
          data-occupied={hideRoomDetails ? "" : undefined}
        >
          <SupportBanner />
          <nav className="assembly-seat-nav" aria-label="Навигација у сали">
            {!inChamber ? (
              <Button
                size="sm"
                variant="outline"
                aria-label={
                  inOffice
                    ? "Назад до места Александра Чупића"
                    : "Назад у Велику салу"
                }
                onClick={() => {
                  if (walking) pauseWalking();
                  sessionResults.dismiss();
                  if (inOffice) onOfficeDoor("portal");
                  else onHallExit("portal");
                  canvas.current?.focus({ preventScroll: true });
                }}
              >
                <ArrowLeft aria-hidden="true" />
                <span>Назад</span>
              </Button>
            ) : (
              <DialogClose
                render={
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={
                      assemblyViewOnly ? "Назад на 3Д моделе" : "Назад на мапу"
                    }
                  />
                }
              >
                <House aria-hidden="true" />
                <span>Назад</span>
              </DialogClose>
            )}
            {!inOffice && state !== "unavailable" && (
              <SeatSearch
                occupants={occupants}
                onVisit={visitCard}
                disabled={state !== "ready"}
              />
            )}

            {inOffice && officePoll === undefined && (
              <span role="status">
                {officeVoting.unavailable
                  ? "Картице тренутно нису доступне."
                  : "Учитавање картица…"}
              </span>
            )}
            {(!inOffice || officePoll) && (
              <Dialog open={rankingOpen} onOpenChange={setRankingOpen}>
                <DialogTrigger render={<Button size="sm" variant="outline" />}>
                  <ListOrdered aria-hidden="true" />
                  <span>Табела</span>
                </DialogTrigger>
                <StandingsDialog
                  title={
                    inHall
                      ? "Табела централног хола"
                      : inOffice
                        ? "Табела Кабинета председника"
                        : "Табела"
                  }
                  initialFocus="content"
                >
                  <AssemblyRankingCards
                    cards={inChamber ? occupants : hallCards}
                  >
                    {!inChamber ? (
                      <>
                        {standingsPreview && (
                          <p className="ui-dialog-description">
                            Пробни резултати
                          </p>
                        )}
                        <RoomStandingsTable
                          rows={hallRanking}
                          renderPerson={({ id, name }, content) => (
                            <Button
                              variant="link"
                              size="sm"
                              className="assembly-ranking-person text-link justify-start px-0 whitespace-normal text-start"
                              aria-label={name}
                              disabled={state !== "ready"}
                              onClick={(event) =>
                                visitRankedCandidate(id, event.detail > 0)
                              }
                            >
                              {content}
                            </Button>
                          )}
                          emptyMessage={hallRankingMessage}
                        />
                      </>
                    ) : (
                      <RatingRanking
                        personal={
                          assemblyViewOnly ||
                          ratingConfiguration ||
                          standingsPreview?.personalGrades ? (
                            <PersonalGrades
                              members={members}
                              previewGrades={standingsPreview?.personalGrades}
                              onVisit={() => setRankingOpen(false)}
                            />
                          ) : (
                            <p role="status">Оцене тренутно нису доступне.</p>
                          )
                        }
                        term={term}
                        members={members}
                        renderName={rankedName}
                        preview={standingsPreview}
                      />
                    )}
                  </AssemblyRankingCards>
                </StandingsDialog>
              </Dialog>
            )}
            {state !== "unavailable" && (
              <Button
                size="sm"
                variant={walking ? "default" : "outline"}
                disabled={state !== "ready"}
                aria-label="Шетња"
                aria-pressed={walking}
                onClick={(event) => {
                  if (walking) {
                    pauseWalking();
                  } else {
                    engine.current?.startWalking();
                    setWalkChoice({ selection: seat, mode: "walking" });
                    setExpandedSeat(null);
                    const element = canvas.current;
                    element?.focus({ preventScroll: true });
                    const pointerType =
                      "pointerType" in event.nativeEvent
                        ? event.nativeEvent.pointerType
                        : "";
                    if (
                      pointerType === "mouse" ||
                      (!pointerType &&
                        matchMedia("(any-pointer: fine)").matches)
                    ) {
                      captureMouse(element);
                    }
                  }
                }}
              >
                <Footprints aria-hidden="true" />
                <span>Шетња</span>
              </Button>
            )}
            <ProjectSupport labeled />
          </nav>
          <div className={hideRoomDetails ? "sr-only" : undefined}>
            <DialogTitle>
              {inOffice
                ? "Кабинет председника"
                : inHall
                  ? "Централни хол"
                  : "Поглед са седишта"}
            </DialogTitle>
            <DialogDescription>
              {member && walkMode !== "paused" && `${member.name} · `}
              {inOffice
                ? "3Д реконструкција према фотографијама."
                : inHall
                  ? "Отворена врата наспрам застава воде у Велику салу."
                  : walkMode === "paused"
                    ? "Шетња је заустављена на тренутном месту."
                    : "bench" in seat
                      ? `Председавајући сто · место ${seat.bench + 6}`
                      : "balcony" in seat
                        ? "Балкон · први ред"
                        : `Сектор ${seat.sector + 1} · ред ${seat.row + 1} · место ${seat.index + 1}`}
            </DialogDescription>
          </div>
        </div>
        {walking && (
          <div className="assembly-walk-controls">
            <div className="assembly-walk-keys">
              <div
                className="assembly-walk-directions"
                role="group"
                aria-label="Кретање по сали"
              >
                {walkButtons.map(({ direction, label, keycap }) => (
                  <Button
                    key={direction}
                    size="icon"
                    variant="outline"
                    aria-label={`${label} (${keycap})`}
                    onPointerDown={(event) => {
                      if (event.button !== 0) return;
                      event.currentTarget.setPointerCapture(event.pointerId);
                      engine.current?.walkInput(event.pointerId, direction);
                    }}
                    onLostPointerCapture={(event) =>
                      engine.current?.walkInput(event.pointerId)
                    }
                    onClick={(event) => {
                      if (event.detail === 0) engine.current?.step(direction);
                    }}
                  >
                    {keycap}
                  </Button>
                ))}
              </div>
              <Button
                size="icon"
                variant="outline"
                aria-label="Заврши шетњу (Esc)"
                onClick={() => {
                  pauseWalking();
                  canvas.current?.focus({ preventScroll: true });
                }}
              >
                Esc
              </Button>
            </div>
            <ChamberTouchControls
              onSteer={(direction, takeStep) =>
                engine.current?.steerJoystick(direction, takeStep)
              }
              onStep={(direction) => engine.current?.step(direction)}
            />
            <p>
              <span className="assembly-walk-keyboard">
                W A S D за кретање. Миш или стрелице за окретање. Esc за крај
                шетње.
              </span>
              <span className="assembly-walk-touch">
                Палица за кретање. Превуците сцену за окретање.
              </span>
            </p>
            {mouseCapture === "unavailable" && (
              <p>
                За непрекидно окретање мишем, отворите салу у спољном
                прегледачу.
              </p>
            )}
          </div>
        )}
        {member && walkMode === "seated" && (
          <div className="assembly-seat-view-footer">
            <section
              key={member.id}
              className="assembly-seat-deputy"
              data-balcony-guest={!deputy || undefined}
              aria-label={member.name}
            >
              <SelectedCardArtwork
                ref={artwork}
                activityRef={selectedActivity}
                member={member}
                expanded={expanded}
                highlight={recordedRatings.get(member.id)}
                onToggle={toggleCardSize}
              />
              {deputy && (
                <CardRatingActions
                  member={deputy}
                  term={term}
                  onDialogCoveredChange={(covered) => {
                    ratingDialogOpen.current = covered;
                    if (!covered) engine.current?.revealSelectedRating();
                  }}
                />
              )}
            </section>
          </div>
        )}
        {inChamber && assemblyVotingPaused && <PausedVotingNotice />}
      </DialogContent>
    </Dialog>
  );
}
