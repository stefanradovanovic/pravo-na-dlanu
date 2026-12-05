"use client";

import { useMemo, useSyncExternalStore } from "react";
import { votingNow } from "./use-voting-hours";

type VoteHighlight = { term: number; memberId: string; until: number };
const storageKey = "assembly-vote-highlights";
const empty: VoteHighlight[] = [];
const listeners = new Set<() => void>();
let highlights = empty;
let timer: number | undefined;

function replace(next: VoteHighlight[]) {
  window.clearTimeout(timer);
  const now = votingNow();
  highlights = next.filter(({ until }) => until > now);
  try {
    if (highlights.length)
      sessionStorage.setItem(storageKey, JSON.stringify(highlights));
    else sessionStorage.removeItem(storageKey);
  } catch {
    // The active tab can still show the outline when storage is unavailable.
  }
  if (highlights.length) {
    const firstExpiry = Math.min(...highlights.map(({ until }) => until));
    timer = window.setTimeout(
      () => replace(highlights),
      Math.min(firstExpiry - now, 2_147_483_647),
    );
  }
  for (const listener of listeners) listener();
}

if (typeof window !== "undefined") {
  try {
    const saved: VoteHighlight[] = JSON.parse(
      sessionStorage.getItem(storageKey) ?? "[]",
    );
    replace(
      saved.filter(
        (entry) =>
          entry &&
          Number.isSafeInteger(entry.term) &&
          typeof entry.memberId === "string" &&
          Number.isSafeInteger(entry.until),
      ),
    );
  } catch {
    // Ignore unavailable or invalid session data.
  }
}

export function recordVoteHighlight(
  term: number,
  memberId: string,
  until: number | null,
) {
  if (until === null) return;
  replace([
    ...highlights.filter(
      (item) => item.term !== term || item.memberId !== memberId,
    ),
    { term, memberId, until },
  ]);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useRecordedVoteHighlights(term: number) {
  const saved = useSyncExternalStore(
    subscribe,
    () => highlights,
    () => empty,
  );
  return useMemo(
    () =>
      new Set(
        saved
          .filter((entry) => entry.term === term)
          .map(({ memberId }) => memberId),
      ),
    [saved, term],
  );
}
