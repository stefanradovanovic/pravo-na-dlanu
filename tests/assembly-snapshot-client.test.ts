import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import {
  previewRating,
  useLocalStandings,
} from "../src/app/institucije/skupstina/local-standings";
import { useAssemblySnapshot } from "../src/app/institucije/skupstina/use-assembly-snapshot";
import { snapshotUrl } from "../src/lib/assembly-snapshot";
import { assemblyVotingWeek } from "../src/lib/assembly-voting-week";

test("cards and profiles share one request, retain good data on failure and clear it at rollover", async (t) => {
  const dom = new JSDOM("<main></main>");
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const root = createRoot(document.querySelector("main")!);
  t.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
  });
  const closing = Date.parse("2026-12-10T19:00:00Z");
  t.mock.method(Date, "now", () => closing);
  const { startsAt, endsAt } = assemblyVotingWeek(Date.now());
  const calls: string[] = [];
  let delay = 0;
  let refresh: () => Promise<void>;
  t.mock.method(
    window,
    "setTimeout",
    (callback: () => Promise<void>, ms: number) => {
      delay = ms;
      refresh = callback;
      return 1;
    },
  );
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    if (calls.length > 1) return new Response(null, { status: 503 });
    return Response.json({
      term: 15,
      weekStart: startsAt,
      firstWeek: startsAt,
      updatedAt: Date.now(),
      intervalMinutes: 10,
      archived: false,
      totals: [],
      profiles: [],
    });
  });
  function Reader({ week }: { week: number }) {
    const { data, failed } = useAssemblySnapshot(15, week);
    return createElement(
      "span",
      null,
      (data ? "ready" : "empty") + (failed ? "!" : ""),
    );
  }
  async function render(week: number) {
    await act(async () =>
      root.render(
        createElement(
          "div",
          null,
          createElement(Reader, { week }),
          createElement(Reader, { week }),
        ),
      ),
    );
  }
  await render(startsAt);
  assert.deepEqual(calls, [snapshotUrl(15, startsAt, false)]);
  assert.equal(document.body.textContent, "readyready");
  assert.equal(closing + delay, Date.parse("2026-12-11T17:11:30Z"));
  await act(async () => refresh());
  assert.equal(document.body.textContent, "ready!ready!");
  await render(endsAt);
  assert.equal(document.body.textContent, "empty!empty!");
  assert.equal(calls.at(-1), snapshotUrl(15, endsAt, false));
});

test("the public site refreshes the displayed timestamp through Pages when its own endpoint is missing", async (t) => {
  const dom = new JSDOM("<main></main>", { url: "https://pravonadlanu.com/" });
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const root = createRoot(document.querySelector("main")!);
  t.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
  });
  let now = Date.parse("2026-12-03T17:10:00Z");
  const week = assemblyVotingWeek(now).startsAt;
  const url = snapshotUrl(15, week, false);
  t.mock.method(Date, "now", () => now);
  let refresh!: () => Promise<void>;
  let delay = 0;
  t.mock.method(window, "setTimeout", (fn: () => Promise<void>, ms: number) => {
    refresh = fn;
    delay = ms;
    return 1;
  });
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (source: string) => {
    calls.push(source);
    if (source === url) return new Response(null, { status: 404 });
    return Response.json({
      term: 15,
      weekStart: week,
      firstWeek: week,
      updatedAt: now,
      intervalMinutes: 10,
      archived: false,
      totals: [],
      profiles: [],
    });
  });
  function Reader() {
    return createElement(
      "span",
      null,
      useAssemblySnapshot(15, week).data?.updatedAt,
    );
  }
  await act(async () => root.render(createElement(Reader)));
  assert.deepEqual(calls, [url, "https://pravo-na-dlanu.pages.dev" + url]);
  assert.equal(document.body.textContent, String(now));
  assert.equal(delay, 690000);
  now += 600000;
  await act(async () => refresh());
  assert.equal(document.body.textContent, String(now));
});

test("an open standings view picks up a delayed publication shortly after its countdown", async (t) => {
  const dom = new JSDOM("<main></main>", { url: "http://localhost/" });
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    location: dom.window.location,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const root = createRoot(document.querySelector("main")!);
  t.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
  });
  const initial = Date.parse("2026-12-10T17:10:00Z");
  const slot = initial + 600000;
  const week = assemblyVotingWeek(initial).startsAt;
  let now = initial;
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(Date, "now", () => now);
  let refresh!: () => Promise<void>;
  let delay = 0;
  t.mock.method(window, "setTimeout", (fn: () => Promise<void>, ms: number) => {
    refresh = fn;
    delay = ms;
    return 1;
  });
  let hidden = true;
  Object.defineProperty(document, "hidden", { get: () => hidden });
  let snapshot = {
    updatedAt: initial,
    nextAt: slot as number | null,
    sum: 4,
    count: 1,
    warnings: 0,
  };
  const cacheModes: (RequestCache | undefined)[] = [];
  let stallNextRead = false;
  let stalledSignal: AbortSignal | undefined;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url === "/api/assembly-time")
      return new Response(null, { status: 503 });
    cacheModes.push(init.cache);
    if (stallNextRead) {
      stallNextRead = false;
      const signal = init.signal!;
      stalledSignal = signal;
      return new Promise<Response>((_, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), {
          once: true,
        });
      });
    }
    return Response.json({
      term: 15,
      weekStart: week,
      firstWeek: week,
      updatedAt: snapshot.updatedAt,
      nextAt: snapshot.nextAt,
      intervalMinutes: 10,
      archived: false,
      totals: [
        {
          memberId: "1",
          memberName: null,
          count: snapshot.count,
          sum: snapshot.sum,
          warnings: snapshot.warnings,
        },
      ],
      profiles: [],
    });
  });
  function Reader() {
    const { data, nextRefreshAt } = useAssemblySnapshot(15, week);
    const { totals } = useLocalStandings(data);
    const row = totals?.[0];
    return createElement(
      "span",
      null,
      `${row?.sum}/${row?.count}/${row?.warnings} ${nextRefreshAt}`,
    );
  }
  await act(async () => root.render(createElement(Reader)));
  const deadline = now + delay;
  assert.equal(document.body.textContent, `4/1/0 ${deadline}`);

  now = deadline;
  let recordVote!: ReturnType<typeof previewRating>;
  let recordWarning!: ReturnType<typeof previewRating>;
  await act(async () => {
    const staleResponse = refresh();
    recordVote = previewRating(15, "1", 8);
    recordWarning = previewRating(15, "1", "warning");
    await staleResponse;
  });
  assert.ok(delay > 0 && delay <= 5000, `Retry was scheduled in ${delay}ms`);
  assert.equal(document.body.textContent, `12/2/1 ${deadline}`);

  await act(async () => {
    recordVote(now);
    recordWarning(now);
  });
  now += delay;
  stallNextRead = true;
  await act(async () => {
    const stalledRead = refresh();
    now += 10000;
    t.mock.timers.tick(10000);
    assert.equal(stalledSignal?.aborted, true);
    await stalledRead;
  });
  assert.equal(document.body.textContent, `12/2/1 ${deadline}`);

  now += delay;
  const followingSlot = slot + 600000;
  snapshot = {
    updatedAt: now,
    nextAt: followingSlot,
    sum: 12,
    count: 2,
    warnings: 1,
  };
  await act(async () => refresh());
  const followingDeadline = now + delay;
  assert.equal(document.body.textContent, `12/2/1 ${followingDeadline}`);

  // Simulate a hidden tab whose timer has still not fired at the next deadline.
  now = followingDeadline;
  snapshot = {
    ...snapshot,
    updatedAt: followingSlot,
    nextAt: null,
    sum: 13,
    count: 3,
  };
  hidden = false;
  await act(async () => {
    document.dispatchEvent(new dom.window.Event("visibilitychange"));
  });
  assert.equal(document.body.textContent, "13/3/1 undefined");
  assert.deepEqual(cacheModes, Array(5).fill("no-store"));
});
