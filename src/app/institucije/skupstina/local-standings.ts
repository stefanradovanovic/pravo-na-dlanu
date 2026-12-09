"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { AssemblySnapshot } from "@/lib/assembly-snapshot";
import { assemblyVotingWeek } from "@/lib/assembly-voting-week";
import { isRatingScore, type RatingChoice } from "../../../../convex/ratingContract";
import { currentVoting, votingNow } from "./use-voting-hours";

type RecordedRating = {
  term: number;
  memberId: string;
  score: RatingChoice;
  at: number;
};
type Change = RecordedRating & {
  pending: boolean;
  windowId?: number;
};
type WindowStandings = {
  startsAt: number;
  endsAt: number;
  totals: AssemblySnapshot["totals"];
  asOf?: number;
  windowId?: number;
};
const key = "assembly-unpublished";
const empty: Change[] = [];
let changes = empty;
const listeners = new Set<() => void>();
const activityListeners = new Set<(rating: RecordedRating, canceled: boolean) => void>();
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
function replace(next: Change[]) {
  changes = next;
  // Keep only acknowledged changes in this tab. Never store guest credentials.
  try {
    const saved = next.filter((c) => !c.pending);
    if (saved.length) sessionStorage.setItem(key, JSON.stringify(saved));
    else sessionStorage.removeItem(key);
  } catch {
    /* Storage is optional. */
  }
  for (const notify of listeners) notify();
}
if (typeof window !== "undefined") {
  try {
    const saved: Change[] = JSON.parse(sessionStorage.getItem(key) ?? "[]");
    changes = saved.filter(
      (c) =>
        c &&
        !c.pending &&
        Number.isSafeInteger(c.term) &&
        typeof c.memberId === "string" &&
        Number.isSafeInteger(c.at) &&
        (c.windowId === undefined ||
          (Number.isSafeInteger(c.windowId) && c.windowId >= 0)) &&
        (c.score === "warning" || isRatingScore(c.score, c.at)),
    );
  } catch {
    /* Ignore unavailable or invalid session data. */
  }
}

export function previewRating(
  term: number,
  memberId: string,
  score: RatingChoice,
  showImmediately = false,
) {
  const change = {
    term,
    memberId,
    score,
    at: votingNow(),
    pending: true,
    windowId: currentVoting()?.schedule.windowId,
  };
  replace([...changes, change]);
  if (showImmediately)
    for (const notify of activityListeners) notify(change, false);
  return (recordedAt?: number) => {
    if (!changes.includes(change)) return;
    const rest = changes.filter((c) => c !== change);
    if (recordedAt === undefined) {
      replace(rest);
      if (showImmediately)
        for (const notify of activityListeners) notify(change, true);
      return;
    }
    const recorded = { ...change, at: recordedAt, pending: false };
    replace([...rest, recorded]);
    if (!showImmediately)
      for (const notify of activityListeners) notify(recorded, false);
  };
}

export function subscribeRatingActivity(
  notify: (rating: RecordedRating, canceled: boolean) => void,
) {
  activityListeners.add(notify);
  return () => {
    activityListeners.delete(notify);
  };
}

function addLocalChanges(
  totals: AssemblySnapshot["totals"],
  entries: Change[],
) {
  if (!entries.length) return totals;
  const rows = new Map(totals.map((row) => [row.memberId, row]));
  for (const { memberId, score } of entries) {
    const row = rows.get(memberId) ?? {
      memberId,
      memberName: null,
      count: 0,
      sum: 0,
      warnings: 0,
    };
    rows.set(
      memberId,
      score === "warning"
        ? { ...row, warnings: row.warnings + 1 }
        : { ...row, count: row.count + 1, sum: row.sum + score },
    );
  }
  return [...rows.values()];
}

export function localTotals(data: AssemblySnapshot, entries: Change[]) {
  if (data.archived) return data.totals;
  return addLocalChanges(
    data.totals,
    entries.filter(
      (c) =>
        c.term === data.term &&
        c.at > (data.asOf ?? data.updatedAt) &&
        assemblyVotingWeek(c.at).startsAt === data.weekStart,
    ),
  );
}

export function localWindowTotals(
  term: number,
  window: WindowStandings,
  entries: Change[],
) {
  return addLocalChanges(
    window.totals,
    entries.filter(
      (c) =>
        c.term === term &&
        (window.windowId === undefined ||
          c.windowId === undefined ||
          c.windowId === window.windowId) &&
        c.at >= window.startsAt &&
        c.at < window.endsAt &&
        (window.asOf === undefined || c.at > window.asOf),
    ),
  );
}

function useRatingChanges() {
  return useSyncExternalStore(
    subscribe,
    () => changes,
    () => empty,
  );
}

export function useLocalWindowStandings(
  term: number,
  window: WindowStandings | undefined,
) {
  const entries = useRatingChanges();
  return useMemo(
    () => window && localWindowTotals(term, window, entries),
    [term, window, entries],
  );
}

export function useLocalStandings(data: AssemblySnapshot | undefined) {
  const entries = useRatingChanges();
  useEffect(() => {
    if (!data || data.archived) return;
    const keep = changes.filter(
      (c) =>
        c.pending ||
        c.term !== data.term ||
        (c.at >= data.weekStart && c.at > (data.asOf ?? data.updatedAt)),
    );
    if (keep.length !== changes.length) replace(keep);
  }, [data, entries]);
  return useMemo(
    () => ({ totals: data && localTotals(data, entries) }),
    [data, entries],
  );
}
