"use client";
import { nextPublication, votingOpen } from "@/lib/assembly-voting-hours";
import { windows } from "@/lib/live-voting";
import { currentVoting, subscribeVoting, votingNow } from "./use-voting-hours";
import { siteOrigin } from "@/lib/social-metadata";
import { useCallback, useSyncExternalStore } from "react";
import {
  assemblyResultsDuration,
  isClosingSnapshot,
  lastWindowSchema,
  snapshotSchema,
  snapshotUrl,
  type AssemblySnapshot,
  type LastWindowSnapshot,
} from "@/lib/assembly-snapshot";

import saved from "../../../../content/assembly-ranking-archive.json";

// This was a public midweek snapshot, never a final result for another period.
export function savedRanking(term: number, week: number | undefined) {
  return saved.term === term && saved.weekStart === week ? saved : undefined;
}

type State = {
  data?: AssemblySnapshot;
  lastWindow?: LastWindowSnapshot;
  failed?: boolean;
  nextRefreshAt?: number;
  refreshIfDue?: () => void;
};
const empty: State = {};
const server = () => empty;
const feeds = new Map<string, ReturnType<typeof createFeed>>();

function createFeed(
  url: string,
  term: number,
  week: number,
  archived: boolean,
  closingAt: number | undefined,
) {
  const listeners = new Set<() => void>();
  let request: AbortController | undefined;
  let stopped = false;
  let timer: number;
  let scheduledAt: number | undefined;
  const backup =
    archived || closingAt !== undefined ? undefined : savedRanking(term, week);
  let state: State = backup
    ? {
        refreshIfDue,
        failed: true,
        data: {
          term,
          weekStart: week,
          firstWeek: week,
          updatedAt: backup.archivedAt,
          intervalMinutes: 10,
          archived: false,
          totals: backup.totals,
          profiles: [],
        },
      }
    : { refreshIfDue };
  async function read(source: string): Promise<State> {
    const controller = new AbortController();
    request = controller;
    const deadline = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(source, {
        cache: archived ? "default" : "no-store",
        signal: controller.signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (
        !archived &&
        response.status === 404 &&
        response.headers.get("content-type")?.includes("application/json")
      ) {
        const lastWindow = lastWindowSchema.parse(await response.json());
        return { failed: true, lastWindow };
      }
      if (!response.ok) throw Error("Snapshot unavailable");
      const data = snapshotSchema.parse(await response.json());
      if (
        data.term !== term ||
        data.weekStart !== week ||
        data.archived !== archived
      )
        throw Error("Wrong voting period");
      return { data };
    } finally {
      clearTimeout(deadline);
    }
  }

  let attempted = false;
  let unsubscribe: (() => void) | undefined;
  let revision: number | undefined;
  let publishedAt = 0;
  let retryUntil: number | undefined;
  function publication(data: AssemblySnapshot | undefined) {
    const schedule = currentVoting()?.schedule;
    if (
      schedule?.next !== undefined &&
      (data?.scheduleRevision === undefined ||
        (schedule.revision ?? 0) > data.scheduleRevision)
    )
      return schedule.next;
    return data?.nextAt;
  }
  function refreshDelay(slot: number, now: number) {
    const schedule = currentVoting()?.schedule;
    const closing =
      schedule &&
      (schedule.end - schedule.start <= 10 ||
        (schedule.on &&
          windows(schedule, schedule.on).some(({ end }) => end === slot)));
    const settleTime = closing ? 2000 : 90000;
    return Math.max(0, slot + settleTime - now);
  }
  function scheduleRefresh(delay: number | null, waiting = false) {
    window.clearTimeout(timer);
    const wait =
      delay === null || stopped
        ? undefined
        : Math.min(2147483647, Math.max(0, delay));
    const now = Date.now();
    scheduledAt = wait === undefined ? undefined : now + wait;
    if (wait !== undefined) timer = window.setTimeout(refresh, wait);
    const nextRefreshAt =
      !archived && scheduledAt !== undefined
        ? waiting
          ? Math.min(state.nextRefreshAt ?? now, now)
          : scheduledAt
        : undefined;
    if (state.nextRefreshAt !== nextRefreshAt)
      state = { ...state, nextRefreshAt };
    for (const notify of listeners) notify();
  }
  function changed() {
    const schedule = currentVoting()?.schedule;
    const nextRevision = schedule?.revision;
    const manual = (schedule?.publishedAt ?? 0) > publishedAt;
    publishedAt = schedule?.publishedAt ?? 0;
    if (nextRevision === revision && !manual) return;
    const edited = revision !== undefined;
    revision = nextRevision;
    if (revision === undefined || !attempted) return;
    if (manual && publishedAt > (state.data?.updatedAt ?? 0)) {
      scheduleRefresh(1500);
      return;
    }
    const next = publication(state.data);
    scheduleRefresh(
      next == null
        ? 90000
        : Math.min(edited ? 90000 : Infinity, refreshDelay(next, votingNow())),
    );
  }
  async function refresh() {
    if (request || stopped) return;
    window.clearTimeout(timer);
    scheduledAt = undefined;
    const retrying = attempted && state.failed;
    attempted = true;
    let delay = 120000;
    try {
      const result = await read(url).catch((error) => {
        // Some resolvers still serve the static site without the Pages Function.
        if (stopped || window.location.origin !== siteOrigin.origin)
          throw error;
        return read("https://pravo-na-dlanu.pages.dev" + url);
      });
      if (stopped) return;
      const { data, lastWindow } = result;
      state = data
        ? { data, nextRefreshAt: state.nextRefreshAt, refreshIfDue }
        : { ...state, lastWindow, failed: true };
    } catch {
      if (stopped) return;
      state = { ...state, failed: true };
    } finally {
      request = undefined;
    }
    const now = votingNow();
    if (closingAt !== undefined) {
      const ready = isClosingSnapshot(state.data, closingAt);
      const remaining = closingAt + assemblyResultsDuration - now;
      const retryDelay = now - closingAt < 30_000 ? 2000 : 10_000;
      scheduleRefresh(
        ready || remaining <= 0 ? null : Math.min(retryDelay, remaining),
      );
      return;
    }
    const planned = publication(state.data);
    const manualPending =
      publishedAt > (state.data?.updatedAt ?? 0) && now - publishedAt < 300000;
    if (
      !archived &&
      (manualPending || (typeof planned === "number" && planned <= now))
    ) {
      // Keep the countdown at its deadline while KV catches up, then back off.
      retryUntil ??= now + 60000;
      const waiting = now < retryUntil;
      scheduleRefresh(waiting ? 5000 : 60000, waiting);
      return;
    }
    retryUntil = undefined;
    if (!state.failed && state.data) {
      // Wait for the next voting slot, including overnight, plus KV propagation.
      if (!archived && planned !== undefined) {
        scheduleRefresh(planned === null ? null : refreshDelay(planned, now));
        return;
      }
      const next =
        nextPublication(state.data.updatedAt, state.data.intervalMinutes) +
        90000;
      delay = Math.max(120000, next - now);
      if (!archived && now > next) state = { ...state, failed: true };
    }
    // Give the closing snapshot a short retry window, then sleep until voting resumes.
    if (
      retrying &&
      state.failed &&
      planned === undefined &&
      !votingOpen(now) &&
      !votingOpen(now - 10 * 60000)
    ) {
      delay =
        nextPublication(now, state.data?.intervalMinutes ?? 10) + 90000 - now;
    }
    scheduleRefresh(!archived || !state.data ? delay : null);
  }
  function refreshIfDue() {
    // The displayed deadline stays expired while short retries are pending.
    if (
      !document.hidden &&
      scheduledAt !== undefined &&
      scheduledAt <= Date.now()
    )
      void refresh();
  }
  if (!archived) {
    document.addEventListener("visibilitychange", refreshIfDue);
    window.addEventListener("pageshow", refreshIfDue);
    window.addEventListener("online", refreshIfDue);
  }
  if (closingAt !== undefined) {
    scheduleRefresh(Math.max(0, closingAt + 2000 - votingNow()));
  } else {
    if (!archived) {
      unsubscribe = subscribeVoting(changed);
      changed();
    }
    void refresh();
  }
  return {
    read: () => state,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
        if (!listeners.size) {
          stopped = true;
          request?.abort();
          unsubscribe?.();
          document.removeEventListener("visibilitychange", refreshIfDue);
          window.removeEventListener("pageshow", refreshIfDue);
          window.removeEventListener("online", refreshIfDue);
          window.clearTimeout(timer);
          feeds.delete(url);
        }
      };
    },
  };
}

export function useAssemblySnapshot(
  term: number,
  week: number | undefined,
  archived = false,
  closingAt?: number,
) {
  const url =
    week === undefined
      ? undefined
      : snapshotUrl(term, week, archived, closingAt);
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!url || week === undefined) return () => {};
      let feed = feeds.get(url);
      if (!feed) {
        feed = createFeed(url, term, week, archived, closingAt);
        feeds.set(url, feed);
      }
      return feed.subscribe(notify);
    },
    [url, term, week, archived, closingAt],
  );
  return useSyncExternalStore(
    subscribe,
    () => (url ? (feeds.get(url)?.read() ?? empty) : empty),
    server,
  );
}
