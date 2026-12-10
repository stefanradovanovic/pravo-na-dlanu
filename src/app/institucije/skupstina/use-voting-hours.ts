"use client";
import { useSyncExternalStore } from "react";
import { assemblyViewOnly } from "@/lib/assembly-site";
import type { AssemblyWelcomeNotice } from "@/lib/assembly-welcome-notice";
import {
  defaultSchedule,
  statusAt,
  validSchedule,
  type Schedule,
} from "@/lib/live-voting";
import {
  localAssemblyPreview,
  localAssemblyWorker,
  subscribeAssemblyLive,
} from "@/lib/site-presence";
import {
  assemblyVotingPaused,
  type DailyLimits,
} from "../../../../convex/ratingContract";

type LiveSchedule = Schedule & {
  revision?: number;
  next?: number | null;
  publishedAt?: number | null;
  limits?: DailyLimits;
  siteLimitRevision?: number;
  windowId?: number;
};
type State = ReturnType<typeof statusAt> & {
  checking: boolean;
  schedule: LiveSchedule;
  notice: string;
  welcomeNotice: AssemblyWelcomeNotice | null;
  deputyMessagesEnabled: boolean;
};
const listeners = new Set<() => void>();
let schedule: LiveSchedule = defaultSchedule,
  notice = "",
  pending = false,
  offset = 0,
  last = 0;
let current: State | null = null,
  welcomeNotice: AssemblyWelcomeNotice | null = null,
  deputyMessagesEnabled: boolean | undefined,
  timer: number,
  loading = false;
let localFull:
  { until: number; revision: number; windowId: number } | undefined;
function productionClock() {
  return (
    assemblyViewOnly ||
    location.hostname === "pravonadlanu.com" ||
    location.hostname.endsWith(".pages.dev") ||
    location.hostname === "www.pravonadlanu.com"
  );
}
export function votingNow() {
  return Date.now() + offset;
}
export function currentVoting() {
  return current;
}
// A voter may learn the cap was reached before the shared broadcast arrives.
export function reportFullWindow(
  fullUntil: number,
  revision = 0,
  windowId = 0,
) {
  if (
    fullUntil <= votingNow() ||
    windowId !== (schedule.windowId ?? 0) ||
    revision < (schedule.siteLimitRevision ?? 0) ||
    (localFull && revision < localFull.revision)
  )
    return;
  localFull = { until: fullUntil, revision, windowId };
  update();
}
function update() {
  window.clearTimeout(timer);
  const now = votingNow();
  const unavailable = productionClock() && !last;
  if (
    localFull &&
    (localFull.until <= now ||
      localFull.windowId !== (schedule.windowId ?? 0) ||
      localFull.revision < (schedule.siteLimitRevision ?? 0))
  )
    localFull = undefined;
  const effectiveSchedule = localFull
    ? { ...schedule, fullUntil: localFull.until }
    : schedule;
  const state = statusAt(
    assemblyVotingPaused
      ? { ...effectiveSchedule, paused: true }
      : effectiveSchedule,
    now,
  );
  const next = {
    ...state,
    schedule,
    notice,
    welcomeNotice,
    deputyMessagesEnabled: deputyMessagesEnabled ?? false,
    checking: pending || unavailable,
  };
  if (pending || unavailable) {
    next.open = false;
    next.paused = true;
    next.scheduled = false;
    next.finished = false;
    next.message = "Проверавамо време гласања. Покушајте поново ускоро.";
  }
  next.message = [next.message, notice].filter(Boolean).join(" · ");
  if (JSON.stringify(next) !== JSON.stringify(current)) {
    current = next;
    for (const notify of listeners) notify();
  }
  if (listeners.size)
    timer = window.setTimeout(
      refresh,
      Math.min(
        state.until - now + 20,
        pending || unavailable ? 30000 : assemblyViewOnly ? 60000 : 15 * 60000,
      ),
    );
}
function accept(
  data: {
    now: number;
    schedule?: LiveSchedule;
    notice?: string;
    welcomeNotice?: AssemblyWelcomeNotice | null;
    deputyMessagesEnabled?: boolean;
    pending?: boolean;
  },
  received: number,
) {
  if (!Number.isSafeInteger(data.now) || data.now < last) return;
  if (validSchedule(data.schedule)) {
    const oldWindow = schedule.windowId ?? 0;
    const nextWindow = data.schedule.windowId ?? 0;
    if (
      nextWindow < oldWindow ||
      (nextWindow === oldWindow &&
        (data.schedule.siteLimitRevision ?? 0) <
          (schedule.siteLimitRevision ?? 0))
    )
      return;
    schedule = data.schedule;
    notice = data.notice ?? "";
    welcomeNotice = data.welcomeNotice ?? null;
    deputyMessagesEnabled =
      data.deputyMessagesEnabled ?? deputyMessagesEnabled ?? true;
    pending = !!data.pending;
  } else if (productionClock()) return;
  last = data.now;
  offset = data.now - received;
  update();
}
function refresh() {
  if (current) update();
  if (document.hidden || loading) return;
  loading = true;
  const start = Date.now();
  const origin = localAssemblyPreview()
    ? `http://${localAssemblyWorker}`
    : !assemblyViewOnly && productionClock()
      ? "https://pravonadlanu.com"
      : "";
  fetch(origin + "/api/assembly-time", {
    cache: "no-store",
    signal: AbortSignal.timeout(3500),
  })
    .then(async (r) => {
      if (r.ok) accept(await r.json(), (start + Date.now()) / 2);
    })
    .catch(() => {})
    .finally(() => {
      loading = false;
      update();
    });
}
let dashboard: BroadcastChannel | undefined;
let unsubscribeAssemblyLive: (() => void) | undefined;
export function subscribeVoting(notify: () => void) {
  listeners.add(notify);
  if (listeners.size === 1) {
    // Background tabs disconnect from the socket. Apply the confirmed schedule
    // directly when the owner saves in another tab of this browser.
    if (!assemblyViewOnly && typeof BroadcastChannel !== "undefined") {
      dashboard = new BroadcastChannel("assembly-schedule");
      dashboard.onmessage = ({ data }) => {
        if (Number.isFinite(data?.received)) accept(data, data.received);
      };
    }
    unsubscribeAssemblyLive = subscribeAssemblyLive((data, received) => {
      if (typeof data.now === "number")
        accept({ ...data, now: data.now }, received);
    });
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", refresh);
    window.addEventListener("online", refresh);
    refresh();
  }
  return () => {
    listeners.delete(notify);
    if (listeners.size) return;
    dashboard?.close();
    dashboard = undefined;
    clearTimeout(timer);
    unsubscribeAssemblyLive?.();
    unsubscribeAssemblyLive = undefined;
    document.removeEventListener("visibilitychange", refresh);
    window.removeEventListener("pageshow", refresh);
    window.removeEventListener("online", refresh);
  };
}
export function useVotingWindow() {
  return useSyncExternalStore(subscribeVoting, currentVoting, () => null);
}
export function useVotingOpen() {
  return useVotingWindow()?.open ?? null;
}
