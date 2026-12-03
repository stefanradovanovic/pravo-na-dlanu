"use client";
import { useSyncExternalStore } from "react";
import {
  defaultSchedule,
  statusAt,
  validSchedule,
  type Schedule,
} from "@/lib/live-voting";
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
};
const listeners = new Set<() => void>();
let schedule: LiveSchedule = defaultSchedule,
  notice = "",
  pending = false,
  offset = 0,
  last = 0;
let current: State | null = null,
  timer: number,
  loading = false;
let localFull:
  { until: number; revision: number; windowId: number } | undefined;
function productionClock() {
  return (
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
  const next = { ...state, schedule, notice, checking: pending || unavailable };
  if (pending || unavailable) {
    next.open = false;
    next.paused = true;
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
        pending || unavailable ? 30000 : 15 * 60000,
      ),
    );
}
function accept(
  data: {
    now: number;
    schedule?: LiveSchedule;
    notice?: string;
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
    pending = !!data.pending;
  } else if (productionClock()) return;
  last = data.now;
  offset = data.now - received;
  update();
}
function socket() {
  const raw = document.documentElement.dataset.assemblyState;
  if (raw) {
    const data = JSON.parse(raw);
    if (data.now > last) accept(data, data.received);
  }
}
function refresh() {
  if (current) update();
  if (document.hidden || loading) return;
  loading = true;
  const start = Date.now();
  const local =
    location.hostname === "127.0.0.1" &&
    document.querySelector("script[data-local-presence]");
  const origin = local
    ? "http://127.0.0.1:8788"
    : productionClock()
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
export function subscribeVoting(notify: () => void) {
  listeners.add(notify);
  if (listeners.size === 1) {
    // Background tabs disconnect from presence. Apply the confirmed schedule
    // directly when the owner saves in another tab of this browser.
    if (typeof BroadcastChannel !== "undefined") {
      dashboard = new BroadcastChannel("assembly-schedule");
      dashboard.onmessage = ({ data }) => {
        if (Number.isFinite(data?.received)) accept(data, data.received);
      };
    }
    window.addEventListener("assembly-notice", socket);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", refresh);
    window.addEventListener("online", refresh);
    socket();
    refresh();
  }
  return () => {
    listeners.delete(notify);
    if (listeners.size) return;
    dashboard?.close();
    dashboard = undefined;
    clearTimeout(timer);
    window.removeEventListener("assembly-notice", socket);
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
