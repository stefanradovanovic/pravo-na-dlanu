import { test, expect } from "@playwright/test";

test("touch users can pan the hierarchy and return to scrolling the page", async ({
  page,
  hasTouch,
}) => {
  test.skip(!hasTouch, "Requires a touch viewport.");
  await page.goto("/institucije/pokrajinska-vlast");
  const plot = page.locator(".prosecution-map-plot");
  const map = page.locator(".prosecution-map");
  const bar = map.getByRole("region", { name: "Хоризонтално померање мапе" });
  const top = () => plot.evaluate((element) => element.scrollTop);
  const left = () => bar.evaluate((element) => element.scrollLeft);
  const pageTop = () => page.evaluate(() => window.scrollY);
  const cdp = await page.context().newCDPSession(page);
  async function swipe(dx: number, dy: number) {
    const box = (await plot.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    for (let i = 1; i <= 6; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x + (dx * i) / 6, y: y + (dy * i) / 6 }],
      });
    }
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  }

  await expect.poll(top).toBeGreaterThan(60);
  await expect.poll(left).toBeGreaterThan(60);
  await map.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const initialTop = await top();
  await expect(plot).not.toHaveAttribute("data-touch-panning");
  await map.getByRole("button", { name: "Померај мапу" }).tap();
  await expect(plot).toHaveAttribute("data-touch-panning", "true");
  await map.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const beforePan = await pageTop();
  const initialLeft = await left();
  await swipe(45, 60);
  await expect.poll(top).toBeCloseTo(initialTop - 60, 0);
  await expect.poll(left).toBeCloseTo(initialLeft - 45, 0);
  expect(await pageTop()).toBe(beforePan);
  await expect(page.getByRole("dialog")).toBeHidden();

  await map.getByRole("button", { name: "Заврши померање" }).tap();
  await expect(plot).not.toHaveAttribute("data-touch-panning");
  const beforeScroll = await pageTop();
  await swipe(0, -60);
  await expect.poll(pageTop).toBeGreaterThan(beforeScroll);
  expect(await top()).toBeCloseTo(initialTop - 60, 0);
});

test("the municipality canvas scrolls and pans at its opening scale", async ({
  page,
  isMobile,
}) => {
  if (!isMobile) await page.setViewportSize({ width: 1920, height: 880 });
  await page.goto("/institucije/pokrajinska-vlast");
  const map = page.locator(".prosecution-map");
  const plot = map.locator(".prosecution-map-plot");
  const bar = map.getByRole("region", { name: "Хоризонтално померање мапе" });
  await plot.scrollIntoViewIfNeeded();
  const top = () => plot.evaluate((element) => element.scrollTop);
  const left = () => bar.evaluate((element) => element.scrollLeft);
  await expect.poll(top).toBeGreaterThan(30);
  await expect.poll(left).toBeGreaterThan(30);
  await expect(
    map.locator('[data-level="provincial-assembly"]'),
  ).toBeInViewport();
  if (!isMobile) {
    const visible = await plot.evaluate((canvas) => {
      const bounds = canvas.getBoundingClientRect();
      return Array.from(canvas.querySelectorAll('[data-level="place"]')).filter(
        (place) => {
          const rect = place.getBoundingClientRect();
          return (
            rect.top >= bounds.top &&
            rect.bottom <= bounds.bottom &&
            rect.left >= bounds.left &&
            rect.right <= bounds.right
          );
        },
      ).length;
    });
    expect(visible).toBeGreaterThan(1);
  }
  const initialTop = await top();
  const initialLeft = await left();
  const bounds = (await plot.boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2 - 60;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 30, y + 30, { steps: 6 });
  await page.mouse.up();
  await expect.poll(left).toBeCloseTo(initialLeft - 30, 0);
  await expect.poll(top).toBeCloseTo(initialTop - 30, 0);
  const pageY = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, 40);
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(pageY);
  expect(await top()).toBeCloseTo(initialTop - 30, 0);
  await expect(map.getByText("100%", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("a local search stays within the municipal assembly and executive bodies", async ({
  page,
}) => {
  await page.goto("/institucije/lokalna-samouprava");
  await expect(page.locator(".prosecution-map-point")).toHaveCount(696);
  await expect(page.locator("use[data-connection]")).toHaveCount(522);
  const field = page.getByRole("searchbox", {
    name: "Претрага органа и места",
  });
  await field.fill("backa palanka");
  await page
    .getByRole("button", {
      name: "Прикажи на мапи · Бачка Паланка",
      exact: true,
    })
    .click();
  const target = page.locator(".prosecution-map-point[data-search-match]");
  await expect(target).toBeFocused();
  await target.click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByText("Бранислав Шушница", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: "Српска напредна странка" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: "predsednik@backapalanka.org.rs" }),
  ).toHaveAttribute("href", "mailto:predsednik@backapalanka.org.rs");
  await dialog
    .getByRole("link", {
      name: "Скупштина општине · Бачка Паланка",
      exact: true,
    })
    .click();
  await expect(
    dialog.getByRole("link", {
      name: "Општинско веће · Бачка Паланка",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: "Скупштина АП Војводине", exact: true }),
  ).toHaveCount(0);
  await expect(
    dialog.getByText("Бранислав Шушница", { exact: true }),
  ).toHaveCount(0);
  await expect(
    dialog.getByRole("link", {
      name: "predsednikskupstine@backapalanka.org.rs",
    }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await field.fill("zarko micin");
  await field.press("Enter");
  await expect(dialog.getByText("Жарко Мићин", { exact: true })).toBeVisible();
  await expect(
    dialog.getByRole("img", { name: "Жарко Мићин · Нови Сад" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: "zarko.micin@novisad.rs" }),
  ).toBeVisible();
});

test("the provincial map includes only its territory and follows the Assembly to the Government", async ({
  page,
}) => {
  await page.goto("/institucije/lokalne-i-pokrajinske-vlasti");
  await page
    .getByRole("main")
    .getByRole("link", { name: "Покрајинска власт", exact: true })
    .click();
  await expect(page.locator(".prosecution-map-point")).toHaveCount(47);
  await expect(page.locator("use[data-connection]")).toHaveCount(46);
  const search = page.getByRole("searchbox");
  await search.fill("nis");
  await expect(
    page.getByText("Нема места или органа за овај упит."),
  ).toBeVisible();
  await search.fill("backa palanka");
  await page
    .getByRole("button", {
      name: "Прикажи на мапи · Бачка Паланка",
      exact: true,
    })
    .click();
  await page.locator(".prosecution-map-point[data-search-match]").click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("link", { name: "Скупштина АП Војводине", exact: true })
    .click();
  await dialog
    .getByRole("link", { name: "Покрајинска влада", exact: true })
    .click();
  await expect(
    dialog.getByRole("heading", { name: "Покрајинска влада", exact: true }),
  ).toBeVisible();
});

test("previously shared links open the same institution on its own map", async ({
  page,
}) => {
  for (const [fragment, slug] of [
    ["pokrajinska-vlada", "pokrajinska-vlast"],
    ["nis-skupstina", "lokalna-samouprava"],
  ]) {
    await page.goto("/institucije/po-mestu#" + fragment);
    await expect(page).toHaveURL(new RegExp(slug + "#" + fragment + "$"));
    await expect(page.getByRole("dialog")).toBeVisible();
  }
});
