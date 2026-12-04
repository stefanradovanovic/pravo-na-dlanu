"use client";

import { ArrowLeft, ListOrdered } from "lucide-react";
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
import { assemblyVotingPaused } from "../../../../convex/ratingContract";
import { CardRatingActions, VotingNotice } from "./member-rating";
import { subscribeRecordedRatings } from "./local-standings";
import { useVotingWindow } from "./use-voting-hours";
import { SeatSearch } from "./seat-search";
import { RatingRanking } from "./rang-lista/rating-ranking";
import { topDeputiesMessage, type RankingMember } from "./deputy-ranking";
import { ratingNumber } from "./rating-client";
import {
  cardHeight,
  cardWidth,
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
  SheetHeader,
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
} from "./chamber-scene";

const tickerNotice = "Гласање";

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
  const selectedMemberId = member?.id;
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
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="assembly-seat-view"
        data-seat-view=""
        showCloseButton={false}
        initialFocus="content"
        onClickCapture={(event) => {
          const target = event.target;
          if (!expanded || !(target instanceof Element)) return;
          if (target.closest(".assembly-seat-size-toggle")) return;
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
          ref={canvas}
          tabIndex={state === "ready" ? 0 : -1}
          aria-label="Поглед са изабраног седишта. Пређите показивачем преко картице да се окрене ка вама. Стрелицама окрените поглед. Кликните на картицу или притисните Enter за поглед са седишта тог посланика."
          aria-describedby={
            !assemblyVotingPaused && state === "ready"
              ? showTicker
                ? `${countdownId} ${tickerNoticeId}`
                : countdownId
              : undefined
          }
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              const rect = event.currentTarget.getBoundingClientRect();
              const deputy = engine.current?.hover(
                rect.left + rect.width / 2,
                rect.top + rect.height / 2,
              );
              if (deputy) {
                event.preventDefault();
                onVisit(deputy, false);
              }
              return;
            }
            const turns: Record<string, [number, number]> = {
              ArrowLeft: [Math.PI / 36, 0],
              ArrowRight: [-Math.PI / 36, 0],
              ArrowUp: [0, 0.07],
              ArrowDown: [0, -0.07],
            };
            if (turns[event.key]) {
              event.preventDefault();
              engine.current?.turn(...turns[event.key]);
            }
          }}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return;
            pendingCardClick.current = false;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = {
              id: event.pointerId,
              travel: 0,
              x: event.clientX,
              y: event.clientY,
            };
          }}
          onPointerMove={(event) => {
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
              (event.clientX - prev.x) * 0.004,
              (event.clientY - prev.y) * 0.004,
            );
            prev.x = event.clientX;
            prev.y = event.clientY;
          }}
          onPointerLeave={() => engine.current?.hover()}
          onPointerUp={(event) => {
            const prev = drag.current;
            if (prev?.id !== event.pointerId) return;
            pendingCardClick.current = prev.travel < 5;
            drag.current = null;
          }}
          onClick={(event) => {
            if (!pendingCardClick.current) return;
            pendingCardClick.current = false;
            const deputy = engine.current?.hover(event.clientX, event.clientY);
            if (deputy) onVisit(deputy, true);
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        />
        <div
          ref={activityLayer}
          className="assembly-chamber-rating-activity"
          aria-hidden="true"
        />
        {!assemblyVotingPaused && (
          <>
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
            data-theme="light"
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
              <SeatSearch occupants={occupants} onVisit={onVisit} />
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
                <SheetHeader>
                  <SheetTitle>Ранг-листа</SheetTitle>
                </SheetHeader>
                <RatingRanking
                  term={term}
                  members={members}
                  renderName={(id, name) => {
                    const occupant = occupants.find((card) => card.id === id);
                    if (!occupant || state !== "ready") return name;
                    return (
                      <SheetClose
                        className="text-link text-start"
                        onClick={() => onVisit(occupant, true)}
                      >
                        {name}
                      </SheetClose>
                    );
                  }}
                />
              </SheetContent>
            </Sheet>
            <ProjectSupport labeled />
          </nav>
          <div className={member ? "sr-only" : undefined}>
            <DialogTitle>Поглед са седишта</DialogTitle>
            <DialogDescription>
              {member && `${member.name} · `}
              {"bench" in seat
                ? `Председавајући сто · место ${seat.bench + 6}`
                : `Сектор ${seat.sector + 1} · ред ${seat.row + 1} · место ${seat.index + 1}`}
            </DialogDescription>
          </div>
        </div>
        {member && (
          <div className="assembly-seat-view-footer">
            <section
              key={member.id}
              className="assembly-seat-deputy"
              aria-label={member.name}
            >
              <SelectedCardArtwork
                ref={artwork}
                activityRef={selectedActivity}
                member={member}
                expanded={expanded}
                onToggle={toggleCardSize}
              />
              <CardRatingActions
                member={member}
                term={term}
                onDialogCoveredChange={(covered) => {
                  ratingDialogOpen.current = covered;
                  if (!covered) engine.current?.revealSelectedRating();
                }}
              />
            </section>
          </div>
        )}
        <VotingNotice />
      </DialogContent>
    </Dialog>
  );
}
