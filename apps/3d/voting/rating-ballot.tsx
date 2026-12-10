"use client";

import { previewRating } from "@/app/institucije/skupstina/local-standings";
import { recordRatingHighlight } from "@/app/institucije/skupstina/recorded-rating-highlights";
import {
  currentVoting,
  reportFullWindow,
  useVotingWindow,
  votingNow,
} from "@/app/institucije/skupstina/use-voting-hours";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Toolbar, ToolbarButton } from "@/components/ui/toolbar";
import { Flag, Vote } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AssemblyRatingMessage,
  AssemblyRatingRecorded,
} from "./rating-messages";

import { warningPointPenaltyLabel } from "@/app/institucije/skupstina/deputy-ranking";
import type { Member } from "@/app/institucije/skupstina/member-map";
import {
  dailyLimits,
  ratingScoresAt,
  singleUseRatingScores,
  type Allowance,
  type PrivateRating,
  type RatingChoice,
  type RatingCooldown,
  type RatingKind,
  type RatingResponse,
} from "../../../convex/ratingContract";
import { guestCredential, readCredential } from "./guest-credential";
import "./member-rating.css";
import {
  notifyRatingBoard,
  ratingNumber,
  ratingRequest,
} from "./rating-client";
import { Turnstile } from "./turnstile";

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
// The allowance belongs to the voter and round. Cooldowns belong to a deputy.
let lastAllowance: { key: string; value: Allowance } | undefined;
function cacheAllowance(key: string, value: Allowance) {
  lastAllowance = { key, value };
}

function allowanceKey(
  endpoint: URL,
  term: number,
  limitsKey: string,
  credential: string | null,
) {
  return JSON.stringify([endpoint.href, term, limitsKey, credential]);
}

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
      if (value.status === "ok") {
        if (lastRead === entry)
          cacheAllowance(
            allowanceKey(endpoint, term, limitsKey, credential),
            value.allowance,
          );
        entry.until = Math.min(entry.until, value.allowance.resetsAt);
      } else entry.until = 0;
    },
    () => {
      entry.until = 0;
    },
  );
  return response;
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

  const readBallot = useCallback(() => {
    const read = (credential: string | null) =>
      dialogRead(endpoint, term, memberId, credential, cooldownFor, limitsKey);
    return credentialStore
      ? credentialStore.get().then(read)
      : read(initialCredential);
  }, [
    cooldownFor,
    endpoint,
    initialCredential,
    memberId,
    term,
    limitsKey,
    credentialStore,
  ]);

  const [previousRead, setPreviousRead] = useState({ readBallot, active });
  if (previousRead.readBallot !== readBallot || previousRead.active !== active) {
    setPreviousRead({ readBallot, active });
    setReadFailed(false);
    if (!active) {
      setAllowance(null);
      setCooldown(null);
      setCurrent(null);
    }
  }

  useEffect(() => {
    // Warm the vote read when the card opens. Opening the dialog joins it.
    if (!active && warning) return;
    const controller = new AbortController();
    void readBallot()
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
  }, [active, cooldownFor, readBallot, warning]);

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
    if (response && "allowance" in response && response.allowance)
      cacheAllowance(
        allowanceKey(endpoint, term, limitsKey, credential),
        response.allowance,
      );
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

  const cached =
    lastAllowance &&
    lastAllowance.value.resetsAt > votingNow() &&
    lastAllowance.key ===
      allowanceKey(
        endpoint,
        term,
        limitsKey,
        (credentialStore?.read ?? readCredential)(),
      )
      ? currentAllowance(lastAllowance.value)
      : null;
  const known = cached ?? allowance;
  const notice = known && limitNotice(known, warning);
  const usedScores = known?.usedScores;
  const scores = usedScores
    ? singleUseRatingScores
    : ratingScoresAt(votingNow());
  const singleUse = scores === singleUseRatingScores;
  const feedback = (error || readFailed) && (
    <p role="alert" className="text-destructive">
      {error ||
        credentialStore?.errorMessage ||
        "Није могуће учитати податке о гласању. Покушајте поново."}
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
      {warning && known && !known.full && (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          Преостало опомена: {ratingNumber.format(known.warning)}
        </p>
      )}
      {notice ? (
        <p role="alert">{notice}</p>
      ) : cooldown ? (
        <CooldownMessage countdown={cooldown} warning={warning} />
      ) : !allowance && !(warning && known) ? (
        (feedback || <p role="status">Проверавамо могућност гласања…</p>)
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
