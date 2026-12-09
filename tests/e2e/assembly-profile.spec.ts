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
    await route.fulfill({ json: { now, schedule } });
  });
});
const outside = new Date(openAt - 3_600_000);
import { assemblyVotingPaused } from "../../convex/ratingContract";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { gallery, seatingCenterZ } from "../../src/app/institucije/skupstina/chamber-layout";
import { dismissVotingNotice } from "./voting-notice";

test.beforeEach(dismissVotingNotice);

const assembly = "#institucija-narodna-skupstina";
const chamberUrl = "/institucije/skupstina#sala-3d";
const mapUrl = "/institucije/skupstina#mapa-poslanika";
const cupicCard = /Картица: Чупић Александар/;
const cupicOccupation = /доцент на Саобраћајном факултету/;

function simulateUnavailablePointerLock(page: Page) {
  return page.addInitScript(() => {
    HTMLCanvasElement.prototype.requestPointerLock = () =>
      Promise.reject(new DOMException("Pointer lock unavailable", "NotAllowedError"));
  });
}

async function turnChamber(
  scene: Locator,
  key: "ArrowLeft" | "ArrowRight" | "ArrowDown",
  count: number,
) {
  await scene.evaluate(
    (canvas, { key, count }) => {
      // Send repeats together so the renderer can draw the final view once.
      for (let step = 0; step < count; step++) {
        canvas.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true }),
        );
      }
      return new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
    },
    { key, count },
  );
}

test("the mobile balcony notice scrolls through an off-center camera turn", async ({
  page,
  hasTouch,
}) => {
  test.skip(assemblyVotingPaused, "The notice is hidden during the pause.");
  await page.addInitScript(() => {
    const prototype = WebGL2RenderingContext.prototype;
    const getLocation = prototype.getUniformLocation;
    const writeMatrix = prototype.uniformMatrix3fv;
    const mapTransforms = new WeakSet<WebGLUniformLocation>();
    const tickerOffsets: number[] = [];
    Object.assign(window, { tickerOffsets });
    prototype.getUniformLocation = function (program, name) {
      const location = getLocation.call(this, program, name);
      if (location && name === "mapTransform") mapTransforms.add(location);
      return location;
    };
    prototype.uniformMatrix3fv = function (location, transpose, value, ...offset) {
      // The balcony notice is the chamber texture with horizontally reversed UVs.
      if (location && mapTransforms.has(location)) {
        const matrix = Array.from(value);
        const start = offset[0] ?? 0;
        if (matrix[start] < 0) tickerOffsets.push(matrix[start + 6]);
      }
      writeMatrix.call(this, location, transpose, value, ...offset);
    };
  });
  await page.clock.install({ time: openAt + 10 * 60_000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(mapUrl);
  await page.getByRole("radio", { name: "Чупић Александар" }).press("Enter");
  const view = page.getByRole("dialog", { name: "Поглед са седишта" });
  await expect(view.getByRole("button", { name: "Претрага" })).toBeVisible();
  const scene = view.locator(".assembly-seat-scene");
  await expect(view).toHaveAccessibleDescription(
    /Чупић Александар · Председавајући сто/,
  );
  const rendering = await scene.evaluateHandle((canvas) => {
    const context = (canvas as HTMLCanvasElement).getContext("webgl2")!;
    const clear = context.clear;
    const frames = { count: 0 };
    context.clear = function (mask) {
      frames.count++;
      clear.call(this, mask);
    };
    return frames;
  });

  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  // The fake clock is paused, so queue a frame to pick up the media change.
  await scene.dispatchEvent("keydown", { key: "ArrowRight" });
  await scene.dispatchEvent("keydown", { key: "ArrowLeft" });
  await page.clock.runFor(128);
  const layer = view.locator(".assembly-ticker-layer");
  const strip = layer.locator(".assembly-ticker-scroll").first();
  if (hasTouch) {
    await expect(layer).toBeVisible();
    const transform = () => strip.evaluate((element) => getComputedStyle(element).transform);
    const initial = await transform();
    await expect.poll(transform).not.toEqual(initial);
  }
  // Keep idle samples between countdown ticks, which legitimately redraw the scene.
  const settleAfterTick = async () => {
    const milliseconds = await page.evaluate(() => Date.now() % 1000);
    await page.clock.runFor(1032 - milliseconds);
  };
  if (hasTouch) await settleAfterTick();
  const before = (await rendering.jsonValue()).count;
  await page.clock.runFor(400);
  const idleFrames = (await rendering.jsonValue()).count - before;
  if (hasTouch) {
    expect(idleFrames).toBe(0);
    const scrollStart = () =>
      strip.evaluate((element) => Number(element.getAnimations()[0].startTime ?? NaN));
    const firstStart = await scrollStart();
    const tickerOffsets = await page.evaluateHandle(() => {
      const samples = (window as typeof window & { tickerOffsets: number[] }).tickerOffsets;
      samples.length = 0;
      return samples;
    });
    await scene.dispatchEvent("keydown", { key: "ArrowRight" });
    await page.clock.runFor(48);
    await expect(layer).toBeHidden();
    const timelineTime = () => page.evaluate(() => document.timeline.currentTime);
    const firstFrameTime = await timelineTime();
    await expect.poll(timelineTime).not.toEqual(firstFrameTime);
    await page.clock.runFor(64);
    expect(new Set(await tickerOffsets.jsonValue()).size).toBeGreaterThan(1);
    await page.clock.runFor(240);
    await expect(layer).toBeVisible({ timeout: 3500 });
    const cropped = await layer.evaluate((viewport) => {
      const bounds = viewport.getBoundingClientRect();
      return [...viewport.children].some((element) => {
        const strip = element.getBoundingClientRect();
        return strip.left < bounds.left || strip.right > bounds.right;
      });
    });
    expect(cropped).toBe(true);
    expect(await scrollStart()).toBeCloseTo(firstStart, 3);
    await settleAfterTick();
    const afterTurn = (await rendering.jsonValue()).count;
    await page.clock.runFor(400);
    expect((await rendering.jsonValue()).count).toBe(afterTurn);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.clock.runFor(32);
    await expect(layer).toBeHidden();
  } else {
    expect(idleFrames).toBeGreaterThan(1);
  }
});

test("mobile free look uses the in-scene notice until the camera settles", async ({
  page,
  hasTouch,
}) => {
  test.skip(!hasTouch || assemblyVotingPaused);
  await page.clock.install({ time: openAt + 10 * 60_000 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(chamberUrl);
  const view = page.getByRole("dialog", { name: "Поглед са седишта" });
  await view.getByRole("button", { name: "Шетња", exact: true }).tap();
  const scene = view.locator("canvas[data-walking=true]");
  const layer = view.locator(".assembly-ticker-layer");
  await expect(layer).toBeVisible();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.clock.runFor(1200);
  await expect(layer).toBeVisible();

  await scene.dispatchEvent("keydown", { key: "ArrowRight" });
  await page.clock.runFor(32);
  await expect(layer).toBeHidden();
  await page.clock.runFor(240);
  await expect(layer).toBeVisible();
});

test("the chamber countdown rolls over at Belgrade midnight", async ({
  page,
}) => {
  test.skip(assemblyVotingPaused, "No reset during the pause.");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: new Date("2026-03-29T21:59:58Z") });
  await page.clock.pauseAt(new Date("2026-03-29T21:59:59Z"));
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("button", { name: "Скупштина у 3Д" }).click();
  const countdown = page.getByRole("timer");
  await expect(countdown).toHaveText(
    "Ресет табеле за: 0 дана, 00 сати, 01 минута",
  );
  await page.clock.fastForward(1_000);
  await expect(countdown).toContainText("7 дана, 00 сати, 00 минута");
  await page.clock.fastForward(60_000);
  await expect(countdown).toContainText("6 дана, 23 сати, 59 минута");
});

test("enter the 3D chamber from the upper-left map button", async ({
  page,
  hasTouch,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  const map = page.getByRole("region", { name: "Распоред у Великој сали" });
  const enter = map.getByRole("button", { name: "Скупштина у 3Д" });
  const view = page.getByRole("dialog", { name: "Поглед са седишта" });
  const back = view.getByRole("button", { name: "Назад на мапу" });
  const entryBounds = (await enter.boundingBox())!;
  const title = (await map.getByRole("heading").boundingBox())!;
  const ranking = (await map
    .getByRole("link", { name: "Табела" })
    .boundingBox())!;
  const zoom = (await map
    .getByRole("button", { name: "Увећај мапу" })
    .boundingBox())!;
  const bounds = (await map.boundingBox())!;
  expect(title.x + title.width / 2).toBeCloseTo(bounds.x + bounds.width / 2, 0);
  expect(ranking.y).toBeCloseTo(entryBounds.y, 0);
  expect(ranking.x).toBeGreaterThan(entryBounds.x + entryBounds.width);
  expect(zoom.x).toBeCloseTo(entryBounds.x, 0);
  expect(zoom.y).toBeGreaterThan(entryBounds.y + entryBounds.height);
  expect(entryBounds.x).toBeLessThan(title.x + title.width / 2);
  expect(entryBounds.y).toBeLessThanOrEqual(title.y);
  expect(
    entryBounds.x + entryBounds.width <= title.x ||
      entryBounds.y + entryBounds.height <= title.y,
  ).toBe(true);
  if (hasTouch) await enter.tap();
  else await enter.press("Enter");
  await expect(page).toHaveURL(chamberUrl);
  await expect(view).toHaveAccessibleDescription(
    /Чупић Александар · Председавајући сто/,
  );
  await expect(view.getByRole("img", { name: cupicCard })).toHaveAccessibleName(
    cupicOccupation,
  );
  await expect(view.getByRole("button", { name: "Претрага" })).toBeVisible();
  await back.click();
  await expect(page).toHaveURL(mapUrl);
  await expect(enter).toBeFocused();

  await page.getByRole("link", { name: "Бакић Јово", exact: true }).click();
  await enter.click();
  await expect(view).toHaveAccessibleDescription(/Бакић Јово · Сектор/);
  await back.click();
  await expect(enter).toBeFocused();
  await expect(map.getByRole("radio", { name: "Бакић Јово" })).toBeChecked();
});

test.describe("chamber camera", () => {
  test.use({ deviceScaleFactor: 2, viewport: { width: 900, height: 700 } });

  test("renders intermediate turns and restores full detail at rest", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/institucije/skupstina#mapa-poslanika");
    await page.getByRole("button", { name: "Скупштина у 3Д" }).click();
    const canvas = page.locator("canvas.assembly-seat-scene");
    await expect(canvas).toHaveAttribute("tabindex", "0");
    const width = page.viewportSize()!.width * 2;
    await expect(canvas).toHaveJSProperty("width", width);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const frames = await canvas.evaluate(async (element: HTMLCanvasElement) => {
      const widths = [];
      element.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
      );
      for (let i = 0; i < 60; i++) {
        await new Promise(requestAnimationFrame);
        widths.push(element.width);
        if (element.width === element.clientWidth * 2) break;
      }
      return widths;
    });
    expect(frames.filter((value) => value < width).length).toBeGreaterThan(1);
    expect(frames.at(-1)).toBe(width);
  });
});

test("look around from a floor seat and return to the seating map", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(outside);
  await page.goto("/institucije/skupstina#mapa-poslanika");
  const map = page.getByRole("region", { name: "Распоред у Великој сали" });
  const seat = map.getByRole("radio", { name: "Бакић Јово" });
  await seat.press("Enter");
  const view = page.getByRole("dialog", { name: "Поглед са седишта" });
  await expect(view).toHaveAccessibleDescription(
    /Бакић Јово · Сектор 3 · ред 1 · место 1/,
  );
  const scene = view.locator(".assembly-seat-scene");
  const search = view.getByRole("button", { name: "Претрага" });
  await expect(search).toBeVisible();
  await expect(
    view.getByRole("button", { name: "Ка председавајућем" }),
  ).toHaveCount(0);
  const viewport = page.viewportSize()!;
  const bounds = { x: 0, y: 0, ...viewport };
  await expect.poll(() => scene.boundingBox()).toEqual(bounds);
  await expect.poll(() => view.boundingBox()).toEqual(bounds);
  for (const button of [
    search,
    view.getByRole("button", { name: "Табела" }),
    view.getByRole("button", { name: "Назад на мапу" }),
  ]) {
    await expect(button).toBeInViewport({ ratio: 1 });
  }
  // Compare the chamber itself, clear of overlaid controls and focus indicators.
  const chamberImage = () =>
    page.screenshot({
      clip: {
        x: Math.floor(viewport.width / 2) - 80,
        y: Math.floor(viewport.height / 2) - 80,
        width: 160,
        height: 160,
      },
    });
  const initial = await chamberImage();
  await scene.press("ArrowRight");
  await turnChamber(scene, "ArrowRight", 35);
  await expect
    .poll(async () => (await chamberImage()).equals(initial))
    .toBe(false);
  await turnChamber(scene, "ArrowRight", 36);
  await expect
    .poll(async () => (await chamberImage()).equals(initial))
    .toBe(true);
  await page.keyboard.press("Escape");
  await expect(view).toBeHidden();
  await expect(seat).toBeFocused();
  await expect(seat).toBeChecked();
  const empty = map
    .getByRole("button", { name: /^Поглед са седишта, сектор/ })
    .last();
  await empty.press("Enter");
  await expect(view).toHaveAccessibleDescription(/Сектор 8 · ред/);
  await expect(view.getByRole("button", { name: "Бодуј" })).toHaveCount(0);
  await expect(view.getByRole("img")).toHaveCount(0);
  await expect(search).toBeVisible();
  expect((await chamberImage()).equals(initial)).toBe(false);
  await view.getByRole("button", { name: "Назад на мапу" }).click();
  await expect(empty).toBeFocused();
  const emptyOfficerSeat = map
    .getByRole("button", { name: /^Поглед са седишта, председавајући сто/ })
    .first();
  await emptyOfficerSeat.press("Enter");
  await expect(view).toHaveAccessibleDescription(
    /Председавајући сто · место 1/,
  );
  await expect(view.getByRole("button", { name: "Претрага" })).toBeVisible();
  await expect(
    view.getByRole("button", { name: "Ка посланичким клупама" }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(emptyOfficerSeat).toBeFocused();
});

test("the rear-row sightline clears the cards in front of the speaker", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(outside);
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  const view = page.getByRole("dialog", { name: "Поглед са седишта" });
  await expect(view.getByRole("button", { name: "Претрага" })).toBeVisible();
  const scene = view.locator(".assembly-seat-scene");
  await scene.press("Enter");
  await expect(
    view.getByRole("region", { name: "Чупић Александар" }),
  ).toBeVisible();
});

test("filter the alphabetical chamber directory and visit a seat", async ({
  page,
  hasTouch,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  // The chamber countdown is visible in the sightline used for comparison.
  await page.clock.setFixedTime(outside);
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  const view = page.getByRole("dialog", { name: "Поглед са седишта" });
  const nav = view.getByRole("navigation", { name: "Навигација у сали" });
  const toggle = nav.getByRole("button", { name: "Претрага" });
  const ranking = nav.getByRole("button", { name: "Табела" });
  const directory = page.getByRole("dialog", { name: "Претрага посланика" });
  const input = directory.getByRole("combobox");
  const viewport = page.viewportSize()!;
  const sightline = () =>
    page.screenshot({
      clip: {
        x: Math.floor(viewport.width / 2) - 50,
        y: Math.floor(viewport.height / 3),
        width: 100,
        height: 60,
      },
    });
  await expect(toggle).toBeEnabled();
  const initial = await sightline();
  await toggle.click();
  await expect(input).toBeFocused();
  const names = await directory.getByRole("option").allTextContents();
  expect(names.length).toBeGreaterThan(200);
  expect(names).toEqual([...names].sort(new Intl.Collator("sr-Cyrl").compare));
  await input.fill("cupic");
  const speaker = directory.getByText("Чупић Александар", { exact: true });
  const card = directory
    .getByRole("option", { name: "Чупић Александар" })
    .locator("canvas");
  await expect.poll(() => card.evaluate((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    return ctx.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3];
  })).toBe(255);
  if (hasTouch) await speaker.tap();
  else await speaker.click();
  await expect(input).toHaveCount(0);
  await expect(view).toHaveAccessibleDescription(
    /Чупић Александар · Председавајући сто/,
  );
  await expect
    .poll(async () => (await sightline()).equals(initial))
    .toBe(false);
  await toggle.click();
  await input.fill("дејан бодирога");
  await expect(
    page.getByRole("option", { name: "Бодирога Дејан" }),
  ).toBeVisible();
  await input.press("Enter");
  await expect(view).toHaveAccessibleDescription(/Бодирога Дејан · Сектор/);
  await expect.poll(async () => (await sightline()).equals(initial)).toBe(true);
  await toggle.click();
  await input.fill("непостојећеиме");
  await expect(page.getByText("Нема посланика са тим именом.")).toBeVisible();
  await input.press("Escape");
  await expect(input).toHaveCount(0);
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveCSS("outline-style", "none");
  await expect(toggle).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(toggle).toHaveCSS("color", "rgb(0, 0, 0)");
  if (hasTouch) await ranking.tap();
  else await ranking.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Табела", exact: true });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("tab")).toHaveText(["Ова недеља", "Данас", "Моје оцене", "Архива"]);
  await sheet.getByRole("tab", { name: "Данас" }).click();
  await sheet.getByRole("tab", { name: "Моје оцене" }).click();
  await expect(sheet.getByRole("tab", { name: "Моје оцене" })).toHaveAttribute("aria-selected", "true");
  const bounds = (await sheet.boundingBox())!;
  expect(bounds.x).toBeGreaterThan(0);
  expect(bounds.y).toBeGreaterThan(0);
  expect(bounds.x + bounds.width / 2).toBeCloseTo(viewport.width / 2, 0);
  expect(bounds.y + bounds.height / 2).toBeCloseTo(viewport.height / 2, 0);
  await expect(page).toHaveURL(chamberUrl);
  if (hasTouch) await sheet.getByRole("button", { name: "Затвори" }).tap();
  else await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(ranking).toBeFocused();
  await expect(view).toHaveAccessibleDescription(/Бодирога Дејан · Сектор/);
  await expect.poll(async () => (await sightline()).equals(initial)).toBe(true);
});

test("the selected deputy shields the portrait and the gaps around its buttons", async ({
  page,
  hasTouch,
}) => {
  test.skip(
    assemblyVotingPaused,
    "Voting buttons are hidden during the pause.",
  );
  await page.clock.setFixedTime(new Date(openAt + 600000));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  const view = page.getByRole("dialog", { name: "Поглед са седишта" });
  await expect(view.getByRole("button", { name: "Претрага" })).toBeVisible();
  const selected = view.getByRole("region", { name: "Бодирога Дејан" });
  const image = (await selected.getByRole("img").boundingBox())!;
  const rate = selected.getByRole("button", { name: "Бодуј" });
  const warn = selected.getByRole("button", { name: "Опомени" });
  const button = (await rate.boundingBox())!;
  const viewport = page.viewportSize()!;
  if (viewport.width <= 560) {
    const footer = view.locator(".assembly-seat-view-footer");
    const leftInset = await footer.evaluate((element) =>
      parseFloat(getComputedStyle(element).paddingLeft),
    );
    expect(image.x).toBeCloseTo(leftInset, 0);
    expect(image.height).toBeLessThan(viewport.height * 0.27);
    expect(button.height).toBeLessThan(44);
    for (const action of [rate, warn]) {
      expect(
        await action.evaluate((element) => {
          const { x, y, width, height } = element.getBoundingClientRect();
          const center = x + width / 2;
          const extra = (44 - height) / 2;
          return [y - extra + 1, y + height + extra - 1].every((edge) =>
            element.contains(document.elementFromPoint(center, edge)),
          );
        }),
      ).toBe(true);
    }
    const shieldInset = (image.width * 4) / 192;
    expect(button.x).toBeCloseTo(image.x + shieldInset, 0);
    expect(button.x + button.width).toBeCloseTo(
      image.x + image.width - shieldInset,
      0,
    );
    const warning = (await warn.boundingBox())!;
    expect(warning.x).toEqual(button.x);
    expect(warning.width).toEqual(button.width);
    expect(warning.y).toBeGreaterThanOrEqual(button.y + button.height);
  }
  const enlarge = selected.getByRole("button", { name: /Увећај картицу/ });
  if (hasTouch) {
    await enlarge.tap();
    const shrink = selected.getByRole("button", { name: /Смањи картицу/ });
    await expect(shrink).toHaveAttribute("aria-expanded", "true");
    const large = (await selected.getByRole("img").boundingBox())!;
    expect(large.width).toBeGreaterThan(image.width * 1.5);
    await expect(selected.getByRole("img")).toBeInViewport({ ratio: 1 });
    const zoomedRate = (await rate.boundingBox())!;
    const zoomedWarn = (await warn.boundingBox())!;
    expect(zoomedWarn.y).toEqual(zoomedRate.y);
    expect(zoomedWarn.x).toBeGreaterThanOrEqual(zoomedRate.x + zoomedRate.width);
    const shieldInset = (large.width * 4) / 192;
    expect(zoomedRate.x).toBeCloseTo(large.x + shieldInset, 0);
    expect(zoomedWarn.x + zoomedWarn.width).toBeCloseTo(
      large.x + large.width - shieldInset,
      0,
    );
    await shrink.tap();
    await expect(enlarge).toHaveAttribute("aria-expanded", "false");
    expect(await selected.getByRole("img").boundingBox()).toEqual(image);
    expect(await rate.boundingBox()).toEqual(button);
    await enlarge.tap();
    await expect(shrink.locator("svg")).toHaveCount(0);
    await page.touchscreen.tap(4, viewport.height / 2);
    await expect(enlarge).toHaveAttribute("aria-expanded", "false");
    await expect(selected).toBeVisible();
  } else {
    await expect(enlarge).toHaveCount(0);
  }
  const gapY = (image.y + image.height + button.y) / 2;
  const points = [
    [image.x + image.width / 2, image.y + image.height / 2],
    [image.x + image.width / 2, gapY],
    [button.x + button.width + 2, button.y + button.height / 2],
  ];
  for (const [x, y] of points) {
    await page.mouse.move(x, y);
    expect(
      await selected.evaluate(
        (panel, [x, y]) => panel.contains(document.elementFromPoint(x, y)),
        [x, y],
      ),
    ).toBe(true);
    await expect(page.getByRole("tooltip")).toHaveCount(0);
  }
  await page.mouse.click(image.x + image.width / 2, gapY);
  await expect(selected).toBeVisible();
  await rate.click();
  const ballot = view.locator("[data-assembly-rating-dialog][data-open]");
  const chat = view.locator(".room-chat");
  await expect(ballot).toBeVisible();
  await expect(chat).toBeHidden();
  await ballot.getByRole("button", { name: "Затвори", exact: true }).click();
  await expect(chat).toBeVisible();
  await warn.click();
  await expect(ballot).toBeVisible();
  await expect(chat).toBeHidden();
  await ballot.getByRole("button", { name: "Затвори", exact: true }).click();
  await expect(chat).toBeVisible();
});

test("an outside tap reverses the moving mobile card from its visible position", async ({
  page,
  hasTouch,
}) => {
  test.skip(!hasTouch, "The compact card is a mobile control.");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByRole("radio", { name: "Бакић Јово" }).press("Enter");
  const view = page.getByRole("dialog", { name: "Поглед са седишта" });
  const card = view.locator(".assembly-seat-artwork");
  const compact = (await card.boundingBox())!;

  // Freeze each transition at its start so the assertions are independent of frame rate.
  await card.evaluate((element) => {
    new MutationObserver(() => {
      for (const animation of element.getAnimations()) {
        animation.pause();
        animation.currentTime = 0;
      }
    }).observe(element, {
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-expanded"],
    });
  });
  await view.getByRole("button", { name: /Увећај картицу/ }).tap();
  await card.evaluate((element) => {
    const animation = element.getAnimations()[0];
    animation.currentTime = Number(animation.effect!.getTiming().duration) / 2;
  });
  const halfway = (await card.boundingBox())!;
  expect(halfway.width).toBeGreaterThan(compact.width);
  expect(halfway.x).toBeCloseTo(compact.x, 0);
  await page.touchscreen.tap(422, 200);
  const reversed = (await card.boundingBox())!;
  expect(reversed.x).toBeCloseTo(halfway.x, 0);
  expect(reversed.y).toBeCloseTo(halfway.y, 0);
  expect(reversed.width).toBeCloseTo(halfway.width, 0);
  await card.evaluate((element) => element.getAnimations()[0].finish());
  expect(await card.boundingBox()).toEqual(compact);
});

test("walk around the chamber and select a card to sit down", async ({
  page,
  hasTouch,
}) => {
  if (!hasTouch) await page.setViewportSize({ width: 960, height: 540 });
  await simulateUnavailablePointerLock(page);
  await page.clock.setFixedTime(outside);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(mapUrl);
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  const view = page.getByRole("dialog", { name: "Поглед са седишта" });
  const scene = view.locator(".assembly-seat-scene");
  const walk = view.getByRole("button", { name: "Шетња", exact: true });
  await walk.press("Enter");
  await expect(walk).toHaveAttribute("aria-pressed", "true");
  await expect(scene).toBeFocused();
  await expect(
    view.getByRole("region", { name: "Бодирога Дејан" }),
  ).toBeHidden();
  await turnChamber(scene, "ArrowDown", 3);

  const { width, height } = page.viewportSize()!;
  const image = () =>
    page.screenshot({
      clip: {
        x: Math.floor(width * 0.31),
        y: Math.floor(height * 0.24),
        width: 80,
        height: 48,
      },
    });
  const origin = await image();
  const movement = view.getByRole("group", { name: "Кретање по сали" });
  const step = (direction: "right" | "left") =>
    hasTouch
      ? movement.getByRole("button", { name: direction === "right" ? "Удесно" : "Улево" }).tap()
      : scene.evaluate((canvas, code) => {
          canvas.dispatchEvent(new KeyboardEvent("keydown", { code, bubbles: true }));
          canvas.dispatchEvent(new KeyboardEvent("keyup", { code, bubbles: true }));
        }, direction === "right" ? "KeyD" : "KeyA");
  await step("right");
  await expect.poll(async () => (await image()).equals(origin)).toBe(false);
  const stopped = await image();
  await walk.press("Enter");
  await expect(walk).toHaveAttribute("aria-pressed", "false");
  await expect(view.getByRole("region", { name: "Бодирога Дејан" })).toBeHidden();
  await expect.poll(async () => (await image()).equals(stopped)).toBe(true);
  await walk.press("Enter");
  await expect(walk).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await image()).equals(stopped)).toBe(true);

  await step("left");
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  if (hasTouch) await page.touchscreen.tap(width / 2, height * 0.285);
  else await page.mouse.click(width / 2, height * 0.285);
  await expect(
    view.getByRole("region", { name: "Чупић Александар" }),
  ).toBeVisible();
  await expect(walk).toHaveAttribute("aria-pressed", "false");
  await expect(movement).toBeHidden();
  await expect(page).toHaveURL(chamberUrl);
});

test("the Student balcony card opens a seat with walking controls", async ({
  page,
  hasTouch,
}) => {
  await simulateUnavailablePointerLock(page);
  await page.addInitScript(() => {
    const context = WebGL2RenderingContext.prototype;
    const viewMatrices = new WeakSet<WebGLUniformLocation>();
    const getUniformLocation = context.getUniformLocation;
    const uniformMatrix4fv = context.uniformMatrix4fv;
    context.getUniformLocation = function (program, name) {
      const location = getUniformLocation.call(this, program, name);
      if (location && name === "viewMatrix") viewMatrices.add(location);
      return location;
    };
    context.uniformMatrix4fv = function (location, transpose, matrix, ...offset) {
      if (location && viewMatrices.has(location)) {
        const values = Array.from(matrix);
        const eye = [0, 4, 8].map(
          (i) => -(values[i] * values[12] + values[i + 1] * values[13] + values[i + 2] * values[14]),
        );
        Object.assign(window, { chamberEye: eye, chamberRotation: values.slice(0, 12) });
      }
      uniformMatrix4fv.call(this, location, transpose, matrix, ...offset);
    };
  });
  const eye = () =>
    page.evaluate(
      () => (window as typeof window & { chamberEye?: number[] }).chamberEye ?? [],
    );
  const rotation = () => page.evaluate(
    () => (window as typeof window & { chamberRotation?: number[] }).chamberRotation,
  );

  await page.clock.setFixedTime(new Date(openAt + 10 * 60_000));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(chamberUrl);
  const view = page.getByRole("dialog", { name: "Поглед са седишта" });
  await view.getByRole("button", { name: "Претрага" }).click();
  const input = page.getByRole("combobox");
  await input.fill("student");
  await page.getByRole("option", { name: "Студент", exact: true }).click();
  await expect(view).toHaveAccessibleDescription(/Студент · Балкон · први ред/);
  const card = view.getByRole("img", { name: "Картица: Студент · 3" });
  await expect(card).toBeVisible();
  expect((await card.boundingBox())!.width).toBeLessThan(120);

  const walk = view.getByRole("button", { name: "Шетња", exact: true });
  await walk.press("Enter");
  await expect(walk).toHaveAttribute("aria-pressed", "true");
  const directions = view.getByRole("group", { name: "Кретање по сали" });
  await expect(directions).toBeVisible();
  const escape = view.getByRole("button", { name: "Заврши шетњу (Esc)" });
  const pad = (await directions.boundingBox())!;
  if (hasTouch) {
    await expect(escape).toBeHidden();
    await expect(view.getByRole("button", { name: "На седиште", exact: true })).toBeHidden();
    await expect(view.getByRole("button", { name: /^Поглед (нагоре|улево|надоле|удесно)$/ })).toHaveCount(0);
    expect(pad.x + pad.width / 2).toBeCloseTo(page.viewportSize()!.width / 2, 0);
    expect(pad.width).toBeLessThan(110);
    expect(pad.width).toBeCloseTo(pad.height, 0);
  } else {
    await expect(directions.getByRole("button")).toHaveText(["W", "A", "S", "D"]);
    expect((await escape.boundingBox())!.x).toBeGreaterThan(pad.x + pad.width);
  }
  const help = (await view.locator(".assembly-walk-controls > p").first().boundingBox())!;
  expect(help.y).toBeGreaterThanOrEqual(pad.y + pad.height);
  await expect(card).toBeHidden();
  await expect.poll(async () => {
    const [x, y, z] = await eye();
    return y > 6 && Math.hypot(x, z - seatingCenterZ) < gallery.rows[0];
  }).toBe(true);
  const start = await eye();
  const forward = directions.getByRole("button", { name: "Напред" });
  if (hasTouch) {
    await forward.tap();
    await forward.tap();
  } else {
    await forward.click();
    await forward.click();
  }
  await expect.poll(async () => {
    const [x, , z] = await eye();
    return Math.hypot(x - start[0], z - start[2]);
  }).toBeGreaterThan(0.3);
  expect((await eye())[1]).toBeGreaterThan(6);
  const scene = view.locator(".assembly-seat-scene");
  if (!hasTouch) {
    await expect(scene).toHaveCSS("cursor", "none");
    await expect(scene).toHaveAttribute("data-mouse-capture", "unavailable");
    await expect(view.getByText("За непрекидно окретање мишем, отворите салу у спољном прегледачу.")).toBeVisible();
    await scene.focus();
  } else {
    const touch = await page.context().newCDPSession(page);
    const drag = async (
      start: { x: number; y: number },
      offset: { x: number; y: number },
      whileHeld?: () => Promise<void>,
    ) => {
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [start],
      });
      try {
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: start.x + offset.x, y: start.y + offset.y }],
        });
        await whileHeld?.();
      } finally {
        await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      }
    };
    try {
      const beforeLook = await rotation();
      const beforeDrag = await eye();
      const canvas = (await scene.boundingBox())!;
      const sceneCenter = { x: canvas.x + canvas.width / 2, y: canvas.y + canvas.height / 2 };
      await drag(sceneCenter, { x: -40, y: 0 });
      await expect.poll(rotation).not.toEqual(beforeLook);
      expect(await eye()).toEqual(beforeDrag.map(value => expect.closeTo(value, 4)));

      const joystickCenter = { x: pad.x + pad.width / 2, y: pad.y + pad.height / 2 };
      await drag(joystickCenter, { x: 24, y: 21 }, async () => {
        await expect.poll(async () => {
          const [x, , z] = await eye();
          return Math.hypot(x - beforeDrag[0], z - beforeDrag[2]);
        }).toBeGreaterThan(0.55);
      });
    } finally {
      await touch.detach();
    }
    await expect(directions.locator(".assembly-joystick-thumb")).not.toHaveAttribute("style", /transform/);
    const stopped = await eye();
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    expect(await eye()).toEqual(stopped);
  }
  const stoppedPosition = (await eye()).map((value) => expect.closeTo(value, 4));
  const stoppedRotation = (await rotation())?.map((value) => expect.closeTo(value, 4));
  if (hasTouch) await walk.tap();
  else await scene.press("Escape");
  await expect(walk).toHaveAttribute("aria-pressed", "false");
  await expect(card).toBeHidden();
  await expect.poll(eye).toEqual(stoppedPosition);
  await expect.poll(rotation).toEqual(stoppedRotation);
  if (hasTouch) await walk.tap();
  else await walk.press("Enter");
  await expect(walk).toHaveAttribute("aria-pressed", "true");
  await expect.poll(eye).toEqual(stoppedPosition);
  await expect.poll(rotation).toEqual(stoppedRotation);
});

test("travel across the chamber lands at the selected deputy's seat", async ({
  page,
  hasTouch,
}) => {
  if (!hasTouch) await page.setViewportSize({ width: 960, height: 540 });
  const flightStart = Date.UTC(2026, 11, 1, 12);
  await page.clock.install({ time: flightStart });
  await page.route("**/api/assembly-time", (route) =>
    route.fulfill({ json: { now: flightStart, schedule, pending: true } }),
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  const view = page.getByRole("dialog", { name: "Поглед са седишта" });
  const { width, height } = page.viewportSize()!;
  // This crop covers the chamber architecture, clear of portraits and controls.
  const image = () =>
    page.screenshot({
      clip: {
        x: Math.floor(width * 0.31),
        y: Math.floor(height * 0.24),
        width: 80,
        height: 48,
      },
    });
  await page.getByRole("radio", { name: "Бодирога Дејан" }).press("Enter");
  await expect(view.getByRole("button", { name: "Претрага" })).toBeVisible();
  // Put the speaker above the foreground portrait, where the card can be picked.
  const scene = view.locator(".assembly-seat-scene");
  await turnChamber(scene, "ArrowDown", 3);
  const origin = await image();
  await page.clock.pauseAt(flightStart + 60_000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const advanceFlight = async (duration: number) => {
    // Sample individual frames on software WebGL. The camera caps a frame's
    // contribution to travel at 64 ms, so keep each jump within that limit.
    const interval = 64;
    for (let elapsed = 0; elapsed < duration; elapsed += interval) {
      await page.clock.fastForward(Math.min(interval, duration - elapsed));
    }
  };
  // The departing cards stay visible during flight. Repainting offscreen
  // card sheets here competes with camera frames, particularly on phones.
  const cardSheetWork = await page.evaluateHandle(() => {
    const counter = { paints: 0, copies: 0 };
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (x, y, w, h) {
      if (!this.canvas.isConnected && w === 192 && h === 270) counter.paints++;
      clear.call(this, x, y, w, h);
    };
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (
      image: CanvasImageSource,
      ...coordinates: number[]
    ) {
      if (
        !this.canvas.isConnected &&
        image instanceof HTMLCanvasElement &&
        coordinates.length === 8 &&
        coordinates[6] === 192 &&
        coordinates[7] === 270
      ) {
        counter.copies++;
      }
      Reflect.apply(draw, this, [image, ...coordinates]);
    };
    return counter;
  });
  if (hasTouch) await page.touchscreen.tap(width / 2, height * 0.285);
  else await page.mouse.click(width / 2, height * 0.285);
  await expect(
    view.getByRole("region", { name: "Чупић Александар" }),
  ).toBeVisible();
  await advanceFlight(240);
  expect(await cardSheetWork.jsonValue()).toEqual({ paints: 0, copies: 0 });
  const departure = await image();
  await advanceFlight(240);
  const crossing = await image();
  expect(departure.equals(origin)).toBe(false);
  expect(crossing.equals(departure)).toBe(false);
  await advanceFlight(480);
  const landingWork = await cardSheetWork.jsonValue();
  expect(landingWork.copies).toBeGreaterThan(landingWork.paints);
  const landed = await image();
  expect(landed.equals(crossing)).toBe(false);
  // Compare the landing with an instant visit in the same rendered chamber.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const search = view.getByRole("button", { name: "Претрага" });
  for (const name of ["Бодирога Дејан", "Чупић Александар"]) {
    await search.press("Enter");
    const input = page.getByRole("combobox");
    await input.fill(name);
    await expect(page.getByRole("option", { name })).toBeVisible();
    await input.press("Enter");
    await expect(view.getByRole("region", { name, exact: true })).toBeVisible();
    await page.clock.runFor(32);
  }
  expect((await image()).equals(landed)).toBe(true);
});

test("visit neighboring officers directly from the chamber", async ({
  page,
  hasTouch,
}) => {
  await page.clock.setFixedTime(new Date(openAt + 600000));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  const speaker = page.getByRole("radio", { name: /Чупић Александар/ });
  const view = page.getByRole("dialog", { name: "Поглед са седишта" });
  const scene = view.locator(".assembly-seat-scene");
  const { width, height } = page.viewportSize()!;
  for (const [direction, name] of [
    ["ArrowLeft", "Лазар Тибор"],
    ["ArrowRight", "Димитријевић Лидија"],
  ] as const) {
    await speaker.press("Enter");
    await expect(view.getByRole("button", { name: "Претрага" })).toBeVisible();
    const original = await scene.elementHandle();
    const pointer = hasTouch || direction === "ArrowLeft";
    await turnChamber(scene, direction, pointer ? 22 : 24);
    await turnChamber(scene, "ArrowDown", 4);
    // The neighboring officer is visible beside the selected deputy's portrait.
    const x = width / 2 + (direction === "ArrowLeft" ? -1 : 1) * height * 0.18;
    if (hasTouch) await page.touchscreen.tap(x, height / 2);
    else if (pointer) await page.mouse.click(x, height / 2);
    else await scene.press("Enter");
    const deputy = view.getByRole("region", { name, exact: true });
    await expect(deputy).toBeVisible();
    await expect(view.getByRole("img")).toHaveCount(1);
    const portrait = deputy.getByRole("img", {
      name: new RegExp("Картица: " + name),
    });
    await expect(portrait).toBeInViewport({ ratio: 1 });
    await expect(portrait).toHaveAccessibleName(
      /Потпредседник Народне скупштине/,
    );
    const panelBox = (await deputy.boundingBox())!;
    const artBox = (await portrait.boundingBox())!;
    expect(artBox.x + artBox.width / 2).toBeCloseTo(width / 2, 0);
    expect(panelBox.x + panelBox.width / 2).toBeCloseTo(width / 2, 0);
    expect(artBox.y + artBox.height).toBeLessThan(panelBox.y);
    await expect(deputy.getByRole("heading")).toHaveCount(0);
    expect(
      await scene.evaluate((canvas, previous) => canvas === previous, original),
    ).toBe(true);
    await expect(view).toHaveAccessibleDescription(
      new RegExp(name + " · Председавајући сто"),
    );
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await expect(
      view.getByRole("button", { name: "Поглед са овог седишта" }),
    ).toHaveCount(0);
    if (assemblyVotingPaused) {
      await expect(
        deputy.getByText("Гласање је привремено обустављено."),
      ).toBeVisible();
    } else {
      await expect(
        deputy.getByRole("button", { name: "Бодуј" }),
      ).toBeInViewport({ ratio: 1 });
      await expect(
        deputy.getByRole("button", { name: "Опомени" }),
      ).toBeInViewport({ ratio: 1 });
    }
    await view.getByRole("button", { name: "Назад на мапу" }).click();
    await expect(
      page.getByRole("radio", { name: new RegExp(name) }),
    ).toBeChecked();
  }
});

test("the homepage hero links directly to the 3D Assembly", async ({
  page,
  hasTouch,
}) => {
  const model = "https://3d.pravonadlanu.com/skupstina";
  await page.route(model, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<h1>Народна скупштина у 3Д</h1>",
    }),
  );
  await page.goto("/");
  const intro = page.locator(".catalog-intro-copy");
  const enter = intro.getByRole("link", { name: "Скупштина у 3Д" });
  const donate = intro.getByRole("button", { name: "Донирај" });
  const heading = (await intro.locator("h1").boundingBox())!;
  const button = (await enter.boundingBox())!;
  expect(button.x).toBeCloseTo(heading.x, 0);
  expect(button.y).toBeGreaterThan(heading.y + heading.height);
  expect((await donate.boundingBox())!.y).toBeCloseTo(button.y, 0);
  expect(button.y).toBeLessThan((await intro.locator("p").boundingBox())!.y);

  await expect(enter).toHaveAttribute("href", model);
  if (hasTouch) await enter.tap();
  else await enter.press("Enter");
  await expect(page).toHaveURL(model);
  await page.goBack();
  await expect(enter).toBeVisible();
});

test("the chamber link opens directly and survives a reload", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(outside);
  await page.addInitScript(() => {
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    const previousText = new WeakMap<HTMLCanvasElement, string>();
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      fillText.apply(this, args);
      const [text] = args;
      if (!this.canvas.classList.contains("assembly-seat-portrait")) return;
      if (text === "година") {
        this.canvas.dataset.drawnAge = previousText.get(this.canvas) ?? "";
      }
      previousText.set(this.canvas, text);
    };
  });
  await page.route("**/api/assembly-time", (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { now: outside.valueOf(), schedule },
    }),
  );
  await page.goto(chamberUrl);
  const view = page.getByRole("dialog", { name: "Поглед са седишта" });
  await expect(view).toHaveAccessibleDescription(
    /Чупић Александар · Председавајући сто/,
  );
  await page.reload();
  await expect(view).toHaveAccessibleDescription(
    /Чупић Александар · Председавајући сто/,
  );
  await view.getByRole("button", { name: "Назад на мапу" }).click();
  await expect(view).toBeHidden();
  await expect(page).toHaveURL(mapUrl);
  await expect(
    page.getByRole("link", { name: "Скупштина у 3Д" }),
  ).toBeFocused();

  await page.goto(chamberUrl);
  await expect(view.getByRole("img", { name: cupicCard })).toHaveAccessibleName(
    cupicOccupation,
  );
  await view.getByRole("button", { name: "Претрага" }).click();
  const search = page.getByRole("combobox", {
    name: "Име или презиме посланика",
  });
  await search.fill("Валентик Сара");
  await search.press("Enter");
  await expect(view).toHaveAccessibleDescription(/Валентик Сара/);
  const saraCard = view.getByRole("img", { name: /^Картица: Валентик Сара/ });
  await expect(saraCard).toHaveAccessibleName(/мастеркиња политичких наука/);
  await expect(saraCard).toHaveAttribute("data-drawn-age", "26");
});

test("explore Assembly seats from the homepage and open the full roster", async ({
  page,
}) => {
  await page.goto("/");
  const preview = page.getByRole("region", {
    name: "Народна скупштина",
    exact: true,
  });
  const map = preview.getByRole("region", { name: "Распоред у Великој сали" });
  const seat = map.getByRole("radio", { name: /Чупић Александар/ });
  await seat.locator("..").click();
  await expect(seat).toBeChecked();
  await expect(
    map.getByRole("region", { name: "Чупић Александар" }),
  ).toBeVisible();
  await expect(page.locator(".assembly-roster")).toHaveCount(0);
  await expect(page.getByPlaceholder("Претражите посланике")).toHaveCount(0);
  await expect(
    preview.getByRole("link", { name: /План Велике сале/ }),
  ).toHaveCount(0);

  await preview.getByRole("link", { name: "Погледај детаље" }).click();
  await expect(page).toHaveURL(/\/institucije\/skupstina\/?$/);
  await expect(page.locator(".assembly-roster")).toBeVisible();
  await expect(page.getByPlaceholder("Претражите посланике")).toBeVisible();
  await expect(
    page.getByRole("link", { name: /План Велике сале/ }),
  ).toHaveCount(0);
});

test("open and reload the Assembly profile by its shareable address", async ({
  page,
}) => {
  await page.goto(`/institucije${assembly}`);
  const profile = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "Народна скупштина", exact: true }),
  });
  await expect(page.locator(assembly)).toBeInViewport();
  await expect(
    profile.getByText("Доноси законе", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(profile).toBeVisible();
  await profile
    .getByRole("link", { name: "Устав Републике Србије, члан 99." })
    .click();
  await expect(page).toHaveURL(/\/propisi\/ustav-republike-srbije#clan-99$/);
  await expect(page.locator("#clan-99")).toBeInViewport();
});

test("switch institution profiles by keyboard and retrace them", async ({
  page,
}) => {
  await page.goto("/institucije");
  const sidebar = page.getByRole("navigation", { name: "Области прегледа" });
  await sidebar
    .getByLabel("Списак институција — Државна власт", { exact: true })
    .press("Enter");
  await sidebar
    .getByRole("link", { name: "Народна скупштина", exact: true })
    .press("Enter");
  await expect(page).toHaveURL(/#institucija-narodna-skupstina$/);
  await expect(page.locator(assembly)).toBeFocused();
  await sidebar
    .getByLabel("Списак институција — Судови и јавна тужилаштва", {
      exact: true,
    })
    .press("Enter");
  await sidebar
    .getByRole("link", { name: "Судови", exact: true })
    .press("Enter");
  await expect(page).toHaveURL(/#institucija-sudovi$/);
  await expect(page.locator("#institucija-sudovi")).toBeFocused();
  await page.goBack();
  await expect(page.locator(assembly)).toBeVisible();
  await page.goForward();
  await expect(page.locator("#institucija-sudovi")).toBeVisible();
});

test("show an official portrait and profile at a filtered Assembly seat", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(outside);
  const hydrationErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /hydrat/i.test(message.text())) {
      hydrationErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => hydrationErrors.push(error.message));
  await page.goto("/institucije/skupstina#mapa-poslanika");
  await page.getByPlaceholder("Претражите посланике").fill("aleksandar cupic");
  const map = page.locator("#mapa-poslanika");
  const seat = map.getByRole("radio", { name: /Чупић Александар/ });
  const chair = seat.locator("..");
  const profile = map.getByRole("region", { name: "Чупић Александар" });
  const occupation = profile.getByText(
    "доцент на Саобраћајном факултету · Сопот",
  );
  await chair.hover();
  await expect(chair.locator("small")).toContainText(
    "Председник Народне скупштине",
  );
  await chair.click();
  await page.getByRole("button", { name: "Назад на мапу" }).click();
  await expect(seat).toBeChecked();
  await expect(profile).toContainText("Председник Народне скупштине");
  await expect(occupation).toBeVisible();
  const portrait = profile.getByRole("img");
  await expect(portrait).toHaveAccessibleName(
    /Картица: Чупић Александар.*Председник Народне скупштине.*Ранг: .*Нето поени: .*Опомене: /,
  );
  await expect
    .poll(() =>
      portrait.evaluate((element) => {
        const canvas = element as HTMLCanvasElement;
        return canvas
          .getContext("2d")!
          .getImageData(canvas.width / 2, canvas.height / 3, 1, 1).data[3];
      }),
    )
    .toBe(255);
  const openSeat = profile.getByRole("button", {
    name: "Поглед са седишта: Чупић Александар",
  });
  await openSeat.click();
  const view = page.getByRole("dialog", { name: "Поглед са седишта" });
  await expect(
    view.getByRole("region", { name: "Чупић Александар" }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await view.getByRole("button", { name: "Назад на мапу" }).click();
  await expect(openSeat).toBeFocused();
  await expect(profile.getByRole("link")).toHaveCount(0);
  await expect(
    profile
      .getByRole("button")
      .filter({ hasNotText: "Бодуј" })
      .filter({ visible: true }),
  ).toHaveCount(1);
  const floor = (await map.locator(".member-map-floor").boundingBox())!;
  const selection = map.locator(".member-map-selection");
  expect(await selection.evaluate((panel) => panel.scrollHeight)).toBe(
    await selection.evaluate((panel) => panel.clientHeight),
  );
  const card = (await selection.boundingBox())!;
  const photo = (await portrait.boundingBox())!;
  const name = (await profile
    .getByText("Чупић Александар", { exact: true })
    .boundingBox())!;
  if (floor.width >= 768) {
    const daisSeat = (await map
      .locator(".member-hemicycle > g:first-of-type rect")
      .first()
      .boundingBox())!;
    const zoomOut = (await map
      .getByRole("button", { name: "Умањи мапу" })
      .boundingBox())!;
    expect(card.x + card.width / 2).toBeCloseTo(floor.x + floor.width / 2, 0);
    expect(photo.y - (daisSeat.y + daisSeat.height)).toBeCloseTo(
      daisSeat.y - (zoomOut.y + zoomOut.height) + 12,
      0,
    );
    expect(name.y - (photo.y + photo.height)).toBeCloseTo(8, 0);
    expect(card.y).toBeGreaterThan(floor.y);
    expect(card.y + card.height).toBeLessThan(floor.y + floor.height * 0.55);
    expect(card.height).toBeGreaterThan(card.width);

    const viewport = map.locator(".member-map-viewport");
    await viewport.evaluate((el) => el.scrollBy(32, 40));
    expect(await map.locator(".member-map-floor").boundingBox()).toEqual(floor);
    expect(await selection.boundingBox()).toEqual(card);
  } else {
    expect(card.y).toBeGreaterThanOrEqual(floor.y + floor.height);
    expect(card.width).toBeLessThan(floor.width);
    expect(card.x + card.width / 2).toBeCloseTo(floor.x + floor.width / 2, 0);
    expect(photo.x + photo.width / 2).toBeCloseTo(card.x + card.width / 2, 0);
    expect(photo.width).toBe(128);
    expect(name.x + name.width / 2).toBeCloseTo(card.x + card.width / 2, 0);
    await expect(profile).toHaveCSS("border-top-width", "0px");
  }
  expect(photo.y + photo.height).toBeLessThan(name.y);
  await expect(occupation).toHaveCSS("text-align", "center");

  await occupation.click();
  await expect(seat).toBeChecked();
  await seat.press("Escape");
  await expect(profile).toHaveCount(0);
  await expect(seat).toBeFocused();
  expect(hydrationErrors).toEqual([]);
});

test("reopen a filtered seat with the keyboard and clear the selection", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(outside);
  await page.goto("/institucije/skupstina#mapa-poslanika");
  const map = page.locator("#mapa-poslanika");
  const search = page.getByPlaceholder("Претражите посланике");
  await search.fill("aleksandar cupic");
  const seat = map.getByRole("radio", { name: /Чупић Александар/ });
  const profile = map.getByRole("region", { name: "Чупић Александар" });
  const view = page.getByRole("dialog", { name: "Поглед са седишта" });
  await seat.press("Space");
  await expect(view.getByRole("button", { name: "Претрага" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(profile).toBeVisible();
  await map.getByRole("heading").click();
  await expect(seat).not.toBeChecked();
  await expect(profile).toHaveCount(0);
  await seat.locator("..").click();
  await view.getByRole("button", { name: "Назад на мапу" }).click();
  await search.click();
  await expect(seat).not.toBeChecked();
});

test("show another deputy's profile and keep nearby seat labels above the card", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(outside);
  await page.goto("/institucije/skupstina#mapa-poslanika");
  const map = page.locator("#mapa-poslanika");
  const search = page.getByPlaceholder("Претражите посланике");
  const back = page
    .getByRole("dialog", { name: "Поглед са седишта" })
    .getByRole("button", { name: "Назад на мапу" });
  await search.fill("dejan bodiroga");
  await map
    .getByRole("radio", { name: "Бодирога Дејан" })
    .locator("..")
    .click();
  const observedProfile = map.getByRole("region", { name: "Бодирога Дејан" });
  await back.click();
  await expect(observedProfile).toContainText("спортиста · Београд");
  await expect(observedProfile).not.toContainText("Стари град");
  await expect(observedProfile.getByRole("link")).toHaveCount(0);

  const floor = (await map.locator(".member-map-floor").boundingBox())!;
  if (floor.width >= 768) {
    await search.clear();
    await map.getByRole("radio", { name: "Бакић Јово" }).locator("..").click();
    await back.click();
    const nearbySeat = map
      .getByRole("radio", { name: "Гашић Југослав" })
      .locator("..");
    await nearbySeat.hover();
    await expect(nearbySeat.locator("small")).toHaveText("Гашић Југослав");
    const cardLayer = await map
      .locator(".member-map-selection")
      .evaluate((panel) => Number(getComputedStyle(panel).zIndex));
    const labelLayer = await nearbySeat.evaluate((label) =>
      Number(getComputedStyle(label).zIndex),
    );
    expect(labelLayer).toBeGreaterThan(cardLayer);
  }
});

test("group the Assembly roster and open portraits from its links", async ({
  page,
}, testInfo) => {
  await page.goto("/institucije/skupstina");
  const roster = page.locator(".assembly-roster");
  const sns = roster.getByRole("region", {
    name: "Александар Вучић - Србија побеђује",
  });
  const minorities = roster.getByRole("region", {
    name: "Посланици са мањинских листа",
  });
  const students = roster.getByRole("region", {
    name: "Студентска листа – Студенти побеђују",
  });
  await expect(sns.getByRole("listitem")).toHaveCount(102);
  await expect(minorities.getByRole("listitem")).toHaveCount(7);
  await expect(students.getByRole("listitem")).toHaveCount(140);
  await expect(
    roster
      .getByRole("region", { name: "Без посланичке групе" })
      .getByRole("listitem"),
  ).toHaveCount(1);

  const [left, middle, right] = await Promise.all([
    sns.boundingBox(),
    minorities.boundingBox(),
    students.boundingBox(),
  ]);
  if (testInfo.project.name === "desktop") {
    expect(left!.x + left!.width).toBeLessThan(middle!.x);
    expect(middle!.x + middle!.width).toBeLessThan(right!.x);
  } else {
    expect(left!.y + left!.height).toBeLessThan(middle!.y);
    expect(middle!.y + middle!.height).toBeLessThan(right!.y);
  }

  await page.getByPlaceholder("Претражите посланике").fill("usame zukorlic");
  await expect(roster.getByRole("listitem")).toHaveCount(1);
  const link = minorities.locator("#poslanik-1295").getByRole("link");
  await expect(link).toHaveAttribute("href", "#mapa-poslanika");
  await link.click();
  await expect(page).toHaveURL(/#mapa-poslanika$/);
  const map = page.locator("#mapa-poslanika");
  await expect(
    map.getByRole("radio", { name: "Зукорлић Усаме" }),
  ).toBeChecked();
  await expect(
    map.getByRole("region", { name: "Зукорлић Усаме" }).getByRole("img"),
  ).toBeInViewport();

  await page.getByPlaceholder("Претражите посланике").fill("jovo bakic");
  await students.getByRole("link", { name: "Бакић Јово" }).press("Enter");
  await expect(map.getByRole("radio", { name: "Бакић Јово" })).toBeChecked();
  await expect(
    map.getByRole("region", { name: "Бакић Јово" }).getByRole("img"),
  ).toBeInViewport();
});

test("highlight seats without moving them on hover or selection", async ({
  page,
  hasTouch,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  const seat = page.getByRole("radio", { name: "Бакић Јово" });
  const chair = seat.locator("..");
  const dot = chair.locator("span");
  const fill = () =>
    dot.evaluate((element) => getComputedStyle(element).backgroundColor);
  const markerOffset = () =>
    dot.evaluate(
      (element) =>
        element.getBoundingClientRect().top -
        element.closest(".member-map-floor")!.getBoundingClientRect().top,
    );
  const initialColor = await fill();
  const initialOffset = await markerOffset();
  let hoverColor: string | undefined;

  const supportsHover = await page.evaluate(
    () => matchMedia("(hover: hover) and (pointer: fine)").matches,
  );
  if (supportsHover) {
    await chair.hover();
    const hoverCard = page.locator(
      ".member-map-selection [data-hover-preview] canvas",
    );
    await expect(hoverCard).toBeVisible();
    await expect(hoverCard).toHaveAttribute("aria-label", /Бакић Јово/);
    await expect(hoverCard).toHaveCSS("pointer-events", "none");
    await page
      .getByRole("radio", { name: "Гашић Југослав" })
      .locator("..")
      .hover();
    await expect(hoverCard).toHaveAttribute("aria-label", /Гашић Југослав/);
    await page.mouse.move(0, 0);
    await expect(hoverCard).toHaveCount(0);
    await chair.hover();
    await expect.poll(fill).not.toBe(initialColor);
    await expect(dot).toHaveCSS("translate", "none");
    expect(await markerOffset()).toBeCloseTo(initialOffset, 1);
    hoverColor = await fill();
  }
  if (hasTouch) await chair.tap();
  else await chair.click();
  await page.getByRole("button", { name: "Назад на мапу" }).click();
  await expect(seat).toBeChecked();
  await expect.poll(fill).not.toBe(initialColor);
  await expect(dot).toHaveCSS("translate", "none");
  expect(await markerOffset()).toBeCloseTo(initialOffset, 1);
  await expect(dot).toHaveCSS("outline-style", "none");
  const selectedStyle = await dot.evaluate((element) => {
    const highlight = getComputedStyle(element);
    return {
      fill: highlight.backgroundColor,
      outlineStyle: highlight.outlineStyle,
      shadow: highlight.boxShadow,
    };
  });
  if (hoverColor) expect(selectedStyle.fill).toBe(hoverColor);
  const yellowHue = Number(
    selectedStyle.fill.match(/^oklch\([^ ]+ [^ ]+ ([\d.]+)/)?.[1],
  );
  expect(yellowHue).toBeGreaterThan(99);
  expect(yellowHue).toBeLessThan(118);
  expect(selectedStyle.outlineStyle).toBe("none");
  expect(selectedStyle.shadow).toBe("none");
  await page.mouse.move(0, 0);
  await expect(dot).toHaveCSS("background-color", selectedStyle.fill);

  await seat.press("Escape");
  await seat.press("Space");
  await page.keyboard.press("Escape");
  await expect(seat).toBeChecked();
  await expect(dot).toHaveCSS("translate", "none");
  await expect(dot).toHaveCSS("outline-style", "solid");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await chair.click();
  await page.getByRole("button", { name: "Назад на мапу" }).click();
  await expect(dot).toHaveCSS("translate", "none");
  await expect(dot).toHaveCSS("background-color", selectedStyle.fill);

  if (supportsHover) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await chair.click();
    await page.getByRole("button", { name: "Назад на мапу" }).click();
    await expect(seat).toBeChecked();
    await expect(dot).toHaveCSS("translate", "none");
  }
});

test("reset the zoomed Assembly map in place and keep the selected deputy", async ({
  page,
  hasTouch,
}) => {
  await page.goto("/institucije/skupstina#mapa-poslanika");
  const map = page.locator("#mapa-poslanika");
  const seat = map.getByRole("radio", { name: "Бакић Јово" });
  const chair = seat.locator("..");
  if (hasTouch) await chair.tap();
  else await chair.click();
  await page.getByRole("button", { name: "Назад на мапу" }).click();
  const floor = map.locator(".member-map-floor");
  const initialWidth = (await floor.boundingBox())!.width;
  const zoomIn = map.getByRole("button", { name: "Увећај мапу" });
  await expect(zoomIn).toHaveCSS("width", "28px");
  await expect(zoomIn).toHaveCSS("height", "28px");
  if (hasTouch) {
    await zoomIn.scrollIntoViewIfNeeded();
    const { x, y, height } = (await zoomIn.boundingBox())!;
    await page.touchscreen.tap(x - 6, y + height / 2);
  } else {
    await zoomIn.click();
  }
  expect((await floor.boundingBox())!.width).toBeCloseTo(initialWidth * 1.5, 0);
  await expect(seat).toBeChecked();

  await zoomIn.click();
  await zoomIn.click();
  const reset = map.getByRole("button", { name: "Врати почетни приказ" });
  if (hasTouch) await reset.tap();
  else await reset.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(map.getByRole("button", { name: "Умањи мапу" })).toBeDisabled();
  expect((await floor.boundingBox())!.width).toBeCloseTo(initialWidth, 0);
  await expect(seat).toBeChecked();
});

test("align round Assembly legend markers and counts with the first label line", async ({
  page,
}) => {
  await page.goto("/institucije/skupstina#mapa-poslanika");
  const legend = page.getByRole("list", { name: "Број посланика по групама" });
  for (const row of await legend.getByRole("listitem").all()) {
    const label = row.locator(".member-map-key-label");
    const labelBox = (await label.boundingBox())!;
    const lineHeight = await label.evaluate((element) =>
      parseFloat(getComputedStyle(element).lineHeight),
    );
    const count = (await row.locator("b").boundingBox())!;
    const marker = row.locator("i, .member-seat > span");
    const dot = (await marker.boundingBox())!;
    expect(count.y).toBeCloseTo(labelBox.y, 0);
    expect(dot.y + dot.height / 2).toBeCloseTo(labelBox.y + lineHeight / 2, 0);
    expect(dot.width).toBeCloseTo(dot.height, 0);
    await expect(marker).toHaveCSS("border-radius", "50%");
  }
});

test("pan only after zooming and lock the canvas again after reset", async ({
  page,
  hasTouch,
}) => {
  await page.goto("/institucije/skupstina#mapa-poslanika");
  const map = page.locator("#mapa-poslanika");
  const viewport = map.locator(".member-map-viewport");
  const reset = map.getByRole("button", { name: "Врати почетни приказ" });
  const seat = map.getByRole("radio", { name: "Бакић Јово" }).locator("..");
  const pan = () => viewport.evaluate((el) => [el.scrollLeft, el.scrollTop]);
  const cdp = hasTouch ? await page.context().newCDPSession(page) : null;

  for (const zoomed of [false, true]) {
    if (zoomed) {
      const zoomIn = map.getByRole("button", { name: "Увећај мапу" });
      if (hasTouch) await zoomIn.tap();
      else await zoomIn.click();
      await expect(viewport).toHaveAttribute("data-pannable", "");
    } else {
      await expect(viewport).not.toHaveAttribute("data-pannable");
      await expect(viewport).toHaveCSS("touch-action", "auto");
    }
    await seat.scrollIntoViewIfNeeded();
    const box = (await seat.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const [left, top] = await pan();
    const pageScroll = await page.evaluate(() => window.scrollY);
    if (cdp) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      for (let step = 8; step <= 48; step += 8) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: x - step, y: y - step }],
        });
      }
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - 48, y - 48, { steps: 6 });
      await page.mouse.up();
    }
    if (zoomed) {
      await expect.poll(async () => (await pan())[0]).toBeGreaterThan(left);
      await expect.poll(async () => (await pan())[1]).toBeGreaterThan(top);
    } else {
      await expect.poll(pan).toEqual([0, 0]);
      if (hasTouch) {
        await expect
          .poll(() => page.evaluate(() => window.scrollY))
          .toBeGreaterThan(pageScroll);
      }
    }
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(map.getByRole("radio", { checked: true })).toHaveCount(0);
    if (hasTouch) await reset.tap();
    else await reset.click();
    await expect(viewport).not.toHaveAttribute("data-pannable");
    await viewport.evaluate((el) => el.scrollTo(40, 40));
    await expect.poll(pan).toEqual([0, 0]);
    await expect(
      map.getByRole("button", { name: "Умањи мапу" }),
    ).toBeDisabled();
  }
  if (hasTouch) await seat.tap();
  else await seat.click();
  await expect(
    page.getByRole("dialog", { name: "Поглед са седишта" }),
  ).toHaveAccessibleDescription(/Бакић Јово/);
});

test("the Assembly seats and legend use the palette for the active theme", async ({
  page,
}) => {
  const lightColors = [
    "rgb(189, 73, 60)",
    "rgb(45, 110, 172)",
    "rgb(95, 144, 63)",
  ];
  const darkColors = [
    "rgb(225, 96, 83)",
    "rgb(82, 154, 232)",
    "rgb(125, 182, 78)",
  ];
  const ungroupedColor = "rgb(104, 107, 96)";

  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/institucije/skupstina");
  const map = page.locator("#mapa-poslanika");
  const seats = map.locator(".member-seat input:enabled + span");
  const seatColors = () =>
    seats.evaluateAll((chairs) =>
      [
        ...new Set(
          chairs.map((chair) => getComputedStyle(chair).backgroundColor),
        ),
      ].sort(),
    );
  const legendColors = () =>
    map
      .locator(".member-map-key li i")
      .evaluateAll((markers) =>
        markers.map((marker) => getComputedStyle(marker).backgroundColor),
      );

  await expect(map).toHaveCSS("background-color", "rgb(255, 254, 250)");
  await expect(map).toHaveCSS("color", "rgb(40, 40, 36)");
  expect(await seatColors()).toEqual([...lightColors, ungroupedColor].sort());
  expect(await legendColors()).toEqual(lightColors);

  await page.getByRole("button", { name: "Тамна тема" }).click();
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    "rgb(13, 13, 13)",
  );
  await expect(map).toHaveCSS("background-color", "rgb(23, 23, 23)");
  await expect(map).toHaveCSS("color", "rgb(242, 242, 242)");
  expect(await seatColors()).toEqual([...darkColors, ungroupedColor].sort());
  expect(await legendColors()).toEqual(darkColors);
});
