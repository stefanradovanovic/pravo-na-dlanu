import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import directory from "../../content/assembly-directory.json" with { type: "json" };
import { assemblyVotingPaused } from "../../convex/ratingContract";

const assemblyPath = "/institucije/skupstina#mapa-poslanika";
const instant = Date.parse("2026-12-10T15:00:00+01:00");
const sessionEnd = instant + 120_000;
const deputy = directory.members.find(({ id }) => id === "1460")!;
const credentialKey = "assembly-rating-guest";

test("a personal board shows confirmed grades, survives reload, and resets with the round", async ({
  page,
  context,
  hasTouch,
}, testInfo) => {
  test.skip(
    assemblyVotingPaused || !process.env.ASSEMBLY_DIALOG_FIXTURE,
    "Requires voting configuration.",
  );
  const observer = await context.newPage();
  if (hasTouch) await observer.setViewportSize({ width: 320, height: 720 });
  await observer.clock.install({ time: instant });
  await page.clock.setFixedTime(instant);
  for (const tab of [page, observer]) {
    await tab.emulateMedia({ reducedMotion: "reduce" });
    await tab.routeWebSocket("**/api/assembly-live", () => {});
    await tab.route("**/api/assembly-time", (route) =>
      route.fulfill({
        headers: { "Access-Control-Allow-Origin": "*" },
        json: {
          now: instant,
          schedule: {
            on: Date.parse("2026-12-10T00:00:00+01:00"),
            start: 14 * 60,
            end: 16 * 60,
            paused: false,
            windowId: 1,
          },
        },
      }),
    );
  }
  const gradesByBrowser = new Map<
    string,
    { score: number; memberId: string }[]
  >();
  let writeCount = 0;
  let boardReads = 0;
  let roundEnded = false;
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "OPTIONS,POST",
  };
  await context.route("**/assembly-ratings", async (route) => {
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    const { operation, score, memberId, credential } = route
      .request()
      .postDataJSON();
    const grades = gradesByBrowser.get(credential) ?? [];
    if (operation === "board") {
      boardReads++;
      return route.fulfill({
        headers,
        json: {
          status: "ok",
          now: roundEnded ? sessionEnd : instant,
          endsAt: roundEnded ? null : sessionEnd,
          grades: roundEnded ? [] : grades,
        },
      });
    }
    if (operation === "write") {
      if (++writeCount === 1)
        return route.fulfill({
          status: 503,
          headers,
          json: { status: "unavailable" },
        });
      grades.push({ score, memberId });
      gradesByBrowser.set(credential, grades);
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
          vote: 12 - grades.length,
          warning: 5,
          usedScores: grades.map(({ score }) => score),
          resetsAt: sessionEnd,
          full: false,
        },
      },
    });
  });

  await observer.bringToFront();
  await Promise.all([
    observer.waitForResponse("**/api/assembly-time"),
    observer.goto(assemblyPath),
  ]);
  const boardTrigger = observer.getByRole("button", {
    name: "Моје оцене",
    exact: true,
  });
  const board = observer.getByRole("dialog", {
    name: "Моје оцене",
    exact: true,
  });
  const boardTable = board.getByRole("table", { name: "Поени од 12 до 1" });
  const tableRegion = board.getByRole("region", { name: "Табела резултата" });
  const slots = boardTable.locator("tbody tr");
  const best = slots.first();
  const share = board.getByRole("button", { name: "Подели" });
  await boardTrigger.press("Enter");
  await expect(board).toBeVisible();
  await expect(boardTable.getByRole("columnheader")).toHaveText([
    "Посланик",
    "Поена",
  ]);
  await expect(slots).toHaveCount(12);
  await expect(boardTable).toHaveCSS("border-bottom-width", "1px");
  await expect(board.getByText("—", { exact: true })).toHaveCount(12);
  await expect(best.getByRole("cell")).toHaveText("12");
  await expect(best.getByRole("cell")).toHaveCSS("text-align", "center");
  await expect(slots.last().getByRole("cell")).toHaveText("1");
  await expect(share).toBeDisabled();
  await expect
    .poll(async () => {
      const modalBox = (await board.boundingBox())!;
      const resultsBox = (await boardTable.boundingBox())!;
      return Math.abs(
        resultsBox.x -
          modalBox.x -
          (modalBox.x + modalBox.width - (resultsBox.x + resultsBox.width)),
      );
    })
    .toBeLessThan(1);
  const shareBox = (await share.boundingBox())!;
  const tableBox = (await tableRegion.boundingBox())!;
  expect(shareBox.x + shareBox.width).toBeCloseTo(
    tableBox.x + tableBox.width,
    0,
  );
  expect(
    await observer.evaluate((key) => localStorage.getItem(key), credentialKey),
  ).toBeNull();
  expect(boardReads).toBe(0);
  await observer.keyboard.press("Escape");
  await expect(board).toBeHidden();
  await expect(boardTrigger).toBeFocused();

  await page.bringToFront();
  await Promise.all([
    page.waitForResponse("**/api/assembly-time"),
    page.goto(assemblyPath),
  ]);
  const credential = await page.evaluate((key) => {
    const credential = crypto.randomUUID();
    localStorage.setItem(key, credential);
    return credential;
  }, credentialKey);
  await boardTrigger.click();
  await expect(boardTable.locator("tbody")).toHaveAttribute(
    "aria-busy",
    "false",
  );
  await page
    .getByRole("radio", { name: deputy.name, exact: true })
    .press("Enter");
  const seat = page.getByRole("dialog", { name: "Поглед са седишта" });
  const nav = seat.getByRole("navigation", { name: "Навигација у сали" });
  await expect(nav).toHaveCSS("background-color", "rgb(255, 254, 250)");
  await expect(nav).toHaveCSS("outline-style", hasTouch ? "none" : "solid");
  await expect(nav).toHaveCSS(
    "border-top-left-radius",
    hasTouch ? "0px" : "6px",
  );
  const seatBoard = nav.getByRole("button", {
    name: "Моје оцене",
    exact: true,
  });
  const icon = (await seatBoard.locator("svg").boundingBox())!;
  const label = (await seatBoard
    .getByText("Оцене", { exact: true })
    .boundingBox())!;
  expect(label.y).toBeGreaterThan(icon.y + icon.height);
  await expect(seatBoard).toHaveCSS("color", "rgb(150, 62, 53)");
  await expect(seatBoard.locator("svg")).toHaveCSS("color", "rgb(150, 62, 53)");
  if (!hasTouch) {
    await seatBoard.hover();
    await expect(seatBoard).toHaveCSS("color", "rgb(0, 0, 0)");
    await expect(seatBoard.locator("svg")).toHaveCSS("color", "rgb(0, 0, 0)");
  }
  await seatBoard.click();
  await expect(page.getByRole("dialog", { name: "Моје оцене" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(seat).toBeVisible();
  await expect(seatBoard).toBeFocused();

  const tableTrigger = nav.getByRole("button", { name: "Табела", exact: true });
  await tableTrigger.click();
  const table = page.getByRole("dialog", { name: "Табела", exact: true });
  await expect(table).toBeVisible();
  const rankingClose = (await table
    .getByRole("button", { name: "Затвори", exact: true })
    .boundingBox())!;
  const boardClose = (await board
    .getByRole("button", { name: "Затвори", exact: true })
    .boundingBox())!;
  expect(boardClose.width).toBe(rankingClose.width);
  expect(boardClose.height).toBe(rankingClose.height);
  await table.getByRole("button", { name: "Затвори", exact: true }).click();
  await expect(tableTrigger).toBeFocused();

  const vote = seat.getByRole("button", { name: "Додели бодове", exact: true });
  const choices = page.getByRole("dialog", {
    name: "Додели бодове",
    exact: true,
  });
  const grade = choices.getByRole("button", { name: "12", exact: true });
  await vote.click();
  await expect(grade).toBeEnabled();
  await expect(
    choices.getByText("Преостало у овој рунди", { exact: true }),
  ).toHaveCount(0);
  const instruction = choices.getByText(
    "Сваку оцену можете дати једном у овој рунди.",
    { exact: true },
  );
  await expect(instruction).toBeVisible();
  const [nameBox, scoresBox, instructionBox] = await Promise.all([
    choices.getByText(deputy.name, { exact: true }).boundingBox(),
    choices.getByRole("toolbar", { name: "Оцена од 1 до 12" }).boundingBox(),
    instruction.boundingBox(),
  ]);
  const gapAbove = scoresBox!.y - (nameBox!.y + nameBox!.height);
  const gapBelow = instructionBox!.y - (scoresBox!.y + scoresBox!.height);
  expect(gapBelow).toBeGreaterThan(0);
  expect(gapBelow).toBeCloseTo(gapAbove, 0);
  await grade.click();
  await expect(choices.getByRole("alert")).toContainText("Покушајте поново");
  await expect(best.getByText("—", { exact: true })).toBeVisible();
  await grade.click();
  await expect(choices).toBeHidden();
  await expect(vote).toBeFocused();
  await expect(
    page.getByRole("dialog", { name: "Глас је забележен" }),
  ).toHaveCount(0);
  await expect(board.getByText(/оцена додељено/)).toHaveCount(0);
  await expect(best.getByText(deputy.name, { exact: true })).toBeVisible();
  await expect(best.getByRole("cell")).toHaveText("12");
  await expect(best.getByRole("rowheader")).toHaveText(deputy.name);
  expect((await best.boundingBox())!.height).toBeCloseTo(
    (await slots.last().boundingBox())!.height,
    0,
  );
  await expect(best.locator("img")).toHaveAttribute(
    "src",
    `/assembly/portraits/${deputy.id}.jpg`,
  );
  await expect(best.locator("img")).toHaveJSProperty("complete", true);
  expect(
    await best
      .locator("img")
      .evaluate((image) => (image as HTMLImageElement).naturalWidth),
  ).toBeGreaterThan(0);
  await slots.last().scrollIntoViewIfNeeded();
  await expect(slots.last()).toBeInViewport();
  expect(await board.evaluate((element) => element.scrollWidth)).toBe(
    await board.evaluate((element) => element.clientWidth),
  );
  await expect(best).toHaveAttribute("data-ranking-place", "1");
  await expect(boardTable.locator(".assembly-ranking-medal")).toHaveCount(0);
  await expect(share).toBeEnabled();
  await observer.evaluate(() => {
    Object.defineProperty(navigator, "canShare", {
      value: () => true,
      configurable: true,
    });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async ({ files }: ShareData) => {
        document.body.dataset.sharedBoard = files?.[0]?.name;
      },
    });
  });
  await share.click();
  await expect(observer.locator("body")).toHaveAttribute(
    "data-shared-board",
    "moje-ocene.png",
  );
  await expect(share).toBeEnabled();
  await observer.evaluate(() => {
    Object.defineProperty(navigator, "canShare", {
      value: () => false,
      configurable: true,
    });
  });
  const [download] = await Promise.all([
    observer.waitForEvent("download"),
    share.click(),
  ]);
  expect(download.suggestedFilename()).toBe("moje-ocene.png");
  const imagePath = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(imagePath);
  const picture = await readFile(imagePath);
  expect(picture.subarray(1, 4).toString()).toBe("PNG");
  expect(picture.readUInt32BE(16)).toBe(1080);
  expect(picture.readUInt32BE(20)).toBe(1350);
  await expect(board.getByText("Слика је преузета.")).toBeVisible();

  await page.goto("/institucije/skupstina/rang-lista");
  await observer.bringToFront();
  await Promise.all([
    observer.waitForResponse("**/api/assembly-time"),
    observer.reload(),
  ]);
  await boardTrigger.click();
  await expect(best).toContainText(deputy.name);
  expect(
    await observer.evaluate((key) => localStorage.getItem(key), credentialKey),
  ).toBe(credential);
  await page.evaluate(
    (key) => localStorage.setItem(key, crypto.randomUUID()),
    credentialKey,
  );
  await expect(boardTable.locator("tbody")).toHaveAttribute(
    "aria-busy",
    "false",
  );
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), {
    key: credentialKey,
    value: credential,
  });
  await expect(best).toContainText(deputy.name);

  roundEnded = true;
  await observer.clock.fastForward(sessionEnd - instant + 100);
  await expect(board.getByText("—", { exact: true })).toHaveCount(12);
});
