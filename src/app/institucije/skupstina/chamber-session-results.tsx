"use client";

import { X } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type RefObject,
} from "react";
import { Button } from "@/components/ui/button";
import { minuteMs } from "@/lib/assembly-voting-week";
import { windows } from "@/lib/live-voting";
import { rankSessionDeputies, type RankingMember } from "./deputy-ranking";
import { RankingTable } from "./rang-lista/rating-ranking";
import { useAssemblySnapshot } from "./use-assembly-snapshot";
import { votingNow, type useVotingWindow } from "./use-voting-hours";
import { useVotingWeek } from "./use-voting-week";

const resultsDuration = 3 * minuteMs;
const introductionDuration = 7000;
let dismissedIntroduction = false;
let dismissedResultsEnd = 0;

export function useChamberSessionResults(
  term: number,
  voting: ReturnType<typeof useVotingWindow>,
  returnFocus: RefObject<HTMLCanvasElement | null>,
) {
  const weekStart = useVotingWeek();
  const { data, lastWindow, failed } = useAssemblySnapshot(
    term,
    voting ? weekStart : undefined,
  );
  const snapshot = data?.votingWindow ? data : lastWindow;
  const session = snapshot?.votingWindow;
  const schedule = voting?.schedule;
  const now = votingNow();
  const scheduledEnd =
    schedule?.on && !schedule.paused
      ? windows(schedule, schedule.on).findLast(({ end }) => end <= now)?.end
      : undefined;
  const publishedEnd = session && session.endsAt <= now ? session.endsAt : 0;
  const end = Math.max(scheduledEnd ?? 0, publishedEnd);
  const expiresAt = end + resultsDuration;
  const ready = Boolean(voting && !voting.checking);
  const open = voting?.open ?? false;
  const recent = ready && !open && end > 0 && now < expiresAt;
  const totals =
    snapshot &&
    session?.endsAt === end &&
    (snapshot.asOf ?? snapshot.updatedAt) >= end
      ? session.totals
      : undefined;
  const panel = useRef<HTMLElement>(null);
  const [introduction, setIntroduction] = useState<boolean | null>(() =>
    dismissedIntroduction ? false : null,
  );
  const [held, setHeld] = useState(false);
  const [dismissedEnd, setDismissedEnd] = useState(() => dismissedResultsEnd);

  if (ready && introduction === null) setIntroduction(!open);
  else if (open && introduction) setIntroduction(false);

  const timedResults = introduction === false && recent && end !== dismissedEnd;
  const showIntroduction = ready && !open && introduction === true;
  const scheduledMessage =
    showIntroduction && voting?.scheduled ? voting.message : undefined;
  const visible = timedResults || showIntroduction;
  const autoClose = visible && (timedResults || !held);
  const deadline = timedResults ? expiresAt : undefined;

  function holdIntroduction() {
    if (introduction && !held) setHeld(true);
  }

  function dismiss() {
    if (panel.current?.contains(document.activeElement)) {
      returnFocus.current?.focus({ preventScroll: true });
    }
    dismissedIntroduction = true;
    setIntroduction(false);
    if (recent) {
      dismissedResultsEnd = end;
      setDismissedEnd(end);
    }
  }

  const expire = useEffectEvent(dismiss);
  useEffect(() => {
    if (!autoClose) return;
    const timer = window.setTimeout(
      () => expire(),
      deadline === undefined
        ? introductionDuration
        : Math.max(0, deadline - votingNow()),
    );
    return () => window.clearTimeout(timer);
  }, [autoClose, deadline]);

  const status = recent
    ? "Резултати се објављују…"
    : data || failed
      ? "Резултати последње сесије тренутно нису доступни."
      : "Учитавање…";
  return {
    visible,
    totals,
    status,
    scheduledMessage,
    panel,
    dismiss,
    holdIntroduction,
  };
}

export function ChamberSessionResults({
  session,
  members,
}: {
  session: ReturnType<typeof useChamberSessionResults>;
  members: RankingMember[];
}) {
  const labelId = useId();
  const {
    visible,
    totals,
    status,
    scheduledMessage,
    panel,
    dismiss,
    holdIntroduction,
  } = session;

  if (!visible) return null;

  const ranked = scheduledMessage
    ? undefined
    : totals &&
      rankSessionDeputies(
        totals,
        new Map(members.map(({ id, name }) => [id, name])),
      );

  return (
    <div className="assembly-session-results-layer" data-session-results="">
      <div
        className="assembly-session-results-backdrop"
        aria-hidden="true"
        onMouseDown={(event) => event.preventDefault()}
        onClick={dismiss}
      />
      <section
        className="assembly-session-results"
        aria-labelledby={labelId}
        ref={panel}
        onPointerDown={holdIntroduction}
        onWheel={holdIntroduction}
        onScrollCapture={holdIntroduction}
        onFocusCapture={holdIntroduction}
      >
        <div
          className="assembly-session-results-header"
          data-scheduled={scheduledMessage ? "" : undefined}
        >
          <h2 id={labelId}>
            {scheduledMessage ? "Термин гласања" : "Резултати последње сесије"}
          </h2>
          <div className="assembly-session-results-copy">
            {scheduledMessage && (
              <p className="assembly-session-results-note text-sm">
                {scheduledMessage}
              </p>
            )}
            <p className="assembly-session-results-note text-sm text-muted-foreground">
              За информације о терминима гласања запратите профил{" "}
              <a
                className="text-link"
                href="https://www.instagram.com/iamklara_/"
                target="_blank"
                rel="noopener noreferrer"
              >
                @iamklara_
              </a>
              .
            </p>
          </div>
          <div className="assembly-session-results-close">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={
                scheduledMessage ? "Затвори обавештење" : "Затвори резултате"
              }
              onClick={dismiss}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        </div>
        {scheduledMessage ? null : ranked?.length ? (
          <RankingTable ranked={ranked} showVoteCount={false} />
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {ranked ? "У овој сесији нема гласова ни опомена." : status}
          </p>
        )}
      </section>
    </div>
  );
}
