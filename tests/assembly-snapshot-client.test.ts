import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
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
  const closing = Date.parse("2026-12-10T20:00:00Z");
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
