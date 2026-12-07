import { expect, test } from "@playwright/test";
import { officeCandidatePresets } from "../../convex/hallPollContract";
import emblems from "../../src/app/institucije/skupstina/city-emblems.json" with { type: "json" };
import { dismissVotingNotice } from "./voting-notice";

test.use({ launchOptions: { args: ["--enable-unsafe-swiftshader"] } });

test("Cabinet cities have visible emblems on the sheet loaded by the chamber", async ({
  page,
}) => {
  // Returning visitors can still have the original sheet without Peć and Tuzla.
  await page.route("**/assembly/city-emblems.webp", (route) => route.abort());
  const sheet = page.waitForResponse(/\/assembly\/city-emblems\.webp\?/);
  await page.goto("/institucije/skupstina#kabinet-predsednika");
  const url = (await sheet).url();
  const cities = officeCandidatePresets.map(({ city }) => city);
  const missing = await page.evaluate(
    async ({ url, cities, emblems }) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const { columns, tileSize: size } = emblems;
      const tiles: Record<string, number> = emblems.tiles;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d")!;
      return cities.filter((city) => {
        const tile = tiles[city];
        if (tile === undefined) return true;
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(
          image,
          -(tile % columns) * size,
          -Math.floor(tile / columns) * size,
        );
        const pixels = ctx.getImageData(0, 0, size, size).data;
        return !pixels.some((value, index) => index % 4 === 3 && value > 0);
      });
    },
    { url, cities, emblems },
  );
  expect(missing).toEqual([]);
});

for (const [room, key, turns] of [
  ["centralni-hol", "ArrowRight", 36],
  ["kabinet-predsednika", "ArrowLeft", 18],
] as const) {
  test(`the Great Hall return LCD follows live voting in ${room}`, async ({
    page,
  }) => {
    const now = Date.UTC(2026, 11, 10, 11);
    const schedule = {
      on: Date.UTC(2026, 11, 9, 23),
      start: 540,
      end: 1020,
      paused: false,
    };
    await page.clock.setFixedTime(new Date(now));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.routeWebSocket("**/api/assembly-live", () => {});
    await page.route("**/api/assembly-time", (route) =>
      route.fulfill({
        headers: { "Access-Control-Allow-Origin": "*" },
        json: { now, schedule },
      }),
    );
    await page.goto(`/institucije/skupstina#${room}`);
    const scene = page.locator(".assembly-seat-scene[data-engine]");
    await scene.evaluate(
      (canvas, { key, turns }) => {
        for (let i = 0; i < turns; i++)
          canvas.dispatchEvent(
            new KeyboardEvent("keydown", { key, bubbles: true }),
          );
      },
      { key, turns },
    );
    const sign = page.getByRole("button", { name: "Велика сала", exact: true });
    await expect(sign).toBeVisible();

    // Inspect the rendered lettering behind the transparent doorway button.
    async function lettering() {
      const box = (await sign.boundingBox())!;
      const clip = { ...box, y: box.y + box.height / 2 - 5, height: 10 };
      const png = await page.screenshot({ clip });
      return page.evaluate(async (data) => {
        const image = new Image();
        image.src = "data:image/png;base64," + data;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(image, 0, 0);
        const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
        let green = 0,
          red = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          const difference = pixels[i + 1] - pixels[i];
          if (difference > 50) green++;
          if (difference < -50) red++;
        }
        return green > red ? "green" : red > green ? "red" : "unknown";
      }, png.toString("base64"));
    }

    await expect.poll(lettering).toBe("green");
    for (const paused of [true, false]) {
      await page.evaluate(
        ({ now, schedule, paused }) => {
          const channel = new BroadcastChannel("assembly-schedule");
          channel.postMessage({
            now,
            received: now,
            schedule: { ...schedule, paused },
          });
          channel.close();
        },
        { now, schedule, paused },
      );
      await expect.poll(lettering).toBe(paused ? "red" : "green");
    }
  });
}

test("the President’s Office is left of the Main Hall and connects back to the chamber", async ({
  page,
  hasTouch,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await dismissVotingNotice({ page });
  await page.goto("/institucije/skupstina#sala-3d");
  const chamber = page.getByRole("dialog", { name: "Поглед са седишта" });
  const office = page.getByRole("dialog", {
    name: "Кабинет председника",
    exact: true,
  });
  const mainHallDoor = chamber.getByRole("button", {
    name: "Главни хол",
    exact: true,
  });
  const officeDoor = chamber.getByRole("button", {
    name: "Кабинет председника",
    exact: true,
  });
  await expect(mainHallDoor).toBeVisible();
  if (hasTouch) {
    const canvas = chamber.locator(".assembly-seat-scene");
    for (let turn = 0; turn < 4; turn++) await canvas.press("ArrowLeft");
  } else {
    await expect(officeDoor).toBeVisible();
    expect((await officeDoor.boundingBox())!.x).toBeLessThan(
      (await mainHallDoor.boundingBox())!.x,
    );
  }
  if (hasTouch) await officeDoor.tap();
  else await officeDoor.press("Enter");
  await expect(page).toHaveURL(/#kabinet-predsednika$/);
  await expect(office.locator("canvas")).toBeFocused();
  await expect(office.getByRole("button", { name: "Шетња" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await office.screenshot({
    path: testInfo.outputPath("presidents-office.png"),
  });

  await page.reload();
  const walk = office.getByRole("button", { name: "Шетња" });
  await expect(walk).toBeEnabled();
  if (hasTouch) await walk.tap();
  else await walk.click();
  const move = (key: "a" | "s" | "w" | "ArrowLeft", steps: number) =>
    page.locator("canvas[data-walking=true]").evaluate((canvas, { key, steps }) => {
      const startingRoom = location.hash;
      const code = key === "ArrowLeft" ? key : `Key${key.toUpperCase()}`;
      for (let step = 0; step < steps && location.hash === startingRoom; step++) {
        canvas.dispatchEvent(new KeyboardEvent("keydown", { key, code, bubbles: true }));
        canvas.dispatchEvent(new KeyboardEvent("keyup", { key, code, bubbles: true }));
      }
    }, { key, steps });
  await move("a", 8);
  await move("w", 2);
  await move("ArrowLeft", 18);
  await move("w", 32);
  await expect(page).toHaveURL(/#sala-3d$/);
  await expect(chamber.locator("canvas[data-walking=true]")).toBeVisible();
  await move("s", 20);
  await expect(page).toHaveURL(/#kabinet-predsednika$/);
  const back = office.getByRole("button", {
    name: "Назад до места Александра Чупића",
  });
  const cupicCard = chamber.getByRole("img", { name: /Картица: Чупић Александар/ });
  if (hasTouch) await back.tap();
  else await back.press("Enter");
  await expect(page).toHaveURL(/#sala-3d-poslanik-1487$/);
  await expect(cupicCard).toBeVisible();

  await page.goto("/institucije/skupstina#kabinet-predsednika");
  await expect(walk).toBeEnabled();
  if (hasTouch) await walk.tap();
  else await walk.click();
  await move("w", 2);
  await move("ArrowLeft", 18);
  await office.locator("canvas").press("Escape");
  const sign = office.getByRole("button", { name: "Велика сала", exact: true });
  if (hasTouch) await sign.tap();
  else await sign.click();
  await expect(page).toHaveURL(/#sala-3d-poslanik-1487$/);
  await expect(cupicCard).toBeVisible();
});

test("the chamber navigation keeps the same controls while the scene loads", async ({
  page,
  hasTouch,
}) => {
  let loadArtwork!: () => void;
  const artworkLoading = new Promise<void>((resolve) => {
    loadArtwork = resolve;
  });
  await page.route("**/assembly/card-portraits.webp", async (route) => {
    await artworkLoading;
    await route.continue();
  });

  await page.goto("/institucije/skupstina#sala-3d", {
    waitUntil: "domcontentloaded",
  });
  const chamber = page.getByRole("dialog", { name: "Поглед са седишта" });
  const nav = chamber.getByRole("navigation", { name: "Навигација у сали" });
  const search = nav.getByRole("button", { name: "Претрага" });
  const walk = nav.getByRole("button", { name: "Шетња" });
  const labels = ["Назад", "Претрага", "Табела", "Шетња", "Донирај"];
  try {
    await expect(chamber.getByText("Учитавање погледа…")).toBeVisible();
    if (await nav.getByRole("button", { name: "Моје оцене" }).count()) {
      labels.splice(2, 0, "Оцене");
    }
    await expect(nav.getByRole("button")).toHaveText(labels);
    if (hasTouch) {
      await expect(nav).toHaveCSS("column-gap", "2px");
      await expect(nav).toHaveCSS("padding", "4px");
      await expect(nav).toHaveCSS("outline-style", "none");
      await expect(nav).toHaveCSS("border-radius", "0px");
      expect(await nav.boundingBox()).toMatchObject({
        x: 0,
        width: page.viewportSize()!.width,
      });
    } else {
      await expect(nav).toHaveCSS("column-gap", "8px");
      await expect(nav).toHaveCSS("padding", "8px");
    }
    await expect(search).toBeDisabled();
    await expect(walk).toBeDisabled();
    await expect(
      nav.getByRole("button", { name: "Назад на мапу" }),
    ).toBeEnabled();
  } finally {
    loadArtwork();
  }
  await expect(search).toBeEnabled({ timeout: 30_000 });
  await expect(walk).toBeEnabled();
  await expect(nav.getByRole("button")).toHaveText(labels);
});

test("the central hall and Assembly share a walk-through doorway", async ({
  page,
  hasTouch,
}, testInfo) => {
  const renderingErrors: string[] = [];
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      /THREE|WebGL|shader/i.test(message.text())
    )
      renderingErrors.push(message.text());
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/institucije/skupstina#centralni-hol");
  const hall = page.getByRole("dialog", { name: "Централни хол", exact: true });
  const chamber = page.getByRole("dialog", { name: "Поглед са седишта" });
  const ranking = hall.getByRole("button", { name: "Табела", exact: true });
  await ranking.press("Space");
  const hallRanking = page.getByRole("dialog", {
    name: "Табела централног хола",
  });
  await expect(hallRanking.getByRole("columnheader")).toHaveText([
    "Ранг",
    "Учесник",
    "Гласови",
  ]);
  await expect(
    hallRanking.getByRole("columnheader", { name: "Учесник" }),
  ).toHaveCSS("font-weight", "500");
  await expect(
    hallRanking.getByRole("cell", { name: "Још нема гласова." }),
  ).toBeVisible();
  if (hasTouch) {
    const { x, y, width, height } = (await hallRanking.boundingBox())!;
    const viewport = page.viewportSize()!;
    expect(x).toBeGreaterThan(0);
    expect(y).toBeGreaterThan(0);
    expect(x + width / 2).toBeCloseTo(viewport.width / 2, 0);
    expect(y + height / 2).toBeCloseTo(viewport.height / 2, 0);
    await expect(hallRanking).toHaveCSS("padding", "12px");
    await expect(
      hallRanking.getByRole("button", { name: "Затвори" }),
    ).toBeInViewport({ ratio: 1 });
    await hallRanking.screenshot({
      path: testInfo.outputPath("hall-ranking.png"),
    });
  }
  await page.keyboard.press("Escape");
  await expect(hallRanking).toBeHidden();
  await expect(hall).toBeVisible();

  await hall.getByRole("button", { name: "Шетња", exact: true }).click();
  const scene = page.locator("canvas[data-walking=true]");
  await expect(scene).toBeVisible();
  const walk = (key: "w" | "s", steps: number) =>
    scene.evaluate(
      (canvas, { key, steps }) => {
        canvas.focus({ preventScroll: true });
        const startingRoom = location.hash;
        const code = `Key${key.toUpperCase()}`;
        // Each key press takes a fixed step regardless of the WebGL frame rate.
        for (let i = 0; i < steps && location.hash === startingRoom; i++) {
          const options = { key, code, bubbles: true };
          canvas.dispatchEvent(new KeyboardEvent("keydown", options));
          canvas.dispatchEvent(new KeyboardEvent("keyup", options));
        }
      },
      { key, steps },
    );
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

  await walk("w", 72);
  await expect(page).toHaveURL(/#sala-3d$/);
  await expect(chamber).toBeVisible();
  await walk("w", 12);
  await turnAround();
  const chamberDoorView = testInfo.outputPath(
    "hall-through-assembly-doors.png",
  );
  await scene.screenshot({ path: chamberDoorView });
  await testInfo.attach("Central hall through the Assembly doors", {
    path: chamberDoorView,
  });

  await walk("w", 24);
  await expect(page).toHaveURL(/#centralni-hol$/);
  await expect(hall).toBeVisible();

  // Entering backwards preserves the viewing direction and lets W retrace the path.
  await walk("s", 4);
  await expect(page).toHaveURL(/#sala-3d$/);
  await walk("w", 4);
  await expect(page).toHaveURL(/#centralni-hol$/);
  expect(renderingErrors).toEqual([]);
});

test("Back in the Central Hall returns to Čupić, then the house returns to the map", async ({
  page,
  hasTouch,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/institucije/skupstina#mapa-poslanika");
  const entry = page.getByRole("button", {
    name: "Централни хол",
    exact: true,
  });
  await entry.click();

  const hall = page.getByRole("dialog", { name: "Централни хол", exact: true });
  const back = hall.getByRole("button", { name: "Назад у Велику салу" });
  await expect(back.locator("svg.lucide-arrow-left")).toBeVisible();
  if (hasTouch) await back.tap();
  else await back.press("Enter");

  await expect(page).toHaveURL(/#sala-3d$/);
  const chamber = page.getByRole("dialog", { name: "Поглед са седишта" });
  await expect(chamber).toHaveAccessibleDescription(
    /Чупић Александар · Председавајући сто/,
  );
  await expect(chamber.locator(".assembly-seat-scene")).toBeFocused();
  const home = chamber.getByRole("button", { name: "Назад на мапу" });
  await expect(home.locator("svg.lucide-house")).toBeVisible();
  if (hasTouch) await home.tap();
  else await home.press("Enter");
  await expect(page).toHaveURL(/#mapa-poslanika$/);
  await expect(chamber).toBeHidden();
  await expect(entry).toBeFocused();
});

test("both hall entries share the center view and the return sign opens Čupić’s seat", async ({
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
  await expect(
    hall
      .getByRole("list", { name: "Кандидати у анкети" })
      .getByRole("listitem"),
  ).toHaveText([
    "Спасојевић Бркић Весна · Гласова: 0",
    "Гашић Југослав · Гласова: 0",
    "Васиљевић Благојевић Милица · Гласова: 0",
    "Фриц Сања · Гласова: 0",
  ]);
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
  await expect(chamberButton).toBeHidden();
  for (let turn = 0; turn < 18; turn++) await hallScene.press("ArrowRight");
  await expect(chamberButton).toBeHidden();
  for (let turn = 0; turn < 18; turn++) await hallScene.press("ArrowRight");
  await expect(chamberButton).toBeVisible();
  const returnBounds = await chamberButton.boundingBox();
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

  await expect(chamberButton).toBeHidden();
  for (let turn = 0; turn < 36; turn++) await hallScene.press("ArrowRight");
  await expect.poll(() => chamberButton.boundingBox()).toEqual(returnBounds);
  if (testInfo.project.use.hasTouch) await chamberButton.tap();
  else await chamberButton.click();
  await expect(page).toHaveURL(/#sala-3d$/);
  await expect(chamber).toHaveAccessibleDescription(
    /Чупић Александар · Председавајући сто/,
  );
});

test("hall cards lift before selection and the closed vote button follows the card perspective", async ({
  page,
  hasTouch,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/institucije/skupstina?lcd=static#centralni-hol");
  const hall = page.getByRole("dialog", { name: "Централни хол", exact: true });
  const scene = hall.locator('canvas[tabindex="0"]');
  await expect(scene).toBeVisible();
  const sign = hall.getByRole("button", { name: "Велика сала", exact: true });
  await expect(sign).toBeHidden();
  const vote = hall.getByRole("button", {
    name: "Анкета није отворена",
    exact: true,
  });
  await expect(vote).toBeHidden();
  const bounds = (await scene.boundingBox())!;
  const position = {
    x: bounds.width * (hasTouch ? 0.38 : 0.45),
    y: bounds.height * (hasTouch ? 0.59 : 0.64),
  };

  if (hasTouch) {
    await scene.tap({ position });
  } else {
    const atRest = await scene.screenshot();
    await scene.hover({ position });
    await expect(scene).toHaveCSS("cursor", "pointer");
    await expect(hall.getByRole("tooltip")).toHaveText("Гашић Југослав");
    await expect
      .poll(async () => (await scene.screenshot()).equals(atRest))
      .toBe(false);
    await scene.click({ position });
  }

  await expect(page).toHaveURL(/#centralni-hol$/);
  await expect(vote).toBeVisible();
  await expect(vote).toBeDisabled();
  await expect(vote).toHaveCSS("opacity", "1");
  const voteBounds = (await vote.boundingBox())!;
  const selectedCard = { x: bounds.width / 2, y: bounds.height / 2 };
  expect(voteBounds.y).toBeGreaterThan(bounds.y + selectedCard.y);
  expect(voteBounds.x + voteBounds.width / 2).toBeCloseTo(
    bounds.x + selectedCard.x,
    0,
  );
  expect(voteBounds.width).toBeGreaterThan(hasTouch ? 145 : 200);
  await hall.screenshot({
    path: testInfo.outputPath("candidate-close-up.png"),
  });

  if (!hasTouch) {
    await scene.hover({ position: selectedCard });
    await expect(scene).toHaveCSS("cursor", "pointer");
    await scene.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
    await expect(hall.getByRole("tooltip")).toBeHidden();
    expect(await vote.boundingBox()).toEqual(voteBounds);
  }
  const buttonCenterX = voteBounds.x + voteBounds.width / 2;
  const buttonCenterY = voteBounds.y + voteBounds.height / 2;
  if (hasTouch) await page.touchscreen.tap(buttonCenterX, buttonCenterY);
  else await page.mouse.click(buttonCenterX, buttonCenterY);
  await expect(hall).toBeVisible();
  await expect(vote).toBeVisible();

  const perspective = () =>
    vote.evaluate((button) => {
      const marker = button.parentElement!;
      const matrix = new DOMMatrixReadOnly(getComputedStyle(marker).transform);
      return {
        horizontal: Math.abs(matrix.m14 * marker.clientWidth),
        vertical: Math.abs(matrix.m24 * marker.clientHeight),
      };
    });
  const horizontalPerspective = async () => (await perspective()).horizontal;
  expect((await perspective()).vertical).toBeLessThan(0.001);
  await expect.poll(horizontalPerspective).toBeCloseTo(0);
  await scene.press("ArrowRight");
  await expect.poll(horizontalPerspective).toBeGreaterThan(0.03);
  await hall.screenshot({
    path: testInfo.outputPath("candidate-at-angle.png"),
  });
  await scene.press("ArrowLeft");
  await expect.poll(horizontalPerspective).toBeCloseTo(0);

  if (hasTouch) await scene.tap({ position: selectedCard });
  else await scene.click({ position: selectedCard });
  await expect(vote).toBeHidden();
  await expect(sign).toBeHidden();

  const outsideCard = { x: bounds.width * 0.82, y: bounds.height * 0.82 };
  if (hasTouch) {
    await scene.tap({ position });
    await expect(vote).toBeVisible();
    await scene.tap({ position: outsideCard });
  } else {
    await scene.click({ position });
    await expect(vote).toBeVisible();
    await scene.click({ position: outsideCard });
  }
  await expect(vote).toBeHidden();
  await expect(sign).toBeHidden();
  await expect(page).toHaveURL(/#centralni-hol$/);
});

test("swiping a hall candidate close-up follows the card order on touch", async ({
  page,
  hasTouch,
}) => {
  test.skip(!hasTouch, "Requires touch input.");
  await page.goto("/institucije/skupstina?lcd=static#centralni-hol");
  const hall = page.getByRole("dialog", { name: "Централни хол", exact: true });
  const scene = hall.locator('canvas[tabindex="0"]');
  const selection = hall.getByText(/^Изабрана картица:/);
  const vote = hall.getByRole("button", { name: "Анкета није отворена" });
  await expect(scene).toBeVisible();
  const bounds = (await scene.boundingBox())!;
  await scene.tap({
    position: { x: bounds.width * 0.38, y: bounds.height * 0.59 },
  });
  const touch = await page.context().newCDPSession(page);
  const x = Math.round(bounds.x + bounds.width / 2);
  const y = Math.round(bounds.y + bounds.height / 2);
  async function swipe(dx: number, cancel = false) {
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    for (const fraction of [0.25, 0.5, 1]) {
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x + dx * fraction, y }],
      });
    }
    await expect(vote).toBeHidden();
    await touch.send("Input.dispatchTouchEvent", {
      type: cancel ? "touchCancel" : "touchEnd",
      touchPoints: [],
    });
  }
  async function expectCandidate(name: string) {
    await expect(selection).toHaveText(`Изабрана картица: ${name}`);
    await expect(vote).toBeVisible();
  }

  await expectCandidate("Гашић Југослав");
  await swipe(-112);
  await expectCandidate("Васиљевић Благојевић Милица");
  await swipe(112, true);
  await expectCandidate("Васиљевић Благојевић Милица");
  await swipe(112);
  await expectCandidate("Гашић Југослав");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await swipe(112);
  await expectCandidate("Спасојевић Бркић Весна");
  await swipe(112);
  await expectCandidate("Спасојевић Бркић Весна");
  await swipe(-16);
  await expectCandidate("Спасојевић Бркић Весна");

  await page.touchscreen.tap(x, y);
  await expect(vote).toBeHidden();
  await expect(selection).toHaveCount(0);
});

test("clicking the open doorway travels between rooms like the signs", async ({
  page,
  hasTouch,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await dismissVotingNotice({ page });
  await page.goto("/institucije/skupstina#sala-3d");
  const chamber = page.getByRole("dialog", { name: "Поглед са седишта" });
  const hall = page.getByRole("dialog", { name: "Централни хол", exact: true });
  const chamberScene = chamber.locator(".assembly-seat-scene");
  const hallScene = hall.locator(".assembly-seat-scene");

  await expect(
    chamber.getByRole("button", { name: "Главни хол" }),
  ).toBeVisible();
  const chamberBounds = (await chamberScene.boundingBox())!;
  const exit = { x: chamberBounds.width / 2, y: chamberBounds.height * 0.46 };
  if (hasTouch) await chamberScene.tap({ position: exit });
  else await chamberScene.click({ position: exit });
  await expect(page).toHaveURL(/#centralni-hol$/);
  await expect(hallScene).toBeFocused();
  await expect(hallScene).not.toHaveAttribute("data-walking", "true");

  // The hall's initial view faces the display. Turn toward the open doorway.
  const sign = hall.getByRole("button", { name: "Велика сала" });
  await expect(sign).toBeHidden();
  for (let turn = 0; turn < 36; turn++) await hallScene.press("ArrowRight");
  await expect(sign).toBeVisible();
  const hallBounds = (await hallScene.boundingBox())!;
  const entrance = { x: hallBounds.width / 2, y: hallBounds.height * 0.58 };
  if (hasTouch) await hallScene.tap({ position: entrance });
  else await hallScene.click({ position: entrance });
  await expect(page).toHaveURL(/#sala-3d$/);
  await expect(chamberScene).toBeFocused();
  await expect(chamber).toHaveAccessibleDescription(
    /Чупић Александар · Председавајући сто/,
  );
});
