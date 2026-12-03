"use client";
import { nextPublication, votingOpen } from "@/lib/assembly-voting-hours";
import { currentVoting, subscribeVoting, votingNow } from "./use-voting-hours";
import { siteOrigin } from "@/lib/social-metadata";
import { useCallback, useSyncExternalStore } from "react";
import {
  snapshotSchema,
  snapshotUrl,
  type AssemblySnapshot,
} from "@/lib/assembly-snapshot";

import saved from "../../../../content/assembly-ranking-archive.json";

// This was a public midweek snapshot, never a final result for another period.
export function savedRanking(term: number, week: number | undefined) {
  return saved.term === term && saved.weekStart === week ? saved : undefined;
}

type State = { data?: AssemblySnapshot; failed?: boolean };
const empty: State = {};
const server = () => empty;
const feeds = new Map<string, ReturnType<typeof createFeed>>();

function createFeed(
  url: string,
  term: number,
  week: number,
  archived: boolean,
) {
  const listeners = new Set<() => void>();
  const controller = new AbortController();
  let timer: number;
  const backup = archived ? undefined : savedRanking(term, week);
  let state: State = backup
    ? {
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
    : empty;
  async function read(source: string) {
    const response = await fetch(source, {
      signal: controller.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw Error("Snapshot unavailable");
    const data = snapshotSchema.parse(await response.json());
    if (
      data.term !== term ||
      data.weekStart !== week ||
      data.archived !== archived
    )
      throw Error("Wrong voting period");
    return data;
  }

  let attempted = false;
  let unsubscribe: (() => void) | undefined;
  let revision: number | undefined;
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
  function changed() {
    const nextRevision = currentVoting()?.schedule.revision;
    if (nextRevision === revision) return;
    const edited = revision !== undefined;
    revision = nextRevision;
    if (revision === undefined || !attempted) return;
    const next = publication(state.data);
    window.clearTimeout(timer);
    timer = window.setTimeout(
      refresh,
      edited || next == null
        ? 90000
        : Math.max(1000, next + 90000 - votingNow()),
    );
  }
  async function refresh() {
    const retrying = attempted && state.failed;
    attempted = true;
    let delay = 120000;
    try {
      const data = await read(url).catch((error) => {
        // Some resolvers still serve the static site without the Pages Function.
        if (
          controller.signal.aborted ||
          window.location.origin !== siteOrigin.origin
        )
          throw error;
        return read("https://pravo-na-dlanu.pages.dev" + url);
      });
      state = { data };
      // Wait for the next voting slot, including overnight, plus KV propagation.
      const now = votingNow();
      const planned = publication(data);
      if (!archived && planned !== undefined) {
        for (const notify of listeners) notify();
        if (planned !== null && !controller.signal.aborted) {
          window.clearTimeout(timer);
          timer = window.setTimeout(
            refresh,
            Math.min(2147483647, Math.max(120000, planned + 90000 - now)),
          );
        }
        return;
      }
      const next =
        nextPublication(data.updatedAt, data.intervalMinutes) + 90000;
      delay = Math.max(120000, next - now);
      if (!archived && now > next) state = { data, failed: true };
    } catch {
      state = { ...state, failed: true };
    }
    if (controller.signal.aborted) return;
    const now = votingNow();
    // Give the closing snapshot a short retry window, then sleep until voting resumes.
    if (
      retrying &&
      state.failed &&
      publication(state.data) === undefined &&
      !votingOpen(now) &&
      !votingOpen(now - 10 * 60000)
    ) {
      delay =
        nextPublication(now, state.data?.intervalMinutes ?? 10) + 90000 - now;
    }
    for (const notify of listeners) notify();
    window.clearTimeout(timer);
    if (!archived || !state.data) timer = window.setTimeout(refresh, delay);
  }
  if (!archived) unsubscribe = subscribeVoting(changed);
  void refresh();
  return {
    read: () => state,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
        if (!listeners.size) {
          controller.abort();
          unsubscribe?.();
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
) {
  const url =
    week === undefined ? undefined : snapshotUrl(term, week, archived);
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!url || week === undefined) return () => {};
      let feed = feeds.get(url);
      if (!feed) {
        feed = createFeed(url, term, week, archived);
        feeds.set(url, feed);
      }
      return feed.subscribe(notify);
    },
    [url, term, week, archived],
  );
  return useSyncExternalStore(
    subscribe,
    () => (url ? (feeds.get(url)?.read() ?? empty) : empty),
    server,
  );
}
