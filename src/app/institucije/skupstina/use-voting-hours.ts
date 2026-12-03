"use client";
import { useSyncExternalStore } from "react";
import {
  nextVotingBoundary,
  votingHours,
  votingOpen,
} from "@/lib/assembly-voting-hours";
import { assemblyVotingPaused } from "../../../../convex/ratingContract";

function subscribe(notify: () => void) {
  if (assemblyVotingPaused) return () => {};
  let timer: number;
  function schedule() {
    window.clearTimeout(timer);
    const now = Date.now();
    timer = window.setTimeout(schedule, nextVotingBoundary(now) - now + 50);
    notify();
  }
  schedule();
  document.addEventListener("visibilitychange", schedule);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", schedule);
  };
}
export function useVotingOpen() {
  return useSyncExternalStore(
    subscribe,
    () => !assemblyVotingPaused && votingOpen(Date.now()),
    () => false,
  );
}
export const votingPeriodLabel = `од ${votingHours.open}:00 до ${votingHours.close}:00`;
export const votingHoursLabel = `Гласање је отворено ${votingPeriodLabel}.`;
