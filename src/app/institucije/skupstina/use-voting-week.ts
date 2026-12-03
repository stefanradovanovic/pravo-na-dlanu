"use client";

import { useSyncExternalStore } from "react";
import { assemblyVotingWeek } from "@/lib/assembly-voting-week";

function subscribe(onChange: () => void) {
  let timeout: number;
  function schedule() {
    window.clearTimeout(timeout);
    const now = Date.now();
    timeout = window.setTimeout(schedule, assemblyVotingWeek(now).endsAt - now);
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

export function useVotingWeek() {
  return useSyncExternalStore(
    subscribe,
    () => assemblyVotingWeek(Date.now()).startsAt,
    () => undefined,
  );
}
