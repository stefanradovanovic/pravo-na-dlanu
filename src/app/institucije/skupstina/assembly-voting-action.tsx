"use client";

import { createPortal } from "react-dom";
import {
  useEffectEvent,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import {
  assemblyVotingPanelHref,
  type AssemblyRatingAttempt,
  type AssemblyVotingPanel,
  type RoomBallotStatus,
} from "@/lib/assembly-voting-panel";
import { isRatingScore } from "../../../../convex/ratingContract";
import { previewRating } from "./local-standings";
import { recordRatingHighlight } from "./recorded-rating-highlights";

import { StandingsDialog } from "./rang-lista/standings-dialog";

const panelOrigin = process.env.NEXT_PUBLIC_ASSEMBLY_VOTING_ORIGIN;

export function AssemblyVotingAction({
  target,
  getTarget,
  fallback,
  fallbackLabel,
  label,
  children,
  className,
  variant = "outline",
  size,
  theme,
  onCoveredChange,
  ratingTerm,
}: {
  target: AssemblyVotingPanel;
  getTarget?: () => AssemblyVotingPanel;
  fallback: string;
  fallbackLabel?: string;
  label: string;
  children: ReactNode;
  className?: string;
  variant?: "default" | "outline";
  size?: "sm";
  theme?: "light";
  onCoveredChange?: (covered: boolean) => void;
  ratingTerm?: number;
}) {
  const [panel, setPanel] = useState<{
    href: string;
    open: boolean;
    pending?: boolean;
  }>();
  const pending = useRef<{
    rating: AssemblyRatingAttempt;
    settle: ReturnType<typeof previewRating>;
  }>(null);
  const closed = useRef(true);
  useEffect(() => () => pending.current?.settle(), []);

  function receiveRating(data: MessageEvent["data"]) {
    if (
      !panel ||
      (target.view !== "rating" && target.view !== "warning") ||
      data?.term !== ratingTerm ||
      ratingTerm === undefined ||
      data?.memberId !== target.deputy ||
      !Number.isSafeInteger(data.at) ||
      (target.view === "warning"
        ? data.score !== "warning"
        : !isRatingScore(data.score, data.at))
    )
      return;
    const attempt = pending.current;
    if (data.type === "assembly-rating-pending") {
      if (attempt) {
        if (
          attempt.rating.at !== data.at ||
          attempt.rating.score !== data.score
        )
          return;
      } else if (!panel.open) return;
      if (!attempt) {
        pending.current = {
          rating: data,
          settle: previewRating(ratingTerm, target.deputy, data.score, true),
        };
      }
      setPanel({ ...panel, open: false, pending: true });
      return;
    }

    if (
      attempt &&
      (attempt.rating.at !== data.at || attempt.rating.score !== data.score)
    )
      return;
    if (data.type === "assembly-rating-verification" && attempt) {
      closed.current = false;
      onCoveredChange?.(true);
      setPanel({ ...panel, open: true, pending: true });
    }
    if (data.type === "assembly-rating-rejected" && attempt) {
      pending.current = null;
      attempt.settle();
      closed.current = false;
      onCoveredChange?.(true);
      setPanel({ ...panel, open: true, pending: false });
    }
    if (
      data.type === "assembly-rating-recorded" &&
      (attempt || panel.open) &&
      (data.until === null || Number.isSafeInteger(data.until))
    ) {
      pending.current = null;
      const recordedAt = Number.isSafeInteger(data.recordedAt)
        ? data.recordedAt
        : data.at;
      recordRatingHighlight(
        ratingTerm,
        target.deputy,
        target.view === "warning" ? "warning" : "vote",
        data.until,
      );
      if (attempt) attempt.settle(recordedAt);
      else previewRating(ratingTerm, target.deputy, data.score)(recordedAt);
      setPanel(
        closed.current ? undefined : { ...panel, open: false, pending: false },
      );
    }
  }

  if (!panelOrigin)
    return (
      <a
        className={buttonVariants({ variant, size, className })}
        data-theme={theme}
        href={fallback}
        title={label + " на главном сајту"}
      >
        {fallbackLabel ?? children}
      </a>
    );

  const origin = panelOrigin;
  const deputyBallot = target.view === "rating" || target.view === "warning";
  function prepareBallot() {
    if (!deputyBallot || pending.current) return;
    setPanel(
      (value) =>
        value ?? {
          open: false,
          href: assemblyVotingPanelHref(origin, getTarget?.() ?? target),
        },
    );
  }
  return (
    <Dialog
      open={panel?.open ?? false}
      onOpenChange={(open) => {
        if (open) {
          if (pending.current) return;
          closed.current = false;
          onCoveredChange?.(true);
          const href = assemblyVotingPanelHref(origin, getTarget?.() ?? target);
          setPanel((value) => ({
            ...value,
            open: true,
            href,
          }));
        } else {
          setPanel((value) => value && { ...value, open: false });
        }
      }}
      onOpenChangeComplete={(open) => {
        if (!open && !panel?.open) {
          closed.current = true;
          if (!pending.current) setPanel(undefined);
          onCoveredChange?.(false);
        }
      }}
    >
      <DialogTrigger
        render={
          <Button
            className={className}
            variant={variant}
            size={size}
            data-theme={theme}
            aria-disabled={panel?.pending || undefined}
            onPointerEnter={prepareBallot}
            onFocus={prepareBallot}
            onTouchStart={prepareBallot}
          />
        }
      >
        {children}
      </DialogTrigger>
      {panel &&
        (deputyBallot ? (
          <DialogContent
            aria-label={label}
            className="text-start text-base"
            data-assembly-rating-dialog=""
            initialFocus="content"
            data-theme="light"
            keepMounted
          >
            <VotingFrame
              href={panel.href}
              label={label}
              onMessage={(_source, _origin, data) => receiveRating(data)}
            />
          </DialogContent>
        ) : (
          <StandingsDialog
            title={label}
            initialFocus="content"
            data-theme="light"
          >
            <VotingFrame href={panel.href} label={label} />
          </StandingsDialog>
        ))}
    </Dialog>
  );
}

function VotingFrame({
  href,
  label,
  onMessage,
}: {
  href: string;
  label: string;
  onMessage?: (
    source: Window,
    origin: string,
    data: MessageEvent["data"],
  ) => void;
}) {
  const [height, setHeight] = useState<number>();
  const notify = useEffectEvent(
    (source: Window, origin: string, data: MessageEvent["data"]) =>
      onMessage?.(source, origin, data),
  );
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const origin = new URL(href).origin;
    function resize(event: MessageEvent) {
      const iframe = frame.current;
      if (
        !iframe ||
        event.source !== iframe.contentWindow ||
        event.origin !== origin
      )
        return;
      if (iframe.contentWindow)
        notify(iframe.contentWindow, origin, event.data);
      const height = event.data?.height;
      if (
        event.data?.type === "assembly-voting-height" &&
        Number.isFinite(height) &&
        height > 0
      )
        setHeight(Math.ceil(height));
    }
    window.addEventListener("message", resize);
    // Older or locally hosted panels may not report their height.
    const fallback = window.setTimeout(
      () => setHeight((value) => value ?? 0),
      5000,
    );
    return () => {
      window.clearTimeout(fallback);
      window.removeEventListener("message", resize);
    };
  }, [href]);

  return (
    <>
      {height === undefined && <p role="status">Учитавање…</p>}
      <iframe
        ref={frame}
        className="block min-h-0 w-full border-0"
        style={{
          height: height === 0 ? "65vh" : (height ?? 1),
          visibility: height !== undefined ? "visible" : "hidden",
          colorScheme: "light",
        }}
        src={href}
        title={label}
      />
      {height === 0 && (
        <a className="text-link" href={href}>
          Настави на главном сајту
        </a>
      )}
    </>
  );
}

export function EmbeddedPersonalGrades() {
  const href = assemblyVotingPanelHref(
    panelOrigin || "https://pravonadlanu.com",
    { view: "personal" },
  );
  return panelOrigin ? (
    <VotingFrame href={href} label="Моје оцене" />
  ) : (
    <a className="text-link" href={href}>
      Моје оцене
    </a>
  );
}

// Keep the room button in the scene. The main origin owns the credential,
// challenge and cooldown. A fresh click authorizes exactly one matching vote.
export function RoomVoteAction({
  room,
  pollId,
  selection,
  overlay,
  highlight,
  onOptimistic,
  onRollback,
  onCounts,
}: {
  room: "hall" | "office";
  pollId: string;
  selection: () => string | undefined;
  overlay: HTMLElement | null;
  highlight: (id?: string) => void;
  onOptimistic: (id: string) => void;
  onRollback: (ownVote?: string) => void;
  onCounts: (resultsVersion?: number, counts?: Record<string, number>) => void;
}) {
  const frame = useRef<Window>(null);
  const nextRequest = useRef(0);
  const request = useRef<number | null>(null);
  const [status, setStatus] = useState<RoomBallotStatus>();
  const [sending, setSending] = useState(false);
  const [frameKey, resetFrame] = useState(0);
  const discardVote = useEffectEvent(() => {
    if (request.current !== null) onRollback();
  });
  useEffect(() => () => discardVote(), []);
  useEffect(() => {
    if (!sending || status?.pending) return;
    const timer = setTimeout(() => {
      request.current = null;
      setSending(false);
    }, 5000);
    return () => clearTimeout(timer);
  }, [sending, status?.pending]);

  function close() {
    request.current = null;
    frame.current = null;
    setStatus(undefined);
    setSending(false);
    onRollback();
    onCounts();
    resetFrame((key) => key + 1);
  }

  if (!panelOrigin) return null;
  const href = new URL(assemblyVotingPanelHref(panelOrigin, { view: room }));
  href.searchParams.set("mode", "submit");
  const open = status?.open === true;
  const timer = status?.timer;
  const verifying = open && status.verifying;

  return (
    <>
      {open && (!sending || timer) && (
        <Button
          variant="outline"
          className="w-full whitespace-normal disabled:opacity-100"
          disabled={Boolean(timer)}
          aria-live="polite"
          onClick={(event) => {
            const candidate = selection();
            if (
              !event.isTrusted ||
              !candidate ||
              !frame.current ||
              request.current !== null ||
              timer
            )
              return;
            const requestId = ++nextRequest.current;
            request.current = requestId;
            setSending(true);
            frame.current.postMessage(
              { type: `assembly-${room}-vote`, pollId, candidate, requestId },
              href.origin,
            );
          }}
        >
          {timer
            ? (status.ownVote ? "Глас је забележен · " : "Већ је гласано · ") +
              timer
            : "Гласај"}
        </Button>
      )}
      {open && status.error && (
        <p role="alert" className="bg-background p-2 text-foreground">
          {status.error}
        </p>
      )}
      {overlay &&
        createPortal(
          <div
            className={
              verifying ? "w-full max-w-sm bg-background p-2" : "hidden"
            }
          >
            <VotingFrame
              key={frameKey}
              href={href.href}
              label={
                room === "office"
                  ? "Гласање у Кабинету председника"
                  : "Гласање у Централном холу"
              }
              onMessage={(source, _origin, data) => {
                if (data?.type === `assembly-${room}-status`) {
                  const matching = data.pollId === pollId && data.open === true;
                  frame.current = matching ? source : null;
                  setStatus(matching ? data : undefined);
                  onCounts(
                    matching ? data.resultsVersion : undefined,
                    matching ? data.counts : undefined,
                  );
                  if (!matching || data.timer) {
                    if (!matching && request.current !== null) onRollback();
                    request.current = null;
                    setSending(false);
                    highlight(matching ? data.ownVote : undefined);
                  } else if (!data.pending && request.current === null) {
                    highlight(undefined);
                  }
                  return;
                }
                if (
                  data?.pollId !== pollId ||
                  request.current === null ||
                  data.requestId !== request.current
                )
                  return;
                if (
                  data.type === `assembly-${room}-optimistic` &&
                  typeof data.optionId === "string"
                )
                  onOptimistic(data.optionId);
                if (data.type === `assembly-${room}-rollback`) {
                  request.current = null;
                  setSending(false);
                  onRollback(data.ownVote);
                }
              }}
            />
            {verifying && (
              <Button variant="outline" size="sm" onClick={close}>
                Затвори
              </Button>
            )}
          </div>,
          overlay,
        )}
    </>
  );
}
