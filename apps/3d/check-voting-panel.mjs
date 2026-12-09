// Run against static builds configured for votes-fixture.invalid and polls-fixture.invalid.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium, expect, firefox, webkit } from "@playwright/test";
import { assemblyVotingWeek } from "../../src/lib/assembly-voting-week.ts";

const main = "https://pravonadlanu.com";
const model = "https://3d.pravonadlanu.com";
const fixture = "https://votes-fixture.invalid";
const deputy = { id: "1487", name: "Чупић Александар" };
const panelPath = "/institucije/skupstina/glasanje";
const now = Date.UTC(2026, 11, 9, 12);
const week = assemblyVotingWeek(now).startsAt;
const credential = crypto.randomUUID();
const originFiles = new Map([
  [main, new URL("../../out/", import.meta.url)],
  [model, new URL("./out/", import.meta.url)],
]);
const contentTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript"],
  [".css", "text/css"],
  [".woff2", "font/woff2"],
  [".webp", "image/webp"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
]);

async function serveFixtureSite(route, url) {
  const directory = originFiles.get(url.origin);
  if (!directory) return route.abort();
  const routePath = url.pathname;
  const extension = routePath.match(/\.[a-z0-9]+$/i)?.[0];
  const relative = routePath === "/" ? "index.html" : routePath.slice(1);
  const file = new URL(
    relative + (!extension && routePath !== "/" ? ".html" : ""),
    directory,
  );
  if (!file.href.startsWith(directory.href)) return route.abort();
  const body = await readFile(file).catch(() => null);
  if (!body) return route.fulfill({ status: 404 });

  const headers = {};
  if (url.origin === main && routePath === panelPath)
    headers["content-security-policy"] = "frame-ancestors 'self' " + model;
  if (url.origin === model)
    headers["content-security-policy"] =
      "connect-src 'self' wss://valuable-warbler-786.convex.cloud; frame-src " +
      main;
  return route.fulfill({
    headers,
    contentType:
      contentTypes.get(extension ?? ".html") ?? "application/octet-stream",
    body,
  });
}

function replyToPollSubscriptions(socket) {
  socket.onMessage((message) => {
    const request = JSON.parse(message.toString());
    if (request.type !== "ModifyQuerySet") return;
    const modifications = request.modifications
      .filter((query) => query.udfPath === "hallPolls:current")
      .map((query) => {
        const room = query.args[0]?.room ?? "hall";
        return {
          type: "QueryUpdated",
          queryId: query.queryId,
          value: {
            id: room + "-fixture",
            revision: 1,
            question: room === "hall" ? "Избор премијера" : "Избор председника",
            options: [{ id: "one", label: "Пробни кандидат", votes: 4 }],
            status: "open",
            ticker: "Пробна анкета",
            resultsVersion: 1,
            winnerIds: [],
            refreshMinutes: 15,
            refreshedAt: now,
            nextRefreshAt: now + 900_000,
          },
          journal: null,
          logLines: [],
        };
      });
    if (!modifications.length) return;
    socket.send(
      JSON.stringify({
        type: "Transition",
        startVersion: { querySet: 0, ts: "AAAAAAAAAAA=", identity: 0 },
        endVersion: {
          querySet: request.newVersion,
          ts: "AQAAAAAAAAA=",
          identity: 0,
        },
        modifications,
      }),
    );
  });
}

async function checkBrowser(engine) {
  const browser = await engine.launch();

  const calls = [];
  try {
    const context = await browser.newContext();
    await context.addInitScript(
      ({ main, credential }) => {
        if (window === window.top && location.origin === main) {
          localStorage.setItem("assembly-rating-guest", credential);
        }
      },
      { main, credential },
    );
    await context.routeWebSocket("**/api/assembly-live", () => {});
    await context.routeWebSocket(
      "wss://polls-fixture.invalid/**",
      replyToPollSubscriptions,
    );
    await context.routeWebSocket(
      "wss://valuable-warbler-786.convex.cloud/**",
      replyToPollSubscriptions,
    );
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === model && url.pathname === "/__voting-panel-check") {
        return route.fulfill({
          contentType: "text/html",
          body: "<!doctype html><title>Voting integration fixture</title>",
        });
      }
      if (url.pathname === "/api/assembly-time" && originFiles.has(url.origin))
        return route.fulfill({
          json: {
            now,
            schedule: {
              on: Date.UTC(2026, 11, 8, 23),
              start: 480,
              end: 1320,
              paused: false,
            },
          },
        });
      if (
        url.pathname === "/api/assembly-results" &&
        originFiles.has(url.origin)
      )
        return route.fulfill({
          json: {
            term: 15,
            weekStart: week,
            firstWeek: week,
            updatedAt: now,
            intervalMinutes: 10,
            archived: false,
            totals: [
              {
                memberId: deputy.id,
                memberName: deputy.name,
                sum: 21,
                count: 3,
                warnings: 0,
              },
            ],
            profiles: [],
          },
        });
      if (url.origin === fixture) {
        const headers = {
          "access-control-allow-origin": main,
          "access-control-allow-headers": "content-type",
          "access-control-allow-methods": "POST, OPTIONS",
        };
        if (request.method() === "OPTIONS")
          return route.fulfill({ status: 204, headers });
        const body = request.postDataJSON();
        assert(
          body.credential === credential,
          "The iframe must reuse the existing main-site credential",
        );
        calls.push(body);
        const result =
          url.pathname === "/hall-vote"
            ? {
                status: "ok",
                serverNow: now,
                cooldown:
                  body.operation === "cast"
                    ? {
                        until: now + 3_600_000,
                        source: "browser",
                        ownVote: {
                          pollId: body.pollId,
                          optionId: body.optionId,
                          recordedAt: now,
                          resultsVersion: 1,
                        },
                      }
                    : null,
              }
            : body.operation === "board"
              ? {
                  status: "ok",
                  endsAt: null,
                  grades: [{ score: 12, memberId: deputy.id }],
                  now,
                }
              : {
                  status: "ok",
                  rating: {
                    registered: true,
                    score: null,
                    nextVoteAt: null,
                    nextWarningAt: null,
                  },
                  allowance: {
                    usedScores: [4],
                    vote: 9,
                    warning: 5,
                    full: false,
                    resetsAt: now + 60_000,
                  },
                };
        return route.fulfill({ headers, json: result });
      }
      return serveFixtureSite(route, url);
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(now);
    await page.goto(main, { waitUntil: "domcontentloaded" });
    const hostPage = model + "/__voting-panel-check";
    await page.goto(hostPage, { waitUntil: "domcontentloaded" });

    async function openPanel(search) {
      await page.evaluate(
        (href) => {
          document.querySelector("[data-voting-fixture]")?.remove();
          const fixtureFrame = document.createElement("iframe");
          fixtureFrame.title = "Провера гласања";
          fixtureFrame.dataset.votingFixture = "";
          fixtureFrame.src = href;
          fixtureFrame.style.cssText =
            "position:fixed;inset:1rem;width:90vw;height:90vh;z-index:9999";
          document.body.prepend(fixtureFrame);
        },
        main + panelPath + "?" + search,
      );
      return page.frameLocator("iframe[data-voting-fixture]");
    }

    const ballot = await openPanel("view=rating&deputy=" + deputy.id);
    const toolbar = ballot.getByRole("toolbar", { name: "Оцена од 1 до 12" });
    await expect(toolbar.getByRole("button")).toHaveText(
      Array.from({ length: 12 }, (_, i) => String(i + 1)),
      { timeout: 20000 },
    );
    await expect(
      toolbar.getByRole("button", { name: "4", exact: true }),
    ).toBeDisabled();
    const score = toolbar.getByRole("button", { name: "12", exact: true });
    await expect(score).toBeEnabled({ timeout: 20000 });
    await score.click();
    await expect(ballot.getByRole("status")).toHaveText("Оцена је забележена.");
    const warning = await openPanel("view=warning&deputy=" + deputy.id);
    await warning.getByRole("button", { name: "Потврди опомену" }).click();
    await expect(warning.getByRole("status")).toHaveText(
      "Опомена је забележена.",
    );
    assert.deepEqual(
      calls
        .filter(({ operation }) => operation === "write")
        .map(({ memberId, score }) => [memberId, score]),
      [
        [deputy.id, 12],
        [deputy.id, "warning"],
      ],
    );
    const deputyModel = model + "/skupstina#sala-3d-poslanik-" + deputy.id;
    const personal = await openPanel("view=personal");
    await expect(
      personal.getByRole("link", { name: deputy.name }),
    ).toHaveAttribute("href", deputyModel);
    await expect(
      personal.getByRole("table", { name: "Поени од 12 до 1" }),
    ).toContainText(deputy.name);
    for (const [view, question] of [
      ["hall", "Избор премијера"],
      ["office", "Избор председника"],
    ]) {
      const ballot = await openPanel("view=" + view + "&candidate=one");
      await expect(
        ballot.getByRole("heading", { name: question }),
      ).toBeVisible();
      await expect(
        ballot.getByRole("table", { name: "Табела по гласовима" }),
      ).toContainText("Пробни кандидат");
      const table = ballot.getByRole("table", { name: "Табела по гласовима" });
      await expect(table.getByRole("columnheader")).toHaveText([
        "Ранг",
        "Учесник",
        "Гласови",
      ]);
      await expect(
        table.locator(".assembly-ranking-avatar canvas"),
      ).toBeVisible();
      await expect(
        table.getByRole("img", { name: "Прво место" }),
      ).toBeVisible();
      await ballot.getByRole("button", { name: "Гласај", exact: true }).click();
      await expect(
        ballot.getByText("Ваш глас је забележен.", { exact: false }),
      ).toBeVisible();
    }
    assert.deepEqual(
      calls
        .filter(({ operation }) => operation === "cast")
        .map(({ pollId }) => pollId),
      ["hall-fixture", "office-fixture"],
    );
    for (const [index, room] of ["office", "hall"].entries()) {
      // Loading a room URL alone must never cast. Only the trusted parent can
      // deliver the matching selection, and repeated delivery must be harmless.
      const direct = await openPanel(`view=${room}&candidate=one&mode=submit`);
      await expect(
        direct.getByRole("heading", {
          name: room === "office" ? "Избор председника" : "Избор премијера",
        }),
      ).toBeVisible({ timeout: 20000 });
      await expect(direct.getByRole("table")).toHaveCount(0);
      const casts = () => calls.filter(({ operation }) => operation === "cast");
      assert.equal(casts().length, 2 + index);
      await page.evaluate(
        ({ origin, room }) => {
          const frame = document.querySelector(
            "[data-voting-fixture]",
          ).contentWindow;
          for (let i = 0; i < 2; i++)
            frame.postMessage(
              {
                type: `assembly-${room}-vote`,
                pollId: room + "-fixture",
                candidate: "one",
              },
              origin,
            );
        },
        { origin: main, room },
      );
      await expect(direct.getByText(/Ваш глас је забележен/)).toBeVisible({
        timeout: 20000,
      });
      assert.equal(casts().length, 3 + index);
      assert.equal(casts().at(-1).optionId, "one");
    }
    const rankings = await openPanel("view=rankings");
    await rankings.getByRole("tab", { name: /Недељ|Ова недеља/i }).click();
    await expect(
      rankings.getByRole("link", { name: deputy.name }).first(),
    ).toHaveAttribute("href", deputyModel);
    assert.equal(page.url(), hostPage);
    if (engine === chromium) {
      const scene = await context.newPage();
      await scene.goto(deputyModel, { waitUntil: "domcontentloaded" });
      await expect(
        scene.getByRole("region", { name: "Топ 5 · Ова недеља" }),
      ).toContainText(deputy.name, { timeout: 45000 });
      await scene.goto(model + "/skupstina#centralni-hol");
      await scene.getByRole("button", { name: "Табела", exact: true }).click();
      await scene
        .getByRole("button", { name: "Пробни кандидат", exact: true })
        .click();
      const button = scene.locator(".assembly-hall-vote-marker button");
      const before = calls.filter((c) => c.operation === "cast").length;
      await button.click();
      await expect(button).toContainText("Глас је забележен", {
        timeout: 20000,
      });
      assert.equal(
        calls.filter((c) => c.operation === "cast").length,
        before + 1,
      );
      assert.equal(
        calls.filter((c) => c.operation === "cast").at(-1).pollId,
        "hall-fixture",
      );
      await scene.close();
    }
    const callCount = calls.length;
    await page.addInitScript(() => {
      if (window !== window.top) {
        Object.defineProperty(window, "localStorage", {
          get() {
            throw new DOMException(
              "Storage blocked for fixture",
              "SecurityError",
            );
          },
        });
      }
    });
    const restricted = await openPanel("view=rating&deputy=" + deputy.id);
    await expect(
      restricted.getByRole("link", { name: "Настави на главном сајту" }),
    ).toHaveText("Настави на главном сајту");
    assert.equal(calls.length, callCount);
    assert.equal(page.url(), hostPage);
    console.log(
      engine.name() +
        ": iframe scoring, both room votes, private grades, public standings and blocked-storage fallback passed.",
    );
  } finally {
    await browser.close();
  }
}

for (const engine of [chromium, firefox, webkit]) {
  if (
    !process.env.ASSEMBLY_PANEL_BROWSER ||
    process.env.ASSEMBLY_PANEL_BROWSER === engine.name()
  )
    await checkBrowser(engine);
}
