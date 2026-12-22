"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type SubmitEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AssemblyDialog } from "@/app/institucije/skupstina/assembly-dialog";
import { votingNow } from "@/app/institucije/skupstina/use-voting-hours";
import {
  assemblyChatNicknameMaxLength,
  assemblyChatNicknamePattern,
  readAssemblyChatNickname,
} from "@/lib/assembly-chat";
import {
  deputyMessageDailyLimit,
  deputyMessageGuestNickname,
  deputyMessageMaxLength,
  deputyMessageOrigin,
  deputyMessagePath,
  type DeputyMessage,
  type DeputyMessageAllowance,
  type DeputyMessageCounts,
  type DeputyMessageStatus,
} from "@/lib/deputy-messages";
import { localAssemblyPreview, localAssemblyWorker } from "@/lib/site-presence";
import { guestCredential } from "../../voting/guest-credential";
import { voterCredentialStore } from "./voter-identity";

const submissionFeedback: Record<DeputyMessageStatus, string> = {
  accepted: "Порука је сачувана.",
  "already-contacted": "Данас сте већ послали поруку овом посланику.",
  "daily-limit": `Достигли сте дневно ограничење од ${deputyMessageDailyLimit} порука. Покушајте после поноћи по српском времену.`,
  unavailable: "Порука није сачувана. Покушајте поново.",
};

const messageLimits = {
  "daily-limit": {
    title: "Дневно ограничење порука",
    description: submissionFeedback["daily-limit"],
  },
  "already-contacted": {
    title: "Једна порука дневно по посланику",
    description: `${submissionFeedback["already-contacted"]} Покушајте после поноћи по српском времену.`,
  },
};

function previewMessageLimit(): keyof typeof messageLimits | null {
  if (!localAssemblyPreview()) return null;
  const scenario = new URLSearchParams(window.location.search).get(
    "messageLimit",
  );
  if (scenario === "daily") return "daily-limit";
  if (scenario === "deputy") return "already-contacted";
  return null;
}

function subscribeToPreviewLimit(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

async function requestDeputyMessages(
  input:
    | { operation: "allowance"; term: number; memberId: string }
    | { operation: "history"; term: number; memberId: string; before?: string }
    | {
        term: number;
        memberId: string;
        message: string;
        requestId: string;
        nickname: string | null;
      },
  signal?: AbortSignal,
) {
  const local = localAssemblyPreview();
  const origin = local ? `http://${localAssemblyWorker}` : deputyMessageOrigin;
  const credential = "operation" in input && input.operation === "history"
    ? undefined
    : await (local ? guestCredential() : voterCredentialStore.get());
  const timeout = AbortSignal.timeout(8000);
  const response = await fetch(origin + deputyMessagePath, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...input, credential }),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  return response.json();
}

export function useDeputyMessageCounts(
  enabled: boolean,
  term: number,
  memberId?: string,
) {
  const [allowance, setAllowance] = useState<DeputyMessageAllowance | null>(
    null,
  );
  const resetsAt = allowance?.resetsAt;
  const previewLimit = useSyncExternalStore(
    subscribeToPreviewLimit,
    previewMessageLimit,
    () => null,
  );
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [contactedUntil, setContactedUntil] = useState<Record<string, number>>({});
  const recipient = memberId ? `${term}:${memberId}` : undefined;
  const acceptCounts = useCallback(
    ({ remaining, resetsAt, total, contactedToday }: DeputyMessageCounts) => {
      if (
        recipient &&
        typeof total === "number" &&
        Number.isSafeInteger(total) &&
        total >= 0
      ) {
        setTotals((current) =>
          total > (current[recipient] ?? -1)
            ? { ...current, [recipient]: total }
            : current,
        );
      }
      if (
        typeof remaining !== "number" ||
        !Number.isInteger(remaining) ||
        remaining < 0 ||
        remaining > deputyMessageDailyLimit ||
        typeof resetsAt !== "number" ||
        !Number.isSafeInteger(resetsAt)
      )
        return;

      if (recipient && contactedToday === true) {
        setContactedUntil((current) =>
          resetsAt > (current[recipient] ?? 0)
            ? { ...current, [recipient]: resetsAt }
            : current,
        );
      }
      setAllowance((current) =>
        !current ||
        resetsAt > current.resetsAt ||
        (resetsAt === current.resetsAt && remaining < current.remaining)
          ? { remaining, resetsAt }
          : current,
      );
    },
    [recipient],
  );

  useEffect(() => {
    if (!enabled || !memberId) return;
    const controller = new AbortController();
    const refresh = () => {
      void requestDeputyMessages(
        { operation: "allowance", term, memberId },
        controller.signal,
      )
        .then((value) => {
          if (!controller.signal.aborted) acceptCounts(value);
        })
        .catch(() => {});
    };
    refresh();
    const timer =
      resetsAt && resetsAt > votingNow()
        ? window.setTimeout(refresh, resetsAt - votingNow() + 100)
        : undefined;
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [acceptCounts, enabled, memberId, resetsAt, term]);

  return {
    remaining: enabled
      ? previewLimit === "daily-limit"
        ? 0
        : allowance?.remaining
      : undefined,
    total: enabled && recipient ? totals[recipient] : undefined,
    contactedToday:
      enabled &&
      (previewLimit === "already-contacted" ||
        (previewLimit !== "daily-limit" &&
          !!recipient &&
          resetsAt !== undefined &&
          contactedUntil[recipient] === resetsAt)),
    acceptCounts,
  };
}

export function useDeputyMessageForm(
  memberId: string,
  term: number,
  active: boolean,
  acceptCounts: (counts: DeputyMessageCounts) => void,
) {
  const [nickname, setNickname] = useState<string | null>(null);
  const displayNickname = nickname?.trim().normalize("NFKC") ?? "";
  const invalidNickname =
    displayNickname !== "" && !assemblyChatNicknamePattern.test(displayNickname);
  const [message, setMessage] = useState("");
  const [history, setHistory] = useState<DeputyMessage[]>([]);
  const [historyStatus, setHistoryStatus] = useState<
    "loading" | "loaded" | "error"
  >("loading");
  const [historyRequest, setHistoryRequest] = useState<{ before?: string }>({});
  const [nextPage, setNextPage] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<DeputyMessageStatus | null>(
    null,
  );
  const [sending, setSending] = useState(false);
  const requestId = useRef<string | null>(null);

  const mergeHistory = useCallback((messages: DeputyMessage[]) => {
    if (!messages.length) return;
    setHistory((current) => {
      const combined = new Map(current.map((message) => [message.id, message]));
      for (const message of messages) combined.set(message.id, message);
      return [...combined.values()].sort((a, b) => a.sentAt - b.sentAt);
    });
  }, []);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let retryTimer: number | undefined;

    async function loadHistory(retry: boolean) {
      try {
        const result = await requestDeputyMessages(
          { operation: "history", term, memberId, before: historyRequest.before },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        if (result?.status !== "history" || !Array.isArray(result.messages))
          throw new Error("Deputy message history unavailable");
        if (result.indexing) {
          retryTimer = window.setTimeout(() => void loadHistory(true), 300);
          return;
        }
        acceptCounts(result);
        setNextPage(result.next ?? null);
        mergeHistory(result.messages);
        setHistoryStatus("loaded");
      } catch {
        if (controller.signal.aborted) return;
        if (retry) {
          retryTimer = window.setTimeout(() => void loadHistory(false), 1000);
        } else {
          setHistoryStatus("error");
        }
      }
    }

    void loadHistory(true);
    return () => {
      controller.abort();
      window.clearTimeout(retryTimer);
    };
  }, [acceptCounts, active, historyRequest, memberId, mergeHistory, term]);

  async function submitMessage(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!message.trim() || invalidNickname || sending) return;
    setSending(true);
    setFeedback(null);
    try {
      requestId.current ??= crypto.randomUUID();
      const result = await requestDeputyMessages({
        term,
        memberId,
        message: message.trim(),
        requestId: requestId.current,
        nickname: displayNickname || null,
      });
      acceptCounts(result);
      const { status } = result;
      setFeedback(
        Object.hasOwn(submissionFeedback, status) ? status : "unavailable",
      );
      if (status === "accepted") {
        if (result.message) mergeHistory([result.message]);
        setMessage("");
        requestId.current = null;
        return true;
      }
    } catch {
      setFeedback("unavailable");
    } finally {
      setSending(false);
    }
  }

  return {
    nickname: nickname ?? "",
    invalidNickname,
    message,
    history,
    historyStatus,
    nextPage,
    reloadHistory(before?: string) {
      if (!before) {
        setHistory([]);
        setNextPage(null);
      }
      setHistoryStatus("loading");
      setHistoryRequest({ before });
    },
    sending,
    feedback,
    submitMessage,
    clearFeedback: () => setFeedback(null),
    prepareComposer() {
      if (nickname === null) {
        const chatNickname =
          readAssemblyChatNickname()?.trim().normalize("NFKC") ?? "";
        setNickname(
          assemblyChatNicknamePattern.test(chatNickname)
            ? chatNickname
            : deputyMessageGuestNickname,
        );
      }
      setFeedback(null);
    },
    changeNickname(next: string) {
      setNickname(next);
      setFeedback(null);
      requestId.current = null;
    },
    changeMessage(next: string) {
      setMessage(next);
      setFeedback(null);
      requestId.current = null;
    },
  };
}

const messageTime = new Intl.DateTimeFormat("sr-Cyrl-RS", {
  day: "numeric",
  month: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Belgrade",
});

export function DeputyMessageThread({
  form,
  deputyName,
  remainingMessages,
  contactedToday,
}: {
  form: ReturnType<typeof useDeputyMessageForm>;
  deputyName: string;
  remainingMessages?: number;
  contactedToday: boolean;
}) {
  const [composing, setComposing] = useState(false);
  const [initialLimit, setInitialLimit] = useState<
    keyof typeof messageLimits | null
  >(null);
  const submissionLimit =
    form.feedback === "daily-limit" || form.feedback === "already-contacted"
      ? form.feedback
      : null;
  const limit = initialLimit ?? submissionLimit;
  const limitContent = limit ? messageLimits[limit] : null;
  const acknowledge = useRef<HTMLButtonElement>(null);
  const composeButton = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const followsLatest = useRef(true);
  const messages = form.history;
  const previousHeight = useRef<number | null>(null);
  useEffect(() => {
    const element = log.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      if (followsLatest.current) element.scrollTop = element.scrollHeight;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const element = log.current;
    if (!element) return;
    if (previousHeight.current !== null) {
      element.scrollTop += element.scrollHeight - previousHeight.current;
      previousHeight.current = null;
    } else {
      followsLatest.current = true;
      element.scrollTop = element.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    if (composing && submissionLimit)
      acknowledge.current?.focus({ preventScroll: true });
  }, [composing, submissionLimit]);

  return (
    <div className="assembly-deputy-message-thread">
      <div
        ref={log}
        className="assembly-deputy-message-log"
        role="log"
        aria-label="Јавне поруке"
        tabIndex={messages.length ? 0 : -1}
        onScroll={(event) => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
          followsLatest.current = scrollHeight - scrollTop - clientHeight < 2;
        }}
      >
        <div className="assembly-deputy-message-list">
          {form.nextPage && form.historyStatus !== "error" && (
            <Button
              variant="outline"
              size="sm"
              disabled={form.historyStatus === "loading"}
              onClick={() => {
                if (!log.current || !form.nextPage) return;
                log.current.focus({ preventScroll: true });
                previousHeight.current = log.current.scrollHeight;
                followsLatest.current = false;
                form.reloadHistory(form.nextPage);
              }}
            >
              {form.historyStatus === "loading" ? "Учитавање порука…" : "Старије поруке"}
            </Button>
          )}
          {form.historyStatus === "error" && (
            <>
              <p className="assembly-deputy-message-empty" role="alert">
                Поруке нису учитане.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  log.current?.focus({ preventScroll: true });
                  form.reloadHistory(form.nextPage ?? undefined);
                }}
              >
                Покушајте поново
              </Button>
            </>
          )}
          {messages.map(({ id, nickname, text, sentAt }) => (
            <article className="assembly-deputy-message-entry" key={id}>
              <header className="assembly-deputy-message-meta">
                <span>{nickname ?? deputyMessageGuestNickname}</span>
                <time dateTime={new Date(sentAt).toISOString()}>
                  {messageTime.format(sentAt)}
                </time>
              </header>
              <p>{text}</p>
            </article>
          ))}
          {!messages.length && form.historyStatus === "loading" && (
            <p className="assembly-deputy-message-empty" role="status">
              Учитавање порука…
            </p>
          )}
          {!messages.length && form.historyStatus === "loaded" && (
            <p className="assembly-deputy-message-empty">
              Још нема порука за овог посланика.
            </p>
          )}
        </div>
      </div>
      {form.feedback === "accepted" && (
        <p className="sr-only" role="status">
          {submissionFeedback.accepted}
        </p>
      )}
      <Dialog
        open={composing}
        onOpenChange={(open) => {
          if (open) {
            setInitialLimit(remainingMessages === 0 ? "daily-limit" : null);
            form.prepareComposer();
          }
          setComposing(open);
        }}
      >
        {!contactedToday && (
          <DialogTrigger
            ref={composeButton}
            aria-label="Пошаљи поруку"
            aria-description={
              remainingMessages === undefined
                ? undefined
                : `Преостало порука данас: ${remainingMessages}`
            }
            render={
              <Button className="assembly-deputy-message-compose" size="sm" />
            }
          >
            Пошаљи поруку
            {remainingMessages !== undefined && (
              <span aria-hidden="true">({remainingMessages})</span>
            )}
          </DialogTrigger>
        )}
        <AssemblyDialog
          className={
            limitContent
              ? "assembly-deputy-message-dialog assembly-deputy-message-limit-dialog"
              : "assembly-deputy-message-dialog"
          }
          title={limitContent?.title ?? "Пошаљи поруку"}
          description={limitContent?.description ?? deputyName}
          initialFocus={limitContent ? "content" : "textarea"}
          finalFocus={() => composeButton.current ?? log.current}
        >
          {limitContent ? (
            <DialogClose
              ref={acknowledge}
              render={
                <Button
                  className="assembly-deputy-message-limit-close"
                  size="sm"
                />
              }
            >
              У реду
            </DialogClose>
          ) : (
            <form
              className="assembly-deputy-message-form"
              onSubmit={async (event) => {
                if (await form.submitMessage(event)) setComposing(false);
              }}
            >
              <p className="ui-field-description">
                Сви посетиоци ће видети ваш надимак и поруку на картици посланика.
              </p>
              <Field invalid={form.invalidNickname}>
                <FieldLabel>Надимак</FieldLabel>
                <Input
                  name="nickname"
                  autoComplete="nickname"
                  placeholder={deputyMessageGuestNickname}
                  maxLength={assemblyChatNicknameMaxLength}
                  readOnly={form.sending}
                  value={form.nickname}
                  onValueChange={form.changeNickname}
                />
                {form.invalidNickname && (
                  <FieldDescription>
                    Надимак има од 2 до {assemblyChatNicknameMaxLength} знака и
                    почиње словом или бројем. Дозвољени су и размаци, цртице и
                    доње црте.
                  </FieldDescription>
                )}
              </Field>
              <Textarea
                name="message"
                aria-label="Текст поруке"
                placeholder="Текст поруке"
                rows={6}
                maxLength={deputyMessageMaxLength}
                readOnly={form.sending}
                value={form.message}
                onValueChange={form.changeMessage}
              />
              {form.feedback && form.feedback !== "accepted" && (
                <p className="ui-field-description" role="alert">
                  {submissionFeedback[form.feedback]}
                </p>
              )}
              <Button
                type="submit"
                size="sm"
                disabled={form.sending || form.invalidNickname || !form.message.trim()}
              >
                {form.sending ? "Слање…" : "Пошаљи"}
              </Button>
            </form>
          )}
        </AssemblyDialog>
      </Dialog>
    </div>
  );
}
