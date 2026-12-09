// Run against static builds configured for votes-fixture.invalid and polls-fixture.invalid.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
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
const identityHtml = await readFile(
  new URL("../../analytics/assembly-voter.html", import.meta.url),
  "utf8",
);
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
      "connect-src 'self' https://votes-fixture.invalid https://valuable-warbler-786.convex.site https://challenges.cloudflare.com wss://pravonadlanu.com wss://valuable-warbler-786.convex.cloud; frame-src " +
      main +
      " https://challenges.cloudflare.com";
  return route.fulfill({
    headers,
    contentType:
      contentTypes.get(extension ?? ".html") ?? "application/octet-stream",
    body,
  });
}

function replyToPollSubscriptions(socket, isOpen = () => true) {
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
          value: isOpen()
            ? {
                id: room + "-fixture",
                revision: 1,
                question:
                  room === "hall" ? "Избор премијера" : "Избор председника",
                options: [{ id: "one", label: "Пробни кандидат", votes: 4 }],
                status: "open",
                ticker: "Пробна анкета",
                resultsVersion: 1,
                winnerIds: [],
                refreshMinutes: 15,
                refreshedAt: now,
                nextRefreshAt: now + 900_000,
              }
            : null,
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

async function expectBallotIconWithinFrame(ballot) {
  const icon = ballot.locator(".assembly-rating-icon");
  await expect(icon).toBeVisible();
  const withinFrame = await icon.evaluate((svg) => {
    const { top, bottom } = svg.getBoundingClientRect();
    return top >= 0 && bottom <= window.innerHeight;
  });
  assert(withinFrame, "The ballot icon must fit inside the frame");
}

async function captureNativePaint(page, label) {
  await page
    .getByRole("button", { name: label, exact: true })
    .evaluate((button) => {
      button.addEventListener(
        "click",
        () => {
          const started = performance.now();
          requestAnimationFrame(() => {
            const modal = [
              ...document.querySelectorAll("[data-assembly-rating-dialog]"),
            ].find((node) => node.getClientRects().length);
            document.documentElement.dataset.nativeBallotPaint = JSON.stringify(
              {
                elapsed: performance.now() - started,
                opacity: modal ? getComputedStyle(modal).opacity : null,
                frames: modal?.querySelectorAll("iframe").length,
                scores: modal?.querySelectorAll(".assembly-rating-score")
                  .length,
                warning: modal?.textContent.includes("Потврди опомену"),
                instruction: modal?.textContent.includes(
                  "Сваку оцену можете дати једном у овој рунди.",
                ),
                loading: modal?.textContent.includes("Учитавање"),
              },
            );
          });
        },
        { once: true, capture: true },
      );
    });
}

async function expectNativePaint(page, warning) {
  await page.waitForFunction(
    () => document.documentElement.dataset.nativeBallotPaint,
  );
  const paint = await page.evaluate(() =>
    JSON.parse(document.documentElement.dataset.nativeBallotPaint),
  );
  assert.equal(paint.opacity, "1");
  assert.equal(paint.frames, 0);
  assert.equal(paint.loading, false);
  if (warning) assert.equal(paint.warning, true);
  else {
    assert.equal(paint.scores, 12);
    assert.equal(paint.instruction, true);
  }
  console.log(
    `chromium: ${warning ? "warning" : "rating"} content was ready on the first paint (${Math.round(paint.elapsed)} ms).`,
  );
  await page.evaluate(
    () => delete document.documentElement.dataset.nativeBallotPaint,
  );
}

async function checkBrowser(engine, touch = false) {
  const browser = await engine.launch();

  const calls = [];
  let holdWrite = false;
  let finishWrite;
  let holdCast = false;
  let finishCast;
  let ballotOpen = true;
  let ballotReads = 0;
  let holdRead = false;
  let finishRead;
  let requireVerification = false;
  try {
    const context = await browser.newContext(
      touch
        ? {
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true,
          }
        : {},
    );
    await context.addInitScript(
      ({ main, credential }) => {
        if (window === window.top && location.origin === main) {
          localStorage.setItem("assembly-rating-guest", credential);
        }
      },
      { main, credential },
    );
    await context.routeWebSocket("**/api/assembly-live", () => {});
    await context.routeWebSocket("wss://polls-fixture.invalid/**", (socket) =>
      replyToPollSubscriptions(socket, () => {
        ballotReads++;
        return ballotOpen;
      }),
    );
    await context.routeWebSocket(
      "wss://valuable-warbler-786.convex.cloud/**",
      replyToPollSubscriptions,
    );
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === main && url.pathname === "/api/assembly-voter")
        return route.fulfill({
          contentType: "text/html",
          body: identityHtml.replace("__NONCE__", "fixture"),
        });
      if (url.origin === "https://challenges.cloudflare.com")
        return route.fulfill({
          contentType: "application/javascript",
          body: 'window.turnstile={render(node,options){const button=document.createElement("button");button.textContent="Потврди проверу";button.onclick=()=>options.callback("test-token");node.append(button);options["before-interactive-callback"]();return "test-widget"},remove(){}};window.assemblyRatingTurnstileReady();',
        });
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
            updatedAt: now - 1000,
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
          "access-control-allow-origin":
            request.headers().origin === model ? model : main,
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
        if (holdRead && body.operation === "read") {
          holdRead = false;
          await new Promise((resolve) => {
            finishRead = resolve;
          });
        }
        if (holdCast && body.operation === "cast") {
          holdCast = false;
          const accepted = await new Promise((resolve) => {
            finishCast = resolve;
          });
          if (!accepted)
            return route.fulfill({
              headers,
              status: 400,
              json: { status: "invalid" },
            });
        }
        if (holdWrite && body.operation === "write") {
          holdWrite = false;
          const accepted = await new Promise((resolve) => {
            finishWrite = resolve;
          });
          if (!accepted)
            return route.fulfill({
              headers,
              status: 400,
              json: { status: "invalid" },
            });
        }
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
                          resultsVersion: 2,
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
                  recordedAt: now,
                  rating: {
                    registered:
                      !requireVerification || body.operation === "write",
                    score: null,
                    nextVoteAt:
                      body.operation === "write" ? now + 60_000 : null,
                    nextWarningAt:
                      body.operation === "write" ? now + 60_000 : null,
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
    await expectBallotIconWithinFrame(ballot);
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
    await expectBallotIconWithinFrame(warning);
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
      const nativePageRequests = [];
      scene.on("request", (request) => {
        if (
          request.isNavigationRequest() &&
          new URL(request.url()).pathname === panelPath
        )
          nativePageRequests.push(request.url());
      });
      await scene.clock.setFixedTime(now);
      await scene.goto(deputyModel, { waitUntil: "domcontentloaded" });
      await expect(
        scene.getByRole("region", { name: "Топ 5 · Ова недеља" }),
      ).toContainText(deputy.name, { timeout: 45000 });
      holdRead = true;
      await captureNativePaint(scene, "Додели бодове");
      const openRating = scene.getByRole("button", {
        name: "Додели бодове",
        exact: true,
      });
      if (touch) await openRating.tap();
      else await openRating.click();
      const picker = scene.getByRole("dialog", { name: "Додели бодове" });
      await expectNativePaint(scene, false);
      await expect(picker).toBeVisible();
      if (!touch)
        assert.equal(
          await picker.evaluate((element) =>
            parseFloat(getComputedStyle(element).inlineSize),
          ),
          await scene.evaluate(
            () =>
              33 *
              parseFloat(getComputedStyle(document.documentElement).fontSize),
          ),
        );
      const sceneBallot = picker;
      const title = sceneBallot.getByRole("heading", { name: "Додели бодове" });
      await expect(picker.locator("iframe")).toHaveCount(0);
      await expect(title).toHaveCount(1);
      await expect(title).toHaveCSS("text-align", "center");
      await expect(title).toHaveCSS("font-size", "15px");
      await expect(title).toHaveCSS("font-weight", "500");
      holdWrite = true;
      await sceneBallot
        .getByRole("button", { name: "12", exact: true })
        .click();
      await expect(picker).toBeHidden();
      await expect(
        scene.locator(".assembly-selected-rating-activity [data-vote-points]"),
      ).toHaveText("+12");
      await expect(scene.locator(".assembly-artwork-vote-sparks")).toHaveCount(
        1,
      );
      await expect(scene.locator(".assembly-seat-glow")).toHaveCSS(
        "clip-path",
        "none",
      );
      await expect(
        scene.getByRole("img", { name: /Нето поени: 33/ }),
      ).toBeVisible();
      await expect.poll(() => typeof finishRead).toBe("function");
      assert.equal(
        finishWrite,
        undefined,
        "Animation must precede eligibility and submission",
      );
      await scene.screenshot({
        path: fileURLToPath(
          new URL("../../.cache/instant-vote.png", import.meta.url),
        ),
      });
      finishRead();
      await expect.poll(() => typeof finishWrite).toBe("function");
      finishWrite(true);
      await expect(
        scene.locator(".assembly-seat-artwork[data-assembly-voted]"),
      ).toBeVisible();

      await captureNativePaint(scene, "Опомени");
      const openWarning = scene.getByRole("button", {
        name: "Опомени",
        exact: true,
      });
      if (touch) await openWarning.tap();
      else await openWarning.click();
      await expectNativePaint(scene, true);
      assert.deepEqual(
        nativePageRequests,
        [],
        "Native ballots must never load the main site's voting page",
      );
      const warningPicker = scene.getByRole("dialog", {
        name: "Опомена за посланика",
        exact: true,
      });
      const confirmWarning = warningPicker.getByRole("button", {
        name: "Потврди опомену",
      });
      await scene.screenshot({
        path: fileURLToPath(
          new URL(
            touch
              ? "../../.cache/native-warning-touch.png"
              : "../../.cache/native-warning.png",
            import.meta.url,
          ),
        ),
      });
      finishWrite = undefined;
      holdWrite = true;
      await confirmWarning.click();
      await expect(warningPicker).toBeHidden();
      const warningFeedback = scene.locator(
        ".assembly-selected-rating-activity [data-rating-glow='warning'] [data-warning]",
      );
      await expect(warningFeedback).toHaveText("Опомена! (-1)");
      await expect(warningFeedback).toBeVisible();
      await expect(
        scene.getByRole("img", { name: /Нето поени: 32/ }),
      ).toBeVisible();
      await expect.poll(() => typeof finishWrite).toBe("function");
      finishWrite(false);
      await expect(warningPicker).toBeVisible();
      await expect(warningPicker.getByRole("alert")).toContainText(
        "Опомену тренутно није могуће сачувати",
      );
      await expect(warningFeedback).toHaveCount(0);
      await expect(scene.locator(".assembly-seat-portrait")).toHaveAttribute(
        "aria-label",
        /Нето поени: 33/,
      );
      await expect(
        scene.locator(".assembly-seat-artwork[data-assembly-warned]"),
      ).toHaveCount(0);
      await confirmWarning.click();
      await expect(warningPicker).toBeHidden();
      await expect(
        scene.locator(".assembly-seat-artwork[data-assembly-warned]"),
      ).toBeVisible();

      requireVerification = true;
      await scene
        .getByRole("button", { name: "Додели бодове", exact: true })
        .click();
      await picker.getByRole("button", { name: "11", exact: true }).click();
      const verification = picker.getByRole("button", {
        name: "Потврди проверу",
      });
      await expect(verification).toBeVisible();
      await expect(picker.getByText("Чување оцене…")).toHaveCount(0);
      await verification.click();
      await expect(picker).toBeHidden();
      await expect
        .poll(
          () =>
            calls.filter((call) => call.operation === "write").at(-1)
              ?.challenge,
        )
        .toBe("test-token");
      requireVerification = false;

      const rooms = [
        ["hall", "centralni-hol"],
        ["office", "kabinet-predsednika"],
      ];
      async function focusCandidate(view, hash) {
        await view.goto(model + "/skupstina#" + hash);
        await view.getByRole("button", { name: "Табела", exact: true }).click();
        await view
          .getByRole("button", { name: "Пробни кандидат", exact: true })
          .click();
      }
      const marker = scene.locator(".assembly-hall-vote-marker");
      const button = marker.getByRole("button");
      const casts = () => calls.filter((call) => call.operation === "cast");
      for (const [room, hash] of rooms) {
        await focusCandidate(scene, hash);
        const before = casts().length;
        holdCast = true;
        finishCast = undefined;
        await marker
          .getByRole("button", { name: "Гласај", exact: true })
          .click();
        await expect(button).toHaveCount(0);
        await expect(
          scene.locator(".assembly-chamber-rating-activity [data-vote-points]"),
        ).toHaveText("+1");
        const results = scene.getByRole("list", { name: "Кандидати у анкети" });
        await expect(results).toContainText("Гласова: 5");
        await expect.poll(() => typeof finishCast).toBe("function");
        if (room === "office") {
          finishCast(false);
          await expect(results).toContainText("Гласова: 4");
          await expect(
            scene.locator(
              ".assembly-chamber-rating-activity [data-vote-points]",
            ),
          ).toHaveCount(0);
          await marker
            .getByRole("button", { name: "Гласај", exact: true })
            .click();
        } else {
          finishCast(true);
        }
        await expect(button).toHaveText(/Глас је забележен · \d{2}:\d{2}/);
        await expect(button).toBeDisabled();
        await expect(results).toContainText("Гласова: 5");
        assert.equal(casts().length, before + (room === "office" ? 2 : 1));
        assert.equal(casts().at(-1).pollId, room + "-fixture");
      }
      await scene.close();

      ballotOpen = false;
      const closedScene = await context.newPage();
      await closedScene.clock.setFixedTime(now);
      const before = casts().length;
      for (const [, hash] of rooms) {
        const reads = ballotReads;
        await focusCandidate(closedScene, hash);
        await expect.poll(() => ballotReads).toBeGreaterThan(reads);
        await expect(
          closedScene.locator(".assembly-hall-vote-marker button"),
        ).toHaveCount(0);
        await expect(
          closedScene.locator(".assembly-hall-turnstile iframe"),
        ).toBeHidden();
      }
      assert.equal(casts().length, before);
      await closedScene.close();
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
        (touch ? " touch" : "") +
        ": scoring, both room votes, private grades, public standings and blocked-storage fallback passed.",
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
if (
  !process.env.ASSEMBLY_PANEL_BROWSER ||
  process.env.ASSEMBLY_PANEL_BROWSER === "chromium"
)
  await checkBrowser(chromium, true);
