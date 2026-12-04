import votingHours from "../../src/lib/initial-assembly-hours.json" with { type: "json" };
const openAt = Date.UTC(2026, 11, 10, votingHours.open - 1);
const schedule = {
  on: Date.UTC(2026, 11, 9, 23),
  start: votingHours.open * 60,
  end: votingHours.close * 60,
  paused: false,
};
test.beforeEach(async ({ page }) => {
  await page.route("**/api/assembly-time", async (route) => {
    const now = await page.evaluate(() => Date.now());
    await route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { now, schedule },
    });
  });
});
const outside = new Date(openAt - 3_600_000);
import { expect, test } from "@playwright/test";
import { assemblyVotingPaused } from "../../convex/ratingContract";
import { assemblyVotingWeek } from "../../src/lib/assembly-voting-week";
import saved from "../../content/assembly-ranking-archive.json" with { type: "json" };
import directory from "../../content/assembly-directory.json" with { type: "json" };

test.skip(assemblyVotingPaused, "Voting is paused");
const instant = openAt + 600000;
const weekStart = assemblyVotingWeek(instant).startsAt;
const deputy = directory.members[0];

test("public rankings use the shared snapshot and display the local schedule", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(instant));
  const requests: string[] = [];
  await page.route("**/api/assembly-results?*", (route) => {
    requests.push(route.request().url());
    return route.fulfill({
      json: {
        term: directory.term,
        weekStart,
        updatedAt: instant,
        intervalMinutes: 10,
        firstWeek: weekStart,
        archived: false,
        profiles: [],
        votingWindow: {
          startsAt: openAt,
          endsAt: openAt + (votingHours.close - votingHours.open) * 3600000,
          totals: [
            {
              memberId: deputy.id,
              memberName: deputy.name,
              count: 2,
              sum: 13,
              warnings: 0,
            },
          ],
        },
        totals: [
          {
            memberId: deputy.id,
            memberName: deputy.name,
            count: 12,
            sum: 87,
            warnings: 2,
          },
        ],
      },
    });
  });
  await page.goto("/institucije/skupstina/rang-lista");
  const round = page.getByRole("tabpanel", { name: "Тренутно" });
  await expect(round).toContainText("Текући термин");
  await expect(
    round
      .getByRole("row", { name: new RegExp(deputy.name) })
      .getByRole("cell")
      .nth(2),
  ).toHaveText("13");
  await page.getByRole("tab", { name: "Ова недеља" }).click();
  await expect(page.getByText(/Последње ажурирање/)).toBeVisible();
  await expect(
    page.getByText(`Гласање је отворено до ${votingHours.close}:00.`, {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText(/Резултати се објављују највише/)).toHaveCount(0);
  await expect(
    page.getByRole("row").filter({ hasText: deputy.name }),
  ).toContainText("87");
  expect(requests).toHaveLength(1);
});

test("a two-minute session loads its closing results without waiting ten minutes", async ({
  page,
}) => {
  const close = openAt + 120000;
  await page.clock.install({ time: new Date(openAt) });
  await page.route("**/api/assembly-time", async (route) =>
    route.fulfill({
      json: {
        now: await page.evaluate(() => Date.now()),
        schedule: {
          ...schedule,
          end: schedule.start + 2,
          revision: 2,
          next: close,
        },
      },
    }),
  );
  await page.route("**/api/assembly-results?*", async (route) => {
    const closed = (await page.evaluate(() => Date.now())) >= close;
    await route.fulfill({
      json: {
        term: directory.term,
        weekStart,
        firstWeek: weekStart,
        archived: false,
        intervalMinutes: 10,
        updatedAt: closed ? close : openAt - 1,
        scheduleRevision: closed ? 2 : 1,
        nextAt: null,
        profiles: [],
        totals: [
          {
            memberId: deputy.id,
            memberName: deputy.name,
            count: 1,
            sum: closed ? 9 : 4,
            warnings: 0,
          },
        ],
      },
    });
  });
  await page.goto("/institucije/skupstina/rang-lista");
  await expect(page.getByRole("tab", { name: "Тренутно" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("tabpanel", { name: "Тренутно" })).toContainText(
    "Текући термин",
  );
  const weekly = page.getByRole("tabpanel", { name: "Ова недеља" });
  const points = weekly
    .getByRole("row")
    .filter({ hasText: deputy.name })
    .getByRole("cell")
    .nth(1);
  const timer = page.getByRole("timer");
  await expect(timer).toHaveText(/Следеће освежавање за \d+:\d{2}/);
  const before = await timer.innerText();
  await page.clock.fastForward(2000);
  await expect(timer).not.toHaveText(before);
  await page.clock.fastForward(124000);
  await expect(page.getByRole("tab", { name: "Ова недеља" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(points).toHaveText("9");
  await expect(timer).toHaveCount(0);
});

test("manual publication refreshes an open ranking with no automatic slot", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(instant));
  let published = false;
  const closed = { ...schedule, revision: 4, next: null, paused: true };
  await page.route("**/api/assembly-time", async (route) =>
    route.fulfill({ json: { now: instant, schedule: closed } }),
  );
  await page.route("**/api/assembly-results?*", (route) =>
    route.fulfill({
      json: {
        term: directory.term,
        weekStart,
        firstWeek: weekStart,
        archived: false,
        intervalMinutes: 10,
        updatedAt: published ? instant + 1000 : instant - 60000,
        scheduleRevision: 4,
        nextAt: null,
        profiles: [],
        totals: [
          {
            memberId: deputy.id,
            memberName: deputy.name,
            count: 2,
            sum: 12,
            warnings: published ? 54 : 53,
          },
        ],
      },
    }),
  );
  await page.goto("/institucije/skupstina/rang-lista");
  await page.getByRole("tab", { name: "Ова недеља" }).click();
  const warnings = page
    .getByRole("row")
    .filter({ hasText: deputy.name })
    .getByRole("cell")
    .nth(3);
  await expect(warnings).toHaveText("53");
  published = true;
  await page.evaluate(
    ({ closed, instant }) => {
      const channel = new BroadcastChannel("assembly-schedule");
      channel.postMessage({
        now: instant + 2000,
        received: Date.now(),
        schedule: { ...closed, publishedAt: instant + 1000 },
      });
      channel.close();
    },
    { closed, instant },
  );
  await expect(warnings).toHaveText("54");
});

test("published standings update silently on reload and on schedule", async ({
  page,
}) => {
  const loadedAt = Date.UTC(2026, 11, 3, 17, 20);
  const [voted, warned] = ["1512", "1460"].map((id) =>
    saved.totals.find(({ memberId }) => memberId === id)!,
  );
  await page.addInitScript(() => {
    new MutationObserver((records) => {
      for (const { target } of records) {
        const glow = (target as HTMLElement).dataset.ratingGlow;
        if (glow) document.documentElement.dataset.lastRatingGlow = glow;
      }
    }).observe(document, {
      subtree: true,
      attributeFilter: ["data-rating-glow"],
    });
  });
  await page.clock.install({ time: new Date(loadedAt) });
  await page.routeWebSocket("**/api/assembly-live", () => {});
  await page.route("**/api/assembly-time", async (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: {
        now: await page.evaluate(() => Date.now()),
        schedule: { ...schedule, on: Date.UTC(2026, 11, 2, 23), revision: 1 },
      },
    }),
  );
  let release!: () => void;
  const reloadSnapshot = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reloading = false;
  let increase = 1;
  await page.route("**/api/assembly-results?*", async (route) => {
    if (reloading) await reloadSnapshot;
    return route.fulfill({
      json: {
        term: saved.term,
        weekStart: saved.weekStart,
        firstWeek: saved.weekStart,
        archived: false,
        intervalMinutes: 10,
        updatedAt: loadedAt + (increase - 1) * 600_000,
        scheduleRevision: 1,
        nextAt: loadedAt + increase * 600_000,
        profiles: [],
        totals: [
          {
            ...voted,
            count: voted.count + increase,
            sum: voted.sum + increase,
          },
          { ...warned, warnings: warned.warnings + increase },
        ],
      },
    });
  });

  const path = "/institucije/skupstina#mapa-poslanika";
  const card = page.locator(".assembly-seat-deputy canvas[role=img]");
  async function expectPoints(points: number) {
    await expect(card).toHaveAccessibleName(
      new RegExp(
        `Нето поени: ${new Intl.NumberFormat("sr-Cyrl-RS")
          .format(points)
          .replaceAll(".", "\\.")}\\.`,
      ),
    );
  }
  async function expectNoActivity() {
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-last-rating-glow",
    );
  }
  const netPoints = voted.sum - voted.warnings;
  const openSeat = () =>
    page.getByRole("radio", { name: voted.memberName }).press("Enter");
  await page.goto(path);
  await openSeat();
  await expectPoints(netPoints + 1);
  reloading = true;
  await page.reload();
  try {
    await openSeat();
    await expect(page.locator("canvas.assembly-seat-scene")).toHaveAttribute(
      "tabindex",
      "0",
    );
    await expectPoints(netPoints);
  } finally {
    release();
  }
  await expectPoints(netPoints + 1);
  await expectNoActivity();

  increase = 2;
  await page.clock.fastForward(690_000);
  await expectPoints(netPoints + 2);
  await expectNoActivity();
});

test("voting confirmations show the updated allowance and can be dismissed", async ({
  page,
}) => {
  test.skip(
    !process.env.ASSEMBLY_DIALOG_FIXTURE,
    "Requires a build with voting configured",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date(instant));
  await page.routeWebSocket("**/api/assembly-live", () => {});
  await page.addInitScript(() =>
    localStorage.setItem("assembly-rating-guest", crypto.randomUUID()),
  );
  const operations: string[] = [];
  let published = false;
  await page.route("**/api/assembly-results?*", (route) =>
    route.fulfill({
      json: {
        term: directory.term,
        weekStart,
        firstWeek: weekStart,
        archived: false,
        intervalMinutes: 10,
        updatedAt: published ? instant + 1000 : instant - 60000,
        asOf: published ? instant + 1000 : instant - 60000,
        profiles: [],
        ...(published && {
          votingWindow: {
            startsAt: openAt,
            endsAt: openAt + (votingHours.close - votingHours.open) * 3600000,
            totals: [
              {
                memberId: "1460",
                memberName: "Бодирога Дејан",
                count: 1,
                sum: 8,
                warnings: 1,
              },
            ],
          },
        }),
        totals: [
          {
            memberId: "1460",
            memberName: "Бодирога Дејан",
            count: published ? 2 : 1,
            sum: published ? 12 : 4,
            warnings: published ? 1 : 0,
          },
          {
            memberId: deputy.id,
            memberName: deputy.name,
            count: 1,
            sum: 7,
            warnings: 0,
          },
        ],
      },
    }),
  );
  let rejectFirst!: () => void;
  const firstResponse = new Promise<void>((resolve) => {
    rejectFirst = resolve;
  });
  let voteRemaining = 10;
  let warningRemaining = 5;
  await page.route("**/assembly-ratings", async (route) => {
    const request = route.request();
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "OPTIONS,POST",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    const { operation, score } = request.postDataJSON();
    operations.push(operation);
    if (operation === "write") {
      if (score === 9) {
        await firstResponse;
        return route.fulfill({ headers, json: { status: "unavailable" } });
      }
      if (score === "warning") warningRemaining--;
      else voteRemaining--;
    }
    return route.fulfill({
      headers,
      json: {
        status: "ok",
        recordedAt: instant,
        rating: {
          registered: true,
          score: null,
          nextVoteAt: null,
          nextWarningAt: null,
        },
        allowance: {
          vote: voteRemaining,
          warning: warningRemaining,
          full: false,
          resetsAt: instant + 18000000,
        },
      },
    });
  });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await expect(
    page.getByRole("dialog", { name: "Време гласања" }),
  ).toBeHidden();
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  const activity = page.locator(".assembly-selected-rating-activity");
  const vote = page.getByRole("button", { name: "Оцени рад", exact: true });
  await vote.click();
  await expect(page.getByText(/Оцене 10\/10/)).toBeVisible();
  await page.keyboard.press("Escape");
  await vote.click();
  const card = page.locator(".assembly-seat-deputy canvas[role=img]");
  await expect(card).toHaveAttribute("aria-label", /Ранг: 2\. Нето поени: 4\./);
  await page.getByRole("button", { name: "9", exact: true }).click();
  try {
    await expect(card).toHaveAttribute(
      "aria-label",
      /Ранг: 1\. Нето поени: 13\./,
    );
  } finally {
    rejectFirst();
  }
  await expect(card).toHaveAttribute("aria-label", /Ранг: 2\. Нето поени: 4\./);
  await expect(activity.locator("[data-rating-glow]")).toHaveCount(0);
  await expect(page.locator("canvas.assembly-seat-scene")).toHaveAttribute(
    "tabindex",
    "0",
  );
  await page.getByRole("button", { name: "8", exact: true }).click();
  const confirmation = page.locator('[data-rating-feedback="saved"]');
  await expect(confirmation).toHaveText(
    /^Глас је забележен\s*Бодирога Дејан\s*Преостало у овој рунди Оцене 9 од 10 Опомене 5 од 5\s*У реду$/,
  );
  await confirmation.getByRole("button", { name: "У реду" }).click({
    timeout: 5_000,
  });
  await expect(confirmation).toBeHidden();
  await expect(
    activity
      .locator('[data-rating-glow="vote"]')
      .getByText("+8", { exact: true }),
  ).toBeVisible();
  expect(operations).toEqual(["read", "write", "write"]);
  await expect(card).toHaveAttribute(
    "aria-label",
    /Ранг: 1\. Нето поени: 12\./,
  );

  await page.getByRole("button", { name: "Изреци опомену" }).click();
  await page.getByRole("button", { name: "Потврди опомену" }).click();
  await expect(confirmation).toHaveText(
    /^Опомена је забележена\s*Бодирога Дејан \(−1 поен\)\s*Преостало у овој рунди Оцене 9 од 10 Опомене 4 од 5\s*У реду$/,
  );
  await expect(confirmation).toHaveAccessibleDescription(
    "Бодирога Дејан (−1 поен)",
  );
  await confirmation.getByRole("button", { name: "У реду" }).click();
  await expect(card).toHaveAttribute(
    "aria-label",
    /Нето поени: 11\. Опомене: 1/,
  );
  await expect(confirmation).toBeHidden();
  await expect(
    activity.locator('[data-rating-glow="warning"] [data-warning]'),
  ).toBeVisible();
  const rankingButton = page.getByRole("button", {
    name: "Ранг-листа",
    exact: true,
  });
  await rankingButton.press("Enter");
  await expect(
    page.getByRole("dialog", { name: "Ранг-листа", exact: true }),
  ).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: "Бодирога Дејан" });
  const windowExpected = ["1", "7", "8", "1", "8", "1"];
  await expect(row.getByRole("cell")).toHaveText(windowExpected);
  await page.getByRole("tab", { name: "Ова недеља" }).click();
  const expected = ["1", "11", "12", "1", "6", "2"];
  await expect(row.getByRole("cell")).toHaveText(expected);
  await expect(page.getByText(/Приказ укључује/)).toHaveCount(0);
  await page.goto("/institucije/skupstina/rang-lista");
  await expect(row.getByRole("cell")).toHaveText(windowExpected);
  await page.getByRole("tab", { name: "Ова недеља" }).click();
  await expect(row.getByRole("cell")).toHaveText(expected);
  await expect(page.getByText(/Приказ укључује/)).toHaveCount(0);
  published = true;
  await page.reload();
  await expect(row.getByRole("cell")).toHaveText(windowExpected);
  await page.getByRole("tab", { name: "Ова недеља" }).click();
  await expect(row.getByRole("cell")).toHaveText(expected);
});

test("saved standings survive an unavailable public endpoint only in their own week", async ({
  page,
}) => {
  await page.route("**/api/assembly-results?*", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.clock.setFixedTime(new Date(saved.archivedAt));
  await page.goto("/institucije/skupstina/rang-lista");
  await page.getByRole("tab", { name: "Ова недеља" }).click();
  await expect(
    page.getByText("Приказани су последњи доступни резултати."),
  ).toHaveCount(0);
  await expect(page.getByText(/Последње ажурирање/)).toBeVisible();
  await expect(
    page.getByRole("row").filter({ hasText: saved.totals[0].memberName }),
  ).toContainText(String(saved.totals[0].sum));
  await page.clock.setFixedTime(
    new Date(assemblyVotingWeek(saved.archivedAt).endsAt),
  );
  await page.reload();
  await page.getByRole("tab", { name: "Ова недеља" }).click();
  await expect(
    page.getByText(/Резултати тренутно нису доступни/),
  ).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(0);
});

test("voting notice opens only in the 3D chamber and stays dismissed", async ({
  page,
}) => {
  await page.clock.install({ time: outside });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  const notice = page.getByRole("dialog", { name: "Време гласања" });
  const enter = page.getByRole("button", { name: "Скупштина у 3Д" });
  const chamber = page.getByRole("dialog", { name: "Поглед са седишта" });
  await expect(notice).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Време гласања" })).toHaveCount(
    0,
  );
  await enter.click();
  await expect(notice).toBeFocused();
  await expect(notice).toContainText(
    `Гласање је заказано за данас од ${votingHours.open}:00 до ${votingHours.close}:00 по српском времену.`,
  );
  await expect(notice.getByRole("heading")).toHaveCSS("text-align", "center");
  await expect(notice.locator(".ui-dialog-description")).toHaveCSS(
    "text-align",
    "center",
  );
  expect(
    await notice.locator(".ui-dialog-header").evaluate((header) => {
      const { paddingLeft, paddingRight } = getComputedStyle(header);
      return paddingLeft === paddingRight;
    }),
  ).toBe(true);
  await expect(notice).toContainText(
    "За термине будућих гласања пратите профил:",
  );
  await expect(notice).not.toContainText("Време је приказано");
  await expect(
    notice.getByRole("link", { name: "https://www.instagram.com/iamklara_/" }),
  ).toHaveAttribute("href", "https://www.instagram.com/iamklara_/");
  await page.clock.runFor(5000);
  await expect(
    page.getByRole("button", { name: "Ранг-листа", exact: true }),
  ).toBeVisible();
  await expect(notice).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(chamber).toBeHidden();
  await expect(notice).toHaveCount(0);
  await enter.click();
  await expect(notice).toHaveCount(0);
  await expect(
    chamber.getByText(
      `Гласање је заказано за данас од ${votingHours.open}:00 до ${votingHours.close}:00 по српском времену.`,
    ),
  ).toBeAttached();
});

test("the ranking drawer separates the last window, current week and archive", async ({
  page,
  hasTouch,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.routeWebSocket("**/api/assembly-live", () => {});
  if (hasTouch) await page.setViewportSize({ width: 320, height: 844 });
  const closed = new Date(
    openAt + (votingHours.close - votingHours.open) * 3600000 + 60000,
  );
  await page.clock.setFixedTime(closed);
  const previousWeek = assemblyVotingWeek(weekStart - 1).startsAt;
  const results = { memberId: deputy.id, memberName: deputy.name, warnings: 0 };
  const otherResults = directory.members.slice(1, 30).map(({ id, name }) => ({
    memberId: id,
    memberName: name,
    count: 1,
    sum: 1,
    warnings: 0,
  }));
  let newWindowPublished = false;
  await page.route("**/api/assembly-results?*", (route) => {
    const archived =
      new URL(route.request().url()).searchParams.get("period") === "archive";
    return route.fulfill({
      json: {
        term: directory.term,
        weekStart: archived ? previousWeek : weekStart,
        firstWeek: previousWeek,
        archived,
        updatedAt: closed.valueOf() + (newWindowPublished ? 1000 : 0),
        nextAt: newWindowPublished ? null : closed.valueOf() - 60000,
        intervalMinutes: 10,
        profiles: [],
        totals: [
          archived
            ? { ...results, count: 7, sum: 35 }
            : { ...results, count: 12, sum: 87 },
        ],
        votingWindow: {
          startsAt: newWindowPublished ? closed.valueOf() : openAt,
          endsAt: closed.valueOf() + (newWindowPublished ? 600000 : -60000),
          windowId: newWindowPublished ? 2 : 1,
          totals: [
            newWindowPublished
              ? { ...results, count: 1, sum: 5 }
              : { ...results, count: 2, sum: 7 },
            ...(!newWindowPublished ? otherResults : []),
          ],
        },
      },
    });
  });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("button", { name: "Скупштина у 3Д" }).click();
  const notice = page.getByRole("dialog", { name: "Време гласања" });
  const closeNotice = notice.getByRole("button", { name: "Затвори" });
  if (hasTouch) await closeNotice.tap();
  else await closeNotice.click();
  await expect(notice).toBeHidden();
  await expect(page.locator(".assembly-voting-notice-header")).toHaveCount(0);
  const ranking = page.getByRole("button", { name: "Ранг-листа", exact: true });
  if (hasTouch) await ranking.tap();
  else await ranking.press("Enter");
  await expect(page.getByRole("tab", { name: "Ова недеља" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const weekly = page.getByRole("tabpanel", { name: "Ова недеља" });
  await expect(
    weekly.getByRole("row", { name: new RegExp(deputy.name) }),
  ).toContainText("87");
  await expect(weekly.getByRole("timer")).toHaveCount(0);
  await page.getByRole("tab", { name: "Тренутно" }).click();
  const window = page.getByRole("tabpanel", { name: "Тренутно" });
  await expect(window).toContainText("Последњи термин");
  const cells = window
    .getByRole("row", { name: new RegExp(deputy.name) })
    .getByRole("cell");
  await expect(cells.nth(2)).toHaveText("7");
  await expect(cells.last()).toHaveText("2");
  await expect(window.getByRole("timer")).toHaveCount(0);
  if (hasTouch) {
    const drawer = page.getByRole("dialog", {
      name: "Ранг-листа",
      exact: true,
    });
    const tabs = drawer.getByRole("tab");
    const tabTop = (await tabs.first().boundingBox())!.y;
    for (const tab of await tabs.all()) {
      expect((await tab.boundingBox())!.y).toBeCloseTo(tabTop, 0);
    }
    const titleLeft = (await drawer
      .getByRole("heading", { name: "Ранг-листа" })
      .boundingBox())!.x;
    const firstLabelLeft = await tabs.first().evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect().left;
    });
    expect(firstLabelLeft).toBeCloseTo(titleLeft, 0);
    const scroller = window.getByRole("region", { name: "Табела ранг-листе" });
    await scroller.evaluate((element) => {
      element.scrollTop = 200;
    });
    expect(
      await scroller.evaluate((element) => element.scrollTop),
    ).toBeGreaterThan(0);
    expect((await tabs.first().boundingBox())!.y).toBeCloseTo(tabTop, 0);
  }
  await page.getByRole("tab", { name: "Архива" }).click();
  await expect(window).toBeHidden();
  const archive = page.getByRole("tabpanel", { name: "Архива" });
  await expect(
    archive.getByRole("combobox", { name: "Недеља гласања" }),
  ).toBeVisible();
  await expect(
    archive.getByRole("row", { name: new RegExp(deputy.name) }),
  ).toContainText("35");
  await page.getByRole("tab", { name: "Тренутно" }).click();
  async function updateSchedule(published: boolean) {
    await page.evaluate(
      ({ schedule, published }) => {
        const now = Date.now();
        const channel = new BroadcastChannel("assembly-schedule");
        channel.postMessage({
          now: now + (published ? 2000 : 1000),
          received: now,
          schedule: {
            ...schedule,
            start: schedule.start,
            end: schedule.end + 11,
            revision: 2,
            windowId: 2,
            next: null,
            ...(published && { publishedAt: now + 1000 }),
          },
        });
        channel.close();
      },
      { schedule, published },
    );
  }
  await updateSchedule(false);
  await expect(window).toContainText(
    "Резултати овог термина још нису објављени.",
  );
  await expect(window.getByRole("timer")).toBeVisible();
  await expect(cells.nth(2)).toHaveCount(0);
  newWindowPublished = true;
  await updateSchedule(true);
  await expect(window).toContainText("Текући термин");
  await expect(cells.nth(2)).toHaveText("5");
});

test("a newly scheduled window reaches the balcony LCD and dialog without reloading", async ({
  page,
}) => {
  await page.clock.setFixedTime(outside);
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
      if (value.startsWith("ГЛАСАЊЕ ЈЕ ЗАКАЗАНО"))
        document.documentElement.dataset.lastCaption = value;
      return draw.call(this, value, ...args);
    };
  });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  const modal = page.getByRole("dialog", { name: "Време гласања" });
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  await modal.getByRole("button", { name: "Затвори" }).click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-last-caption",
    /ЗАКАЗАНО/,
  );
  await page.evaluate((schedule) => {
    const channel = new BroadcastChannel("assembly-schedule");
    channel.postMessage({
      now: Date.now() + 1,
      received: Date.now(),
      schedule: { ...schedule, start: 1200, end: 1275, revision: 2 },
      notice: "Нова рунда",
    });
    channel.close();
  }, schedule);
  const message =
    "Гласање је заказано за данас од 20:00 до 21:15 по српском времену. · Нова рунда";
  await expect(modal).toContainText(message);
  await expect(page.locator(".assembly-seat-view p.sr-only")).toContainText(
    message,
  );
  await expect(page.locator("html")).toHaveAttribute(
    "data-last-caption",
    message.toLocaleUpperCase("sr-Cyrl"),
  );
});

test("personal limits name the round and leave the other action available", async ({
  page,
}) => {
  test.skip(
    !process.env.ASSEMBLY_DIALOG_FIXTURE,
    "Requires voting configuration",
  );
  await page.clock.setFixedTime(new Date(instant));
  await page.addInitScript(() =>
    localStorage.setItem("assembly-rating-guest", crypto.randomUUID()),
  );
  await page.route("**/assembly-ratings", async (route) => {
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "OPTIONS,POST",
    };
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    const written = route.request().postDataJSON().operation === "write";
    return route.fulfill({
      headers,
      json: {
        status: "ok",
        recordedAt: instant,
        rating: {
          registered: true,
          score: null,
          nextVoteAt: null,
          nextWarningAt: null,
        },
        allowance: {
          vote: 0,
          warning: written ? 0 : 1,
          full: false,
          resetsAt: schedule.on + 86400000,
        },
      },
    });
  });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  await page.getByRole("button", { name: "Оцени рад", exact: true }).click();
  await expect(
    page.getByText(
      "Достигли сте дневни лимит од 10 оцена за ову рунду гласања.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("toolbar", { name: "Оцена од 0 до 10" }),
  ).toHaveCount(0);
  const dialog = page.locator("[data-assembly-rating-dialog]");
  await dialog.getByRole("button", { name: "Затвори" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Изреци опомену" }).click();
  await page.getByRole("button", { name: "Потврди опомену" }).click();
  await expect(
    page.getByText(
      "Достигли сте дневни лимит од 5 опомена за ову рунду гласања.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "У реду" })).toBeVisible();
});

test("a shared limit broadcast closes both controls and explains why on the balcony and in the modal", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(instant));
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  const vote = page.getByRole("button", { name: "Оцени рад", exact: true });
  const warning = page.getByRole("button", { name: "Изреци опомену" });
  await expect(vote).toBeVisible();
  await expect(warning).toBeVisible();
  await page.evaluate(
    ({ schedule, instant }) => {
      const channel = new BroadcastChannel("assembly-schedule");
      channel.postMessage({
        now: instant + 1,
        received: Date.now(),
        schedule: { ...schedule, fullUntil: schedule.on + 86400000 },
      });
      channel.close();
    },
    { schedule, instant },
  );
  const modal = page.getByRole("dialog", { name: "Време гласања" });
  await expect(modal).toContainText("лимит оцена и опомена за овај термин");
  await modal.getByRole("button", { name: "Затвори" }).click();
  await expect(vote).toHaveCount(0);
  await expect(warning).toHaveCount(0);
  await expect(
    page
      .locator(".assembly-seat-view .sr-only")
      .filter({ hasText: /лимит оцена и опомена за овај термин/ }),
  ).toBeAttached();
});

test("a dashboard save opens voting and dismisses the chamber notice without a socket or reload", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(instant));
  await page.route("**/api/assembly-time", (route) =>
    route.fulfill({
      json: { now: instant, schedule: { ...schedule, paused: true } },
    }),
  );
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  const modal = page.getByRole("dialog", { name: "Време гласања" });
  await expect(modal).toContainText("паузирано");
  const other = await page.context().newPage();
  await other.goto(new URL("/robots.txt", page.url()).href);
  await other.evaluate(
    ({ schedule, instant }) => {
      const channel = new BroadcastChannel("assembly-schedule");
      channel.postMessage({ schedule, now: instant + 1, received: instant });
      channel.close();
    },
    { schedule, instant },
  );
  await other.close();
  await expect(modal).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Време гласања" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "Оцени рад", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Изреци опомену" }),
  ).toBeVisible();
  await expect(
    page
      .locator(".assembly-seat-view .sr-only")
      .filter({ hasText: /Гласање је отворено до/ }),
  ).toBeAttached();
  await expect(modal).toHaveCount(0);
});

test("Cloudflare time switches the notice and MP controls together without reloading", async ({
  page,
}) => {
  // The device is three hours slow throughout the voting window.
  await page.clock.install({ time: new Date(openAt - 3 * 3600000 - 120000) });
  await page.route("**/api/assembly-time", async (route) => {
    const now = await page.evaluate(() => Date.now());
    await route.fulfill({ json: { schedule, now: now + 3 * 3600000 } });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  const notice = page.getByRole("dialog", { name: "Време гласања" });
  await expect(notice).toBeVisible();
  await page.clock.fastForward(121000);
  await expect(notice).toBeHidden();
  const vote = page.getByRole("button", { name: "Оцени рад", exact: true });
  const warning = page.getByRole("button", { name: "Изреци опомену" });
  const ticker = page
    .locator(".assembly-seat-view .sr-only")
    .filter({ hasText: /Данашње|Тренутно|Гласање је отворено/ });
  await expect(vote).toBeInViewport();
  await expect(warning).toBeInViewport();
  await vote.click({ trial: true });
  await warning.click({ trial: true });
  const hours = page
    .getByRole("dialog", { name: "Поглед са седишта" })
    .getByRole("region", { name: "Бодирога Дејан" })
    .getByText(/Гласање је отворено од/);
  await expect(hours).toHaveCount(0);
  await expect(ticker).toContainText("Гласање је отворено");
  await page.clock.fastForward(
    (votingHours.close - votingHours.open) * 3600000,
  );
  await expect(notice).toBeVisible();
  await notice.getByRole("button", { name: "Затвори" }).click();
  await expect(vote).toHaveCount(0);
  await expect(warning).toHaveCount(0);
  await expect(hours).toHaveCount(0);
  await expect(ticker).toBeAttached();
  await page.clock.fastForward(
    (24 - votingHours.close + votingHours.open) * 3600000,
  );
  await expect(vote).toHaveCount(0);
  await expect(warning).toHaveCount(0);
  await expect(notice).toContainText("Тренутно нема заказаног гласања.");
});
