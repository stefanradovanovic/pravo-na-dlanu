import { test, expect, type Page } from "@playwright/test";
import { dismissVotingNotice } from "./voting-notice";

test.beforeEach(dismissVotingNotice);

test.describe("early navigation", () => {
  test.use({ javaScriptEnabled: false });

  test("mobile menu works before the news feed arrives", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile);
    await page.route("**/vesti", async (route) => {
      const response = await route.fetch();
      const html = await response.text();
      const feed = html.indexOf('<main id="main"');
      expect(feed).toBeGreaterThan(0);
      await route.fulfill({ response, body: html.slice(0, feed) });
    });
    await page.goto("/vesti");
    await page.locator(".mobile-navigation-trigger").tap();
    await expect(page.locator("#mobile-site-navigation")).toBeVisible();
  });
});

const destinations = [
  { name: "Почетак", href: "/" },
  { name: "Вести", href: "/vesti" },
  { name: "3Д модели", href: "/3d" },
  { name: "Институције", href: "/institucije" },
  { name: "Мапа тужилаштава", href: "/institucije/tuzilastva" },
  { name: "Мапа судова Србије", href: "/institucije/sudovi" },
  {
    name: "Локална самоуправа",
    href: "/institucije/lokalna-samouprava",
  },
  {
    name: "Покрајинска власт",
    href: "/institucije/pokrajinska-vlast",
  },
  { name: "Избори", href: "/izbori" },
  { name: "Политичке странке", href: "/politicke-stranke" },
  { name: "Скупштина", href: "/institucije/skupstina" },
  { name: "Квиз", href: "/ucenje" },
  { name: "Речник", href: "/ucenje/recnik" },
] as const;

test.beforeEach(({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

async function expectActive(page: Page, name: string) {
  const navigation = page.locator(".mobile-navigation");
  if (!(await navigation.isVisible()))
    await page.getByRole("button", { name: "Мени", exact: true }).click();
  await expect(navigation).toBeVisible();
  await expect(navigation.locator('a[aria-current="page"]')).toHaveCount(1);
  await expect(
    navigation.getByRole("link", { name, exact: true, includeHidden: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("navigation", { name: "Главна навигација", exact: true }),
  ).toHaveCount(1);
}

async function openGroupIfNeeded(page: Page, name: string) {
  const menu = page.locator(".mobile-navigation");
  if (!(await menu.getByRole("link", { name, exact: true }).isVisible()))
    await menu
      .getByRole("button", {
        name: ["Квиз", "Речник"].includes(name) ? "Учење" : "Мапе",
        exact: true,
      })
      .click();
}

test("mobile search expands in place across the header", async ({ page }) => {
  for (const { width, path, reducedMotion } of [
    { width: 320, path: "/ucenje", reducedMotion: "no-preference" },
    { width: 390, path: "/", reducedMotion: "no-preference" },
    {
      width: 390,
      path: "/propisi/ustav-republike-srbije",
      reducedMotion: "reduce",
    },
  ] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion });
    await page.goto(path);
    const url = page.url();
    const searchTrigger = page.locator(".header-search-trigger");
    const input = page.getByRole("combobox", { name: "Претрага из заглавља" });
    await expect(input).toBeHidden();
    await searchTrigger.click();
    await expect(page).toHaveURL(url);
    await expect(input).toBeFocused();
    await expect(searchTrigger).toHaveAttribute("aria-expanded", "true");
    const form = page.locator(".header-search");
    await expect(form).toHaveCSS(
      "animation-name",
      reducedMotion === "reduce" ? "none" : "mobile-law-search-expand",
    );
    await expect(
      page.getByRole("option", { name: "Устав Републике Србије", exact: true }),
    ).toBeVisible();
    const popup = page.locator(".header-search-suggestions");
    await expect(async () => {
      const expanded = (await form.boundingBox())!;
      const bar = (await page.locator(".site-header").boundingBox())!;
      const field = (await input.boundingBox())!;
      const suggestions = (await popup.boundingBox())!;
      expect(expanded).toEqual(bar);
      expect(field.width).toBeGreaterThanOrEqual(width - 32);
      expect(suggestions.x).toBeCloseTo(field.x, 0);
      expect(suggestions.width).toBeCloseTo(field.width, 0);
      expect(suggestions.y).toBeGreaterThanOrEqual(field.y + field.height);
    }).toPass({ timeout: 10_000 });
    await input.press("Escape");
    await expect(popup).toBeHidden();
    await form.getByRole("button", { name: "Затвори претрагу" }).click();
    await expect(input).toBeHidden();
    await expect(searchTrigger).toBeFocused();
    await searchTrigger.click();
    await expect(popup).toBeVisible();
    await input.fill("zakon o radu");
    await expect(
      page.getByRole("option", { name: "Закон о раду", exact: true }),
    ).toBeVisible();
  }
  await page.getByRole("option", { name: "Закон о раду", exact: true }).click();
  await expect(page).toHaveURL(/\/propisi\/zakon-o-radu/);
});

test("header menu crosses app and standalone law pages with correct history selection", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expectActive(page, "Почетак");
  await expect(page.locator(".mobile-navigation a")).toHaveText(
    destinations.map(({ name }) => name),
  );
  for (const destination of destinations.slice(1)) {
    await openGroupIfNeeded(page, destination.name);
    await page
      .locator(".mobile-navigation")
      .getByRole("link", {
        name: destination.name,
        exact: true,
      })
      .click();
    await expect
      .poll(() => {
        const url = new URL(page.url());
        return url.pathname + url.hash;
      })
      .toBe(destination.href);
    await expectActive(page, destination.name);
    if (destination.href === "/institucije")
      await expect(
        page.getByRole("heading", { name: "Мапа институција Србије" }),
      ).toBeVisible();
  }
  await page.goto("/propisi/ustav-republike-srbije");
  await expectActive(page, "Почетак");
  await expect(page.locator("#clan-1")).toHaveCount(1);
  await expect(page.locator("#clan-206")).toHaveCount(1);
  await page.goBack();
  await expectActive(page, "Речник");
  await page.goBack();
  await expectActive(page, "Квиз");
  await page.goForward();
  await expectActive(page, "Речник");
  await page.goForward();
  await expectActive(page, "Почетак");
  await page
    .locator(".mobile-navigation")
    .getByRole("link", {
      name: "Почетак",
      exact: true,
    })
    .click();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/");
  await expectActive(page, "Почетак");

  await page.goto("/ucenje?tema=potrosaci");
  await expectActive(page, "Квиз");
  await page.goto("/propisi/zakon-o-radu#clan-18");
  await expectActive(page, "Почетак");
  await expect(page.locator("#clan-18")).toBeInViewport();
});

test("mobile widths keep menu targets reachable and dismiss the menu with Escape or an outside tap", async ({
  page,
}) => {
  for (const width of [320, 390, 800]) {
    await page.setViewportSize({ width, height: 844 });
    for (const route of ["/institucije/skupstina", "/propisi/zakon-o-radu"]) {
      await page.goto(route);
      const navigation = page.locator(".mobile-navigation");
      const trigger = page.getByRole("button", { name: "Мени", exact: true });
      await expect(navigation).toBeHidden();
      await trigger.click();
      await expect(navigation).toBeVisible();
      await expect(page.locator(".site-header nav")).toBeHidden();
      for (const destination of destinations) {
        await openGroupIfNeeded(page, destination.name);
        const link = navigation.getByRole("link", {
          name: destination.name,
          exact: true,
        });
        await expect(link).toHaveAttribute("href", destination.href);
        const box = await link.boundingBox();
        expect(
          box,
          `${destination.name} at ${width}px on ${route}`,
        ).not.toBeNull();
        expect(box!.width).toBeGreaterThanOrEqual(44);
        expect(box!.height).toBeGreaterThanOrEqual(44);
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
        const label = await link.locator("span").boundingBox();
        expect(label!.x).toBeGreaterThanOrEqual(box!.x);
        expect(label!.x + label!.width).toBeLessThanOrEqual(
          box!.x + box!.width,
        );
      }
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(navigation).toBeHidden();
      await expect(trigger).toBeFocused();
      await trigger.click();
      await page.mouse.click(4, 200);
      await expect(navigation).toBeHidden();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
  }
});

test("desktop keeps header navigation while the hamburger is hidden for desktop and print", async ({
  page,
  isMobile,
}) => {
  for (const width of [801, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/institucije");
    await expect(page.locator(".mobile-navigation")).toBeHidden();
    const navigation = page.locator(".site-header nav");
    await expect(navigation).toBeVisible();
    await expect(navigation.locator("a")).toHaveText([
      "Прописи",
      "Вести",
      "3Д модели",
      "Институције",
      "Избори",
      "Странке",
      "Скупштина",
    ]);
    await page.evaluate(() => document.fonts.ready);
    const labelBounds = await navigation.evaluate((nav) => {
      const labels = nav.querySelectorAll(
        ":scope > a, .site-group-trigger",
      );
      return Array.from(labels, (label) => {
        const range = document.createRange();
        range.selectNodeContents(label.firstChild!);
        const { top, left, right } = range.getBoundingClientRect();
        return { top, left, right };
      });
    });
    expect(labelBounds).toHaveLength(9);
    const labelGap = labelBounds[1].left - labelBounds[0].right;
    for (const [index, label] of labelBounds.slice(1).entries()) {
      expect(label.left - labelBounds[index].right).toBeCloseTo(labelGap, 1);
      expect(label.top).toBeCloseTo(labelBounds[0].top, 1);
    }
    await expect(
      page.getByRole("navigation", { name: "Главна навигација", exact: true }),
    ).toHaveCount(1);
    const search = page.locator(".header-search");
    await expect(search.getByRole("combobox")).toBeHidden();
    const searchTrigger = page.getByRole("button", {
      name: "Претражи прописе",
      exact: true,
    });
    await searchTrigger.press("Enter");
    await expect(search.getByRole("combobox")).toBeFocused();
    const field = await search.getByRole("combobox").boundingBox();
    expect(field!.width).toBeGreaterThanOrEqual(160);
    await search.getByRole("button", { name: "Затвори претрагу" }).click();
    await expect(searchTrigger).toBeFocused();
    const learning = navigation.getByRole("button", {
      name: "Учење",
      exact: true,
    });
    await learning.press("Enter");
    await expect(
      navigation.getByRole("link", { name: "Квиз" }),
    ).toHaveAttribute("href", "/ucenje");
    await expect(
      navigation.getByRole("link", { name: "Речник" }),
    ).toHaveAttribute("href", "/ucenje/recnik");
    await page.keyboard.press("Escape");
    await expect(search.locator('button[type="submit"]')).toBeHidden();
    const maps = navigation.getByRole("button", { name: "Мапе", exact: true });
    const map = navigation.getByRole("link", { name: "Мапа тужилаштава" });
    await expect(map).toBeHidden();
    if (!isMobile) {
      await maps.hover();
      await expect(map).toBeVisible();
      await expect(map).toHaveCSS("text-decoration-line", "none");
      await map.hover();
      await expect(map).toBeVisible();
      await expect(map).toHaveCSS("text-decoration-line", "underline");
      await expect(map).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await page
        .getByRole("link", { name: "Право на длану — почетна" })
        .hover();
      await expect(map).toBeHidden();
    }
    await maps.press("Enter");
    await expect(map).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(map).toBeFocused();
    await expect(map).toHaveCSS("text-decoration-line", "none");
    await page.keyboard.press("Escape");
    await expect(map).toBeHidden();
    await expect(maps).toBeFocused();
    const assembly = navigation.getByRole("link", { name: "Скупштина" });
    await assembly.click();
    await expect(page).toHaveURL(/\/institucije\/skupstina\/?$/);
    await expect(assembly).toHaveAttribute("aria-current", "page");
    await page.getByRole("link", { name: "Одбори", exact: true }).click();
    await expect(page).toHaveURL(/\/institucije\/skupstina\/odbori\/?$/);
    await expect(navigation.locator('a[aria-current="page"]')).toHaveText(
      "Скупштина",
    );
  }
  await page.goto("/propisi/zakon-o-radu");
  const learning = page.getByRole("button", { name: "Учење", exact: true });
  await learning.press("Enter");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Квиз", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(learning).toBeFocused();
  const maps = page.getByRole("button", { name: "Мапе", exact: true });
  if (isMobile) await maps.tap();
  else await maps.hover();
  await page
    .getByRole("link", { name: "Мапа тужилаштава", exact: true })
    .click();
  await expect(page).toHaveURL(/\/institucije\/tuzilastva\/?$/);
  await expect(maps).toHaveAttribute("data-current", "true");
  await page.mouse.move(0, 0);
  await maps.press("Enter");
  await expect(
    page.getByRole("link", { name: "Мапа тужилаштава", exact: true }),
  ).toHaveCSS("text-decoration-line", "none");
  await page.keyboard.press("Escape");
  const searchInput = page.locator(".header-search").getByRole("combobox");
  await page
    .getByRole("button", { name: "Претражи прописе", exact: true })
    .click();
  await searchInput.fill("nepostojeci propis");
  await searchInput.press("Enter");
  await expect(page).toHaveURL(/\?q=nepostojeci\+propis&view=list/);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Мени", exact: true }).click();
  await expect(page.locator(".mobile-navigation")).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".mobile-navigation")).toBeHidden();
  await page.goto("/propisi/zakon-o-radu");
  await expect(page.locator(".mobile-navigation")).toBeHidden();
});

test("mobile navigation works without JavaScript and standalone laws retain their own active destination", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
    baseURL,
  });
  const page = await context.newPage();
  try {
    await page.goto("/institucije/skupstina/odbori");
    await expectActive(page, "Скупштина");
    await page
      .locator(".mobile-navigation")
      .getByRole("link", {
        name: "Институције",
        exact: true,
      })
      .click();
    await expectActive(page, "Институције");
    await page.goto("/propisi/ustav-republike-srbije");
    await expectActive(page, "Почетак");
    await expect(page.locator("#clan-206")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await page.locator(".header-search-fallback summary").press("Enter");
    const search = page.locator(".header-search");
    await search.getByRole("combobox").fill("zakon o radu");
    await search.getByRole("button", { name: "Претражи прописе" }).click();
    await expect(page).toHaveURL(/\?q=zakon\+o\+radu&view=list/);
    await expectActive(page, "Почетак");
    await page.goto("/propisi/zakon-o-radu");
    await expectActive(page, "Почетак");
    await page
      .locator(".mobile-navigation")
      .getByRole("link", {
        name: "Скупштина",
        exact: true,
      })
      .click();
    await expectActive(page, "Скупштина");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Народни посланици",
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/propisi/zakon-o-radu");
    await page
      .locator(".site-header nav summary")
      .filter({ hasText: "Мапе" })
      .click();
    await page
      .locator(".site-header nav")
      .getByRole("link", { name: "Мапа тужилаштава", exact: true })
      .click();
    await expect(page).toHaveURL(/\/institucije\/tuzilastva\/?$/);
    await page
      .locator(".site-header nav summary")
      .filter({ hasText: "Мапе" })
      .click();
    await page
      .locator(".site-header nav")
      .getByRole("link", { name: "Мапа судова Србије", exact: true })
      .click();
    await expect(page).toHaveURL(/\/institucije\/sudovi\/?$/);
  } finally {
    await context.close();
  }
});
