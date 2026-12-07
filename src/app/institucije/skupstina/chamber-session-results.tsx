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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  assemblyResultsDuration,
  isClosingSnapshot,
  type AssemblySnapshot,
} from "@/lib/assembly-snapshot";
import { assemblyVotingWeek, votingDay } from "@/lib/assembly-voting-week";
import { windows } from "@/lib/live-voting";
import { rankSessionDeputies, type RankingMember } from "./deputy-ranking";
import { RankingTable } from "./rang-lista/rating-ranking";
import { useAssemblySnapshot } from "./use-assembly-snapshot";
import { votingNow, type useVotingWindow } from "./use-voting-hours";
import { useVotingWeek } from "./use-voting-week";

const introductionDuration = 7000;
let dismissedIntroduction = false;
let dismissedResultsEnd = 0;
let dismissedHallNoticeEnd = 0;

export function useChamberSessionResults(
  term: number,
  voting: ReturnType<typeof useVotingWindow>,
  hallOpen: boolean | null,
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
  const [expiredEnd, setExpiredEnd] = useState(0);
  const now = votingNow();
  const day = votingDay(now);
  const scheduledWindows = schedule?.on ? windows(schedule, schedule.on) : [];
  const scheduledEnd = schedule?.paused
    ? undefined
    : scheduledWindows.findLast(({ end }) => end <= now)?.end;
  const publishedEnd = session && session.endsAt <= now ? session.endsAt : 0;
  const end = Math.max(scheduledEnd ?? 0, publishedEnd);
  const expiresAt = end + assemblyResultsDuration;
  const ready = Boolean(voting && !voting.checking);
  const open = voting?.open ?? false;
  const recent =
    ready && !open && end > 0 && end !== expiredEnd && now < expiresAt;
  const replacesIntroduction =
    ready &&
    !open &&
    !recent &&
    end >= day.startsAt &&
    (schedule?.on !== day.startsAt ||
      !scheduledWindows.some(({ end }) => end > now)) &&
    hallOpen !== false;
  const closingWeek = end > 0 ? assemblyVotingWeek(end - 1) : undefined;
  const weeklyClose = recent && closingWeek?.endsAt === end;
  const panel = useRef<HTMLElement>(null);
  const [introduction, setIntroduction] = useState<boolean | null>(() =>
    dismissedIntroduction ? false : null,
  );
  const [held, setHeld] = useState(false);
  const [dismissedEnd, setDismissedEnd] = useState(() => dismissedResultsEnd);
  const [dismissedHallEnd, setDismissedHallEnd] = useState(
    () => dismissedHallNoticeEnd,
  );
  const showHallNotice =
    replacesIntroduction && hallOpen === true && end !== dismissedHallEnd;

  if (
    ready &&
    introduction === null &&
    !(replacesIntroduction && hallOpen === null)
  )
    setIntroduction(!open && !recent && !replacesIntroduction);
  else if ((open || showHallNotice) && introduction) setIntroduction(false);

  const timedResults = recent && end !== dismissedEnd;
  const currentFinal = isClosingSnapshot(snapshot, end) ? snapshot : undefined;
  const currentWeeklyFinal =
    data?.weekStart === closingWeek?.startsAt && isClosingSnapshot(data, end)
      ? data
      : undefined;
  const needsClosingSnapshot =
    timedResults && (weeklyClose ? !currentWeeklyFinal : !currentFinal);
  const { data: closingData } = useAssemblySnapshot(
    term,
    needsClosingSnapshot ? closingWeek?.startsAt : undefined,
    false,
    needsClosingSnapshot ? end : undefined,
  );
  const closingFinal = isClosingSnapshot(closingData, end)
    ? closingData
    : undefined;
  const totals = (closingFinal ?? currentFinal)?.votingWindow.totals;
  const weeklyTotals = (closingFinal ?? currentWeeklyFinal)?.totals;
  const showIntroduction =
    ready && !open && !recent && !replacesIntroduction && introduction === true;
  const scheduledMessage =
    showIntroduction && voting?.scheduled ? voting.message : undefined;
  const visible = timedResults || showIntroduction || showHallNotice;
  const showNotice =
    showHallNotice ||
    (visible &&
      (Boolean(scheduledMessage) || (!weeklyClose && totals === undefined)));

  function holdIntroduction() {
    if (introduction && !held) setHeld(true);
  }

  function restoreResultsFocus() {
    if (panel.current?.contains(document.activeElement)) {
      returnFocus.current?.focus({ preventScroll: true });
    }
  }

  function dismiss() {
    restoreResultsFocus();
    dismissedIntroduction = true;
    setIntroduction(false);
    if (timedResults) {
      dismissedResultsEnd = end;
      setDismissedEnd(end);
    }
    if (showHallNotice) {
      dismissedHallNoticeEnd = end;
      setDismissedHallEnd(end);
    }
  }

  const expireIntroduction = useEffectEvent(dismiss);
  useEffect(() => {
    if (!showIntroduction || held) return;
    const timer = window.setTimeout(
      () => expireIntroduction(),
      introductionDuration,
    );
    return () => window.clearTimeout(timer);
  }, [showIntroduction, held]);

  const expireResults = useEffectEvent(() => {
    restoreResultsFocus();
    dismissedIntroduction = true;
    setIntroduction(false);
    setExpiredEnd(end);
  });
  useEffect(() => {
    if (!recent) return;
    const timer = window.setTimeout(
      () => expireResults(),
      Math.max(0, expiresAt - votingNow()),
    );
    return () => window.clearTimeout(timer);
  }, [recent, expiresAt]);

  const status = recent
    ? "Резултати се објављују…"
    : data || failed
      ? "Резултати последње сесије тренутно нису доступни."
      : "Учитавање…";
  return {
    visible,
    showNotice,
    showHallNotice,
    end,
    weeklyClose,
    weeklyTotals,
    totals,
    status,
    scheduledMessage,
    panel,
    dismiss,
    holdIntroduction,
  };
}

function SessionRanking({
  totals,
  names,
  ratingTime,
  emptyMessage,
}: {
  totals?: AssemblySnapshot["totals"];
  names: ReadonlyMap<string, string>;
  ratingTime: number;
  emptyMessage: string;
}) {
  const ranked = totals && rankSessionDeputies(totals, names);
  if (ranked?.length)
    return (
      <RankingTable
        ranked={ranked}
        showVoteCount={false}
        ratingTime={ratingTime}
      />
    );
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {ranked ? emptyMessage : "Резултати се објављују…"}
    </p>
  );
}

function VotingProfileLink() {
  return (
    <>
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
    </>
  );
}

export function ChamberVotingNotice({
  session,
  returnFocus,
  onEnterHall,
}: {
  session: ReturnType<typeof useChamberSessionResults>;
  returnFocus: RefObject<HTMLCanvasElement | null>;
  onEnterHall: () => void;
}) {
  const {
    scheduledMessage,
    showNotice,
    showHallNotice,
    status,
    dismiss,
    holdIntroduction,
  } = session;
  const title = showHallNotice
    ? "Гласање у главном холу"
    : scheduledMessage
      ? "Термин гласања"
      : "Резултати последње сесије";

  return (
    <div data-session-results="">
      <Dialog
        open={showNotice}
        onOpenChange={(open, details) => {
          if (!open && details.reason !== "parent-close") dismiss();
        }}
      >
        <DialogContent
          className="assembly-voting-notice text-center"
          closeLabel={
            showHallNotice || scheduledMessage
              ? "Затвори обавештење"
              : "Затвори резултате"
          }
          initialFocus="content"
          finalFocus={() => returnFocus.current}
          onPointerDown={holdIntroduction}
          onWheel={holdIntroduction}
          onScrollCapture={holdIntroduction}
          onFocusCapture={(event) => {
            if (event.target !== event.currentTarget) holdIntroduction();
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {scheduledMessage && <p className="text-sm">{scheduledMessage}</p>}
            <DialogDescription>
              {showHallNotice ? (
                "Гласање за посланике у великој сали је завршено. За премијера/премијерку можете гласати у главном холу."
              ) : (
                <VotingProfileLink />
              )}
            </DialogDescription>
          </DialogHeader>
          {showHallNotice ? (
            <div>
              <Button
                onClick={() => {
                  dismiss();
                  onEnterHall();
                }}
              >
                Пређи у главни хол
              </Button>
            </div>
          ) : (
            !scheduledMessage && (
              <p role="status" className="text-sm text-muted-foreground">
                {status}
              </p>
            )
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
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
    weeklyClose,
    weeklyTotals,
    end,
    showNotice,
    panel,
    dismiss,
    holdIntroduction,
  } = session;

  if (!visible || showNotice) return null;

  const names = new Map(members.map(({ id, name }) => [id, name]));
  const dailyRanking = (
    <SessionRanking
      totals={totals}
      names={names}
      ratingTime={end - 1}
      emptyMessage="У овој сесији нема гласова ни опомена."
    />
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
        <div className="assembly-session-results-header">
          <h2 id={labelId}>
            {weeklyClose ? "Резултати гласања" : "Резултати последње сесије"}
          </h2>
          <div className="assembly-session-results-copy">
            <p className="assembly-session-results-note text-sm text-muted-foreground">
              <VotingProfileLink />
            </p>
          </div>
          <div className="assembly-session-results-close">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Затвори резултате"
              onClick={dismiss}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        </div>
        {weeklyClose ? (
          <Tabs
            key={end}
            defaultValue="week"
            className="assembly-ranking-views assembly-session-results-tabs"
          >
            <TabsList
              variant="line"
              className="assembly-ranking-tabs"
              aria-label="Период резултата"
            >
              <TabsTrigger value="week">Недељни победник</TabsTrigger>
              <TabsTrigger value="session">Данашња сесија</TabsTrigger>
            </TabsList>
            <TabsContent value="week" className="assembly-ranking-wrap">
              <SessionRanking
                totals={weeklyTotals}
                names={names}
                ratingTime={end - 1}
                emptyMessage="Ове недеље нема гласова ни опомена."
              />
            </TabsContent>
            <TabsContent value="session" className="assembly-ranking-wrap">
              {dailyRanking}
            </TabsContent>
          </Tabs>
        ) : (
          dailyRanking
        )}
      </section>
    </div>
  );
}
