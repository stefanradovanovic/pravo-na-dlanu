// Run against static builds configured for votes-fixture.invalid and polls-fixture.invalid.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";
import { assemblyVotingWeek } from "../../src/lib/assembly-voting-week.ts";

const main = "https://pravonadlanu.com";
const model = "https://3d.pravonadlanu.com";
const fixture = "https://votes-fixture.invalid";
const deputy = { id: "1487", name: "Чупић Александар" };
const panelPath = "/institucije/skupstina/glasanje";
const deputyModel = model + "/skupstina#sala-3d-poslanik-" + deputy.id;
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
  [".json", "application/json"],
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
      "connect-src 'self' https://pravonadlanu.com https://votes-fixture.invalid https://valuable-warbler-786.convex.site https://challenges.cloudflare.com wss://pravonadlanu.com wss://valuable-warbler-786.convex.cloud; frame-src " +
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

async function captureNativePaint(page, label) {
  await page
    .getByRole("button", { name: label, exact: true })
    .evaluate((button) => {
      delete document.documentElement.dataset.nativeBallotPaint;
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
                checking: modal?.textContent.includes("Проверавамо могућност гласања"),
                limited: modal?.textContent.includes("Достигли сте дневни лимит"),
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

async function expectNativePaint(page, state) {
  await page.waitForFunction(
    () => document.documentElement.dataset.nativeBallotPaint,
  );
  const paint = await page.evaluate(() =>
    JSON.parse(document.documentElement.dataset.nativeBallotPaint),
  );
  assert.equal(paint.opacity, "1");
  assert.equal(paint.frames, 0);
  assert.equal(paint.loading, false);
  if (state === "warning") assert.equal(paint.warning, true);
  else {
    assert.equal(paint[state], true);
    assert.equal(paint.scores, 0);
    assert.equal(paint.instruction, false);
  }
  console.log(
    `chromium: ${state} content was ready on the first paint (${Math.round(paint.elapsed)} ms).`,
  );
  await page.evaluate(
    () => delete document.documentElement.dataset.nativeBallotPaint,
  );
}

async function checkMobileActionAlignment(scene, buttons) {
  const chat = scene.getByRole("button", { name: "Отвори разговор" });
  await expect(chat).toBeVisible();
  const chatBounds = await chat.boundingBox();
  for (const button of await buttons.all()) {
    const bounds = await button.boundingBox();
    assert(Math.abs(bounds.y - chatBounds.y) < 1);
    assert(Math.abs(bounds.height - chatBounds.height) < 1);
  }
}

async function checkDeputyActions(scene, touch) {
  const actions = scene.getByRole("group", { name: "Радње за посланика" });
  const buttons = actions.getByRole("button");
  await expect(buttons).toHaveText(["Бодуј", "", "Опомени"]);
  const [vote, warning] = await Promise.all([
    buttons.first().boundingBox(),
    buttons.last().boundingBox(),
  ]);
  assert.equal(warning.y, vote.y);
  assert(vote.x + vote.width < warning.x);
  assert(Math.abs(warning.width - vote.width) < 1);
  const message = buttons.nth(1);
  await expect(message).toHaveAccessibleName("Напиши поруку посланику");
  await expect(message).toBeEnabled();
  const messageBounds = await message.boundingBox();
  assert.equal(messageBounds.y, vote.y);
  assert(vote.x + vote.width < messageBounds.x);
  assert(messageBounds.x + messageBounds.width < warning.x);
  if (touch) await checkMobileActionAlignment(scene, buttons);
  return actions.boundingBox();
}

async function checkReleaseRefresh(browser) {
  const { version: installed } = JSON.parse(
    await readFile(new URL("./out/assembly-release.json", import.meta.url), "utf8"),
  );
  if (!installed) return;

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  let deployed = installed;
  let checks = 0;
  let navigations = 0;
  try {
    await page.clock.install({ time: now });
    await context.routeWebSocket("**", () => {});
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      return url.origin === model ? serveFixtureSite(route, url) : route.abort();
    });
    await page.route(model + "/api/assembly-time", (route) =>
      route.fulfill({
        json: { now, schedule: { on: 0, start: 480, end: 1320, paused: true } },
      }),
    );
    await page.route(model + "/assembly-release.json", (route) => {
      checks++;
      return route.fulfill({ json: { version: deployed } });
    });
    await page.goto(deputyModel);
    await expect.poll(() => checks).toBeGreaterThan(0);
    const chat = page.getByRole("button", { name: "Отвори разговор" });
    await chat.tap();
    await expect(page.locator(".chat-panel[data-open]")).toBeVisible();
    page.on("request", (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame())
        navigations++;
    });

    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    const checksWhileHidden = checks;
    deployed = installed + "/next";
    await page.clock.fastForward(60_001);
    assert.equal(checks, checksWhileHidden);
    await page.evaluate(() => {
      Reflect.deleteProperty(document, "hidden");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(() => checks).toBeGreaterThan(checksWhileHidden);
    await expect(page.locator(".chat-panel[data-open]")).toBeVisible();
    assert.equal(navigations, 0);

    await page.keyboard.press("Escape");
    await expect(chat).toBeVisible();
    await page.clock.fastForward(11_000);
    const refreshed = page.waitForEvent("framenavigated", {
      timeout: 10_000,
      predicate: (frame) => frame === page.mainFrame(),
    });
    await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
    await refreshed;
    await expect(chat).toBeVisible();
    assert.equal(page.url(), deputyModel);
    assert.equal(navigations, 1);
    console.log("chromium touch: a resumed tab updated once the chat was closed.");
  } finally {
    await context.close();
  }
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
  let holdRead = true;
  let exhausted = false;
  let finishRead;
  let requireVerification = false;
  try {
    if (touch) await checkReleaseRefresh(browser);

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
      (socket) =>
        replyToPollSubscriptions(socket, () => {
          ballotReads++;
          return ballotOpen;
        }),
    );
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      assert.notEqual(
        url.pathname,
        panelPath,
        "3D must not load main-site voting pages",
      );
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
          "Every native form must reuse the existing voter identity",
        );
        assert.equal(request.headers().origin, model);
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
                    vote: exhausted ? 0 : 9,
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
    await page.goto(main + "/institucije/skupstina", {
      waitUntil: "domcontentloaded",
    });
    await expect(
      page
        .getByRole("heading", { name: "Народни посланици", exact: true })
        .first(),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Бодуј|Опомени|Моје оцене/ }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Табела", exact: true }),
    ).toHaveCount(0);
    const defaultNickname = touch ? "Гост" : "Мина";
    const savedNickname = touch ? defaultNickname : "Грађанин";
    if (!touch) {
      await page.addInitScript((origin) => {
        if (location.origin === origin) localStorage.setItem("chat-name", "Мина");
      }, model);
    }
    let previousMessageRequest;
    let historyAttempts = 0;
    const savedEarlier = {
      id: crypto.randomUUID(),
      nickname: "Мина",
      text: "Раније сачувана порука.",
      sentAt: now - 86_400_000,
    };
    await page.route(main + "/api/assembly-deputy-message", (route) => {
      const headers = {
        "Access-Control-Allow-Origin": model,
        "Access-Control-Allow-Methods": "POST",
        "Access-Control-Allow-Headers": "Content-Type",
      };
      const request = route.request();
      if (request.method() === "OPTIONS")
        return route.fulfill({ status: 204, headers });
      const input = request.postDataJSON();
      assert.equal(input.memberId, deputy.id);
      assert.equal(input.credential, input.operation === "history" ? undefined : credential);
      const resetsAt = now + 86_400_000;
      const counts = { remaining: 10, total: 1, resetsAt };
      if (input.operation === "allowance")
        return route.fulfill({ headers, json: { status: "allowance", ...counts } });
      if (input.operation === "history") {
        if (input.before === "older")
          return route.fulfill({
            headers,
            json: {
              status: "history",
              messages: [{
                id: "older",
                nickname: "Никола",
                text: "Порука другог посетиоца.",
                sentAt: savedEarlier.sentAt - 1,
              }],
            },
          });
        if (++historyAttempts <= (touch ? 2 : 1))
          return route.fulfill({ status: 503, headers, json: { status: "unavailable" } });
        return route.fulfill({
          headers,
          json: { status: "history", next: "older", messages: [savedEarlier] },
        });
      }
      assert.equal(input.nickname, savedNickname);
      if (!previousMessageRequest) {
        previousMessageRequest = input.requestId;
        return route.fulfill({ status: 503, headers, json: { status: "unavailable" } });
      }
      assert.equal(input.requestId, previousMessageRequest);
      return route.fulfill({
        headers,
        json: {
          status: "accepted",
          remaining: 9,
          total: 2,
          resetsAt,
          contactedToday: true,
          message: {
            id: input.requestId,
            nickname: savedNickname,
            text: input.message,
            sentAt: now,
          },
        },
      });
    });
    await page.route(model + "/api/assembly-time", (route) =>
      route.fulfill({
        json: {
          now,
          schedule: {
            on: Date.UTC(2026, 11, 8, 23),
            start: 480,
            end: 1320,
            paused: true,
          },
        },
      }),
    );
    await page.goto(deputyModel, { waitUntil: "domcontentloaded" });
    await expect(
      page.getByText(/Гласање.*привремено паузирано/).first(),
    ).toBeAttached();
    const closedActions = page.getByRole("group", { name: "Радње за посланика" });
    const closedButtons = closedActions.getByRole("button");
    await expect(closedButtons).toHaveCount(1);
    await expect(closedButtons).toHaveAccessibleDescription("Укупно порука посланику: 1");
    const messageLabel = closedButtons.locator(".assembly-deputy-message-label");
    if (touch) await expect(messageLabel).toBeHidden();
    else await expect(messageLabel).toBeVisible();
    await expect(closedButtons).toHaveAccessibleName("Порука посланику");
    await expect(closedButtons).toBeEnabled();
    if (touch) await checkMobileActionAlignment(page, closedButtons);
    await expect(page.locator("[data-assembly-rating-dialog]")).toHaveCount(0);
    const [message, portrait] = await Promise.all([
      closedButtons.boundingBox(),
      page.locator(".assembly-seat-portrait").boundingBox(),
    ]);
    assert(Math.abs(message.width - (portrait.width * 184) / 192) < 1);
    await closedButtons.click();
    const messageCard = page.getByRole("dialog", { name: deputy.name, exact: true });
    if (touch) {
      await expect(messageCard.getByRole("alert")).toHaveText("Поруке нису учитане.", {
        timeout: 15000,
      });
      await messageCard.getByRole("button", { name: "Покушајте поново" }).tap();
    }
    await expect(messageCard.getByRole("log")).toContainText(savedEarlier.text, {
      timeout: 15000,
    });
    assert.equal(historyAttempts, touch ? 3 : 2);
    await messageCard.getByRole("button", { name: "Старије поруке" }).click();
    await expect(messageCard.getByRole("article")).toContainText([
      "Порука другог посетиоца.", savedEarlier.text,
    ]);
    await expect(messageCard.getByRole("button", { name: "Старије поруке" })).toHaveCount(0);
    const openComposer = messageCard.getByRole("button", { name: "Пошаљи поруку", exact: true });
    await expect(messageCard.getByRole("textbox")).toHaveCount(0);
    if (touch) await openComposer.tap();
    else await openComposer.click();
    const composer = page.getByRole("dialog", { name: "Пошаљи поруку", exact: true });
    await expect(composer).toContainText("Сви посетиоци ће видети ваш надимак и поруку");
    await expect(composer).toContainText(deputy.name);
    const messageText = composer.getByRole("textbox", { name: "Текст поруке" });
    if (touch) await messageText.tap();
    else await messageText.click();
    await expect(messageText).toHaveAttribute("placeholder", "Текст поруке");
    const sendMessage = composer.getByRole("button", { name: "Пошаљи" });
    await expect(sendMessage).toHaveCSS("min-height", touch ? "28px" : "32px");
    await expect(sendMessage).toBeDisabled();
    const nicknameInput = composer.getByRole("textbox", { name: "Надимак" });
    await expect(nicknameInput).toHaveValue(defaultNickname);
    await expect(nicknameInput).toHaveAttribute("placeholder", "Гост");
    await messageText.fill("Пробна порука.");
    if (!touch) {
      await nicknameInput.fill("!");
      await expect(nicknameInput).toHaveAttribute("aria-invalid", "true");
      await expect(sendMessage).toBeDisabled();
      await nicknameInput.fill(savedNickname);
    }
    await sendMessage.click();
    await expect(composer.getByRole("alert")).toHaveText(
      "Порука није сачувана. Покушајте поново.",
    );
    await expect(messageText).toHaveValue("Пробна порука.");
    await page.keyboard.press("Escape");
    await expect(composer).toBeHidden();
    await expect(openComposer).toBeFocused();
    await expect(page.locator(".assembly-deputy-card-trigger")).toHaveAttribute(
      "data-release-refresh-blocked",
      "true",
    );
    await openComposer.click();
    await expect(messageText).toHaveValue("Пробна порука.");
    await expect(nicknameInput).toHaveValue(savedNickname);
    await sendMessage.click();
    await expect(composer).toBeHidden();
    await expect(messageCard.getByRole("log")).toContainText("Пробна порука.");
    await expect(messageCard.getByRole("log")).toContainText(savedNickname);
    await expect(openComposer).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(messageCard).toBeHidden();
    await expect(closedButtons).toBeFocused();
    await expect(closedButtons).toHaveAccessibleDescription("Укупно порука посланику: 2");

    // The message service can still serve history when the voting clock is down.
    await page.route(model + "/api/assembly-time", (route) => route.abort());
    await page.reload({ waitUntil: "domcontentloaded" });
    const portraitButton = page.getByRole("button", { name: `Окрени картицу: ${deputy.name}` });
    await portraitButton.press("Enter");
    await expect(messageCard.getByRole("log")).toContainText(savedEarlier.text, {
      timeout: 15000,
    });
    await expect(openComposer).toBeVisible();

    const savedText = messageCard.getByText(savedEarlier.text);
    if (touch) await savedText.tap();
    else await savedText.click();
    await expect(messageCard).toBeHidden();
    await expect(portraitButton).toBeFocused();
    if (touch) await portraitButton.tap();
    else await portraitButton.click();
    await expect(openComposer).toBeVisible();

    // A confirmed dashboard setting takes precedence over the fallback.
    await page.route(model + "/api/assembly-time", (route) =>
      route.fulfill({
        json: {
          now,
          schedule: { on: 0, start: 480, end: 1320, paused: true },
          deputyMessagesEnabled: false,
        },
      }),
    );
    await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
    await expect(messageCard).toBeVisible();
    await expect(messageCard.getByRole("log")).toHaveCount(0);
    await expect(openComposer).toHaveCount(0);
    if (touch) await messageCard.tap();
    else await messageCard.click();
    await expect(messageCard).toBeHidden();
    await expect(portraitButton).toBeFocused();
    await page.close();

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
    const compactActions = await checkDeputyActions(scene, touch);
    const card = await scene.locator(".assembly-seat-portrait").boundingBox();
    if (touch) {
      assert(compactActions.width > card.width * 184 / 192);
    }
    const flipCard = scene.getByRole("button", { name: `Окрени картицу: ${deputy.name}` });
    await flipCard.press("Enter");
    const cardBack = scene.getByRole("dialog", { name: deputy.name, exact: true });
    await expect(cardBack).toBeVisible();
    await expect(cardBack.getByRole("button", { name: "Пошаљи поруку", exact: true })).toBeVisible();
    const enlarged = await cardBack.boundingBox();
    const viewport = scene.viewportSize();
    assert(enlarged.width > card.width);
    assert(Math.abs(enlarged.x + enlarged.width / 2 - viewport.width / 2) < 1);
    assert(Math.abs(enlarged.y + enlarged.height / 2 - viewport.height / 2) < 1);
    await scene.keyboard.press("Escape");
    await expect(cardBack).toBeHidden();
    await expect(flipCard).toBeFocused();
    await checkDeputyActions(scene, touch);
    await captureNativePaint(scene, "Бодуј");
    const openRating = scene.getByRole("button", {
      name: "Бодуј",
      exact: true,
    });
    if (touch) await openRating.tap();
    else await openRating.click();
    const picker = scene.getByRole("dialog", { name: "Додели бодове" });
    await expectNativePaint(scene, "checking");
    await expect.poll(() => typeof finishRead).toBe("function");
    finishRead();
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
    await expect(title).toHaveCSS("font-size", touch ? "14px" : "16px");
    await expect(title).toHaveCSS("font-weight", "500");
    await expect(picker.locator(".assembly-rating-score")).toHaveCount(12);
    holdWrite = true;
    await sceneBallot.getByRole("button", { name: "12", exact: true }).click();
    await expect(picker).toBeHidden();
    await expect(
      scene.locator(".assembly-selected-rating-activity [data-vote-points]"),
    ).toHaveText("+12");
    await expect(scene.locator(".assembly-seat-glow")).toHaveCSS(
      "clip-path",
      "none",
    );
    await expect(
      scene.getByRole("img", { name: /Нето поени: 33/ }),
    ).toBeVisible();
    await scene.screenshot({
      path: fileURLToPath(
        new URL("../../.cache/instant-vote.png", import.meta.url),
      ),
    });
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
    await expectNativePaint(scene, "warning");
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
      .getByRole("button", { name: "Бодуј", exact: true })
      .click();
    await picker.getByRole("button", { name: "11", exact: true }).click();
    const verification = picker.getByRole("button", {
      name: "Потврди проверу",
    });
    await expect(verification).toBeVisible();
    await expect(picker.getByText("Чување оцене…")).toHaveCount(0);
    exhausted = true;
    holdRead = true;
    finishRead = undefined;
    await verification.click();
    await expect(picker).toBeHidden();
    await expect
      .poll(
        () =>
          calls.filter((call) => call.operation === "write").at(-1)?.challenge,
      )
      .toBe("test-token");
    await captureNativePaint(scene, "Бодуј");
    await openRating.click();
    await expectNativePaint(scene, "limited");
    await expect.poll(() => typeof finishRead).toBe("function");
    await expect(picker.getByRole("alert")).toContainText("Достигли сте дневни лимит");
    await expect(picker.getByRole("toolbar")).toHaveCount(0);
    finishRead();
    await scene.keyboard.press("Escape");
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
      await marker.getByRole("button", { name: "Гласај", exact: true }).click();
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
          scene.locator(".assembly-chamber-rating-activity [data-vote-points]"),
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
      await closedScene.goto(model + "/skupstina#" + hash);
      if (hash === rooms[0][1])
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
    const grades = await context.newPage();
    await grades.clock.setFixedTime(now);
    await grades.goto(deputyModel);
    await grades.getByRole("button", { name: "Табела", exact: true }).click();
    await grades.getByRole("tab", { name: "Моје оцене" }).click();
    await expect(
      grades.getByRole("table", { name: "Поени од 12 до 1" }),
    ).toContainText(deputy.name);
    await expect(
      grades.getByRole("link", { name: deputy.name }).last(),
    ).toHaveAttribute("href", "/skupstina#sala-3d-poslanik-" + deputy.id);
    await expect(grades.locator('iframe[src*="/glasanje"]')).toHaveCount(0);
    const stored = await grades.evaluate(() =>
      localStorage.getItem("assembly-rating-guest"),
    );
    assert.equal(stored, credential);
    await grades.close();
    const restricted = await browser.newContext();
    await restricted.addInitScript(() =>
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new DOMException("Blocked", "SecurityError");
        },
      }),
    );
    await restricted.route("**/api/assembly-time", (r) =>
      r.fulfill({
        json: {
          now,
          schedule: {
            on: Date.UTC(2026, 11, 8, 23),
            start: 480,
            end: 1320,
            paused: false,
          },
        },
      }),
    );
    await restricted.route("**/api/assembly-results**", (r) =>
      r.fulfill({
        json: {
          term: 15,
          weekStart: week,
          firstWeek: week,
          updatedAt: now,
          totals: [],
          profiles: [],
          archived: false,
          intervalMinutes: 10,
        },
      }),
    );
    await restricted.routeWebSocket("**", () => {});
    let restrictedWrites = 0;
    await restricted.route("https://votes-fixture.invalid/**", (r) => {
      restrictedWrites++;
      return r.abort();
    });
    await restricted.route(model + "/**", (r) => {
      const u = new URL(r.request().url());
      if (u.pathname.startsWith("/api/")) return r.fallback();
      return serveFixtureSite(r, u);
    });
    const blocked = await restricted.newPage();
    await blocked.clock.setFixedTime(now);
    await blocked.goto(deputyModel);
    await blocked
      .getByRole("button", { name: "Бодуј", exact: true })
      .click();
    const blockedDialog = blocked.getByRole("dialog", {
      name: "Додели бодове",
    });
    await expect(blockedDialog.getByRole("toolbar")).toHaveCount(0);
    await expect(blockedDialog.getByRole("alert")).toContainText(
      "Подаци о гласању тренутно нису доступни",
    );
    assert.equal(restrictedWrites, 0);
    await restricted.close();
    console.log(
      engine.name() +
        (touch ? " touch" : "") +
        ": native ballots, both rooms, private grades, identity and blocked storage passed.",
    );
  } finally {
    await browser.close();
  }
}
for (const engine of [chromium]) await checkBrowser(engine);
await checkBrowser(chromium, true);
