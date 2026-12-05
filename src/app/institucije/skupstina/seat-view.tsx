"use client";

import { ArrowLeft, Footprints, ListOrdered } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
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
import { assemblyVotingPaused } from "../../../../convex/ratingContract";
import { CardRatingActions, PausedVotingNotice } from "./member-rating";
import { subscribeRecordedRatings } from "./local-standings";
import { useVotingWindow } from "./use-voting-hours";
import { isHallView } from "./use-chamber-view";
import { hallAnnouncement } from "./central-hall-layout";
import { SeatSearch } from "./seat-search";
import { RatingRanking } from "./rang-lista/rating-ranking";
import { topDeputiesMessage, type RankingMember } from "./deputy-ranking";
import { ratingNumber } from "./rating-client";
import {
  cardHeight,
  cardWidth,
  isDeputyCard,
  loadCardArtwork,
  traceCardShield,
} from "./deputy-card";
import { SupportBanner } from "@/components/support-banner";
import { ProjectSupport } from "@/components/project-support";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Tooltip, TooltipContent } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  CardHint,
  ChamberOccupant,
  ChamberPlace,
  DoorwayArrival,
  mountChamber,
  WalkDirection,
} from "./chamber-scene";

const tickerNotice = "Гласање";
const lookPerPixel = 0.004;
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
  location?: "hall" | "hall-entrance" | "rear-entrance";
};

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
  onToggle,
}: {
  ref: Ref<HTMLDivElement>;
  activityRef: Ref<HTMLDivElement>;
  member: ChamberOccupant;
  expanded: boolean;
  onToggle: (animate: boolean) => void;
}) {
  return (
    <div className="assembly-seat-artwork" ref={ref}>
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
}: {
  seat: SeatViewSelection;
  rows: number[][];
  occupants: ChamberOccupant[];
  members: RankingMember[];
  term: number;
  onClose: () => void;
  onVisit: (card: ChamberOccupant, animateEntry: boolean) => void;
  onHallExit: (arrival: DoorwayArrival) => void;
  onEnterHall: (arrival: DoorwayArrival) => void;
}) {
  const ratings = useCardRatings();
  const topDeputies = useTopDeputies();
  const inHall = isHallView(seat);
  const fromDoor =
    seat.location === "rear-entrance" || seat.location === "hall-entrance";
  const member = inHall
    ? undefined
    : occupants.find(({ id }) => id === seat.memberId);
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
  const activityLayer = useRef<HTMLDivElement>(null);
  const selectedActivity = useRef<HTMLDivElement>(null);
  const ratingDialogOpen = useRef(false);
  const countdown = useRef<HTMLSpanElement>(null);
  const countdownId = useId();
  const tickerNoticeId = useId();
  const voting = useVotingWindow();
  const sessionResults = useChamberSessionResults(
    term,
    assemblyVotingPaused ? null : voting,
    canvas,
  );
  const showSessionResults = !inHall && !fromDoor && sessionResults.visible;
  const notice = voting?.message ?? "";
  const showTicker = !!voting && !assemblyVotingPaused;
  const sceneDescription = inHall
    ? tickerNoticeId
    : showTicker
      ? `${countdownId} ${tickerNoticeId}`
      : assemblyVotingPaused
        ? undefined
        : countdownId;
  const engine = useRef<ReturnType<typeof mountChamber> | null>(null);
  const [hint, setHint] = useState<CardHint | null>(null);
  const pendingCardClick = useRef(false);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    travel: number;
  } | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "unavailable">(
    "loading",
  );
  const [rankingOpen, setRankingOpen] = useState(false);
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

  function visitCard(card: ChamberOccupant, animate: boolean) {
    if (!inHall && walkMode !== "seated" && card.id === seat.memberId) {
      leaveWalking("seated");
      engine.current?.visit(seat, animate);
      return;
    }
    if (walking) leaveWalking("seated");
    onVisit(card, animate);
  }

  function enterDoorway() {
    if (!engine.current?.enterDoorway()) return false;
    if (walking) pauseWalking();
    canvas.current?.focus({ preventScroll: true });
    return true;
  }

  function enterDoorwayAt(x: number, y: number) {
    const marker = doorwayMarker.current;
    if (!marker || marker.hidden) return false;
    const bounds = marker.getBoundingClientRect();
    if (
      x < bounds.left ||
      x > bounds.right ||
      y < bounds.top ||
      y > bounds.bottom
    )
      return false;
    return enterDoorway();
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
  const initializeView = useEffectEvent(
    (mountedEngine: ReturnType<typeof mountChamber>) => {
      mountedEngine.showTicker(showTicker, notice);
      mountedEngine.updateStandings(ratings, topDeputies);
      if (inHall) mountedEngine.visitHall(fromDoor);
      else mountedEngine.visit(seat, seat.animateEntry, fromDoor);
    },
  );
  useEffect(() => {
    engine.current?.showTicker(showTicker, notice);
  }, [showTicker, notice]);
  useEffect(() => {
    if (inHall) engine.current?.visitHall(fromDoor);
    else engine.current?.visit(seat, seat.animateEntry, fromDoor);
    ratingDialogOpen.current = false;
  }, [seat, inHall, fromDoor]);

  useEffect(() => {
    let mounted = true;
    const element = canvas.current;
    const activity = activityLayer.current;
    const marker = doorwayMarker.current;
    if (!element || !activity || !marker) return;
    function lost(event: Event) {
      event.preventDefault();
      if (marker) marker.hidden = true;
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
          tickerNotice,
          (arrival) => enterChamber(arrival),
          (arrival) => enterHall(arrival),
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
    engine.current?.updateStandings(ratings, topDeputies);
  }, [ratings, topDeputies]);

  useEffect(
    () =>
      subscribeRecordedRatings(({ term: ratingTerm, memberId, score }) => {
        if (ratingTerm !== term) return;
        const layer = selectedActivity.current;
        engine.current?.showRating(
          {
            memberId,
            points: score === "warning" ? null : score,
            warnings: score === "warning" ? 1 : 0,
          },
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
        data-theme="light"
        data-seat-view=""
        data-room={inHall ? "central-hall" : "chamber"}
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
            inHall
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
          onKeyDown={(event) => {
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
              if (enterDoorwayAt(x, y)) {
                event.preventDefault();
                return;
              }
              const deputy = engine.current?.hover(x, y);
              if (deputy) {
                event.preventDefault();
                visitCard(deputy, false);
              }
              return;
            }
            if (event.altKey || event.ctrlKey || event.metaKey) return;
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
            prev.travel += Math.hypot(
              event.clientX - prev.x,
              event.clientY - prev.y,
            );
            engine.current?.turn(
              (event.clientX - prev.x) * lookPerPixel,
              (event.clientY - prev.y) * lookPerPixel,
            );
            prev.x = event.clientX;
            prev.y = event.clientY;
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
            pendingCardClick.current = prev.travel < 5;
            drag.current = null;
          }}
          onClick={(event) => {
            const locked = document.pointerLockElement === event.currentTarget;
            if (!locked && !pendingCardClick.current) return;
            pendingCardClick.current = false;
            const bounds =
              locked && event.currentTarget.getBoundingClientRect();
            const x = bounds ? bounds.left + bounds.width / 2 : event.clientX;
            const y = bounds ? bounds.top + bounds.height / 2 : event.clientY;
            if (locked && enterDoorwayAt(x, y)) return;
            const deputy = engine.current?.hover(x, y);
            if (deputy) visitCard(deputy, true);
          }}
          onLostPointerCapture={(event) => {
            if (drag.current?.id === event.pointerId) drag.current = null;
          }}
        />
        <div ref={doorwayMarker} className="assembly-doorway-marker" hidden>
          <Button
            variant="ghost"
            aria-label={inHall ? "Велика сала" : "Главни хол"}
            onClick={enterDoorway}
          />
        </div>
        <div
          ref={activityLayer}
          className="assembly-chamber-rating-activity"
          aria-hidden="true"
        />
        {inHall && (
          <p id={tickerNoticeId} className="sr-only">
            {hallAnnouncement}
          </p>
        )}
        {!inHall && !assemblyVotingPaused && (
          <>
            {!fromDoor && (
              <>
                <ChamberVotingNotice
                  session={sessionResults}
                  returnFocus={canvas}
                />
                <ChamberSessionResults
                  members={members}
                  session={sessionResults}
                />
              </>
            )}
            <span id={countdownId} role="timer" className="sr-only">
              Ресет табеле за: <span ref={countdown} />
            </span>
            {showTicker && (
              <p id={tickerNoticeId} className="sr-only">
                {notice || tickerNotice}
              </p>
            )}
          </>
        )}
        {!inHall && state === "ready" && (
          <section aria-label="Топ 5" className="sr-only">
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
              <p>{topDeputiesMessage(topDeputies)}</p>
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
            <TooltipContent anchor={hint} className="pointer-events-none">
              {hint.name}
            </TooltipContent>
          </Tooltip>
        )}
        {state !== "ready" && (
          <p role="status" className="assembly-seat-status">
            {state === "loading"
              ? "Учитавање погледа…"
              : "Прегледач не може да прикаже 3Д салу."}
          </p>
        )}
        <div
          className="assembly-seat-view-header"
          data-occupied={
            member || inHall || walkMode === "paused" ? "" : undefined
          }
        >
          <SupportBanner />
          <nav className="assembly-seat-nav" aria-label="Навигација у сали">
            <DialogClose
              render={
                <Button
                  size="sm"
                  variant="outline"
                  aria-label="Назад на мапу"
                />
              }
            >
              <ArrowLeft aria-hidden="true" />{" "}
              <span className="assembly-nav-label">Назад</span>
            </DialogClose>
            {state === "ready" && (
              <SeatSearch occupants={occupants} onVisit={visitCard} />
            )}
            <Sheet open={rankingOpen} onOpenChange={setRankingOpen}>
              <SheetTrigger render={<Button size="sm" variant="outline" />}>
                <ListOrdered /> Ранг-листа
              </SheetTrigger>
              <SheetContent
                side="left"
                className="assembly-seat-ranking"
                initialFocus="content"
              >
                {inHall ? (
                  <>
                    <SheetTitle>Ранг-листа централног хола</SheetTitle>
                    <div className="assembly-ranking-scroll">
                      <table className="assembly-ranking">
                        <thead>
                          <tr>
                            <th scope="col">Место</th>
                            <th scope="col">Учесник</th>
                            <th scope="col">Гласови</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td colSpan={3}>Још нема гласова.</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <RatingRanking
                    term={term}
                    members={members}
                    heading={<SheetTitle>Ранг-листа</SheetTitle>}
                    renderName={(id, name) => {
                      const occupant = occupants.find((card) => card.id === id);
                      if (!occupant || state !== "ready") return name;
                      return (
                        <SheetClose
                          className="text-link text-start"
                          onClick={() => visitCard(occupant, true)}
                        >
                          {name}
                        </SheetClose>
                      );
                    }}
                  />
                )}
              </SheetContent>
            </Sheet>
            {state === "ready" && (
              <Button
                size="sm"
                variant={walking ? "default" : "outline"}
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
                <Footprints aria-hidden="true" />{" "}
                <span className="assembly-nav-label">Шетња</span>
              </Button>
            )}
            <ProjectSupport labeled />
          </nav>
          <div
            className={
              member || inHall || walkMode === "paused" ? "sr-only" : undefined
            }
          >
            <DialogTitle>
              {inHall ? "Централни хол" : "Поглед са седишта"}
            </DialogTitle>
            <DialogDescription>
              {member && walkMode !== "paused" && `${member.name} · `}
              {inHall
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
        {!inHall && assemblyVotingPaused && <PausedVotingNotice />}
      </DialogContent>
    </Dialog>
  );
}
