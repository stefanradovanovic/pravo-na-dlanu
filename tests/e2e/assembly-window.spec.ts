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
import { expect, test, type Page } from "@playwright/test";
import { assemblyVotingPaused } from "../../convex/ratingContract";
import { speakerId } from "../../src/lib/assembly-presidium";
import { assemblyVotingWeek } from "../../src/lib/assembly-voting-week";
import saved from "../../content/assembly-ranking-archive.json" with { type: "json" };
import directory from "../../content/assembly-directory.json" with { type: "json" };

test.skip(assemblyVotingPaused, "Voting is paused");
const instant = openAt + 600000;
const weekStart = assemblyVotingWeek(instant).startsAt;
const deputy = directory.members[0];

function chamberPointsButton(page: Page) {
  return page
    .getByRole("dialog", { name: "Поглед са седишта", exact: true })
    .getByRole("button", { name: "Додели бодове", exact: true });
}

test("public rankings use the shared snapshot and display the local schedule", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(instant));
  await page.routeWebSocket("**/api/assembly-live", () => {});
  await page.route("**/api/assembly-time", (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { now: instant, schedule },
    }),
  );
  const requests: string[] = [];
  const warned = directory.members[1];
  const warningOnly = {
    memberId: warned.id,
    memberName: warned.name,
    count: 0,
    sum: 0,
    warnings: 3,
  };
  const warnedCells = ["2", "-3", "0", "3", "—", "0"];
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
            warningOnly,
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
          warningOnly,
        ],
      },
    });
  });
  await page.goto("/institucije/skupstina/rang-lista");
  const round = page.getByRole("tabpanel", { name: "Тренутно" });
  const countdowns = page.getByRole("timer");
  await expect(countdowns).toContainText("Крај гласања за:");
  await expect(page.getByText(/^Текући термин · /)).toHaveCount(0);
  await expect(page.getByText(/^Ажурирано:/)).toHaveCount(0);
  await expect(
    round
      .getByRole("row", { name: new RegExp(deputy.name) })
      .getByRole("cell")
      .nth(2),
  ).toHaveText("13");
  await expect(
    round.getByRole("row").filter({ hasText: warned.name }).getByRole("cell"),
  ).toHaveText(warnedCells);
  await page.getByRole("tab", { name: "Ова недеља" }).click();
  await expect(countdowns).toContainText("Крај гласања за:");
  await expect(page.getByText(/^Ажурирано:/)).toHaveCount(0);
  await expect(page.getByText(/Резултати се објављују највише/)).toHaveCount(0);
  await expect(
    page.getByRole("row").filter({ hasText: deputy.name }),
  ).toContainText("87");
  const weekly = page.getByRole("tabpanel", { name: "Ова недеља" });
  await expect(
    weekly.getByRole("row").filter({ hasText: warned.name }).getByRole("cell"),
  ).toHaveText(warnedCells);
  await expect(
    weekly
      .getByRole("row")
      .filter({ hasText: deputy.name })
      .getByRole("cell")
      .nth(1),
  ).toHaveText("85");
  expect(requests).toHaveLength(1);
});

test("the chamber displays the current ranking and countdown and zooms both LCDs", async ({
  page,
  hasTouch,
}, testInfo) => {
  const windowLeader = directory.members.find(({ id }) => id === "1581")!;
  const endsAt = openAt + (votingHours.close - votingHours.open) * 3600000;
  await page.clock.setFixedTime(instant);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(
    (names) => {
      const draw = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
        if (this.canvas.width === 768 && this.canvas.height === 320) {
          if (names.includes(value))
            document.documentElement.dataset.lcdLeader = value;
          if (value === "Крај гласања за:" || value === "Ресет табеле за:")
            document.documentElement.dataset.lcdCountdown = value;
        }
        return draw.call(this, value, ...args);
      };
    },
    [deputy.name, windowLeader.name],
  );
  await page.route("**/api/assembly-results?*", (route) =>
    route.fulfill({
      json: {
        term: directory.term,
        weekStart,
        firstWeek: weekStart,
        updatedAt: instant,
        intervalMinutes: 10,
        archived: false,
        profiles: [],
        totals: [
          {
            memberId: deputy.id,
            memberName: deputy.name,
            count: 4,
            sum: 40,
            warnings: 0,
          },
        ],
        votingWindow: {
          startsAt: openAt,
          endsAt,
          totals: [
            {
              memberId: windowLeader.id,
              memberName: windowLeader.name,
              count: 2,
              sum: 13,
              warnings: 1,
            },
          ],
        },
      },
    }),
  );
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  const html = page.locator("html");
  const scene = page.locator('canvas.assembly-seat-scene[tabindex="0"]');
  await expect(html).toHaveAttribute("data-lcd-leader", windowLeader.name);
  await expect(html).toHaveAttribute("data-lcd-countdown", "Крај гласања за:");
  const timer = page.getByRole("timer");
  await expect(timer).toContainText("00 секунди");
  await page.clock.setFixedTime(instant + 1_000);
  await expect(timer).toContainText("59 секунди");
  const rankingButton = page.getByRole("button", {
    name: "Табела",
    exact: true,
  });
  await rankingButton.click();
  const ranking = page.getByRole("dialog", { name: "Табела", exact: true });
  await expect(
    ranking.getByRole("tabpanel", { name: "Тренутно" }).getByRole("row").nth(1),
  ).toContainText(windowLeader.name);
  const leaderLink = ranking.getByRole("link", { name: windowLeader.name });
  if (hasTouch) {
    const { x, y, width, height } = (await ranking.boundingBox())!;
    const viewport = page.viewportSize()!;
    expect(x).toBeGreaterThan(0);
    expect(y).toBeGreaterThan(0);
    expect(x + width / 2).toBeCloseTo(viewport.width / 2, 0);
    expect(y + height / 2).toBeCloseTo(viewport.height / 2, 0);
    await expect(leaderLink).toHaveCSS("text-overflow", "ellipsis");
    const nameBounds = await leaderLink.evaluate((link, surnameLength) => {
      const surname = document.createRange();
      surname.setStart(link.firstChild!, 0);
      surname.setEnd(link.firstChild!, surnameLength);
      return {
        surnameRight: surname.getBoundingClientRect().right,
        nameRight: link.getBoundingClientRect().right,
        truncated: link.scrollWidth > link.clientWidth,
      };
    }, windowLeader.name.indexOf(" проф."));
    expect(nameBounds.truncated).toBe(true);
    expect(nameBounds.surnameRight).toBeLessThan(nameBounds.nameRight);
    const netPoints = ranking.getByRole("columnheader", { name: "Укупно" });
    await expect(netPoints).toHaveCSS("white-space", "nowrap");
    await expect(netPoints).toBeInViewport({ ratio: 1 });
  }
  const countdowns = ranking.getByRole("timer");
  await expect(countdowns).toContainText("Ажурирање за:");
  await expect(countdowns).toContainText("Крај гласања за:");
  const rows = await countdowns
    .locator(".tabular-nums")
    .evaluateAll((values) =>
      values.map((value) => value.getBoundingClientRect().top),
    );
  expect(rows[1]).toBeGreaterThan(rows[0]);
  if (hasTouch)
    await ranking.screenshot({ path: testInfo.outputPath("chamber-ranking.png") });
  await page.keyboard.press("Escape");

  const clickScreen = async (x: number, y: number) => {
    if (hasTouch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  };
  const [left, right, center] = hasTouch
    ? [[124, 278], [350, 257], [195, 422]]
    : [[578, 239], [803, 215], [640, 360]];
  for (const [display, position] of [
    ["countdown", left],
    ["ranking", right],
  ] as const) {
    await clickScreen(position[0], position[1]);
    await expect(scene).toHaveAttribute("data-zoomed-display", display);
    await expect(page.locator(".assembly-seat-view-footer")).toBeHidden();
    await clickScreen(center[0], center[1]);
    await expect(scene).not.toHaveAttribute("data-zoomed-display");
    await expect(page.locator(".assembly-seat-view-footer")).toBeVisible();
  }

  await rankingButton.click();
  if (hasTouch) await leaderLink.tap();
  else await leaderLink.press("Enter");
  await expect(ranking).toBeHidden();
  const chamber = page.getByRole("dialog", { name: "Поглед са седишта" });
  await expect(
    chamber.getByRole("region", { name: windowLeader.name, exact: true }),
  ).toBeVisible();

  await scene.press("2");
  await expect(scene).toHaveAttribute("data-zoomed-display", "ranking");
  await rankingButton.click();
  if (hasTouch) await leaderLink.tap();
  else await leaderLink.press("Enter");
  await expect(ranking).toBeHidden();
  await expect(scene).not.toHaveAttribute("data-zoomed-display");

  await page.evaluate((schedule) => {
    const now = Date.now();
    const channel = new BroadcastChannel("assembly-schedule");
    channel.postMessage({
      now: now + 1,
      received: now,
      schedule: { ...schedule, paused: true },
    });
    channel.close();
  }, schedule);
  await expect(html).toHaveAttribute("data-lcd-leader", deputy.name);
  await expect(html).toHaveAttribute("data-lcd-countdown", "Ресет табеле за:");
});

test("a two-minute session loads its closing results without waiting ten minutes", async ({
  page,
}) => {
  const close = openAt + 120000;
  await page.clock.install({ time: new Date(openAt) });
  await page.routeWebSocket("**/api/assembly-live", () => {});
  await page.route("**/api/assembly-time", async (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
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
      headers: { "Access-Control-Allow-Origin": "*" },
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
  const weekly = page.getByRole("tabpanel", { name: "Ова недеља" });
  const points = weekly
    .getByRole("row")
    .filter({ hasText: deputy.name })
    .getByRole("cell")
    .nth(1);
  const timer = page.getByRole("timer");
  await expect(timer).toHaveCSS("font-size", "15px");
  await expect(timer).toHaveText(/^Ажурирање за: [\d:]+ · Крај гласања за: [\d:]+$/);
  const refreshBox = (await timer.boundingBox())!;
  const tabsTop = (await page.getByRole("tablist").boundingBox())!.y;
  expect(refreshBox.y + refreshBox.height).toBeLessThanOrEqual(tabsTop);
  const before = await timer.innerText();
  await page.clock.fastForward(2000);
  await expect(timer).not.toHaveText(before);
  await page.clock.fastForward(124000);
  await expect(
    page.getByRole("tab", { name: "Последња сесија" }),
  ).toBeVisible();
  await expect(page.getByRole("tab", { name: "Ова недеља" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(points).toHaveText("9");
  await expect(timer).toHaveCount(0);
});

test("the chamber centers final session results for ten minutes", async ({
  page,
  hasTouch,
}) => {
  if (hasTouch) await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.routeWebSocket("**/api/assembly-live", () => {});
  const close = openAt + (votingHours.close - votingHours.open) * 3600000;
  await page.clock.install({ time: new Date(close - 60000) });
  async function advanceTo(time: number) {
    const now = await page.evaluate(() => Date.now());
    await page.clock.fastForward(Math.max(0, time - now));
  }
  await page.route("**/api/assembly-time", async (route) =>
    route.fulfill({
      json: {
        now: await page.evaluate(() => Date.now()),
        schedule: { ...schedule, windowId: 1, revision: 1, next: close },
      },
    }),
  );
  const votes = directory.members.slice(0, 29).map(({ id, name }, index) => ({
    memberId: id,
    memberName: name,
    count: 2,
    sum: [20, 18, 19][index] ?? 1,
    warnings: [2, 0, 2][index] ?? 0,
  }));
  const warningOnly = directory.members[29];
  votes.push({
    memberId: warningOnly.id,
    memberName: warningOnly.name,
    count: 0,
    sum: 0,
    warnings: 2,
  });
  let finishPublication!: () => void;
  const published = new Promise<void>((resolve) => {
    finishPublication = resolve;
  });
  await page.route("**/api/assembly-results?*", async (route) => {
    const final = (await page.evaluate(() => Date.now())) >= close;
    if (final) await published;
    const asOf = final ? close : close - 600000;
    await route.fulfill({
      json: {
        term: directory.term,
        weekStart,
        firstWeek: weekStart,
        archived: false,
        intervalMinutes: 10,
        updatedAt: asOf,
        asOf,
        scheduleRevision: 1,
        nextAt: final ? null : close,
        profiles: [],
        totals: votes,
        votingWindow: {
          startsAt: openAt,
          endsAt: close,
          windowId: 1,
          totals: final ? votes : votes.slice(2),
        },
      },
    });
  });

  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("button", { name: "Скупштина у 3Д" }).click();
  await expect(
    page.getByRole("dialog", { name: "Поглед са седишта" }),
  ).toBeVisible();
  const results = page.getByRole("region", {
    name: "Резултати последње сесије",
  });
  const waiting = page.getByRole("dialog", { name: "Резултати последње сесије" });
  await expect(results).toHaveCount(0);

  await advanceTo(close + 200);
  await expect(waiting.getByRole("status")).toHaveText(
    "Резултати се објављују…",
  );
  await expect(waiting).toHaveClass(/\bui-dialog\b/);
  await expect(waiting.getByRole("heading")).toHaveCSS("text-align", "center");
  await expect(waiting.getByRole("status")).toHaveCSS("text-align", "center");
  const statusGap = await waiting.getByRole("status").evaluate((status) =>
    status.getBoundingClientRect().top -
    status.previousElementSibling!.getBoundingClientRect().bottom,
  );
  expect(statusGap).toBeLessThanOrEqual(12);
  const waitingWidth = (await waiting.boundingBox())!.width;
  await expect(page.getByRole("dialog", { name: "Време гласања" })).toHaveCount(
    0,
  );
  await expect(results.getByRole("table")).toHaveCount(0);
  finishPublication();
  await advanceTo(close + 3000);
  await expect(waiting).toBeHidden();
  await expect(results.getByRole("table")).toBeVisible();
  await expect(
    results.getByRole("columnheader", { name: "Бр. гласова" }),
  ).toHaveCount(0);
  await expect(results.getByRole("heading")).toHaveCSS("white-space", "normal");
  await expect(results.getByRole("rowheader").first()).toHaveCSS(
    "white-space",
    "nowrap",
  );
  const warningOnlyCells = results
    .getByRole("row")
    .filter({ hasText: warningOnly.name })
    .getByRole("cell");
  await expect(warningOnlyCells.first()).toHaveText("30");
  await expect(warningOnlyCells.nth(1)).toHaveText("-2");

  const trophy = { name: "Прво место", exact: true };
  await expect(results.getByRole("img", trophy)).toHaveCount(2);
  for (const vote of votes.slice(0, 2)) {
    await expect(
      results
        .getByRole("row")
        .filter({ hasText: vote.memberName })
        .getByRole("img", trophy),
    ).toBeVisible();
  }
  const { x, y, width, height } = (await results.boundingBox())!;
  expect(width).toBeGreaterThan(waitingWidth);
  const viewport = page.viewportSize()!;
  expect(x + width / 2).toBeCloseTo(viewport.width / 2, 0);
  expect(y + height / 2).toBeCloseTo(viewport.height / 2, 0);

  const closeButton = results.getByRole("button", {
    name: "Затвори резултате",
  });
  const headerLayout = await results.evaluate(async (panel) => {
    await document.fonts.ready;
    const title = panel.querySelector("h2")!;
    const note = panel.querySelector("p")!;
    const close = panel.querySelector("button")!;
    const panelBox = panel.getBoundingClientRect();
    const titleBox = title.getBoundingClientRect();
    const closeBox = close.getBoundingClientRect();
    const icon = close.querySelector("svg")!.getBoundingClientRect();
    const lineHeight = Number.parseFloat(getComputedStyle(title).lineHeight);
    const textFits = [title, note].every((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return Array.from(range.getClientRects()).every(
        (line) =>
          line.left >= panelBox.left &&
          line.right <= closeBox.left &&
          line.top >= panelBox.top &&
          line.bottom <= panelBox.bottom,
      );
    });
    return {
      titleCenter: titleBox.top + lineHeight / 2,
      iconCenter: icon.top + icon.height / 2,
      titleInset: titleBox.left - panelBox.left,
      iconInset: panelBox.right - icon.right,
      textFits,
    };
  });
  expect(headerLayout.iconCenter).toBeCloseTo(headerLayout.titleCenter, 0);
  // The SVG viewport extends a few pixels beyond the visible X.
  expect(
    Math.abs(headerLayout.iconInset - headerLayout.titleInset),
  ).toBeLessThanOrEqual(4);
  expect(headerLayout.textFits).toBe(true);
  const closeBeforeScroll = (await closeButton.boundingBox())!;
  expect(closeBeforeScroll.y - y).toBeLessThan(20);
  expect(
    x + width - closeBeforeScroll.x - closeBeforeScroll.width,
  ).toBeLessThan(20);
  const scroller = results.getByRole("region", { name: "Табела резултата" });
  await scroller.evaluate((element) => {
    element.scrollTop = 200;
  });
  expect(
    await scroller.evaluate((element) => element.scrollTop),
  ).toBeGreaterThan(0);
  expect(await closeButton.boundingBox()).toEqual(closeBeforeScroll);

  await advanceTo(close + 595000);
  await expect(results).toBeVisible();
  await advanceTo(close + 601000);
  await expect(results).toHaveCount(0);
});

test("Sunday midnight opens the weekly winner and today's results for ten minutes", async ({
  page,
}) => {
  const close = Date.parse("2026-12-06T23:00:00Z");
  const sunday = close - 86_400_000;
  const week = assemblyVotingWeek(close - 1).startsAt;
  const start = sunday + 18 * 3_600_000;
  const row = (member: typeof deputy) => ({
    memberId: member.id,
    memberName: member.name,
    count: 1,
    sum: 10,
    warnings: 0,
  });
  const dailyWinner = directory.members[1];
  let published = false;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: new Date(close - 60_000) });
  await page.routeWebSocket("**/api/assembly-live", () => {});
  await page.route("**/api/assembly-time", async (route) =>
    route.fulfill({
      json: {
        now: await page.evaluate(() => Date.now()),
        schedule: {
          on: sunday,
          start: 18 * 60,
          end: 1440,
          paused: false,
          revision: 1,
          next: close,
        },
      },
    }),
  );
  await page.route("**/api/assembly-results?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const requested = Number(params.get("week"));
    const closing = params.get("close") === String(close) && published;
    return route.fulfill({
      json: {
        term: directory.term,
        firstWeek: week,
        weekStart: requested,
        archived: false,
        intervalMinutes: 10,
        profiles: [],
        updatedAt: closing ? close + 1000 : close - 30_000,
        nextAt: closing ? null : close,
        totals: requested === week ? [row(deputy)] : [],
        ...(requested === week && {
          votingWindow: {
            startsAt: start,
            endsAt: close,
            totals: closing ? [row(dailyWinner)] : [],
          },
        }),
      },
    });
  });
  async function advanceTo(target: number) {
    const now = await page.evaluate(() => Date.now());
    await page.clock.fastForward(Math.max(0, target - now));
  }
  await page.goto("/institucije/skupstina?lcd=static#sala-3d");
  const chamber = page.getByRole("dialog", { name: "Поглед са седишта" });
  await expect(
    chamber.locator(".assembly-seat-scene"),
  ).toHaveAccessibleDescription(/до 00:00\./);
  const results = chamber.getByRole("region", { name: "Резултати гласања" });
  await expect(results).toHaveCount(0);

  await advanceTo(close + 200);
  const weeklyTab = results.getByRole("tab", { name: "Недељни победник" });
  const dailyTab = results.getByRole("tab", { name: "Данашња сесија" });
  await expect(weeklyTab).toHaveAttribute("aria-selected", "true");
  await expect(results.getByRole("status")).toHaveText(
    "Резултати се објављују…",
  );
  const firstRead = page.waitForResponse((response) =>
    response.url().includes(`close=${close}`),
  );
  await advanceTo(close + 2400);
  await firstRead;
  await expect(results.getByRole("table")).toHaveCount(0);
  published = true;
  await advanceTo(close + 4800);
  const weeklyPanel = results.getByRole("tabpanel", {
    name: "Недељни победник",
  });
  await expect(
    weeklyPanel.getByRole("rowheader", { name: deputy.name }),
  ).toBeVisible();
  await weeklyTab.press("ArrowRight");
  await expect(dailyTab).toHaveAttribute("aria-selected", "true");
  const dailyPanel = results.getByRole("tabpanel", { name: "Данашња сесија" });
  await expect(
    dailyPanel.getByRole("rowheader", { name: dailyWinner.name }),
  ).toBeVisible();
  await expect(weeklyPanel).toBeHidden();

  await advanceTo(close + 599_000);
  await expect(results).toBeVisible();
  await advanceTo(close + 600_200);
  await expect(results).toHaveCount(0);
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

test("the ranking modal refreshes when its countdown outruns the scheduled fetch", async ({
  page,
  hasTouch,
}) => {
  const slot = instant + 600_000;
  const deadline = slot + 90_000;
  await page.clock.install({ time: instant });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.routeWebSocket("**/api/assembly-live", () => {});
  await page.addInitScript((deadline) => {
    const setTimeout = window.setTimeout.bind(window);
    // Simulate mobile timer deferral without delaying the visible countdown.
    Object.defineProperty(window, "setTimeout", {
      value(callback: TimerHandler, delay?: number, ...args: unknown[]) {
        const deferred =
          delay !== undefined && Math.abs(Date.now() + delay - deadline) < 50;
        return setTimeout(callback, deferred ? delay + 60_000 : delay, ...args);
      },
    });
  }, deadline);
  let published = false;
  let requests = 0;
  await page.route("**/api/assembly-results?*", (route) => {
    requests++;
    const totals = [
      {
        memberId: deputy.id,
        memberName: deputy.name,
        count: published ? 2 : 1,
        sum: published ? 13 : 5,
        warnings: 0,
      },
    ];
    return route.fulfill({
      json: {
        term: directory.term,
        weekStart,
        firstWeek: weekStart,
        archived: false,
        intervalMinutes: 10,
        updatedAt: published ? slot : instant,
        nextAt: published ? slot + 600_000 : slot,
        profiles: [],
        totals,
        votingWindow: {
          startsAt: openAt,
          endsAt: openAt + (schedule.end - schedule.start) * 60_000,
          totals,
        },
      },
    });
  });

  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("button", { name: "Скупштина у 3Д" }).click();
  const ranking = page.getByRole("button", { name: "Табела", exact: true });
  if (hasTouch) await ranking.tap();
  else await ranking.press("Enter");
  const drawer = page.getByRole("dialog", { name: "Табела", exact: true });
  const countdown = drawer.getByRole("timer");
  const points = drawer
    .getByRole("row")
    .filter({ hasText: deputy.name })
    .getByRole("cell")
    .nth(2);
  await expect(points).toHaveText("5");
  await expect(countdown).toHaveText(/^Ажурирање за: .*Крај гласања за:/);
  expect(requests).toBe(1);

  const now = await page.evaluate(() => Date.now());
  await page.clock.fastForward(deadline + 1000 - now);
  await expect(countdown).toHaveText(/^Ажурирање за: 0:00 · Крај гласања за:/);
  await expect.poll(() => requests, { timeout: 3_000 }).toBe(2);
  await expect(points).toHaveText("5");

  published = true;
  await page.clock.runFor(6000);
  await expect(points).toHaveText("13");
  await expect(countdown).toHaveText(/^Ажурирање за: .*Крај гласања за:/);
  expect(requests).toBeGreaterThanOrEqual(3);
});

test("published standings update silently on reload and on schedule", async ({
  page,
}) => {
  const loadedAt = Date.UTC(2026, 11, 3, 17, 20);
  const [voted, warned] = [speakerId, "1460"].map((id) =>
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

  const card = page
    .getByRole("dialog", { name: "Поглед са седишта" })
    .getByRole("img", { name: new RegExp(`^Картица: ${voted.memberName}\\.`) });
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
  await page.goto("/institucije/skupstina#sala-3d");
  await expectPoints(netPoints + 1);
  // Keep the held request from timing out while the reloaded card mounts.
  await page.clock.pauseAt(loadedAt + 60_000);
  reloading = true;
  try {
    await page.reload();
    await expectPoints(netPoints);
  } finally {
    release();
    await page.clock.resume();
  }
  await expectPoints(netPoints + 1);
  await expectNoActivity();

  const scheduledRead = page.waitForResponse("**/api/assembly-results?*");
  await page.clock.fastForward(691_000);
  await (await scheduledRead).finished();
  await expectPoints(netPoints + 1);

  increase = 2;
  await page.clock.fastForward(6000);
  await expectPoints(netPoints + 2);
  await expectNoActivity();
});

test("grades and warnings close their pickers after saving", async ({
  page,
}) => {
  test.skip(
    !process.env.ASSEMBLY_DIALOG_FIXTURE,
    "Requires a build with voting configured",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: new Date(instant) });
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
  const cooldownMs = 5 * 60_000;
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
          nextVoteAt:
            operation === "write" && score === 8 ? instant + cooldownMs : null,
          nextWarningAt:
            operation === "write" && score === "warning"
              ? instant + 2 * cooldownMs
              : null,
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
  const vote = chamberPointsButton(page);
  await vote.click();
  await expect(
    page.getByRole("toolbar", { name: "Оцена од 0 до 10" }),
  ).toBeVisible();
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
  const artwork = page.locator(".assembly-seat-artwork");
  await artwork.evaluate((element) => {
    const observer = new MutationObserver(() => {
      const sparks = element.querySelectorAll(
        ".assembly-artwork-vote-sparks > span",
      );
      if (!sparks.length) return;
      element.setAttribute("data-test-spark-count", String(sparks.length));
      const points = element.querySelector('[data-rating-glow="vote"] [data-vote-points]');
      if (points?.textContent === "+8") {
        element.setAttribute("data-test-points-size", getComputedStyle(points).fontSize);
      }
      observer.disconnect();
    });
    observer.observe(element, { childList: true, subtree: true });
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.getByRole("button", { name: "8", exact: true }).click();
  await expect(page.locator("[data-assembly-rating-dialog]")).not.toBeAttached();
  await expect(artwork).toHaveAttribute("data-test-spark-count", "32");
  await expect(artwork).toHaveAttribute("data-test-points-size", "18px");
  await expect(artwork).toHaveAttribute("data-assembly-voted", "true");
  await expect(activity.locator('[data-rating-glow="vote"]')).toHaveCount(0);
  await expect(artwork).toHaveAttribute("data-assembly-voted", "true");
  expect(operations).toEqual(["read", "write", "write"]);
  await page.clock.fastForward(cooldownMs);
  await expect(artwork).not.toHaveAttribute("data-assembly-voted", "true");
  expect(operations).toEqual(["read", "write", "write"]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(card).toHaveAttribute(
    "aria-label",
    /Ранг: 1\. Нето поени: 12\./,
  );

  await page.getByRole("button", { name: "Опомени" }).click();
  const warningPicker = page.getByRole("dialog", {
    name: "Опомена за посланика",
  });
  await expect(warningPicker.getByText("Преостало опомена: 5")).toBeVisible();
  await warningPicker.getByRole("button", { name: "Потврди опомену" }).click();
  await expect(page.locator("[data-assembly-rating-dialog]")).not.toBeAttached();
  await expect(card).toHaveAttribute(
    "aria-label",
    /Нето поени: 11\. Опомене: 1/,
  );
  await expect(
    activity.locator('[data-rating-glow="warning"] [data-warning]'),
  ).toBeVisible();
  const glow = artwork.locator(".assembly-seat-glow");
  const warningFilter = await glow.evaluate((element) => getComputedStyle(element).filter);
  await page.clock.fastForward(3_000);
  await expect(activity.locator('[data-rating-glow="warning"]')).toHaveCount(0);
  await expect(artwork).toHaveAttribute("data-assembly-warned", "true");
  await expect(glow).toHaveCSS("filter", warningFilter);
  const rankingButton = page.getByRole("button", {
    name: "Табела",
    exact: true,
  });
  await rankingButton.press("Enter");
  await expect(
    page.getByRole("dialog", { name: "Табела", exact: true }),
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
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  await expect(artwork).toHaveAttribute("data-assembly-warned", "true");
  await expect(glow).toHaveCSS("filter", warningFilter);
  await page.clock.fastForward(2 * cooldownMs);
  await expect(artwork).not.toHaveAttribute("data-assembly-warned", "true");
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
  await expect(page.getByText(/^Ажурирано:/)).toHaveCount(0);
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

test("the 3D entry results expire in seven seconds unless the visitor interacts", async ({
  page,
}) => {
  const lastEnd = outside.valueOf() - 24 * 3600000;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: new Date(outside.valueOf() - 1000) });
  await page.clock.pauseAt(outside);
  await page.route("**/api/assembly-time", (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { now: outside.valueOf(), schedule: { ...schedule, on: 0 } },
    }),
  );
  await page.route("**/api/assembly-results?*", (route) =>
    route.fulfill({
      json: {
        term: directory.term,
        weekStart,
        firstWeek: weekStart,
        archived: false,
        intervalMinutes: 10,
        updatedAt: lastEnd,
        nextAt: null,
        totals: [],
        profiles: [],
        votingWindow: {
          startsAt: lastEnd - 3600000,
          endsAt: lastEnd,
          totals: directory.members.slice(0, 30).map(({ id, name }) => ({
            memberId: id,
            memberName: name,
            count: 1,
            sum: 9,
            warnings: 0,
          })),
        },
      },
    }),
  );
  await page.goto("/institucije/skupstina#mapa-poslanika");
  const results = page.getByRole("region", {
    name: "Резултати последње сесије",
  });
  const enter = page.getByRole("button", { name: "Скупштина у 3Д" });
  const chamber = page.getByRole("dialog", { name: "Поглед са седишта" });
  await expect(results).toHaveCount(0);
  await enter.click();
  await expect(results.getByRole("table")).toBeVisible();
  await expect(results).toContainText(
    "За информације о терминима гласања запратите профил",
  );
  const profile = results.getByRole("link", { name: "@iamklara_" });
  await expect(profile).toHaveAttribute(
    "href",
    "https://www.instagram.com/iamklara_/",
  );
  await expect(page.getByRole("dialog", { name: "Време гласања" })).toHaveCount(
    0,
  );
  await page.clock.fastForward(5000);
  await expect(results).toBeVisible();
  await page.clock.fastForward(2000);
  await expect(results).toBeHidden();
  await page.clock.resume();
  await page.keyboard.press("Escape");
  await expect(chamber).toBeHidden();
  await enter.click();
  await expect(results).toHaveCount(0);
  await page.reload();
  const scroller = results.getByRole("region", { name: "Табела резултата" });
  await scroller.evaluate(async (element) => {
    const scrolled = new Promise<void>((resolve) =>
      element.addEventListener("scroll", () => resolve(), { once: true }),
    );
    element.scrollTop = 120;
    await scrolled;
  });
  await page.clock.fastForward(8000);
  await expect(results).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(results).toBeHidden();
  await expect(chamber).toBeVisible();
});

test("the ranking modal tints the leading rows and separates sessions, weeks and archives", async ({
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
  const weeklyResults = directory.members
    .slice(1, 101)
    .map(({ id, name }, index) => ({
      memberId: id,
      memberName: name,
      count: 1,
      sum: 1,
      warnings: index,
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
        totals: archived
          ? [
              { ...results, count: 7, sum: 35 },
              { ...otherResults[0], count: 4, sum: 35 },
            ]
          : [{ ...results, count: 12, sum: 87 }, ...weeklyResults],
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
  const sessionResults = page.getByRole("region", {
    name: "Резултати последње сесије",
  });
  await sessionResults
    .getByRole("button", { name: "Затвори резултате" })
    .click();
  await expect(sessionResults).toHaveCount(0);
  const ranking = page.getByRole("button", { name: "Табела", exact: true });
  if (hasTouch) await ranking.tap();
  else await ranking.press("Enter");
  await expect(page.getByRole("tab", { name: "Ова недеља" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const weekly = page.getByRole("tabpanel", { name: "Ова недеља" });
  const trophy = { name: "Прво место", exact: true };
  const weeklyWinner = weekly.getByRole("row", {
    name: new RegExp(deputy.name),
  });
  await expect(weeklyWinner).toContainText("87");
  const goldMedal = weeklyWinner.getByRole("img", trophy);
  await expect(goldMedal).toBeVisible();
  await expect(goldMedal).toHaveCSS("position", "absolute");
  await expect(weekly.getByRole("img", { name: "Друго место" })).toBeVisible();
  await expect(weekly.getByRole("img", { name: "Треће место" })).toBeVisible();
  const portrait = await weeklyWinner.locator("img").boundingBox();
  if (hasTouch) expect(portrait!.width).toBeGreaterThanOrEqual(28);
  const badge = await goldMedal.boundingBox();
  expect(badge!.x).toBeLessThan(portrait!.x + portrait!.width);
  expect(badge!.x + badge!.width).toBeGreaterThan(portrait!.x + portrait!.width);
  expect(badge!.y).toBeLessThan(portrait!.y + portrait!.height);
  expect(badge!.y + badge!.height).toBeGreaterThan(portrait!.y + portrait!.height);
  const leaders = weekly.locator("tbody tr[data-ranking-place]");
  await expect(leaders).toHaveCount(3);
  const leaderColors = await leaders.evaluateAll((rows) => rows.map((row) => getComputedStyle(row).backgroundColor));
  expect(new Set(leaderColors).size).toBe(3);
  const cameraLink = `/institucije/skupstina#sala-3d-poslanik-${deputy.id}`;
  await expect(weeklyWinner.getByRole("link", { name: deputy.name })).toHaveAttribute("href", cameraLink);
  const winnerPortrait = weeklyWinner.locator("img");
  await expect(winnerPortrait).toHaveAttribute("src", `/assembly/portraits/${deputy.id}.jpg`);
  await expect.poll(() => winnerPortrait.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(weeklyWinner.getByRole("rowheader")).toHaveCSS("vertical-align", "middle");
  const deputyHeader = weekly.getByRole("columnheader", { name: "Посланик" });
  await expect(deputyHeader).toBeVisible();
  await expect(deputyHeader).toHaveCSS("font-weight", "500");
  await expect(weekly.getByRole("timer")).toHaveCount(0);
  await expect(weekly.getByText(/^Ажурирано:/)).toHaveCount(0);
  await expect(weekly.getByText("Данашње гласање је завршено.")).toHaveCount(0);
  const rankHeader = weekly.getByRole("columnheader", { name: "Ранг" });
  await expect(rankHeader).toBeVisible();
  await expect(rankHeader).toHaveCSS("font-weight", "500");
  const drawer = page.getByRole("dialog", {
    name: "Табела",
    exact: true,
  });
  const tabList = drawer.getByRole("tablist");
  async function headerPositions() {
    const column = drawer.getByRole("columnheader", { name: "Посланик" });
    await expect(column).toBeVisible();
    return {
      tabs: (await tabList.boundingBox())!.y,
    };
  }
  const closedHeaderPositions = await headerPositions();
  const lastSessionTab = page.getByRole("tab", { name: "Последња сесија" });
  await lastSessionTab.click();
  const window = page.getByRole("tabpanel", {
    name: /^(Последња сесија|Тренутно)$/,
  });
  expect(await headerPositions()).toEqual(closedHeaderPositions);
  await expect(drawer.getByText(/^Термин · /)).toHaveCount(0);
  const title = (await drawer
    .getByRole("heading", { name: "Табела" })
    .boundingBox())!;
  await expect(drawer.getByText(/^Ажурирано:/)).toHaveCount(0);
  const cells = window
    .getByRole("row", { name: new RegExp(deputy.name) })
    .getByRole("cell");
  await expect(cells.nth(2)).toHaveText("7");
  await expect(cells.last()).toHaveText("2");
  await expect(window.getByRole("img", trophy)).toHaveCount(1);
  await expect(drawer.getByRole("timer")).toHaveCount(0);
  if (hasTouch) {
    await expect(tabList).toHaveCSS("scrollbar-width", "none");
    await expect(tabList).toHaveCSS("overflow-x", "auto");
    await expect(tabList).toHaveCSS("overflow-y", "hidden");
    const tabs = drawer.getByRole("tab");
    const tabTop = (await tabs.first().boundingBox())!.y;
    for (const tab of await tabs.all()) {
      expect((await tab.boundingBox())!.y).toBeCloseTo(tabTop, 0);
    }
    const firstLabelLeft = await tabs.first().evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect().left;
    });
    expect(firstLabelLeft).toBeCloseTo(title.x, 0);
    const firstTab = (await tabs.first().boundingBox())!;
    const secondTab = (await tabs.nth(1).boundingBox())!;
    expect(secondTab.x - firstTab.x - firstTab.width).toBeGreaterThanOrEqual(8);
    const list = (await tabList.boundingBox())!;
    const scroll = await tabList.evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
      return {
        offset: element.scrollLeft,
        max: element.scrollWidth - element.clientWidth,
      };
    });
    expect(scroll.offset).toBeCloseTo(scroll.max, 0);
    const lastTab = (await tabs.last().boundingBox())!;
    expect(lastTab.x + lastTab.width).toBeLessThanOrEqual(
      list.x + list.width + 1,
    );
    await tabList.evaluate((element) => {
      element.scrollLeft = 0;
    });
    const scroller = window.getByRole("region", { name: "Табела резултата" });
    const columnHeader = scroller.getByRole("columnheader", {
      name: "Посланик",
    });
    await expect(scroller.getByText("Померите табелу водоравно.")).toHaveCount(
      0,
    );
    const viewportTop = await scroller.evaluate(
      (el) => el.getBoundingClientRect().top,
    );
    await scroller.evaluate((element) => {
      element.scrollTop = 200;
    });
    expect(
      await scroller.evaluate((element) => element.scrollTop),
    ).toBeGreaterThan(0);
    expect(
      await columnHeader.evaluate((el) => el.getBoundingClientRect().top),
    ).toBeCloseTo(viewportTop, 0);
    expect((await tabs.first().boundingBox())!.y).toBeCloseTo(tabTop, 0);
  }
  await page.getByRole("tab", { name: "Архива" }).click();
  await expect(window).toBeHidden();
  const archive = page.getByRole("tabpanel", { name: "Архива" });
  const archivePicker = drawer.getByRole("combobox", {
    name: "Недеља гласања",
  });
  await expect(archivePicker).toBeVisible();
  const picker = (await archivePicker.boundingBox())!;
  expect(picker.x).toBeCloseTo(title.x, 0);
  expect(picker.y).toBeGreaterThan(closedHeaderPositions.tabs);
  await archivePicker.press("Enter");
  await page.getByRole("option").first().click();
  await expect(archivePicker).toHaveAttribute("aria-expanded", "false");
  await expect(
    archive.getByRole("row", { name: new RegExp(deputy.name) }),
  ).toContainText("35");
  expect(await headerPositions()).toEqual(closedHeaderPositions);
  await expect(archive.getByRole("img", trophy)).toHaveCount(2);
  for (const name of [deputy.name, otherResults[0].memberName]) {
    await expect(
      archive
        .getByRole("row")
        .filter({ hasText: name })
        .getByRole("img", trophy),
    ).toBeVisible();
  }
  await lastSessionTab.click();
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
  await expect(window).toHaveAccessibleName("Тренутно");
  await expect(window).toContainText(
    "Резултати овог термина још нису објављени.",
  );
  await expect(drawer.getByRole("timer")).toBeVisible();
  await expect(window.getByRole("timer")).toHaveCount(0);
  await expect(cells.nth(2)).toHaveCount(0);
  newWindowPublished = true;
  await updateSchedule(true);
  const liveCountdowns = drawer.getByRole("timer");
  await expect(liveCountdowns).toContainText("Крај гласања за:");
  await expect(cells.nth(2)).toHaveText("5");
  await expect(window.getByRole("img", trophy)).toHaveCount(0);
  const liveHeaderPositions = await headerPositions();
  await page.getByRole("tab", { name: "Ова недеља" }).click();
  await expect(liveCountdowns).toContainText("Крај гласања за:");
  expect(await headerPositions()).toEqual(liveHeaderPositions);
  await page.getByRole("tab", { name: "Архива" }).click();
  await expect(liveCountdowns).toContainText("Крај гласања за:");
  expect(await headerPositions()).toEqual(liveHeaderPositions);

  await page.getByRole("tab", { name: "Ова недеља" }).click();
  await weeklyWinner.getByRole("link", { name: deputy.name }).click();
  await expect(drawer).toBeHidden();
  const selectedCard = page.locator(".assembly-seat-deputy");
  await expect(selectedCard).toHaveAttribute("aria-label", deputy.name);

  await page.goto("/institucije/skupstina/rang-lista");
  await page.getByRole("tab", { name: "Ова недеља" }).click();
  await weeklyWinner.getByRole("link", { name: deputy.name }).click();
  await expect(page).toHaveURL(cameraLink);
  await expect(selectedCard).toHaveAttribute("aria-label", deputy.name);
  await page.unrouteAll({ behavior: "wait" });
});

test("a newly scheduled window updates the chamber intro and LCD without reloading", async ({
  page,
  hasTouch,
}) => {
  await page.clock.setFixedTime(outside);
  await page.route("**/api/assembly-time", (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { now: outside.valueOf(), schedule: { ...schedule, on: 0 } },
    }),
  );
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
      if (value.startsWith("ГЛАСАЊЕ ЈЕ ЗАКАЗАНО"))
        document.documentElement.dataset.lastCaption = value;
      return draw.call(this, value, ...args);
    };
  });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  const results = page.getByRole("dialog", {
    name: "Резултати последње сесије",
  });
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  await results.getByRole("link", { name: "@iamklara_" }).focus();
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
  const upcoming = page.getByRole("dialog", {
    name: "Термин гласања",
  });
  await expect(upcoming).toContainText(message);
  await expect(upcoming.getByRole("heading")).toHaveCSS("text-align", "center");
  await expect(upcoming.getByRole("table")).toHaveCount(0);
  await expect(results).toHaveCount(0);
  await expect(page.locator(".assembly-seat-view p.sr-only")).toContainText(
    message,
  );
  await expect(page.locator("html")).toHaveAttribute(
    "data-last-caption",
    message.toLocaleUpperCase("sr-Cyrl"),
  );
  const close = upcoming.getByRole("button", { name: "Затвори обавештење" });
  await expect(close).toHaveClass(/\bui-dialog-close\b/);
  await close.focus();
  await expect(close).toBeFocused();
  await upcoming.getByRole("heading").click();
  await expect(upcoming).toBeVisible();
  const chamber = page.getByRole("dialog", { name: "Поглед са седишта" });
  if (hasTouch) await page.touchscreen.tap(5, 5);
  else await page.mouse.click(5, 5);
  await expect(upcoming).toHaveCount(0);
  await expect(chamber).toBeVisible();
});

test("grades used on another deputy are disabled for the rest of the round", async ({
  page,
  hasTouch,
}) => {
  test.skip(!process.env.ASSEMBLY_DIALOG_FIXTURE, "Requires voting configuration");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date(instant));
  await page.routeWebSocket("**/api/assembly-live", () => {});
  await page.addInitScript(() =>
    localStorage.setItem("assembly-rating-guest", crypto.randomUUID()),
  );
  const usedScores: number[] = [];
  const submitted: number[] = [];
  await page.route("**/assembly-ratings", async (route) => {
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "OPTIONS,POST",
    };
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    const { operation, score } = route.request().postDataJSON();
    if (operation === "write") {
      submitted.push(score);
      usedScores.push(score);
    }
    return route.fulfill({
      headers,
      json: {
        status: "ok",
        rating: {
          registered: true,
          score: null,
          nextVoteAt: null,
          nextWarningAt: null,
        },
        allowance: {
          limits: { vote: 12, warning: 5 },
          vote: 12 - usedScores.length,
          warning: 5,
          full: false,
          resetsAt: schedule.on + 86400000,
          usedScores,
        },
      },
    });
  });

  await page.goto("/institucije/skupstina#mapa-poslanika");
  const vote = chamberPointsButton(page);
  const grades = page.getByRole("toolbar", { name: "Оцена од 1 до 12" });
  const five = grades.getByRole("button", { name: "5", exact: true });
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  await vote.click();
  await expect(grades.getByRole("button")).toHaveCount(12);
  const picker = page.getByRole("dialog", { name: "Додели бодове" });
  await expect(
    picker.getByText("Преостало у овој рунди", { exact: true }),
  ).toHaveCount(0);
  await five.click();
  await expect(picker).toBeHidden();

  await page.getByRole("button", { name: "Назад на мапу" }).click();
  await page.getByRole("radio", { name: deputy.name, exact: true }).press("Enter");
  await vote.click();
  await expect(
    page.getByRole("dialog", { name: "Додели бодове" }).getByText(deputy.name),
  ).toBeVisible();
  await expect(five).toBeDisabled();
  await expect(five).toHaveCSS("opacity", "0.45");
  await expect(five).toHaveCSS("pointer-events", "none");
  if (!hasTouch) {
    const usedGrade = (await five.boundingBox())!;
    await page.mouse.move(
      usedGrade.x + usedGrade.width / 2,
      usedGrade.y + usedGrade.height / 2,
    );
    expect(await five.evaluate((grade) => grade.matches(":hover"))).toBe(false);
  }
  await five.press("Enter");
  expect(submitted).toEqual([5]);
  const twelve = grades.getByRole("button", { name: "12", exact: true });
  await expect(twelve).toHaveCSS("border-top-style", "solid");
  if (!hasTouch) {
    await twelve.hover();
    await expect(twelve).toHaveCSS("background-color", "rgb(150, 62, 53)");
  }
  await twelve.click();
  await expect(picker).toBeHidden();
  expect(submitted).toEqual([5, 12]);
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
  let warnings = 1;
  await page.route("**/assembly-ratings", async (route) => {
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "OPTIONS,POST",
    };
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (route.request().postDataJSON().operation === "write") warnings--;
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
          warning: warnings,
          full: false,
          resetsAt: schedule.on + 86400000,
        },
      },
    });
  });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  await chamberPointsButton(page).click();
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
  await page.getByRole("button", { name: "Опомени" }).click();
  await expect(dialog.getByText("Преостало опомена: 1")).toBeVisible();
  await page.getByRole("button", { name: "Потврди опомену" }).click();
  await expect(dialog).not.toBeAttached();
  await page.getByRole("button", { name: "Опомени" }).click();
  await expect(
    page.getByText(
      "Достигли сте дневни лимит од 5 опомена за ову рунду гласања.",
    ),
  ).toBeVisible();
  await expect(dialog.getByText("Преостало опомена: 0")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Потврди опомену" })).toHaveCount(0);
});

test("a shared limit broadcast closes both controls and explains why on the balcony", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(instant));
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  const vote = chamberPointsButton(page);
  const warning = page.getByRole("button", { name: "Опомени" });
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
  await expect(vote).toHaveCount(0);
  await expect(warning).toHaveCount(0);
  await expect(
    page
      .locator(".assembly-seat-view .sr-only")
      .filter({ hasText: /лимит оцена и опомена за овај термин/ }),
  ).toBeAttached();
});

test("a dashboard save opens voting and dismisses the entry results without a socket or reload", async ({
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
  const results = page.getByRole("dialog", {
    name: "Резултати последње сесије",
  });
  await expect(results).toBeVisible();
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
  await expect(results).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Време гласања" })).toHaveCount(
    0,
  );
  await expect(
    chamberPointsButton(page),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Опомени" }),
  ).toBeVisible();
  await expect(
    page
      .locator(".assembly-seat-view .sr-only")
      .filter({ hasText: /Гласање у овој сали је отворено до/ }),
  ).toBeAttached();
  await expect(results).toHaveCount(0);
});

test("Cloudflare time switches the scheduled intro, MP controls and closing results", async ({
  page,
  hasTouch,
}) => {
  // The device is three hours slow throughout the voting window.
  await page.clock.install({ time: new Date(openAt - 3 * 3600000 - 120000) });
  let current = schedule;
  await page.routeWebSocket("**/api/assembly-live", () => {});
  await page.route("**/api/assembly-time", async (route) => {
    const now = await page.evaluate(() => Date.now());
    await route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { schedule: current, now: now + 3 * 3600000 },
    });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  const results = page.getByRole("dialog", {
    name: "Резултати последње сесије",
  });
  const upcoming = page.getByRole("dialog", {
    name: "Термин гласања",
  });
  await expect(upcoming).toContainText(
    `Гласање је заказано за данас од ${votingHours.open}:00 до ${votingHours.close}:00 по српском времену.`,
  );
  await expect(results).toHaveCount(0);
  const profile = upcoming.getByRole("link", { name: "@iamklara_" });
  await expect(profile).toHaveAttribute(
    "href",
    "https://www.instagram.com/iamklara_/",
  );
  await profile.focus();
  await page.clock.fastForward(121000);
  await expect(upcoming).toHaveCount(0);
  await expect(results).toBeHidden();
  const vote = chamberPointsButton(page);
  const warning = page.getByRole("button", { name: "Опомени" });
  const ticker = page
    .locator(".assembly-seat-view .sr-only")
    .filter({
      hasText: /Данашње|Тренутно|Гласање у овој сали је отворено|Гласање је продужено/,
    });
  await expect(vote).toBeInViewport();
  await expect(warning).toBeInViewport();
  await vote.click({ trial: true });
  await warning.click({ trial: true });
  const hours = page
    .getByRole("dialog", { name: "Поглед са седишта" })
    .getByRole("region", { name: "Бодирога Дејан" })
    .getByText(/Гласање је отворено од/);
  await expect(hours).toHaveCount(0);
  await expect(ticker).toContainText(
    `Гласање у овој сали је отворено до ${votingHours.close}:00.`,
  );
  const extension = { ...schedule, end: schedule.end + 30, extended: true };
  current = extension;
  await page.evaluate((schedule) => {
    const received = Date.now();
    const channel = new BroadcastChannel("assembly-schedule");
    channel.postMessage({ now: received + 3 * 3600000, received, schedule });
    channel.close();
  }, extension);
  await expect(ticker).toContainText(
    `Гласање је продужено до ${votingHours.close}:30.`,
  );
  await page.clock.fastForward(
    (votingHours.close - votingHours.open) * 3600000,
  );
  await expect(results).toBeHidden();
  await expect(vote).toBeInViewport();
  await page.clock.fastForward(30 * 60000);
  await expect(results).toBeVisible();
  if (hasTouch) await page.touchscreen.tap(10, 10);
  else await page.mouse.click(10, 10);
  await expect(results).toHaveCount(0);
  await expect(
    page.getByRole("dialog", { name: "Поглед са седишта" }),
  ).toBeVisible();
  await expect(vote).toHaveCount(0);
  await expect(warning).toHaveCount(0);
  await expect(hours).toHaveCount(0);
  await expect(ticker).toBeAttached();
  await page.clock.fastForward(
    (24 - votingHours.close + votingHours.open - 0.5) * 3600000,
  );
  await expect(vote).toHaveCount(0);
  await expect(warning).toHaveCount(0);
  await expect(ticker).toContainText("Тренутно нема заказаног гласања.");
  await expect(results).toHaveCount(0);
});
