"use client";

import { useMemo, useSyncExternalStore } from "react";
import { votingNow } from "./use-voting-hours";
import type { RatingKind } from "../../../../convex/ratingContract";

type RatingHighlight = {
  term: number;
  memberId: string;
  kind: RatingKind;
  until: number;
};
const storageKey = "assembly-vote-highlights";
const empty: RatingHighlight[] = [];
const listeners = new Set<() => void>();
let highlights = empty;
let timer: number | undefined;

function replace(next: RatingHighlight[]) {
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
    const saved: (Omit<RatingHighlight, "kind"> & { kind?: RatingKind })[] =
      JSON.parse(sessionStorage.getItem(storageKey) ?? "[]");
    replace(
      saved
        .filter(
          (entry) =>
            entry &&
            Number.isSafeInteger(entry.term) &&
            typeof entry.memberId === "string" &&
            Number.isSafeInteger(entry.until) &&
            (entry.kind === undefined ||
              entry.kind === "vote" ||
              entry.kind === "warning"),
        )
        .map((entry) => ({ ...entry, kind: entry.kind ?? "vote" })),
    );
  } catch {
    // Ignore unavailable or invalid session data.
  }
}

export function recordRatingHighlight(
  term: number,
  memberId: string,
  kind: RatingKind,
  until: number | null,
) {
  if (until === null) return;
  replace([
    ...highlights.filter(
      (item) =>
        item.term !== term || item.memberId !== memberId || item.kind !== kind,
    ),
    { term, memberId, kind, until },
  ]);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useRecordedRatingHighlights(term: number) {
  const saved = useSyncExternalStore(
    subscribe,
    () => highlights,
    () => empty,
  );
  return useMemo(() => {
    const byMember = new Map<string, RatingKind>();
    for (const { term: entryTerm, memberId, kind } of saved) {
      if (entryTerm === term && byMember.get(memberId) !== "warning")
        byMember.set(memberId, kind);
    }
    return byMember;
  }, [saved, term]);
}
