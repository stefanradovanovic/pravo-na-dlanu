"use client";

import {
  currentVoting,
  reportFullWindow,
  useVotingOpen,
  useVotingWindow,
  votingNow,
} from "./use-voting-hours";
import { savedRanking, useAssemblySnapshot } from "./use-assembly-snapshot";
import { previewRating } from "./local-standings";
import { recordRatingHighlight } from "./recorded-rating-highlights";
import { Check, Flag, LoaderCircle, Vote } from "lucide-react";
import {
  startTransition,
  useEffect,
  useOptimistic,
  useRef,
  useState,
} from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Toolbar, ToolbarButton } from "@/components/ui/toolbar";

import {
  assemblyVotingPaused,
  dailyLimits,
  type Allowance,
  ratingScores,
  singleUseRatingScores,
  type PrivateRating,
  type RatingChoice,
  type RatingCooldown,
  type RatingKind,
  type RatingRequest,
  type RatingResponse,
} from "../../../../convex/ratingContract";
import type { Member } from "./member-map";
import { warningPointPenaltyLabel } from "./deputy-ranking";
import {
  pausedRanking,
  ratingConfiguration as configuration,
  ratingNumber,
} from "./rating-client";
import { Turnstile } from "./turnstile";
import { guestCredential, readCredential } from "./guest-credential";
import { useVotingWeek } from "./use-voting-week";
import "./member-rating.css";

const confirmationDuration = 3_000;

const newGuest: PrivateRating = {
  registered: false,
  score: null,
  nextVoteAt: null,
  nextWarningAt: null,
};
function currentAllowance(allowance: Allowance) {
  const schedule = currentVoting()?.schedule;
  const currentWindow = schedule?.windowId ?? 0;
  const windowId = allowance.siteLimitWindow ?? 0;
  const previous =
    windowId < currentWindow ||
    (windowId === currentWindow &&
      (allowance.siteLimitRevision ?? 0) < (schedule?.siteLimitRevision ?? 0));
  return allowance.full && previous ? { ...allowance, full: false } : allowance;
}

function reportAllowance(allowance: Allowance) {
  if (allowance.full)
    reportFullWindow(
      allowance.resetsAt,
      allowance.siteLimitRevision,
      allowance.siteLimitWindow,
    );
}

function limitNotice(allowance: Allowance, warning: boolean) {
  if (allowance.full)
    return "Достигнут је заједнички лимит оцена и опомена за овај термин.";
  const kind = warning ? "warning" : "vote";
  if (allowance.limits?.[kind] === 0)
    return warning
      ? "Давање опомена је тренутно искључено."
      : "Оцењивање је тренутно искључено.";
  if (allowance[kind] > 0) return null;
  const limit = (allowance.limits ?? dailyLimits)[kind];
  const plural = new Intl.PluralRules("sr-Cyrl-RS").select(limit);
  const action =
    plural === "other"
      ? warning
        ? "опомена"
        : "оцена"
      : warning
        ? "опомене"
        : "оцене";
  return `Достигли сте дневни лимит од ${limit} ${action} за ову рунду гласања.`;
}

function Remaining({
  allowance,
  confirmation = false,
}: {
  allowance: Allowance;
  confirmation?: boolean;
}) {
  const fractionSeparator = confirmation ? " од " : "/";
  const itemSeparator = confirmation ? " " : " · ";
  return (
    <p
      className={
        confirmation
          ? "assembly-rating-allowance"
          : "text-sm text-muted-foreground"
      }
      aria-live={confirmation ? undefined : "polite"}
    >
      <span>Преостало у овој рунди</span>
      {itemSeparator}
      <span>
        Оцене {allowance.vote}
        {fractionSeparator}
        {(allowance.limits ?? dailyLimits).vote}
      </span>
      {itemSeparator}
      <span>
        Опомене {allowance.warning}
        {fractionSeparator}
        {(allowance.limits ?? dailyLimits).warning}
      </span>
    </p>
  );
}

function cooldownFromRead(
  response: Extract<RatingResponse, { status: "ok" }>,
  kind: RatingKind,
) {
  if (response.cooldown !== undefined) return response.cooldown;
  const next =
    kind === "warning"
      ? response.rating.nextWarningAt
      : response.rating.nextVoteAt;
  return next == null
    ? null
    : { source: "browser" as const, remainingMs: next - Date.now() };
}

function CooldownMessage({
  countdown,
  warning,
}: {
  countdown: RatingCooldown;
  warning: boolean;
}) {
  const browserTitle = warning
    ? "Ваша опомена је већ забележена."
    : "Ваш глас је већ забележен.";
  const networkTitle = warning
    ? "Са ове мреже је већ забележена опомена."
    : "Са ове мреже је већ забележен глас.";
  const title = countdown.source === "network" ? networkTitle : browserTitle;
  return (
    <div
      role="alert"
      className="rounded-md bg-destructive/10 px-3 py-2 text-destructive"
    >
      <p className="font-semibold">{title}</p>
      <p>Можете поново гласати у следећој рунди.</p>
    </div>
  );
}

// Keep only the latest dialog read, in memory. Every submission is checked by Convex.
let lastRead:
  { key: string; until: number; response: Promise<RatingResponse> } | undefined;
function dialogRead(
  endpoint: URL,
  term: number,
  memberId: string,
  credential: string | null,
  cooldownFor: RatingKind,
  limitsKey: string,
) {
  const key = JSON.stringify([
    endpoint.href,
    term,
    memberId,
    credential,
    cooldownFor,
    limitsKey,
  ]);
  if (lastRead?.key === key && lastRead.until > Date.now())
    return lastRead.response;
  // A second dialog can join a pending read. Each caller ignores results after unmount.
  const response = ratingRequest(endpoint, {
    operation: "read",
    term,
    memberId,
    credential: credential ?? crypto.randomUUID(),
    cooldownFor,
  });
  const entry = { key, until: Date.now() + 60000, response };
  lastRead = entry;
  void response.then(
    (value) => {
      if (value.status === "ok")
        entry.until = Math.min(entry.until, value.allowance.resetsAt);
      else entry.until = 0;
    },
    () => {
      entry.until = 0;
    },
  );
  return response;
}

async function ratingRequest(
  endpoint: URL,
  body: RatingRequest,
  signal?: AbortSignal,
): Promise<RatingResponse> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  const timeout = window.setTimeout(abort, 15_000);
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    return await response.json();
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

function PublishedRating({
  term,
  memberId,
}: {
  term: number;
  memberId: string;
}) {
  const weekStart = useVotingWeek();
  const { data } = useAssemblySnapshot(term, weekStart);
  const published = data?.profiles.find((row) => row.memberId === memberId);
  if (published)
    return <RatingSummary sum={published.sum} count={published.count} />;

  // Only reuse previously public scores while the current totals still match.
  const backup = savedRanking(term, weekStart);
  const saved = backup?.totals.find((row) => row.memberId === memberId);
  const current = data?.totals.find((row) => row.memberId === memberId);
  if (
    !backup ||
    !saved?.count ||
    current?.count !== saved.count ||
    current.sum !== saved.sum
  )
    return null;
  return (
    <>
      <RatingSummary sum={saved.sum} count={saved.count} />
      <span className="text-sm text-muted-foreground">
        Сачувано{" "}
        {new Intl.DateTimeFormat("sr-Cyrl-RS", {
          timeZone: "Europe/Belgrade",
          dateStyle: "short",
          timeStyle: "short",
        }).format(backup.archivedAt)}
      </span>
    </>
  );
}

function RatingSummary(published: { sum: number; count: number }) {
  return (
    <p role="status" className="mt-1 text-muted-foreground">
      Укупно поена: {ratingNumber.format(published.sum)}{" "}
      <span aria-label={`Број оцена: ${ratingNumber.format(published.count)}`}>
        ({ratingNumber.format(published.count)})
      </span>
    </p>
  );
}

function RatingChoices({
  endpoint,
  siteKey,
  term,
  member,
  warning,
  showChoices,
  onVote,
  onRecorded,
}: {
  endpoint: URL;
  siteKey: string;
  term: number;
  member: Pick<Member, "id" | "name">;
  warning: boolean;
  showChoices: boolean;
  onVote: (record: () => Promise<void>) => void;
  onRecorded: (ripple: boolean, allowance: Allowance) => void;
}) {
  const memberId = member.id;
  const cooldownFor = warning ? "warning" : "vote";
  const windowState = useVotingWindow();
  const limitsKey = JSON.stringify([
    windowState?.schedule.revision,
    windowState?.schedule.windowId,
    windowState?.until,
    windowState?.schedule.limits ?? dailyLimits,
  ]);
  const [initialCredential] = useState(readCredential);
  const [current, setCurrent] = useState<PrivateRating | null>(null);
  const [cooldown, setCooldown] = useState<RatingCooldown | null>(null);
  const [allowance, setAllowance] = useState<Allowance | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [completeVerification, setCompleteVerification] = useState<
    ((token: string | null) => void) | null
  >(null);
  const [error, setError] = useState("");
  const activeRequest = useRef<AbortController | null>(null);
  const loading = !current && !readFailed;

  useEffect(() => {
    const controller = new AbortController();
    void dialogRead(
      endpoint,
      term,
      memberId,
      initialCredential,
      cooldownFor,
      limitsKey,
    )
      .then((response) => {
        if (controller.signal.aborted) return;
        if (response.status !== "ok") setReadFailed(true);
        else {
          const allowance = currentAllowance(response.allowance);
          setCurrent(response.rating);
          setAllowance(allowance);
          reportAllowance(allowance);
          setCooldown(cooldownFromRead(response, cooldownFor));
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setReadFailed(true);
      });
    return () => controller.abort();
  }, [cooldownFor, endpoint, initialCredential, memberId, term, limitsKey]);

  useEffect(() => () => activeRequest.current?.abort(), []);

  async function submit(
    request: AbortController,
    credential: string,
    score: RatingChoice,
    challenge?: string,
  ) {
    if (request.signal.aborted) return;
    const settle = previewRating(term, memberId, score);
    const cancel = () => settle();
    request.signal.addEventListener("abort", cancel, { once: true });
    const response = await ratingRequest(
      endpoint,
      {
        operation: "write",
        term,
        memberId,
        credential,
        score,
        ...(challenge && { challenge }),
      },
      request.signal,
    ).catch(() => null);
    request.signal.removeEventListener("abort", cancel);
    if (response?.status === "ok" && !request.signal.aborted)
      recordRatingHighlight(
        term,
        memberId,
        score === "warning" ? "warning" : "vote",
        score === "warning"
          ? response.rating.nextWarningAt
          : response.rating.nextVoteAt,
      );
    settle(
      response?.status === "ok"
        ? (response.recordedAt ?? votingNow())
        : undefined,
    );
    if (request.signal.aborted) return;
    lastRead = undefined;
    if (response?.status === "ok") return currentAllowance(response.allowance);
    if (response?.status === "daily-limit") {
      const allowance = currentAllowance(response.allowance);
      setAllowance(allowance);
      reportAllowance(allowance);
      return;
    }
    if (response?.status === "score-used") {
      setAllowance(currentAllowance(response.allowance));
      setError("Ову оцену сте већ искористили у овој рунди.");
      return;
    }
    if (
      response?.status === "cooldown" ||
      response?.status === "network-cooldown"
    ) {
      setCooldown({
        source: response.status === "network-cooldown" ? "network" : "browser",
        remainingMs: response.remainingMs ?? response.nextVoteAt - Date.now(),
      });
      return;
    }
    if (!response) {
      setError("Веза са сервисом за гласање је прекинута. Покушајте поново.");
    } else if (response.status === "challenge") {
      setCurrent(newGuest);
      setError("Поновите радњу да бисте потврдили проверу посетиоца.");
    } else if (response.status === "limited") {
      setError("Превише захтева. Сачекајте мало па покушајте поново.");
    } else {
      setError(
        warning
          ? "Опомену тренутно није могуће сачувати. Покушајте поново."
          : "Оцену тренутно није могуће сачувати. Покушајте поново.",
      );
    }
  }

  function activate(score: RatingChoice, ripple: boolean) {
    if (activeRequest.current || loading || cooldown) return;
    const request = new AbortController();
    activeRequest.current = request;
    setError("");
    onVote(async () => {
      try {
        const recorded = await record(request, score);
        if (recorded && !request.signal.aborted) {
          startTransition(() => onRecorded(ripple, recorded));
        }
      } finally {
        activeRequest.current = null;
      }
    });
  }

  async function record(request: AbortController, score: RatingChoice) {
    const credential = await guestCredential().catch(() => null);
    if (request.signal.aborted) return;
    if (!credential) {
      setError(
        "Дозволите овом сајту да сачува податке у прегледачу, па покушајте поново.",
      );
      return;
    }

    let previous = current;
    if (
      !previous ||
      (initialCredential !== null && credential !== initialCredential)
    ) {
      try {
        const response = await ratingRequest(
          endpoint,
          { operation: "read", term, memberId, credential, cooldownFor },
          request.signal,
        );
        if (request.signal.aborted) return;
        if (response.status === "ok") {
          const allowance = currentAllowance(response.allowance);
          previous = response.rating;
          setCurrent(previous);
          setReadFailed(false);
          setAllowance(allowance);
          reportAllowance(allowance);
          if (limitNotice(allowance, warning)) return;
          const countdown = cooldownFromRead(response, cooldownFor);
          if (countdown) {
            setCooldown(countdown);
            return;
          }
        }
      } catch {
        if (request.signal.aborted) return;
      }
      if (!previous) {
        setReadFailed(true);
        return;
      }
    }

    if (previous.registered) return submit(request, credential, score);

    const token = await new Promise<string | null>((resolve) => {
      request.signal.addEventListener("abort", () => resolve(null), {
        once: true,
      });
      setCompleteVerification(() => resolve);
    });
    if (request.signal.aborted) return;
    setCompleteVerification(null);
    if (token) return submit(request, credential, score, token);
    setError("Провера посетиоца није успела. Покушајте поново.");
  }

  if (!showChoices) {
    return completeVerification ? (
      <Turnstile
        siteKey={siteKey}
        onToken={completeVerification}
        onFailure={() => completeVerification(null)}
      />
    ) : null;
  }

  const notice = allowance && limitNotice(allowance, warning);
  const usedScores = allowance?.usedScores;
  const scores = usedScores ? singleUseRatingScores : ratingScores;
  const feedback = (error || readFailed) && (
    <p role="alert" className="text-destructive">
      {error || "Није могуће учитати податке о гласању. Покушајте поново."}
    </p>
  );
  return (
    <div className="assembly-rating-layout">
      {warning ? (
        <Flag aria-hidden="true" className="assembly-rating-icon" />
      ) : (
        <Vote aria-hidden="true" className="assembly-rating-icon" />
      )}
      <DialogTitle>
        {warning ? "Опомена за посланика" : "Оцена рада"}
      </DialogTitle>
      <DialogDescription>{member.name}</DialogDescription>
      {allowance && !allowance.full && <Remaining allowance={allowance} />}
      {notice ? (
        <p role="alert">{notice}</p>
      ) : cooldown ? (
        <CooldownMessage countdown={cooldown} warning={warning} />
      ) : loading ? (
        <p role="status" className="text-muted-foreground">
          Учитавање…
        </p>
      ) : (
        <div className="assembly-rating-choices">
          {warning ? (
            <>
              <p className="text-sm text-muted-foreground">
                Опомена одузима {warningPointPenaltyLabel} на ранг-листи.
              </p>
              <Button
                onClick={(event) => activate("warning", event.detail > 0)}
              >
                Потврди опомену
              </Button>
            </>
          ) : (
            <>
              {usedScores && (
                <p className="text-center text-sm text-muted-foreground">
                  Сваку оцену можете дати једном у овој рунди.
                </p>
              )}
              <Toolbar
                aria-label={`Оцена од ${scores[0]} до ${scores.at(-1)}`}
                className="assembly-rating-scores"
                data-single-use={usedScores ? "" : undefined}
              >
                {scores.map((score) => {
                  const used = usedScores?.includes(score);
                  return (
                    <ToolbarButton
                      key={score}
                      className={buttonVariants({
                        variant: "outline",
                        size: "icon",
                        className: "assembly-rating-score",
                      })}
                      disabled={used}
                      aria-description={
                        used ? "Оцена је већ искоришћена." : undefined
                      }
                      onClick={(event) => activate(score, event.detail > 0)}
                    >
                      {score}
                    </ToolbarButton>
                  );
                })}
              </Toolbar>
            </>
          )}
          {feedback}
        </div>
      )}
    </div>
  );
}

type RatingAction = "profile" | "vote" | "warning";
type SavedRating = { status: "saved"; ripple: boolean; allowance?: Allowance };
type RatingNotice = SavedRating | { status: "saving" };

function SavingRating({ name }: { name: string }) {
  const [delayed, setDelayed] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setDelayed(true), 250);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className="assembly-rating-feedback" role="status">
      <DialogTitle className="sr-only">Чување одговора</DialogTitle>
      <div className="assembly-rating-message">
        {delayed && (
          <LoaderCircle
            aria-hidden="true"
            className="text-brand motion-safe:animate-spin"
          />
        )}
      </div>
      <DialogDescription>{name}</DialogDescription>
    </div>
  );
}

function RatingDialog({
  member,
  term,
  action = "profile",
  onDialogCoveredChange,
}: {
  member: Pick<Member, "id" | "name">;
  term: number;
  action?: RatingAction;
  onDialogCoveredChange?: (covered: boolean) => void;
}) {
  const warning = action === "warning";
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState<SavedRating | null>(null);
  const [displayedFeedback, setOptimisticFeedback] =
    useOptimistic<RatingNotice | null>(feedback);
  const savedNotice =
    feedback?.allowance && limitNotice(feedback.allowance, warning);

  function showVoteConfirmation(record: () => Promise<void>) {
    startTransition(async () => {
      setOptimisticFeedback(
        action === "profile"
          ? { status: "saved", ripple: false }
          : { status: "saving" },
      );
      await record();
    });
  }

  useEffect(() => {
    if (!open || !feedback || savedNotice) return;
    const timer = window.setTimeout(() => setOpen(false), confirmationDuration);
    return () => window.clearTimeout(timer);
  }, [open, feedback, savedNotice]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setFeedback(null);
          onDialogCoveredChange?.(true);
        }
        setOpen(next);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onDialogCoveredChange?.(false);
      }}
    >
      <DialogTrigger
        render={
          action === "profile" ? (
            <Button size="sm" className="assembly-rating-action" />
          ) : (
            <Button
              data-theme="light"
              variant="outline"
              size="sm"
              title={warning ? "Изреци опомену" : "Оцени рад"}
            />
          )
        }
      >
        {action === "profile" ? (
          "Оцените рад"
        ) : warning ? (
          <>
            <Flag aria-hidden="true" />
            <span>Изреци опомену</span>
          </>
        ) : (
          <>
            <Vote aria-hidden="true" />
            <span>Оцени рад</span>
          </>
        )}
      </DialogTrigger>
      <DialogContent
        className="text-start text-base"
        showCloseButton={!displayedFeedback}
        data-assembly-rating-dialog=""
        data-rating-feedback={feedback?.status}
        initialFocus="content"
      >
        {displayedFeedback?.status === "saving" && (
          <SavingRating name={member.name} />
        )}
        {displayedFeedback?.status === "saved" && (
          <div className="assembly-rating-confirmation" aria-live="polite">
            <div className="assembly-rating-confirmation-header">
              <div>
                <DialogTitle>
                  {warning ? "Опомена је забележена" : "Глас је забележен"}
                </DialogTitle>
                <DialogDescription>
                  <strong>{member.name}</strong>
                  {warning && (
                    <span className="assembly-rating-penalty">
                      {" "}
                      (−{warningPointPenaltyLabel})
                    </span>
                  )}
                </DialogDescription>
              </div>
              <span
                aria-hidden="true"
                className="assembly-rating-confirmation-mark"
                data-kind={warning ? "warning" : "vote"}
                data-ripple={feedback?.ripple || undefined}
              >
                {warning ? <Flag /> : <Check />}
              </span>
            </div>
            {savedNotice && <p>{savedNotice}</p>}
            {feedback && (
              <DialogFooter className="assembly-rating-confirmation-footer">
                {feedback.allowance && !feedback.allowance.full && (
                  <Remaining allowance={feedback.allowance} confirmation />
                )}
                <DialogClose render={<Button variant="outline" />}>
                  У реду
                </DialogClose>
              </DialogFooter>
            )}
          </div>
        )}
        {!configuration && (
          <>
            <DialogTitle>Гласање тренутно није доступно.</DialogTitle>
            <DialogDescription>Покушајте поново касније.</DialogDescription>
          </>
        )}
        {configuration && open && !feedback && (
          <RatingChoices
            term={term}
            member={member}
            warning={warning}
            endpoint={configuration.endpoint}
            siteKey={configuration.siteKey}
            showChoices={!displayedFeedback}
            onVote={showVoteConfirmation}
            onRecorded={(ripple, allowance) =>
              setFeedback({ status: "saved", ripple, allowance })
            }
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

const pauseTitle = "Гласање је привремено обустављено";

let dismissedUntil: string | undefined;

export function PausedVotingNotice() {
  const voting = useVotingWindow();
  if (!voting || voting.open || voting.checking) return null;
  const key = voting.until + voting.message;
  return <VotingDialog key={key} until={key} message={voting.message} />;
}

function VotingDialog({ until, message }: { until: string; message: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (dismissedUntil === until) return;
    // Let the chamber enter the browser's top layer before opening its notice.
    const frame = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(frame);
  }, [until]);
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      dismissedUntil = until;
      setOpen(false);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [open, until]);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) dismissedUntil = until;
        setOpen(next);
      }}
    >
      <DialogContent initialFocus="content">
        <DialogHeader className="assembly-voting-notice-header">
          <DialogTitle>{pauseTitle}</DialogTitle>
          <DialogDescription>
            <span>{message}</span> За термине будућих гласања пратите профил:{" "}
            <a
              className="text-link"
              style={{
                display: "inline",
                font: "inherit",
                overflowWrap: "anywhere",
              }}
              href="https://www.instagram.com/iamklara_/"
              target="_blank"
              rel="noopener noreferrer"
            >
              https://www.instagram.com/iamklara_/
            </a>
          </DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>
  );
}

export function CardRatingActions({
  member,
  term,
  onDialogCoveredChange,
}: {
  member: Pick<Member, "id" | "name">;
  term: number;
  onDialogCoveredChange?: (covered: boolean) => void;
}) {
  const open = useVotingOpen();
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) onDialogCoveredChange?.(false);
    wasOpen.current = open;
  }, [open, onDialogCoveredChange]);
  if (!open) return null;
  return (
    <div
      className="assembly-card-actions"
      role="group"
      aria-label="Гласање о раду посланика"
    >
      <RatingDialog
        member={member}
        term={term}
        action="vote"
        onDialogCoveredChange={onDialogCoveredChange}
      />
      <RatingDialog
        member={member}
        term={term}
        action="warning"
        onDialogCoveredChange={onDialogCoveredChange}
      />
    </div>
  );
}

export function MemberRating({
  member,
  term,
}: {
  member: Member;
  term: number;
}) {
  const open = useVotingOpen();
  if (assemblyVotingPaused) {
    const total =
      pausedRanking?.term === term &&
      pausedRanking.totals.find((row) => row.memberId === member.id);
    return (
      <div className="assembly-rating-control">
        <span>{pauseTitle}.</span>
        {total && <RatingSummary sum={total.sum} count={total.count} />}
      </div>
    );
  }

  return (
    <div className="assembly-rating-control">
      {open && <RatingDialog member={member} term={term} />}

      <PublishedRating term={term} memberId={member.id} />
    </div>
  );
}
