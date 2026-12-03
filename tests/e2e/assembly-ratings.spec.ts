import {
  expect,
  test,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { randomUUID } from "node:crypto";
import directory from "../../content/assembly-directory.json" with { type: "json" };
import { assemblyVotingPaused, type RatingRequest } from "../../convex/ratingContract";
import { assemblyVotingWeek } from "../../src/lib/assembly-voting-week";
import {
  isPresidingOfficer,
  presidingIds,
} from "../../src/lib/assembly-presidium";

const localBackend = process.env.ASSEMBLY_RATINGS_E2E_URL;
const assemblyPath = "/institucije/skupstina";
const defaultDeputy = directory.members.find(({ id }) => id === "1572")!;
const dummyChallenge = "XXXX.DUMMY.TOKEN.XXXX";
const fixtureNetworkHeader = "x-assembly-rating-fixture-network";

test.skip(assemblyVotingPaused, "Voting is paused.");
test.skip(!localBackend, "Requires the local Convex and Turnstile test setup.");

function sendRating(
  request: APIRequestContext,
  endpoint: URL,
  origin: string,
  data: RatingRequest,
  network = data.credential,
) {
  return request.post(endpoint.href, {
    headers: { Origin: origin, [fixtureNetworkHeader]: network },
    data,
  });
}

async function routeGuestRequests(page: Page, endpoint: URL, network?: string) {
  await page.route(endpoint.href, async (route) => {
    const request = route.request();
    if (request.method() !== "POST") {
      return route.fallback();
    }
    const response = await route.fetch({
      headers: {
        ...request.headers(),
        [fixtureNetworkHeader]: network ?? request.postDataJSON().credential,
      },
    });
    await route.fulfill({ response });
  });
}

async function deputiesWithActivity(table: Locator) {
  const ids = await table.locator("tbody tr").evaluateAll((rows) =>
    rows.flatMap((row) => {
      const [, , , warnings, , ratings] = row.querySelectorAll("td");
      const link = row.querySelector("a");
      return link &&
        (ratings.textContent !== "0" ||
          Number.parseInt(warnings.textContent, 10) > 0)
        ? [link.hash.replace("#poslanik-", "")]
        : [];
    }),
  );
  return new Set(ids);
}

type AgentTool = { name: string; execute(input: object): Promise<unknown> };
type AgentTestWindow = Window & { ratingTestTools?: Map<string, AgentTool> };

async function selectDeputy(page: Page, deputy = defaultDeputy) {
  const map = page.getByRole("region", { name: "Распоред у Великој сали" });
  await expect(map.locator(".member-map-viewport")).toBeVisible();
  const seat = map.locator(`input[type="radio"][value="${deputy.id}"]`);
  await seat.locator("..").click();
  const seatView = page.getByRole("dialog", { name: "Поглед са седишта" });
  if (await seatView.isVisible()) {
    await seatView.getByRole("button", { name: "Назад на мапу" }).click();
  }
  await expect(seat).toBeChecked();
  await expect(page.getByRole("region", { name: deputy.name })).toBeVisible();
}

async function openRating(page: Page, deputy = defaultDeputy) {
  await selectDeputy(page, deputy);
  await page.getByRole("button", { name: "Оцените рад" }).click();
  const dialog = page.getByRole("dialog", { name: "Оцена рада", exact: true });
  await expect(dialog).toHaveAccessibleDescription(deputy.name);
  return dialog;
}

test("the ranking switches between archived results and the live week", async ({
  baseURL,
  page,
  request,
}) => {
  const endpoint = new URL("/assembly-ratings", localBackend);
  const origin = new URL(baseURL!).origin;
  const { startsAt, endsAt } = assemblyVotingWeek(Date.now());
  await page.goto(assemblyPath + "/rang-lista");
  const table = page.getByRole("table");
  await expect(table).toBeVisible();
  const activeDeputies = await deputiesWithActivity(table);
  const deputy = directory.members.find(({ id }) => !activeDeputies.has(id))!;
  const target = {
    term: directory.term,
    memberId: deputy.id,
    credential: randomUUID(),
    operation: "write",
  } as const;

  try {
    const result = await sendRating(request, endpoint, origin, {
      ...target,
      score: 7,
      challenge: dummyChallenge,
    });
    expect(result.ok()).toBe(true);
    await page.clock.setFixedTime(new Date(endsAt));
    await page.reload();
    const period = page.getByRole("combobox", { name: "Период гласања" });
    const row = table.getByRole("row").filter({
      has: page.getByRole("link", { name: deputy.name, exact: true }),
    });
    await expect(period).toHaveText("Текућа недеља");
    await expect(row.getByRole("cell").last()).toHaveText("0");

    await period.click();
    await expect(
      page.getByRole("option", { name: "Пре недељних ресетовања" }),
    ).toHaveCount(0);
    const weekLabel = new Intl.DateTimeFormat("sr-Cyrl-RS", {
      timeZone: "Europe/Belgrade",
      dateStyle: "medium",
    }).formatRange(startsAt, endsAt - 1);
    await page.getByRole("option", { name: weekLabel, exact: true }).click();
    await expect(row.getByRole("cell").last()).toHaveText("1");
    await expect(row.getByRole("cell").nth(1)).toHaveText("7");

    await period.click();
    await page.getByRole("option", { name: "Текућа недеља" }).click();
    await expect(row.getByRole("cell").last()).toHaveText("0");
  } finally {
    await sendRating(request, endpoint, origin, { ...target, score: null });
  }
});

test("the ranking column headings stay visible while rows scroll", async ({
  page,
}) => {
  async function checkHeader(scroller: Locator) {
    await expect(scroller).toHaveAttribute("tabindex", "0");
    const position = await scroller.evaluate((element) => {
      element.scrollTop = 240;
      const top = element.getBoundingClientRect().top;
      return {
        offset: element.scrollTop,
        headers: [...element.querySelectorAll("thead th")].map(
          (heading) => heading.getBoundingClientRect().top - top,
        ),
      };
    });
    expect(position.offset).toBeGreaterThan(0);
    expect(position.headers).toHaveLength(7);
    for (const top of position.headers) expect(top).toBeCloseTo(0, 0);
  }

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(assemblyPath + "/rang-lista");
  await checkHeader(page.getByRole("region", { name: "Табела ранг-листе" }));

  await page.goto(assemblyPath + "#mapa-poslanika");
  await page.getByRole("button", { name: "Скупштина у 3Д" }).click();
  await page.getByRole("button", { name: "Ранг-листа", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Ранг-листа", exact: true });
  await checkHeader(panel.getByRole("region", { name: "Табела ранг-листе" }));
});

test("ratings and warnings have separate 24-hour cooldowns capped at the weekly reset", async ({
  baseURL,
  page,
  request,
}) => {
  const endpoint = new URL("/assembly-ratings", localBackend);
  expect(endpoint.hostname).toBe("127.0.0.1");
  const origin = new URL(baseURL!).origin;
  const [firstDeputy, secondDeputy] = directory.members.filter(
    ({ id }) => !isPresidingOfficer(directory.term, id),
  );
  const firstGuest = randomUUID();
  const secondGuest = randomUUID();
  const thirdGuest = randomUUID();
  const write = (
    credential: string,
    memberId: string,
    score: number | "warning" | null,
    challenge?: string,
    network?: string,
  ) =>
    sendRating(
      request,
      endpoint,
      origin,
      {
        operation: "write",
        term: directory.term,
        credential,
        memberId,
        score,
        challenge,
      },
      network,
    );

  try {
    const startedAt = Date.now();
    const first = await write(firstGuest, firstDeputy.id, 7, dummyChallenge);
    expect(first.status()).toBe(200);
    const { rating } = await first.json();
    const dayMs = 24 * 60 * 60 * 1_000;
    const { endsAt } = assemblyVotingWeek(startedAt);
    const expiry = (time: number) => Math.min(time + dayMs, endsAt);
    expect(rating.nextVoteAt).toBeGreaterThanOrEqual(expiry(startedAt));
    expect(rating.nextVoteAt).toBeLessThanOrEqual(expiry(Date.now()));

    const sameBrowser = await write(
      firstGuest,
      firstDeputy.id,
      8,
      undefined,
      thirdGuest,
    );
    expect(await sameBrowser.json()).toMatchObject({
      status: "cooldown",
      nextVoteAt: rating.nextVoteAt,
    });

    const warningStartedAt = Date.now();
    const warning = await write(firstGuest, firstDeputy.id, "warning");
    expect(warning.status()).toBe(200);
    const { rating: warned } = await warning.json();
    expect(warned.score).toBe(7);
    expect(warned.nextVoteAt).toBe(rating.nextVoteAt);
    expect(warned.nextWarningAt).toBeGreaterThanOrEqual(expiry(warningStartedAt));
    expect(warned.nextWarningAt).toBeLessThanOrEqual(expiry(Date.now()));

    const repeatWarning = await write(
      firstGuest,
      firstDeputy.id,
      "warning",
      undefined,
      thirdGuest,
    );
    expect(await repeatWarning.json()).toMatchObject({
      status: "cooldown",
      nextVoteAt: warned.nextWarningAt,
    });

    const second = await write(
      secondGuest,
      secondDeputy.id,
      8,
      dummyChallenge,
      firstGuest,
    );
    expect(second.status()).toBe(200);
    expect(
      (
        await write(
          secondGuest,
          secondDeputy.id,
          "warning",
          undefined,
          firstGuest,
        )
      ).status(),
    ).toBe(200);
    expect((await write(firstGuest, firstDeputy.id, null)).status()).toBe(200);

    const sameNetwork = await write(
      secondGuest,
      firstDeputy.id,
      8,
      undefined,
      firstGuest,
    );
    expect(sameNetwork.status()).toBe(429);
    expect(Number(sameNetwork.headers()["retry-after"])).toBeGreaterThan(
      (rating.nextVoteAt - Date.now()) / 1_000 - 1,
    );
    expect(await sameNetwork.json()).toMatchObject({
      status: "network-cooldown",
      nextVoteAt: rating.nextVoteAt,
    });
    const sameWarningNetwork = await write(
      secondGuest,
      firstDeputy.id,
      "warning",
      undefined,
      firstGuest,
    );
    expect(sameWarningNetwork.status()).toBe(429);
    expect(Number(sameWarningNetwork.headers()["retry-after"])).toBeGreaterThan(
      (warned.nextWarningAt - Date.now()) / 1_000 - 1,
    );
    expect(await sameWarningNetwork.json()).toMatchObject({
      status: "network-cooldown",
      nextVoteAt: warned.nextWarningAt,
    });

    const submitted: RatingRequest[] = [];
    page.on("request", (request) => {
      if (request.url() !== endpoint.href || request.method() !== "POST")
        return;
      const data = request.postDataJSON() as RatingRequest;
      if (data.operation === "write") submitted.push(data);
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await routeGuestRequests(page, endpoint, firstGuest);
    await page.goto(assemblyPath);
    const dialog = await openRating(page, firstDeputy);
    await expect(dialog.getByRole("alert")).toContainText(
      "Са ове мреже је већ забележен глас.",
    );
    await expect(dialog.getByRole("toolbar")).toHaveCount(0);
    await page.goto(assemblyPath);
    await page
      .locator(`#poslanik-${firstDeputy.id}`)
      .getByRole("link")
      .press("Enter");
    await page
      .getByRole("button", { name: "Поглед са седишта: " + firstDeputy.name })
      .click();
    const seatView = page.getByRole("dialog", {
      name: "Поглед са седишта",
      exact: true,
    });
    await seatView
      .getByRole("button", { name: "Изреци опомену", exact: true })
      .click({ timeout: 10_000 });
    const warningDialog = page.getByRole("dialog", {
      name: "Опомена за посланика",
      exact: true,
    });
    await expect(warningDialog.getByRole("alert")).toContainText(
      "Са ове мреже је већ забележена опомена.",
    );
    await expect(
      warningDialog.getByRole("button", { name: "Потврди опомену" }),
    ).toHaveCount(0);
    expect(submitted).toHaveLength(0);
    expect(
      await page.evaluate(() => localStorage.getItem("assembly-rating-guest")),
    ).toBeNull();

    const otherNetwork = await write(
      thirdGuest,
      firstDeputy.id,
      9,
      dummyChallenge,
    );
    expect(otherNetwork.status()).toBe(200);
    expect((await write(thirdGuest, firstDeputy.id, "warning")).status()).toBe(
      200,
    );
  } finally {
    await Promise.all([
      write(firstGuest, firstDeputy.id, null),
      write(secondGuest, secondDeputy.id, null, undefined, firstGuest),
      write(thirdGuest, firstDeputy.id, null),
    ]);
  }
});

test("the cooldown counts down while the rating dialog stays open", async ({
  page,
}) => {
  const endpoint = new URL("/assembly-ratings", localBackend);
  await page.clock.install();
  await page.route(endpoint.href, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    expect(route.request().postDataJSON()).toMatchObject({
      operation: "read",
      cooldownFor: "vote",
    });
    await route.fulfill({
      json: {
        status: "ok",
        rating: {
          registered: false,
          score: null,
          nextVoteAt: null,
          nextWarningAt: null,
        },
        cooldown: { source: "network", remainingMs: 61 * 60_000 },
      },
    });
  });

  await page.goto(assemblyPath);
  const dialog = await openRating(page);
  await expect(dialog.getByRole("alert")).toContainText("за 1 сат и 1 минут");
  await expect(dialog.getByRole("toolbar")).toHaveCount(0);

  await page.clock.fastForward(60_100);
  await expect(dialog.getByRole("alert")).toContainText(/за 1 сат\.$/);
  await page.clock.fastForward(60 * 60_000);
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(dialog.getByRole("toolbar").getByRole("button")).toHaveCount(11);
});

test("the outlined rating squares are discoverable and arrows move focus without voting", async ({
  page,
}) => {
  await routeGuestRequests(page, new URL("/assembly-ratings", localBackend));
  await page.addInitScript(() => {
    const tools = new Map<string, AgentTool>();
    (window as AgentTestWindow).ratingTestTools = tools;
    Object.defineProperty(document, "modelContext", {
      value: {
        async registerTool(tool: AgentTool) {
          tools.set(tool.name, tool);
        },
        unregisterTool(name: string) {
          tools.delete(name);
        },
      },
    });
  });
  await page.goto(assemblyPath);
  const dialog = await openRating(page);
  const scores = dialog.getByRole("toolbar", { name: "Оцена од 0 до 10" });
  await expect(scores.getByRole("button")).toHaveCount(11);
  const number = scores.getByRole("button", { name: "5", exact: true });
  const bounds = (await number.boundingBox())!;
  expect(bounds.width).toBeCloseTo(bounds.height, 0);
  await expect(number).toHaveCSS("border-radius", "6px");
  await expect(number).toHaveCSS("border-top-width", "1px");
  const snapshot = await page.evaluate(async () => {
    const tools = (window as AgentTestWindow).ratingTestTools;
    if (!tools) throw new Error("The test UI agent bridge did not register.");
    return tools.get("snapshot")?.execute({});
  });
  expect(snapshot).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        component: "toolbar",
        label: "Оцена од 0 до 10",
        buttons: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"],
      }),
    ]),
  );
  const focused = scores.getByRole("button", { name: "0", exact: true });
  await focused.press("ArrowRight");
  const next = scores.getByRole("button", { name: "1", exact: true });
  await expect(next).toBeEnabled();
  await expect(next).toBeFocused();
  await next.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Оцените рад" })).toBeFocused();
});

test("choosing a score shows confirmation before the save completes and rolls back on failure", async ({
  page,
  hasTouch,
}) => {
  const endpoint = new URL("/assembly-ratings", localBackend);
  const credential = randomUUID();
  const releaseWrite = Promise.withResolvers<void>();
  const submittedScores: number[] = [];
  await page.addInitScript((value) => {
    localStorage.setItem("assembly-rating-guest", value);
  }, credential);
  await page.route(endpoint.href, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const request = route.request().postDataJSON();
    if (request.operation === "write") {
      submittedScores.push(request.score);
      if (submittedScores.length === 1) {
        await releaseWrite.promise;
        return route.fulfill({ status: 503, json: { status: "unavailable" } });
      }
    }
    return route.fulfill({
      json: {
        status: "ok",
        rating: { registered: true, score: null, nextVoteAt: null },
      },
    });
  });

  await page.goto(assemblyPath);
  const dialog = await openRating(page);
  const score = dialog.getByRole("button", { name: "0", exact: true });
  const selectScore = () => (hasTouch ? score.tap() : score.press("Enter"));
  await expect(score).toBeEnabled();
  await selectScore();

  const confirmation = page.getByRole("heading", {
    name: "Ваш глас је забележен.",
  });
  try {
    await expect(confirmation).toBeVisible({ timeout: 2_000 });
    await expect(score).toBeHidden();
  } finally {
    releaseWrite.resolve();
  }

  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(confirmation).toBeHidden();
  await expect(score).toBeEnabled();
  await selectScore();
  await expect(page.locator('[data-rating-feedback="saved"]')).toBeVisible();
  expect(submittedScores).toEqual([0, 0]);
});

test("homepage, Assembly and ranking share live vote totals", async ({
  browser,
  page,
  request,
  baseURL,
  hasTouch,
}) => {
  const endpoint = new URL("/assembly-ratings", localBackend);
  const origin = new URL(baseURL!).origin;
  expect(endpoint.hostname).toBe("127.0.0.1");
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  await routeGuestRequests(page, endpoint);

  const observer = await browser.newContext({ baseURL });
  const rankingPage = await observer.newPage();
  await rankingPage.goto(assemblyPath);
  await rankingPage
    .getByRole("region", { name: "Распоред у Великој сали" })
    .getByRole("link", { name: "Ранг-листа", exact: true })
    .click();
  await expect(rankingPage).toHaveURL(`${assemblyPath}/rang-lista`);
  const ranking = rankingPage.getByRole("table", {
    name: "Ранг-листа по нето поенима",
  });
  await expect(ranking.locator("tbody tr")).toHaveCount(
    directory.members.length,
  );
  const activeDeputyIds = await deputiesWithActivity(ranking);
  const [deputy, otherDeputy] = directory.members.filter(
    ({ id }) => !activeDeputyIds.has(id),
  );
  expect(
    deputy && otherDeputy,
    "The voting fixture needs two unrated deputies.",
  ).toBeTruthy();
  const rowFor = (memberId: string) =>
    ranking.getByRole("row").filter({
      has: rankingPage.locator(`a[href$="#poslanik-${memberId}"]`),
    });
  const deputyRow = rowFor(deputy.id);
  const otherRow = rowFor(otherDeputy.id);
  const deputyTotals = deputyRow.locator("td:nth-child(n+3)");
  const otherTotals = otherRow.locator("td:nth-child(n+3)");
  const rankOf = async (row: Locator) =>
    Number(await row.getByRole("cell").first().textContent());

  const fixtureCredentials: string[] = Array.from({ length: 9 }, () =>
    randomUUID(),
  );
  const extraRankingCredentials = [randomUUID(), randomUUID()];
  const zeroRatingCredential = randomUUID();
  let visitorCredential: string | undefined;
  async function write(
    credential: string,
    score: number | "warning" | null,
    challenge?: string,
    memberId = deputy.id,
  ) {
    return sendRating(request, endpoint, origin, {
      operation: "write",
      credential,
      memberId,
      term: directory.term,
      score,
      challenge,
    });
  }

  await page.goto("/");
  const visitor = await openRating(page, deputy);
  const observerPage = await observer.newPage();
  await observerPage.goto(assemblyPath);
  await selectDeputy(observerPage, deputy);
  const assemblyResults = observerPage.getByText(/^Укупно поена:/);
  const homepageResults = page.getByText(/^Укупно поена:/);
  const scoreOption = (score: number) =>
    visitor
      .getByRole("toolbar", { name: "Оцена од 0 до 10" })
      .getByRole("button", { name: String(score), exact: true });

  try {
    await expect(assemblyResults).toHaveCount(0);
    await expect(homepageResults).toHaveCount(0);
    await expect(deputyRow.getByRole("cell")).toHaveText([
      "—",
      "—",
      "0",
      "0",
      "—",
      "0",
    ]);
    expect((await write(fixtureCredentials[0], 8)).status()).toBe(403);
    expect(
      (await write(fixtureCredentials[0], 11, dummyChallenge)).status(),
    ).toBe(400);
    expect(
      (await write(fixtureCredentials[0], -1, dummyChallenge)).status(),
    ).toBe(400);
    expect(
      (await write(fixtureCredentials[0], 8, "invalid-challenge")).status(),
    ).toBe(403);
    const writeRequest = page.waitForRequest(
      (request) =>
        request.url() === endpoint.href &&
        request.postDataJSON()?.operation === "write",
    );
    if (hasTouch) await scoreOption(6).tap();
    else await scoreOption(6).click();
    visitorCredential = (await writeRequest).postDataJSON().credential;
    const popup = page.locator("[data-assembly-rating-dialog]");
    await expect(
      popup.getByRole("heading", { name: "Ваш глас је забележен." }),
    ).toBeVisible();
    const cooldownNotice =
      "Можете поново да оцените рад овог посланика за 24 сата, а најкасније у понедељак у 00.00.";
    await expect(popup.getByText(cooldownNotice)).toBeVisible();
    await expect(popup.getByText(deputy.name, { exact: true })).toBeVisible();
    await expect(popup.getByRole("button")).toHaveCount(0);
    const closingRating = page.locator(
      '[data-assembly-rating-dialog][data-rating-feedback="saved"][data-ending-style]',
    );
    const exit = await closingRating.evaluate((dialog) => {
      const { transitionProperty, transitionDuration, scale } =
        getComputedStyle(dialog);
      return {
        transitionProperty,
        transitionDuration,
        scale,
        content: dialog.textContent,
      };
    });
    expect(exit).toEqual({
      transitionProperty: "opacity",
      transitionDuration: "0.5s",
      scale: "1",
      content: expect.stringContaining(cooldownNotice),
    });
    await expect(popup).not.toBeAttached();
    const trigger = page.getByRole("button", { name: "Оцените рад" });
    await expect(trigger).toBeFocused();
    await expect(deputyTotals).toHaveText(["6", "6", "0", "6", "1"]);
    const duplicate = await write(visitorCredential!, 10);
    expect(duplicate.status()).toBe(429);
    const cooldown = await duplicate.json();
    expect(cooldown.status).toBe("cooldown");
    expect(cooldown.nextVoteAt).toBeGreaterThan(Date.now());
    await expect(deputyTotals).toHaveText(["6", "6", "0", "6", "1"]);

    for (const credential of fixtureCredentials) {
      expect((await write(credential, 8, dummyChallenge)).status()).toBe(200);
    }
    await Promise.all([
      expect(assemblyResults).toHaveText("Укупно поена: 78 (10)"),
      expect(homepageResults).toHaveText("Укупно поена: 78 (10)"),
      expect(deputyTotals).toHaveText(["78", "78", "0", "7,8", "10"]),
    ]);

    const zeroRating = await write(zeroRatingCredential, 0, dummyChallenge);
    expect(zeroRating.status()).toBe(200);
    expect((await zeroRating.json()).rating).toMatchObject({
      registered: true,
      score: 0,
    });
    await expect(deputyTotals).toHaveText(["78", "78", "0", "7,1", "11"]);
    expect((await write(zeroRatingCredential, 8)).status()).toBe(429);
    expect((await write(zeroRatingCredential, null)).status()).toBe(200);
    await expect(deputyTotals).toHaveText(["78", "78", "0", "7,8", "10"]);

    for (const credential of [...fixtureCredentials, visitorCredential!]) {
      expect(
        (await write(credential, 7, undefined, otherDeputy.id)).status(),
      ).toBe(200);
    }
    await expect(otherTotals).toHaveText(["70", "70", "0", "7", "10"]);
    expect(await rankOf(deputyRow)).toBeLessThan(await rankOf(otherRow));
    for (const [index, credential] of extraRankingCredentials.entries()) {
      expect(
        (
          await write(credential, 4 + index, dummyChallenge, otherDeputy.id)
        ).status(),
      ).toBe(200);
    }
    await expect(otherTotals).toHaveText(["79", "79", "0", "6,6", "12"]);
    await expect(deputyTotals).toHaveText(["78", "78", "0", "7,8", "10"]);
    expect(await rankOf(otherRow)).toBeLessThan(await rankOf(deputyRow));
    for (const credential of extraRankingCredentials) {
      expect(
        (
          await write(credential, "warning", undefined, otherDeputy.id)
        ).status(),
      ).toBe(200);
    }
    await expect(otherTotals).toHaveText(["77", "79", "2", "6,6", "12"]);
    expect(await rankOf(deputyRow)).toBeLessThan(await rankOf(otherRow));

    await page
      .getByRole("region", { name: "Народна скупштина", exact: true })
      .getByRole("link", { name: "Погледај детаље" })
      .click();
    await expect(page).toHaveURL(assemblyPath);
    await selectDeputy(page, deputy);
    await trigger.click();
    await expect(popup.getByRole("alert")).toContainText(
      "Ваш глас је већ забележен.",
    );
    await expect(popup.getByRole("toolbar")).toHaveCount(0);
    await popup.getByRole("button", { name: "Затвори" }).press("Enter");
    await expect(popup).not.toBeAttached();
    await expect(trigger).toBeFocused();
  } finally {
    await observer.close();
    if (visitorCredential) fixtureCredentials.push(visitorCredential);
    await Promise.all([
      write(zeroRatingCredential, null),
      ...fixtureCredentials.map((credential) => write(credential, null)),
      ...[...fixtureCredentials, ...extraRankingCredentials].map((credential) =>
        write(credential, null, undefined, otherDeputy.id),
      ),
    ]);
  }
});

test("card votes and warnings have independent cooldowns and update the live leaderboard", async ({
  page,
  baseURL,
  request,
  context,
  hasTouch,
}) => {
  const endpoint = new URL("/assembly-ratings", localBackend);
  expect(endpoint.hostname).toBe("127.0.0.1");
  const origin = new URL(baseURL!).origin;
  await routeGuestRequests(page, endpoint);
  const credential = randomUUID();
  await page.addInitScript(
    (value) => localStorage.setItem("assembly-rating-guest", value),
    credential,
  );

  await page.emulateMedia({ reducedMotion: "reduce" });
  const ranking = await context.newPage();
  if (hasTouch) await ranking.setViewportSize({ width: 320, height: 844 });
  await ranking.goto(assemblyPath + "/rang-lista");
  const rankingTable = ranking.getByRole("table");
  await expect(rankingTable).toBeVisible();
  const activeDeputyIds = await deputiesWithActivity(rankingTable);
  const [voted, warned] = directory.members.filter(
    (member) =>
      member.group !== "173" &&
      !isPresidingOfficer(directory.term, member.id) &&
      !activeDeputyIds.has(member.id),
  );
  const row = ranking.getByRole("row").filter({
    has: ranking.getByRole("link", { name: voted.name, exact: true }),
  });
  const write = (
    memberId: string,
    score: number | "warning" | null,
    guest = credential,
  ) =>
    sendRating(request, endpoint, origin, {
      operation: "write",
      term: directory.term,
      memberId,
      credential: guest,
      score,
      challenge: dummyChallenge,
    });
  const seatView = page.getByRole("dialog", {
    name: "Поглед са седишта",
    exact: true,
  });
  async function openSeat(member: typeof voted) {
    await page.goto(assemblyPath);
    const link = page.locator("#poslanik-" + member.id).getByRole("link");
    if (hasTouch) await link.tap();
    else await link.press("Enter");
    await page
      .getByRole("button", { name: "Поглед са седишта: " + member.name })
      .click();
    const panel = seatView.getByRole("region", {
      name: member.name,
      exact: true,
    });
    await expect(panel.getByRole("img")).toHaveAccessibleName(/Опомене: [0-9]/);
    return panel;
  }
  async function warningCount(panel: Locator) {
    const label = await panel.getByRole("img").getAttribute("aria-label");
    return Number(
      label!.match(/Опомене: ([0-9.]+)\. /)![1].replaceAll(".", ""),
    );
  }
  try {
    for (const id of presidingIds) {
      expect((await write(id, "warning")).status()).toBe(200);
    }
    const first = await openSeat(voted);
    const warnings = await warningCount(first);
    const vote = first.getByRole("button", { name: "Оцени рад", exact: true });
    const warn = first.getByRole("button", {
      name: "Изреци опомену",
      exact: true,
    });
    const bounds = (await first.boundingBox())!;
    const mapButton = await seatView
      .getByRole("button", { name: "Назад на мапу" })
      .boundingBox();
    for (const button of [vote, warn]) {
      await expect(button).toBeInViewport({ ratio: 1 });
      const box = (await button.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(bounds.x);
      expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width);
      expect(box.height).toBe(mapButton!.height);
    }
    await vote.click();
    await page
      .getByRole("toolbar")
      .getByRole("button", { name: "7", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Ваш глас је забележен." }),
    ).toBeVisible();
    await expect(rankingTable.getByRole("columnheader")).toHaveText([
      "Место",
      "Посланик",
      "Нето поени",
      "Поени",
      "Опомене",
      "Просек",
      "Бр. гласова",
    ]);
    const voteHeader = ranking.getByRole("columnheader", {
      name: "Бр. гласова",
      exact: true,
    });
    await expect(voteHeader).toHaveCSS("white-space", "nowrap");
    await expect(row.getByRole("rowheader")).toHaveCSS("white-space", "nowrap");
    const scrollHint = ranking.getByText("Померите табелу водоравно.");
    if (hasTouch) {
      await expect(scrollHint).toBeVisible();
      await expect(
        ranking.getByRole("region", { name: "Табела ранг-листе" }),
      ).toHaveAccessibleDescription("Померите табелу водоравно.");
      expect(
        await ranking.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(320);
    } else {
      await expect(scrollHint).toHaveCount(0);
    }
    await voteHeader.scrollIntoViewIfNeeded();
    await expect(voteHeader).toBeInViewport({ ratio: 0.99 });
    await expect(row.locator("td:nth-child(n+3)")).toHaveText([
      String(7 - warnings),
      "7",
      String(warnings),
      "7",
      "1",
    ]);
    const rank = await row.getByRole("cell").first().innerText();
    await expect(first.getByRole("img")).toHaveAccessibleName(
      new RegExp(
        "Ранг: " +
          rank +
          ".*Нето поени: " +
          (7 - warnings) +
          ".*Опомене: " +
          warnings +
          "\\.",
      ),
    );
    await warn.click();
    await page.getByRole("button", { name: "Потврди опомену" }).click();
    await expect(
      page.getByRole("heading", { name: "Ваша опомена је забележена." }),
    ).toBeVisible();
    expect((await write(voted.id, "warning")).status()).toBe(429);
    expect((await write(voted.id, 8)).status()).toBe(429);
    await warn.click();
    const repeatWarningDialog = page.getByRole("dialog", {
      name: "Опомена за посланика",
    });
    await expect(repeatWarningDialog.getByRole("alert")).toContainText(
      "Ваша опомена је већ забележена.",
    );
    await expect(
      repeatWarningDialog.getByRole("button", { name: "Потврди опомену" }),
    ).toHaveCount(0);
    await repeatWarningDialog.getByRole("button", { name: "Затвори" }).click();
    await expect(first.getByRole("img")).toHaveAccessibleName(
      new RegExp(
        "Ранг: \\d+.*Нето поени: " +
          (7 - (warnings + 1)) +
          ".*Опомене: " +
          (warnings + 1) +
          "\\.",
      ),
    );
    await expect(row.getByRole("cell")).toHaveText([
      /^\d+$/,
      String(7 - (warnings + 1)),
      "7",
      String(warnings + 1),
      "7",
      "1",
    ]);
    const panel = await openSeat(warned);
    const previousWarnings = await warningCount(panel);
    await expect(panel.getByRole("img")).toHaveAccessibleName(
      new RegExp("Ранг: —.*Нето поени: " + -previousWarnings),
    );
    const viewport = page.viewportSize()!;
    async function expectCompactCenteredDialog(dialog: Locator) {
      await expect(async () => {
        const box = (await dialog.boundingBox())!;
        expect(box.width).toBeCloseTo(Math.min(528, viewport.width - 32), 0);
        expect(box.x + box.width / 2).toBeCloseTo(viewport.width / 2, 0);
        expect(box.y + box.height / 2).toBeCloseTo(viewport.height / 2, 0);
      }).toPass();
    }
    await panel.getByRole("button", { name: "Оцени рад", exact: true }).click();
    const voteDialog = page.getByRole("dialog", {
      name: "Оцена рада",
      exact: true,
    });
    await expect(voteDialog).toHaveAccessibleDescription(warned.name);
    await expectCompactCenteredDialog(voteDialog);
    const scores = voteDialog.getByRole("toolbar").getByRole("button");
    const firstScore = (await scores.first().boundingBox())!;
    const lastScore = (await scores.last().boundingBox())!;
    if (viewport.width >= 560) {
      expect(lastScore.y).toBeCloseTo(firstScore.y, 0);
    } else {
      const seventhScore = (await scores.nth(6).boundingBox())!;
      expect(seventhScore.x).toBeCloseTo(firstScore.x, 0);
      expect(seventhScore.y).toBeCloseTo(lastScore.y, 0);
      expect(seventhScore.y).toBeGreaterThan(firstScore.y + firstScore.height);
    }
    await voteDialog
      .getByRole("button", { name: "Затвори", exact: true })
      .click();
    await expect(
      page.locator("[data-assembly-rating-dialog]"),
    ).not.toBeAttached();
    await panel
      .getByRole("button", { name: "Изреци опомену", exact: true })
      .click();
    const warningDialog = page.getByRole("dialog", {
      name: "Опомена за посланика",
      exact: true,
    });
    await expect(warningDialog).toHaveAccessibleDescription(warned.name);
    await expect(
      warningDialog.getByText("Опомена одузима 1 поен на ранг-листи."),
    ).toBeVisible();
    await expectCompactCenteredDialog(warningDialog);
    await page.getByRole("button", { name: "Потврди опомену" }).click();
    await expect(
      page.getByRole("heading", { name: "Ваша опомена је забележена." }),
    ).toBeVisible();
    await expect(
      page.getByRole("dialog", { name: "Ваша опомена је забележена." }),
    ).toHaveAccessibleDescription(
      /Ова опомена одузима 1 поен на ранг-листи\..*за 24 сата/,
    );
    await expect(panel.getByRole("img")).toHaveAccessibleName(
      new RegExp(
        "Ранг: —.*Нето поени: " +
          -(previousWarnings + 1) +
          ".*Опомене: " +
          (previousWarnings + 1) +
          "\\.",
      ),
    );
    await seatView.getByRole("button", { name: "Назад на мапу" }).click();
    const portrait = page
      .getByRole("region", { name: warned.name, exact: true })
      .getByRole("img");
    await expect(portrait).toHaveAccessibleName(
      new RegExp(
        "Ранг: —.*Нето поени: " +
          -(previousWarnings + 1) +
          ".*Опомене: " +
          (previousWarnings + 1) +
          "\\.",
      ),
    );
    const warnedRow = ranking.getByRole("row").filter({
      has: ranking.getByRole("link", { name: warned.name, exact: true }),
    });
    await expect(warnedRow.getByRole("cell")).toHaveText([
      "—",
      "—",
      "0",
      String(previousWarnings + 1),
      "—",
      "0",
    ]);
    expect((await write(warned.id, 10)).status()).toBe(200);
    await expect(warnedRow.getByRole("cell")).toHaveText([
      /^\d+$/,
      String(10 - (previousWarnings + 1)),
      "10",
      String(previousWarnings + 1),
      "10",
      "1",
    ]);
    expect((await write(warned.id, 9)).status()).toBe(429);
  } finally {
    await Promise.all(
      [voted.id, warned.id, ...presidingIds].map((id) => write(id, null)),
    );
  }
});
