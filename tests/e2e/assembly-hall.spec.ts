import { expect, test } from "@playwright/test";
import { dismissVotingNotice } from "./voting-notice";

test.use({ launchOptions: { args: ["--enable-unsafe-swiftshader"] } });

test("the central hall and Assembly share a walk-through doorway", async ({
  page,
}, testInfo) => {
  const renderingErrors: string[] = [];
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      /THREE|WebGL|shader/i.test(message.text())
    )
      renderingErrors.push(message.text());
  });
  await page.goto("/institucije/skupstina#centralni-hol");
  const hall = page.getByRole("dialog", { name: "Централни хол", exact: true });
  const chamber = page.getByRole("dialog", { name: "Поглед са седишта" });
  const ranking = hall.getByRole("button", { name: "Ранг-листа", exact: true });
  await ranking.press("Space");
  const hallRanking = page.getByRole("dialog", {
    name: "Ранг-листа централног хола",
  });
  await expect(
    hallRanking.getByRole("cell", { name: "Још нема гласова." }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(hallRanking).toBeHidden();
  await expect(hall).toBeVisible();

  await hall.getByRole("button", { name: "Шетња", exact: true }).click();
  const scene = page.locator("canvas[data-walking=true]");
  await expect(scene).toBeVisible();
  const turnAround = () =>
    scene.evaluate((canvas) => {
      canvas.focus({ preventScroll: true });
      // Queue the turn together so software WebGL can draw the final view once.
      for (let turn = 0; turn < 36; turn++) {
        canvas.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
        );
      }
      return new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
    });
  await turnAround();
  const hallDoorView = testInfo.outputPath("assembly-through-hall-doors.png");
  await scene.screenshot({ path: hallDoorView });
  await testInfo.attach("Assembly through the hall doors", {
    path: hallDoorView,
  });

  await page.keyboard.down("w");
  try {
    // Software WebGL can take longer to walk the full length of the hall.
    await expect(page).toHaveURL(/#sala-3d$/, { timeout: 30_000 });
    await expect(chamber).toBeVisible();
  } finally {
    await page.keyboard.up("w");
  }
  await expect(scene).toBeVisible();
  for (let step = 0; step < 12; step++) await scene.press("w");
  await turnAround();
  const chamberDoorView = testInfo.outputPath(
    "hall-through-assembly-doors.png",
  );
  await scene.screenshot({ path: chamberDoorView });
  await testInfo.attach("Central hall through the Assembly doors", {
    path: chamberDoorView,
  });

  await page.keyboard.down("w");
  try {
    await expect(page).toHaveURL(/#centralni-hol$/);
    await expect(hall).toBeVisible();
  } finally {
    await page.keyboard.up("w");
  }
  await expect(scene).toBeVisible();

  // Entering backwards preserves the viewing direction and lets W retrace the path.
  await page.keyboard.down("s");
  try {
    await expect(page).toHaveURL(/#sala-3d$/);
  } finally {
    await page.keyboard.up("s");
  }
  await page.keyboard.down("w");
  try {
    await expect(page).toHaveURL(/#centralni-hol$/);
  } finally {
    await page.keyboard.up("w");
  }
  expect(renderingErrors).toEqual([]);
});

test("both hall entries share the center view and both return plaques open Čupić’s seat", async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await dismissVotingNotice({ page });
  await page.goto("/institucije/skupstina#sala-3d");
  const chamber = page.getByRole("dialog", { name: "Поглед са седишта" });
  const hall = page.getByRole("dialog", { name: "Централни хол", exact: true });
  const hallButton = chamber.getByRole("button", {
    name: "Главни хол",
    exact: true,
  });
  await expect(hallButton).toBeVisible();
  await expect(hallButton).toHaveCSS("opacity", "0");
  const chamberView = testInfo.outputPath("main-hall-doorway-marker.png");
  await chamber.screenshot({ path: chamberView });
  if (testInfo.project.use.hasTouch) await hallButton.tap();
  else await hallButton.click();
  await expect(page).toHaveURL(/#centralni-hol$/);
  await expect(
    hall.getByRole("button", { name: "Шетња", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");

  const hallScene = hall.locator(".assembly-seat-scene");
  await expect(hallScene).toBeFocused();
  await expect(hallScene).toHaveAccessibleDescription(
    "Ко ће бити премијер Републике Србије?",
  );
  const tickerLayer = hall.locator(".assembly-ticker-layer");
  await expect(tickerLayer).toBeHidden();
  if (testInfo.project.use.hasTouch) {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(tickerLayer).toBeVisible();
    const strip = tickerLayer.locator(".assembly-ticker-scroll");
    const transform = () =>
      strip.evaluate((element) => getComputedStyle(element).transform);
    const initialTransform = await transform();
    await expect.poll(transform).not.toBe(initialTransform);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(tickerLayer).toBeHidden();
  }
  await expect(hall.locator("canvas[data-walking=true]")).toHaveCount(0);
  await hall.screenshot({
    path: testInfo.outputPath("centre-of-main-hall.png"),
  });
  const chamberButton = hall.getByRole("button", {
    name: "Велика сала",
    exact: true,
  });
  await expect(chamberButton).toBeVisible();
  const displayPlaqueBounds = await chamberButton.boundingBox();
  for (let turn = 0; turn < 18; turn++) await hallScene.press("ArrowRight");
  await expect(chamberButton).toBeHidden();
  for (let turn = 0; turn < 18; turn++) await hallScene.press("ArrowRight");
  await expect(chamberButton).toBeVisible();
  expect(await chamberButton.boundingBox()).not.toEqual(displayPlaqueBounds);
  await hall.screenshot({
    path: testInfo.outputPath("assembly-doorway-marker.png"),
  });
  await chamberButton.press("Enter");
  await expect(page).toHaveURL(/#sala-3d$/);
  await expect(chamber).toHaveAccessibleDescription(
    /Чупић Александар · Председавајући сто/,
  );
  await expect(chamber.locator(".assembly-seat-scene")).toBeFocused();
  await expect(chamber.locator("canvas[data-walking=true]")).toHaveCount(0);
  await expect(
    chamber.getByRole("button", { name: "Шетња", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");

  await chamber.getByRole("button", { name: "Назад на мапу" }).click();
  await page
    .getByRole("button", { name: "Централни хол", exact: true })
    .click();
  await expect(page).toHaveURL(/#centralni-hol$/);
  await expect(
    hall.getByRole("button", { name: "Шетња", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");

  await expect(chamberButton).toBeVisible();
  await expect
    .poll(() => chamberButton.boundingBox())
    .toEqual(displayPlaqueBounds);
  if (testInfo.project.use.hasTouch) await chamberButton.tap();
  else await chamberButton.click();
  await expect(page).toHaveURL(/#sala-3d$/);
  await expect(chamber).toHaveAccessibleDescription(
    /Чупић Александар · Председавајући сто/,
  );
});
