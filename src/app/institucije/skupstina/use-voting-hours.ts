"use client";
import { useSyncExternalStore } from "react";
import {
  nextVotingBoundary,
  votingHours,
  votingOpen,
} from "@/lib/assembly-voting-hours";
import { assemblyVotingPaused } from "../../../../convex/ratingContract";

// All cards and notices observe the same transition, even across dialog remounts.
const listeners = new Set<() => void>();
let offset = 0;
let syncedAt = 0;
type WindowState = { open: boolean; until: number };
let current: WindowState | null = assemblyVotingPaused
  ? { open: false, until: Infinity }
  : null;
let timer: number;
let pending: Promise<void> | undefined;

function schedule() {
  window.clearTimeout(timer);
  if (!listeners.size) return;
  const now = Date.now() + offset;
  const until = nextVotingBoundary(now);
  // Recheck the server at each boundary and retry failed syncs on long-lived tabs.
  const delay = until - now + 10;
  timer = window.setTimeout(refresh, Math.min(delay, 15 * 60_000));
  if (current?.until !== until) {
    current = { open: votingOpen(now), until };
    listeners.forEach((notify) => notify());
  }
}

function refresh() {
  if (current !== null) schedule();
  if (document.hidden || pending) return;
  const start = Date.now();
  if (syncedAt && Math.abs(start - syncedAt) < 30000) return;
  pending = fetch("/api/assembly-time", {
    cache: "no-store",
    signal: AbortSignal.timeout(3000),
  })
    .then(async (response) => {
      if (!response.ok) return;
      const { now } = await response.json();
      if (!Number.isSafeInteger(now)) return;
      syncedAt = Date.now();
      offset = now - (start + syncedAt) / 2;
    })
    .catch(() => {
      // Static previews and offline tabs keep the last offset or use device time.
    })
    .finally(() => {
      pending = undefined;
      schedule();
    });
}

function subscribe(notify: () => void) {
  if (assemblyVotingPaused) return () => {};
  listeners.add(notify);
  if (listeners.size === 1) {
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    refresh();
  }
  return () => {
    listeners.delete(notify);
    if (listeners.size) return;
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", refresh);
    window.removeEventListener("pageshow", refresh);
    window.removeEventListener("focus", refresh);
    window.removeEventListener("online", refresh);
  };
}
export function useVotingWindow() {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}
export function useVotingOpen() {
  return useVotingWindow()?.open ?? null;
}
export const votingPeriodLabel = `од ${votingHours.open}:00 до ${votingHours.close}:00`;
export const votingHoursLabel = `Гласање је отворено ${votingPeriodLabel}.`;
