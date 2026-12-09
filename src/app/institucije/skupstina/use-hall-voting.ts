"use client";

import { ConvexClient } from "convex/browser";
import { assemblyViewOnly } from "@/lib/assembly-site";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { api } from "../../../../convex/_generated/api";
import {
  hallVotePath,
  type HallCooldown,
  type HallPoll,
  type HallVoteResult,
  type PollRoom,
} from "../../../../convex/hallPollContract";
import { guestCredential } from "./guest-credential";
import {
  isHallVoteReceipt,
  readHallVoteReceipts,
  rememberHallVote,
  saveHallVoteReceipts,
  visibleHallVoteCounts,
  type PendingHallVote,
} from "./hall-vote-counts";

const siteUrl = process.env.NEXT_PUBLIC_CONVEX_SITE_URL;
const deploymentUrl =
  process.env.NEXT_PUBLIC_CONVEX_URL ||
  (siteUrl?.includes(".convex.site")
    ? siteUrl.replace(".convex.site", ".convex.cloud")
    : undefined);
const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
export const hallResultsConfigured = Boolean(deploymentUrl);
export const hallVotingConfigured =
  !assemblyViewOnly && Boolean(siteUrl && deploymentUrl && siteKey);
export const hallTurnstileKey = siteKey;

type Target = { pollId: string; optionId: string };
type Notice =
  | { kind: "cooldown"; cooldown: HallCooldown }
  | { kind: "error"; message: string; closed?: { pollId: string; revision: number } };
type LocalCooldown = HallCooldown & { localUntil: number };
type VoteAttempt = {
  target: Target;
  controller: AbortController;
  onRollback: (target: Target, ownOptionId?: string) => void;
  verifying: boolean;
};

async function sendVote(
  room: PollRoom,
  action:
    | { operation: "status" }
    | (Target & { operation: "cast"; challenge?: string }),
  signal?: AbortSignal,
) {
  const credential = await guestCredential();
  const response = await fetch(new URL(hallVotePath, siteUrl), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...action,
      credential,
      ...(room === "office" && { room }),
    }),
    signal,
  });
  return (await response.json()) as HallVoteResult & { serverNow: number };
}

function atLocalTime(cooldown: HallCooldown, serverNow: number): LocalCooldown {
  return {
    ...cooldown,
    localUntil: Date.now() + Math.max(0, cooldown.until - serverNow),
  };
}

function formatCountdown(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return [Math.floor(seconds / 60), seconds % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

export function useHallVoting(
  enabled: boolean,
  inRoom: boolean,
  room: PollRoom = "hall",
) {
  const observing = enabled && inRoom;
  const votingEnabled = observing && !assemblyViewOnly;
  const [poll, setPoll] = useState<HallPoll | null>();
  const [cooldown, setCooldown] = useState<LocalCooldown | null>(null);
  const [now, setNow] = useState(Date.now);
  const [clockOffset, setClockOffset] = useState(0);
  const [pendingVote, setPendingVote] = useState<PendingHallVote | null>(null);
  const [receipts, setReceipts] = useState(() =>
    assemblyViewOnly ? [] : readHallVoteReceipts(room),
  );
  const [verifying, setVerifying] = useState(false);
  const activeAttempt = useRef<VoteAttempt | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (!assemblyViewOnly) saveHallVoteReceipts(receipts, room);
  }, [receipts, room]);

  useEffect(() => {
    if (!enabled || !deploymentUrl) return;
    const client = new ConvexClient(deploymentUrl);
    const unsubscribe = client.onUpdate(
      api.hallPolls.current,
      room === "office" ? { room } : {},
      (current) => {
        setPoll(current);
        setUnavailable(false);
      },
      () => setUnavailable(true),
    );
    return () => {
      unsubscribe();
      void client.close();
    };
  }, [enabled, room]);

  const closed = notice?.kind === "error" ? notice.closed : undefined;
  const openPollId =
    poll?.status === "open" &&
    !(closed?.pollId === poll.id && closed.revision === poll.revision)
      ? poll.id
      : undefined;
  useEffect(() => {
    if (!votingEnabled || !openPollId) return;
    const request = new AbortController();
    void sendVote(room, { operation: "status" }, request.signal)
      .then((result) => {
        if (request.signal.aborted || result.status !== "ok") return;
        setClockOffset(result.serverNow - Date.now());
        if (!result.cooldown) return;
        const lock = atLocalTime(result.cooldown, result.serverNow);
        const ownVote = lock.ownVote;
        if (
          !activeAttempt.current &&
          isHallVoteReceipt(ownVote) &&
          ownVote.pollId === openPollId
        )
          setReceipts((previous) => rememberHallVote(previous, ownVote));
        setCooldown((existing) =>
          existing && existing.until > lock.until ? existing : lock,
        );
        setNow(Date.now());
      })
      .catch(() => {
        /* The vote mutation still checks both identities. */
      });
    return () => request.abort();
  }, [votingEnabled, openPollId, room]);

  const localUntil = cooldown?.localUntil ?? 0;
  const locked = localUntil > now;
  const nextRefreshAt = poll?.status === "open" ? poll.nextRefreshAt : null;
  useEffect(() => {
    if (!observing || (!locked && nextRefreshAt === null)) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [observing, locked, nextRefreshAt]);
  useEffect(() => {
    if (!observing) return;
    const tick = () => setNow(Date.now());
    tick();
    window.addEventListener("focus", tick);
    return () => window.removeEventListener("focus", tick);
  }, [observing]);

  function settle(
    attempt: VoteAttempt,
    accepted: boolean,
    ownOptionId?: string,
  ) {
    if (activeAttempt.current !== attempt) return;
    activeAttempt.current = null;
    setPendingVote(null);
    setVerifying(false);
    if (!accepted) attempt.onRollback(attempt.target, ownOptionId);
  }

  const cancelPendingVote = useEffectEvent(() => {
    const attempt = activeAttempt.current;
    if (!attempt) return;
    attempt.controller.abort();
    settle(attempt, false);
  });
  useEffect(() => () => cancelPendingVote(), [votingEnabled, openPollId]);

  async function submit(attempt: VoteAttempt, challenge?: string) {
    const { target, controller } = attempt;
    try {
      const result = await sendVote(
        room,
        { operation: "cast", ...target, ...(challenge && { challenge }) },
        AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
      );
      if (activeAttempt.current !== attempt) return;
      if (result.status === "ok" || result.status === "cooldown") {
        setClockOffset(result.serverNow - Date.now());
        if (result.cooldown) {
          setCooldown(atLocalTime(result.cooldown, result.serverNow));
          setNow(Date.now());
        }
        setNotice(
          result.status === "cooldown"
            ? { kind: "cooldown", cooldown: result.cooldown }
            : null,
        );
        const ownVote = result.cooldown?.ownVote;
        if (isHallVoteReceipt(ownVote) && ownVote.pollId === target.pollId)
          setReceipts((previous) => rememberHallVote(previous, ownVote));
        settle(
          attempt,
          result.status === "ok",
          ownVote?.pollId === target.pollId ? ownVote.optionId : undefined,
        );
        return;
      }
      if (result.status === "challenge" && !challenge) {
        attempt.verifying = true;
        setVerifying(true);
        return;
      }
      setNotice({
        kind: "error",
        ...(result.status === "closed" && poll && {
          closed: { pollId: target.pollId, revision: poll.revision },
        }),
        message:
          result.status === "closed"
            ? "Гласање тренутно није отворено."
            : result.status === "limited"
              ? "Превише захтева. Покушајте поново мало касније."
              : "Глас тренутно није могуће забележити. Покушајте поново.",
      });
    } catch {
      if (activeAttempt.current !== attempt) return;
      setNotice({
        kind: "error",
        message: "Веза са сервисом за гласање је прекинута. Покушајте поново.",
      });
    }
    settle(attempt, false);
  }

  function vote(
    optionId: string,
    onOptimistic: (target: Target) => void,
    onRollback: VoteAttempt["onRollback"],
  ) {
    if (!votingEnabled || activeAttempt.current) return;
    if (cooldown && cooldown.localUntil > Date.now()) {
      setNotice({ kind: "cooldown", cooldown });
      return;
    }
    if (!openPollId) return;
    const target = { pollId: openPollId, optionId };
    const attempt = {
      target,
      controller: new AbortController(),
      onRollback,
      verifying: false,
    };
    activeAttempt.current = attempt;
    setNotice(null);
    setPendingVote({ ...target, baseVersion: poll?.resultsVersion ?? 0 });
    onOptimistic(target);
    void submit(attempt);
  }

  function confirmChallenge(token: string) {
    const attempt = activeAttempt.current;
    if (!attempt?.verifying || attempt.target.pollId !== openPollId) return;
    attempt.verifying = false;
    setVerifying(false);
    void submit(attempt, token);
  }

  function failChallenge() {
    const attempt = activeAttempt.current;
    if (!attempt?.verifying) return;
    setNotice({
      kind: "error",
      message: "Глас тренутно није могуће забележити. Покушајте поново.",
    });
    settle(attempt, false);
  }

  const ownVote =
    locked && cooldown?.ownVote?.pollId === poll?.id
      ? cooldown?.ownVote?.optionId
      : undefined;
  const timer = formatCountdown(localUntil - now);
  const refreshTimer =
    nextRefreshAt === null
      ? null
      : formatCountdown(nextRefreshAt - (now + clockOffset));
  const voteCounts = useMemo(
    () => visibleHallVoteCounts(poll, receipts, pendingVote),
    [poll, receipts, pendingVote],
  );
  return {
    poll,
    open: Boolean(openPollId),
    unavailable,
    locked,
    ownVote,
    timer,
    refreshTimer,
    pendingVote,
    voteCounts,
    verifying,
    notice,
    setNotice,
    vote,
    confirmChallenge,
    failChallenge,
  };
}
