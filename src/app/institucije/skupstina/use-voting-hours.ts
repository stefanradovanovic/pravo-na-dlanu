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
let socket: WebSocket | undefined;
let reconnect: number | undefined;
let retry = 0;
const chamberListeners = new Set<() => void>();
let chamberViewers: number | null = null;
// Wait for the Worker to advertise support before sending presence messages.
let reportedChamberViewing: boolean | undefined;
const localPreview = () =>
  process.env.NODE_ENV === "development" && location.hostname === "127.0.0.1";
const localWorker = `127.0.0.1:${process.env.NEXT_PUBLIC_ASSEMBLY_PREVIEW_PORT || 8788}`;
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
function updateChamberViewers(count: number | null) {
  if (count === chamberViewers) return;
  chamberViewers = count;
  for (const notify of chamberListeners) notify();
}
function reportChamberViewing() {
  const viewing = chamberListeners.size > 0;
  if (!viewing) updateChamberViewers(null);
  if (
    reportedChamberViewing === undefined ||
    reportedChamberViewing === viewing ||
    socket?.readyState !== WebSocket.OPEN
  )
    return;
  socket.send(viewing ? "chamber:enter" : "chamber:leave");
  reportedChamberViewing = viewing;
}
function resetChamberPresence() {
  reportedChamberViewing = undefined;
  updateChamberViewers(null);
}
function subscribeChamberViewers(notify: () => void) {
  chamberListeners.add(notify);
  reportChamberViewing();
  return () => {
    chamberListeners.delete(notify);
    reportChamberViewing();
  };
}
export function useChamberViewers() {
  return useSyncExternalStore(
    subscribeChamberViewers,
    () => chamberViewers,
    () => null,
  );
}
function connect() {
  if (document.hidden || socket || reconnect !== undefined) return;
  const origin = localPreview()
    ? `ws://${localWorker}`
    : location.hostname === "pravonadlanu.com"
      ? "wss://pravonadlanu.com"
      : "";
  if (!origin) return;
  const connection = new WebSocket(origin + "/api/assembly-live");
  socket = connection;
  connection.onmessage = (event) => {
    if (socket !== connection) return;
    retry = 0;
    const data = JSON.parse(event.data);
    if (data.chamberPresence === true && reportedChamberViewing === undefined) {
      reportedChamberViewing = false;
      reportChamberViewing();
    }
    if (Number.isSafeInteger(data.chamberViewers) && data.chamberViewers >= 0) {
      if (reportedChamberViewing) updateChamberViewers(data.chamberViewers);
      return;
    }
    accept(data, Date.now());
  };
  connection.onclose = () => {
    if (socket !== connection) return;
    socket = undefined;
    resetChamberPresence();
    reconnect = window.setTimeout(
      () => {
        reconnect = undefined;
        connect();
      },
      Math.min(300000, 30000 * 2 ** retry++),
    );
  };
}
function disconnect() {
  window.clearTimeout(reconnect);
  reconnect = undefined;
  const connection = socket;
  socket = undefined;
  resetChamberPresence();
  connection?.close();
}
function sync() {
  if (document.hidden) disconnect();
  else {
    connect();
    refresh();
  }
}
function refresh() {
  if (current) update();
  if (document.hidden || loading) return;
  loading = true;
  const start = Date.now();
  const origin = localPreview()
    ? `http://${localWorker}`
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
    // Background tabs disconnect from the socket. Apply the confirmed schedule
    // directly when the owner saves in another tab of this browser.
    if (typeof BroadcastChannel !== "undefined") {
      dashboard = new BroadcastChannel("assembly-schedule");
      dashboard.onmessage = ({ data }) => {
        if (Number.isFinite(data?.received)) accept(data, data.received);
      };
    }
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pageshow", sync);
    window.addEventListener("pagehide", disconnect);
    window.addEventListener("online", sync);
    sync();
  }
  return () => {
    listeners.delete(notify);
    if (listeners.size) return;
    dashboard?.close();
    dashboard = undefined;
    clearTimeout(timer);
    disconnect();
    document.removeEventListener("visibilitychange", sync);
    window.removeEventListener("pageshow", sync);
    window.removeEventListener("pagehide", disconnect);
    window.removeEventListener("online", sync);
  };
}
export function useVotingWindow() {
  return useSyncExternalStore(subscribeVoting, currentVoting, () => null);
}
export function useVotingOpen() {
  return useVotingWindow()?.open ?? null;
}
