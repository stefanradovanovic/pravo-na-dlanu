"use client";

import { useSyncExternalStore } from "react";
import { votingNow } from "./use-voting-hours";
import { votingDay, assemblyVotingWeek } from "@/lib/assembly-voting-week";

function subscribe(onChange: () => void) {
  let timeout: number;
  function schedule() {
    window.clearTimeout(timeout);
    const now = votingNow();
    timeout = window.setTimeout(schedule, votingDay(now).endsAt - now);
    onChange();
  }
  schedule();
  document.addEventListener("visibilitychange", schedule);
  window.addEventListener("focus", schedule);
  return () => {
    window.clearTimeout(timeout);
    document.removeEventListener("visibilitychange", schedule);
    window.removeEventListener("focus", schedule);
  };
}

export function useVotingDay() {
  return useSyncExternalStore(
    subscribe,
    () => votingDay(votingNow()).startsAt,
    () => undefined,
  );
}

export function useVotingWeek() {
  const day = useVotingDay();
  return day === undefined ? undefined : assemblyVotingWeek(day).startsAt;
}
