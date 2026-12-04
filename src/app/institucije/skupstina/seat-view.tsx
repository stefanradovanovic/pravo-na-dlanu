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
  useChamberSessionResults,
} from "./chamber-session-results";
import { assemblyVotingPaused } from "../../../../convex/ratingContract";
import { CardRatingActions, PausedVotingNotice } from "./member-rating";
import { subscribeRecordedRatings } from "./local-standings";
import { useChamberViewers, useVotingWindow } from "./use-voting-hours";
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

function ChamberViewerCount() {
  const count = useChamberViewers();
  if (count === null) return null;
  return (
    <p className="assembly-chamber-viewers flex items-center gap-2 rounded-md bg-card px-2 py-1 text-(length:--text-caption) text-card-foreground tabular-nums">
      <span
        aria-hidden="true"
        className="relative size-2 shrink-0 rounded-full bg-chart-2 saturate-200"
      >
        <span className="absolute inset-0 hidden rounded-full bg-inherit motion-safe:block motion-safe:animate-ping" />
      </span>
      <span>Посетиоци: {count.toLocaleString("sr-Cyrl-RS")}</span>
    </p>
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
}: {
  seat: SeatViewSelection;
  rows: number[][];
  occupants: ChamberOccupant[];
  members: RankingMember[];
  term: number;
  onClose: () => void;
  onVisit: (card: ChamberOccupant, animateEntry: boolean) => void;
}) {
  const ratings = useCardRatings();
  const topDeputies = useTopDeputies();
  const member = occupants.find(({ id }) => id === seat.memberId);
  const deputy = member && isDeputyCard(member) ? member : undefined;
  const selectedMemberId = deputy?.id;
  const [expandedSeat, setExpandedSeat] = useState<SeatViewSelection | null>(
    null,
  );
  const expanded = expandedSeat === seat;
  const artwork = useRef<HTMLDivElement>(null);
  const previousCardBounds = useRef<DOMRect | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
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
  const notice = voting?.message ?? "";
  const showTicker = !!voting && !assemblyVotingPaused;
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
  const [walkingFrom, setWalkingFrom] = useState<SeatViewSelection | null>(null);
  const walking = walkingFrom === seat && state === "ready";
  const hadMouseLock = useRef(false);
  const mouseLockAttempt = useRef(0);
  const [mouseCapture, setMouseCapture] = useState<
    "idle" | "pending" | "locked" | "unavailable"
  >("idle");
  const mousePosition = useRef<{ x: number; y: number } | null>(null);

  function leaveWalking() {
    setWalkingFrom(null);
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

  function returnToSeat(animate: boolean) {
    leaveWalking();
    engine.current?.visit(seat, animate);
  }

  function visitCard(card: ChamberOccupant, animate: boolean) {
    if (walking && card.id === seat.memberId) {
      returnToSeat(animate);
      return;
    }
    if (walking) leaveWalking();
    onVisit(card, animate);
  }

  const syncMouseLock = useEffectEvent(() => {
    const locked =
      canvas.current !== null && document.pointerLockElement === canvas.current;
    if (locked && !walking) {
      document.exitPointerLock();
      return;
    }
    if (!locked && hadMouseLock.current) {
      returnToSeat(false);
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

  const initializeView = useEffectEvent(
    (mountedEngine: ReturnType<typeof mountChamber>) => {
      mountedEngine.showTicker(showTicker, notice);
      mountedEngine.updateStandings(ratings, topDeputies);
      mountedEngine.visit(seat, seat.animateEntry);
    },
  );
  useEffect(() => {
    engine.current?.showTicker(showTicker, notice);
  }, [showTicker, notice]);
  useEffect(() => {
    engine.current?.visit(seat, seat.animateEntry);
    ratingDialogOpen.current = false;
  }, [seat]);

  useEffect(() => {
    let mounted = true;
    const element = canvas.current;
    const activity = activityLayer.current;
    if (!element || !activity) return;
    function lost(event: Event) {
      event.preventDefault();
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
          if (sessionResults.visible) {
            details.cancel();
            sessionResults.dismiss();
            return;
          }
          if (walking) {
            details.cancel();
            returnToSeat(false);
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
            walking
              ? "Шетња по сали. Крећите се палицом или тастерима W, A, S и D. Померајте миш, превуците сцену или користите стрелице за окретање. Притисните Escape или дугме Шетња по сали за повратак. Кликните на картицу или притисните Enter за поглед са тог седишта."
              : "Поглед са изабраног седишта. Пређите показивачем преко картице да се окрене ка вама. Стрелицама окрените поглед. Кликните на картицу или притисните Enter за поглед са седишта тог посланика."
          }
          aria-describedby={
            !assemblyVotingPaused && state === "ready"
              ? showTicker
                ? `${countdownId} ${tickerNoticeId}`
                : countdownId
              : undefined
          }
          onKeyDown={(event) => {
            if (walking && event.key === "Escape" && !sessionResults.visible) {
              event.preventDefault();
              event.stopPropagation();
              returnToSeat(false);
              return;
            }
            if (event.key === "Enter") {
              const rect = event.currentTarget.getBoundingClientRect();
              const deputy = engine.current?.hover(
                rect.left + rect.width / 2,
                rect.top + rect.height / 2,
              );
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
            const bounds = locked && event.currentTarget.getBoundingClientRect();
            const deputy = engine.current?.hover(
              bounds ? bounds.left + bounds.width / 2 : event.clientX,
              bounds ? bounds.top + bounds.height / 2 : event.clientY,
            );
            if (deputy) visitCard(deputy, true);
          }}
          onLostPointerCapture={(event) => {
            if (drag.current?.id === event.pointerId) drag.current = null;
          }}
        />
        <div
          ref={activityLayer}
          className="assembly-chamber-rating-activity"
          aria-hidden="true"
        />
        {!assemblyVotingPaused && (
          <>
            <ChamberSessionResults
              members={members}
              session={sessionResults}
            />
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
        {state === "ready" && (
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
          data-occupied={member ? "" : undefined}
        >
          <SupportBanner />
          <nav
            className="assembly-seat-nav"
            aria-label="Навигација у сали"
          >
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
            <Sheet>
              <SheetTrigger render={<Button size="sm" variant="outline" />}>
                <ListOrdered /> Ранг-листа
              </SheetTrigger>
              <SheetContent
                side="left"
                className="assembly-seat-ranking"
                initialFocus="content"
              >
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
              </SheetContent>
            </Sheet>
            {state === "ready" && (
              <Button
                size="sm"
                variant={walking ? "default" : "outline"}
                aria-label="Шетња по сали"
                aria-pressed={walking}
                onClick={(event) => {
                  if (walking) {
                    returnToSeat(event.detail > 0);
                  } else {
                    engine.current?.startWalking();
                    setWalkingFrom(seat);
                    setExpandedSeat(null);
                    const element = canvas.current;
                    element?.focus({ preventScroll: true });
                    const pointerType =
                      "pointerType" in event.nativeEvent
                        ? event.nativeEvent.pointerType
                        : "";
                    if (
                      pointerType === "mouse" ||
                      (!pointerType && matchMedia("(any-pointer: fine)").matches)
                    ) {
                      captureMouse(element);
                    }
                  }
                }}
              >
                <Footprints aria-hidden="true" />{" "}
                <span className="assembly-nav-label">Шетња по сали</span>
              </Button>
            )}
            <ProjectSupport labeled />
          </nav>
          {state === "ready" && <ChamberViewerCount />}
          <div className={member ? "sr-only" : undefined}>
            <DialogTitle>Поглед са седишта</DialogTitle>
            <DialogDescription>
              {member && `${member.name} · `}
              {"bench" in seat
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
                aria-label="Повратак на седиште (Esc)"
                onClick={() => {
                  returnToSeat(false);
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
                W A S D за кретање. Миш или стрелице за окретање. Esc за повратак на седиште.
              </span>
              <span className="assembly-walk-touch">
                Палица за кретање. Превуците сцену за окретање.
              </span>
            </p>
            {mouseCapture === "unavailable" && (
              <p>За непрекидно окретање мишем, отворите салу у спољном прегледачу.</p>
            )}
          </div>
        )}
        {member && !walking && (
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
        {assemblyVotingPaused && <PausedVotingNotice />}
      </DialogContent>
    </Dialog>
  );
}
