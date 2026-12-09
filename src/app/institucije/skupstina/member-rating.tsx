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
import { Flag, Vote } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { assemblyViewOnly } from "@/lib/assembly-site";
import type {
  AssemblyRatingMessage,
  AssemblyRatingRecorded,
} from "@/lib/assembly-voting-panel";
import { liveDeputyCameraHref } from "@/lib/assembly-navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Toolbar, ToolbarButton } from "@/components/ui/toolbar";

import {
  assemblyVotingPaused,
  dailyLimits,
  type Allowance,
  ratingScoresAt,
  singleUseRatingScores,
  type PrivateRating,
  type RatingChoice,
  type RatingCooldown,
  type RatingKind,
  type RatingResponse,
} from "../../../../convex/ratingContract";
import type { Member } from "./member-map";
import { warningPointPenaltyLabel } from "./deputy-ranking";
import {
  notifyRatingBoard,
  pausedRanking,
  ratingConfiguration as configuration,
  ratingNumber,
  ratingRequest,
} from "./rating-client";
import { Turnstile } from "./turnstile";
import { guestCredential, readCredential } from "./guest-credential";
import { useVotingWeek } from "./use-voting-week";
import { AssemblyVotingAction } from "./assembly-voting-action";
import "./member-rating.css";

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
function clearDialogRead() {
  lastRead = undefined;
}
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

export function RatingChoices({
  endpoint,
  siteKey,
  term,
  member,
  warning,
  onRecorded,
  onRatingMessage,
  inline = false,
  credentialStore,
  active = true,
}: {
  endpoint: URL;
  siteKey: string;
  term: number;
  member: Pick<Member, "id" | "name">;
  warning: boolean;
  onRecorded: (allowance: Allowance, rating: AssemblyRatingRecorded) => void;
  onRatingMessage?: (rating: AssemblyRatingMessage) => void;
  inline?: boolean;
  active?: boolean;
  credentialStore?: {
    read: typeof readCredential;
    get: typeof guestCredential;
    errorMessage?: string;
  };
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
  const [initialCredential] = useState(credentialStore?.read ?? readCredential);
  const [current, setCurrent] = useState<PrivateRating | null>(null);
  const [cooldown, setCooldown] = useState<RatingCooldown | null>(null);
  const [allowance, setAllowance] = useState<Allowance | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [completeVerification, setCompleteVerification] = useState<
    ((token: string | null) => void) | null
  >(null);
  const [error, setError] = useState("");
  const [recording, setRecording] = useState(false);
  const activeRequest = useRef<AbortController | null>(null);
  const activeAttempt = useRef<AssemblyRatingMessage | null>(null);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const read = (credential: string | null) =>
      dialogRead(endpoint, term, memberId, credential, cooldownFor, limitsKey);
    void (
      credentialStore
        ? credentialStore.get().then(read)
        : read(initialCredential)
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
  }, [
    cooldownFor,
    endpoint,
    initialCredential,
    memberId,
    term,
    limitsKey,
    credentialStore,
    active,
  ]);

  useEffect(() => () => activeRequest.current?.abort(), []);

  async function submit(
    request: AbortController,
    credential: string,
    score: RatingChoice,
    challenge?: string,
  ) {
    if (request.signal.aborted) return;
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
    if (response?.status === "ok" && score !== "warning") notifyRatingBoard();
    if (request.signal.aborted) return;
    clearDialogRead();
    if (response?.status === "ok") {
      const at = response.recordedAt ?? Math.round(votingNow());
      const until = warning
        ? response.rating.nextWarningAt
        : response.rating.nextVoteAt;
      recordRatingHighlight(term, memberId, cooldownFor, until);
      return {
        allowance: currentAllowance(response.allowance),
        recordedAt: at,
        until,
      };
    }
    if (response?.status === "daily-limit") {
      const allowance = currentAllowance(response.allowance);
      setAllowance(allowance);
      reportAllowance(allowance);
      return;
    }
    if (response?.status === "score-used") {
      setAllowance(currentAllowance(response.allowance));
      setError("Ова оцена је већ искоришћена у овој рунди.");
      return;
    }
    if (
      response?.status === "cooldown" ||
      response?.status === "network-cooldown"
    ) {
      setCooldown({
        source: response.status === "network-cooldown" ? "network" : "browser",
        remainingMs: response.remainingMs ?? response.nextVoteAt - votingNow(),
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

  async function activate(score: RatingChoice) {
    if (activeRequest.current || cooldown) return;
    const request = new AbortController();
    activeRequest.current = request;
    setError("");
    setRecording(true);
    const attempt = { term, memberId, score, at: Math.round(votingNow()) };
    activeAttempt.current = { ...attempt, type: "assembly-rating-pending" };
    onRatingMessage?.(activeAttempt.current);
    const settle = previewRating(term, memberId, score, true);
    const cancel = () => settle();
    request.signal.addEventListener("abort", cancel, { once: true });
    let accepted = false;
    try {
      const recorded = await record(request, score);
      if (recorded && !request.signal.aborted) {
        accepted = true;
        settle(recorded.recordedAt);
        onRecorded(recorded.allowance, {
          ...attempt,
          type: "assembly-rating-recorded",
          recordedAt: recorded.recordedAt,
          until: recorded.until,
        });
      }
    } finally {
      request.signal.removeEventListener("abort", cancel);
      if (!accepted) {
        settle();
        if (!request.signal.aborted)
          onRatingMessage?.({ ...attempt, type: "assembly-rating-rejected" });
      }
      activeAttempt.current = null;
      activeRequest.current = null;
      if (!request.signal.aborted) setRecording(false);
    }
  }

  async function record(request: AbortController, score: RatingChoice) {
    const credential = await (credentialStore?.get ?? guestCredential)().catch(
      () => null,
    );
    if (request.signal.aborted) return;
    if (!credential) {
      setError(
        credentialStore?.errorMessage ??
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
        const response = await dialogRead(
          endpoint,
          term,
          memberId,
          credential,
          cooldownFor,
          limitsKey,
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
          if (
            typeof score === "number" &&
            allowance.usedScores?.includes(score)
          ) {
            setError("Ова оцена је већ искоришћена у овој рунди.");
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
    if (token) {
      if (activeAttempt.current) onRatingMessage?.(activeAttempt.current);
      return submit(request, credential, score, token);
    }
    setError("Провера посетиоца није успела. Покушајте поново.");
  }

  const notice = allowance && limitNotice(allowance, warning);
  const usedScores = allowance?.usedScores;
  const scores = usedScores
    ? singleUseRatingScores
    : ratingScoresAt(votingNow());
  const singleUse = scores === singleUseRatingScores;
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
      {inline ? (
        <>
          <h2 className="ui-dialog-title">
            {warning ? "Опомена за посланика" : "Додели бодове"}
          </h2>
          <p className="ui-dialog-description">{member.name}</p>
        </>
      ) : (
        <>
          <DialogTitle>
            {warning ? "Опомена за посланика" : "Додели бодове"}
          </DialogTitle>
          <DialogDescription>{member.name}</DialogDescription>
        </>
      )}
      {warning && allowance && !allowance.full && (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          Преостало опомена: {ratingNumber.format(allowance.warning)}
        </p>
      )}
      {notice ? (
        <p role="alert">{notice}</p>
      ) : cooldown ? (
        <CooldownMessage countdown={cooldown} warning={warning} />
      ) : (
        <div className="assembly-rating-choices">
          {warning ? (
            <>
              <p className="text-sm text-muted-foreground">
                Опомена одузима {warningPointPenaltyLabel} у табели.
              </p>
              <Button
                disabled={recording}
                onClick={() => void activate("warning")}
              >
                Потврди опомену
              </Button>
            </>
          ) : (
            <>
              <Toolbar
                aria-label={`Оцена од ${scores[0]} до ${scores.at(-1)}`}
                className="assembly-rating-scores"
                data-single-use={singleUse ? "" : undefined}
                disabled={recording}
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
                      onClick={() => void activate(score)}
                    >
                      {score}
                    </ToolbarButton>
                  );
                })}
              </Toolbar>
              {singleUse && (
                <p className="assembly-rating-instruction text-sm text-muted-foreground">
                  Сваку оцену можете дати једном у овој рунди.
                </p>
              )}
            </>
          )}
          {completeVerification && (
            <Turnstile
              siteKey={siteKey}
              onToken={completeVerification}
              onFailure={() => completeVerification(null)}
              onInteractionRequired={() => {
                if (activeAttempt.current)
                  onRatingMessage?.({
                    ...activeAttempt.current,
                    type: "assembly-rating-verification",
                  });
              }}
            />
          )}
          {feedback}
        </div>
      )}
    </div>
  );
}

type RatingAction = "profile" | "vote" | "warning";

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
  const [pending, setPending] = useState(false);
  const label = warning ? "Опомени" : "Додели бодове";
  const content =
    action === "profile" ? (
      label
    ) : (
      <>
        {warning ? <Flag aria-hidden="true" /> : <Vote aria-hidden="true" />}
        <span>{label}</span>
      </>
    );
  if (assemblyViewOnly) {
    return (
      <AssemblyVotingAction
        target={{ view: warning ? "warning" : "rating", deputy: member.id }}
        fallback={liveDeputyCameraHref(member.id)}
        label={label}
        size="sm"
        variant={action === "profile" ? "default" : "outline"}
        className={action === "profile" ? "assembly-rating-action" : undefined}
        theme={action === "profile" ? undefined : "light"}
        onCoveredChange={onDialogCoveredChange}
        ratingTerm={term}
      >
        {content}
      </AssemblyVotingAction>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next && pending) return;
        if (next) onDialogCoveredChange?.(true);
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
              title={warning ? "Опомени" : "Додели бодове"}
            />
          )
        }
      >
        {content}
      </DialogTrigger>
      <DialogContent
        className="text-start text-base"
        data-assembly-rating-dialog=""
        initialFocus="content"
        keepMounted={pending}
      >
        {!configuration && (
          <>
            <DialogTitle>Гласање тренутно није доступно.</DialogTitle>
            <DialogDescription>Покушајте поново касније.</DialogDescription>
          </>
        )}
        {configuration && (open || pending) && (
          <RatingChoices
            term={term}
            member={member}
            warning={warning}
            endpoint={configuration.endpoint}
            siteKey={configuration.siteKey}
            onRatingMessage={(message) => {
              const waiting = message.type !== "assembly-rating-rejected";
              const visible = message.type !== "assembly-rating-pending";
              setPending(waiting);
              setOpen(visible);
              onDialogCoveredChange?.(visible);
            }}
            onRecorded={(allowance) => {
              reportAllowance(allowance);
              setPending(false);
              setOpen(false);
            }}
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

export function AssemblyDeputyBallot({
  member,
  term,
  warning,
  onRatingMessage,
}: {
  member: Pick<Member, "id" | "name">;
  term: number;
  warning: boolean;
  onRatingMessage?: (rating: AssemblyRatingMessage) => void;
}) {
  const votingWindow = useVotingWindow();
  const [recorded, setRecorded] = useState(false);
  if (recorded)
    return (
      <p role="status">
        {warning ? "Опомена је забележена." : "Оцена је забележена."}
      </p>
    );
  if (!configuration)
    return <p role="status">Гласање тренутно није доступно.</p>;
  if (!votingWindow || votingWindow.checking)
    return <p role="status">Учитавање термина гласања…</p>;
  if (!votingWindow.open)
    return (
      <>
        <h2>{member.name}</h2>
        <p role="status">{votingWindow.message}</p>
      </>
    );
  return (
    <RatingChoices
      endpoint={configuration.endpoint}
      siteKey={configuration.siteKey}
      member={member}
      term={term}
      warning={warning}
      inline
      onRatingMessage={onRatingMessage}
      onRecorded={(allowance, rating) => {
        reportAllowance(allowance);
        setRecorded(true);
        onRatingMessage?.(rating);
      }}
    />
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
