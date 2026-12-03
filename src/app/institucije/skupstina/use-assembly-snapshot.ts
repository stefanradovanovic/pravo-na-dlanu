"use client";
import { nextPublication, votingOpen } from "@/lib/assembly-voting-hours";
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
      const now = Date.now();
      const next =
        nextPublication(data.updatedAt, data.intervalMinutes) + 90000;
      delay = Math.max(120000, next - now);
      if (!archived && now > next) state = { data, failed: true };
    } catch {
      state = { ...state, failed: true };
    }
    if (controller.signal.aborted) return;
    const now = Date.now();
    // Give the closing snapshot a short retry window, then sleep until voting resumes.
    if (
      retrying &&
      state.failed &&
      !votingOpen(now) &&
      !votingOpen(now - 10 * 60000)
    ) {
      delay =
        nextPublication(now, state.data?.intervalMinutes ?? 10) + 90000 - now;
    }
    for (const notify of listeners) notify();
    if (!archived || !state.data) timer = window.setTimeout(refresh, delay);
  }
  void refresh();
  return {
    read: () => state,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
        if (!listeners.size) {
          controller.abort();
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
