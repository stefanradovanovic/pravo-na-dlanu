"use client";

import { ConvexProvider, useQuery } from "convex/react";
import { Check, Flag, LoaderCircle, Star, Vote } from "lucide-react";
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
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Toolbar, ToolbarButton } from "@/components/ui/toolbar";
import { api } from "../../../../convex/_generated/api";
import {
  assemblyVotingPaused,
  ratingCooldownHours,
  ratingScores,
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
import { useVotingWeek } from "./use-voting-week";
import "./member-rating.css";

const storageKey = "assembly-rating-guest";
const confirmationDuration = 3_000;
const minuteMs = 60_000;
const newGuest: PrivateRating = {
  registered: false,
  score: null,
  nextVoteAt: null,
  nextWarningAt: null,
};
const durationPlural = new Intl.PluralRules("sr-Cyrl-RS");

type Countdown = {
  source: RatingCooldown["source"];
  endsAt: number;
  minutesLeft: number;
};

function startCountdown(cooldown: RatingCooldown | null): Countdown | null {
  if (!cooldown || cooldown.remainingMs <= 0) return null;
  return {
    source: cooldown.source,
    endsAt: performance.now() + cooldown.remainingMs,
    minutesLeft: Math.ceil(cooldown.remainingMs / minuteMs),
  };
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

function remainingTime(minutesLeft: number) {
  const hours = Math.floor(minutesLeft / 60);
  const minutes = minutesLeft % 60;
  const hoursForm = durationPlural.select(hours);
  const hourUnit =
    hoursForm === "one" ? "сат" : hoursForm === "few" ? "сата" : "сати";
  const minuteUnit =
    durationPlural.select(minutes) === "one" ? "минут" : "минута";
  return [
    hours ? `${hours} ${hourUnit}` : "",
    minutes ? `${minutes} ${minuteUnit}` : "",
  ]
    .filter(Boolean)
    .join(" и ");
}

function CooldownMessage({
  countdown,
  warning,
}: {
  countdown: Countdown;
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
      <p>
        {warning
          ? "Овом посланику можете поново изрећи опомену за "
          : "За овог посланика можете поново гласати за "}
        <strong>{remainingTime(countdown.minutesLeft)}</strong>.
      </p>
    </div>
  );
}

function readCredential() {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

async function guestCredential() {
  function remember() {
    const existing = readCredential();
    if (existing) return existing;
    const credential = crypto.randomUUID();
    localStorage.setItem(storageKey, credential);
    return credential;
  }
  return navigator.locks
    ? navigator.locks.request(storageKey, remember)
    : remember();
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
  const published = useQuery(
    api.ratings.result,
    weekStart === undefined ? "skip" : { term, memberId, weekStart },
  );
  return published?.sum == null ? null : (
    <RatingSummary sum={published.sum} count={published.count} />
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
  onRecorded: (ripple: boolean) => void;
}) {
  const memberId = member.id;
  const cooldownFor = warning ? "warning" : "vote";
  const [initialCredential] = useState(readCredential);
  const [current, setCurrent] = useState<PrivateRating | null>(null);
  const [cooldown, setCooldown] = useState<Countdown | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [completeVerification, setCompleteVerification] = useState<
    ((token: string | null) => void) | null
  >(null);
  const [error, setError] = useState("");
  const activeRequest = useRef<AbortController | null>(null);
  const loading = !current && !readFailed;

  useEffect(() => {
    const controller = new AbortController();
    void ratingRequest(
      endpoint,
      {
        operation: "read",
        term,
        memberId,
        credential: initialCredential ?? crypto.randomUUID(),
        cooldownFor,
      },
      controller.signal,
    )
      .then((response) => {
        if (controller.signal.aborted) return;
        if (response.status !== "ok") setReadFailed(true);
        else {
          setCurrent(response.rating);
          setCooldown(startCountdown(cooldownFromRead(response, cooldownFor)));
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setReadFailed(true);
      });
    return () => controller.abort();
  }, [cooldownFor, endpoint, initialCredential, memberId, term]);

  useEffect(() => {
    if (!cooldown) return;
    const delay =
      cooldown.endsAt -
      performance.now() -
      (cooldown.minutesLeft - 1) * minuteMs;
    const timer = window.setTimeout(
      () => {
        const minutesLeft = Math.ceil(
          (cooldown.endsAt - performance.now()) / minuteMs,
        );
        setCooldown((current) =>
          current !== cooldown
            ? current
            : minutesLeft > 0
              ? { ...cooldown, minutesLeft }
              : null,
        );
      },
      Math.max(1, Math.ceil(delay)),
    );
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => () => activeRequest.current?.abort(), []);

  async function submit(
    request: AbortController,
    credential: string,
    score: RatingChoice,
    challenge?: string,
  ) {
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
    if (request.signal.aborted) return;
    if (response?.status === "ok") return true;
    if (
      response?.status === "cooldown" ||
      response?.status === "network-cooldown"
    ) {
      setCooldown(
        startCountdown({
          source:
            response.status === "network-cooldown" ? "network" : "browser",
          remainingMs: response.remainingMs ?? response.nextVoteAt - Date.now(),
        }),
      );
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
          startTransition(() => onRecorded(ripple));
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
    if (!previous || credential !== initialCredential) {
      try {
        const response = await ratingRequest(
          endpoint,
          { operation: "read", term, memberId, credential, cooldownFor },
          request.signal,
        );
        if (request.signal.aborted) return;
        if (response.status === "ok") {
          previous = response.rating;
          setCurrent(previous);
          setReadFailed(false);
          const countdown = startCountdown(
            cooldownFromRead(response, cooldownFor),
          );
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
        <Star
          aria-hidden="true"
          className="assembly-rating-icon"
          fill="currentColor"
          strokeWidth={1.75}
          viewBox="1 1 22 22"
        />
      )}
      <DialogTitle>
        {warning ? "Опомена за посланика" : "Оцена рада"}
      </DialogTitle>
      <DialogDescription>{member.name}</DialogDescription>
      {cooldown ? (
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
            <Toolbar
              aria-label="Оцена од 0 до 10"
              className="assembly-rating-scores"
            >
              {ratingScores.map((score) => (
                <ToolbarButton
                  key={score}
                  className={buttonVariants({
                    variant: "outline",
                    size: "icon",
                    className: "assembly-rating-score",
                  })}
                  onClick={(event) => activate(score, event.detail > 0)}
                >
                  {score}
                </ToolbarButton>
              ))}
            </Toolbar>
          )}
          {feedback}
        </div>
      )}
    </div>
  );
}

type RatingAction = "profile" | "vote" | "warning";
type SavedRating = { status: "saved"; ripple: boolean };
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

function ratingNotice(action: RatingAction) {
  const warning = action === "warning";
  return {
    title: warning ? "Ваша опомена је забележена." : "Ваш глас је забележен.",
    description: warning
      ? `Ова опомена одузима ${warningPointPenaltyLabel} на ранг-листи. Можете поново да опоменете овог посланика за ${ratingCooldownHours} сата, а најкасније у понедељак у 00.00.`
      : `Можете поново да оцените рад овог посланика за ${ratingCooldownHours} сата, а најкасније у понедељак у 00.00.`,
  };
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
  const notice =
    displayedFeedback &&
    displayedFeedback.status === "saved" &&
    ratingNotice(action);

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
    if (!open || !feedback) return;
    const timer = window.setTimeout(() => setOpen(false), confirmationDuration);
    return () => window.clearTimeout(timer);
  }, [open, feedback]);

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
        {notice && (
          <div className="assembly-rating-feedback" aria-live="polite">
            <span
              aria-hidden="true"
              className="assembly-rating-confirmation-mark"
              data-kind={warning ? "warning" : "vote"}
              data-ripple={feedback?.ripple || undefined}
            >
              {warning ? <Flag /> : <Check />}
            </span>
            <DialogTitle>{notice.title}</DialogTitle>
            <DialogDescription>
              <strong className="block">{member.name}</strong>
              {notice.description}
            </DialogDescription>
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
            onRecorded={(ripple) => setFeedback({ status: "saved", ripple })}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

const pauseTitle = "Гласање је привремено обустављено";

let pauseDismissed = false;

export function VotingPauseNotice() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!assemblyVotingPaused || pauseDismissed) return;
    // Let the chamber enter the browser's top layer before opening its notice.
    const frame = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  if (!assemblyVotingPaused) return null;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) pauseDismissed = true;
        setOpen(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{pauseTitle}</DialogTitle>
          <DialogDescription>
            Због превелике заинтересованости морали смо да привремено обуставимо
            гласање. Оно ће убудуће бити лимитирано на неколико сати дневно.
            <span className="mt-2 block">
              За најновија обавештења запратите овај профил:{" "}
              <a
                className="text-link break-all"
                style={{ display: "inline", font: "inherit" }}
                href="https://www.instagram.com/iamklara_/"
                target="_blank"
                rel="noopener noreferrer"
              >
                https://www.instagram.com/iamklara_/
              </a>
              .
            </span>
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
  if (assemblyVotingPaused)
    return <p className="text-center">{pauseTitle}.</p>;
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
  if (!configuration) return null;
  return (
    <div className="assembly-rating-control">
      <RatingDialog member={member} term={term} />
      <ConvexProvider client={configuration.client}>
        <PublishedRating term={term} memberId={member.id} />
      </ConvexProvider>
    </div>
  );
}
