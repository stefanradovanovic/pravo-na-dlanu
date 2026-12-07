import { expect, test } from "@playwright/test";
import { dismissVotingNotice } from "./voting-notice";

test.beforeEach(dismissVotingNotice);

test("international support opens PayPal in a new tab", async ({
  page,
  context,
  isMobile,
}) => {
  const destination = "https://paypal.me/klarapelhe";
  await context.route(destination, (route) =>
    route.fulfill({ body: "PayPal" }),
  );
  if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  const support = page.locator("main").getByRole("button", { name: "Донирај" });
  await support.press("Enter");

  const dialog = page.getByRole("dialog", { name: "Подржи Право на длану" });
  const link = dialog.getByRole("link", {
    name: "Отвори PayPal у новој картици",
  });
  await expect(link).toHaveAttribute("href", destination);
  await expect(link).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole("img", { name: /ИПС код/ })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(link).toBeFocused();
  const [paypal] = await Promise.all([
    page.waitForEvent("popup"),
    page.keyboard.press("Enter"),
  ]);
  await expect(paypal).toHaveURL(destination);
  expect(await paypal.evaluate(() => window.opener)).toBeNull();
  await paypal.close();
  await expect(dialog).toBeVisible();
});

test("support works from the homepage and returns visitors to the chamber", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  const support = page.locator("main").getByRole("button", { name: "Донирај" });
  const dialog = page.getByRole("dialog", { name: "Подржи Право на длану" });
  await support.click();
  await expect(dialog.getByRole("img")).toHaveJSProperty("naturalWidth", 312);
  await dialog.getByRole("button", { name: "Копирај број рачуна" }).click();
  await expect(dialog.getByRole("status")).toContainText("копиран");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "325930050045082140",
  );
  await page.keyboard.press("Escape");
  await expect(support).toBeFocused();
  await expect(page.locator(".ui-dialog")).toHaveCount(0);

  await page.getByRole("button", { name: "Скупштина у 3Д" }).click();
  const chamber = page.locator("[data-seat-view]");
  const heart = chamber.getByRole("button", { name: "Донирај" });
  await expect(heart.locator("svg")).toBeVisible();
  await heart.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(heart).toBeFocused();
  await chamber.locator(".support-window").click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("dt").first()).toHaveCSS("text-align", "left");
  await expect(dialog.locator("dd").first()).toHaveCSS("text-align", "right");
});

test("the header opens support and the appeal respects motion preferences", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => window.scrollTo({ top: 600, behavior: "instant" }));
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(0);
  await expect
    .poll(
      async () => (await page.locator("#site-support-banner").boundingBox())?.y,
    )
    .toBe(0);
  const track = page.locator("#site-support-banner .support-track");
  await expect(track).toHaveCSS("animation-play-state", "running");
  await page.getByRole("button", { name: "Заустави померање поруке" }).click();
  await expect(track).toHaveCSS("animation-play-state", "paused");
  const invitation = track.locator(".support-repeat > span").nth(1);
  await expect(invitation).toHaveText(
    "Хајде да заједно омогућимо гласање свима.",
  );
  await expect(invitation.locator("svg:first-child")).toHaveCount(1);
  await page.getByRole("button", { name: "Покрени померање поруке" }).click();
  await expect(track).toHaveCSS("animation-play-state", "running");
  const banner = page.locator("#site-support-banner .support-window");
  await banner.press("Enter");
  await expect(
    page.getByRole("dialog", { name: "Подржи Право на длану" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(banner).toBeFocused();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(track).toBeHidden();
  await expect(page.locator(".support-still")).toContainText(
    "Хајде да заједно омогућимо гласање свима.",
  );
  await expect(page.locator(".support-still")).toBeVisible();
  await page.locator("#site-support button").click();
  await expect(
    page.getByRole("dialog", { name: "Подржи Право на длану" }),
  ).toBeVisible();
});

test("mobile chamber controls stay in one row while search opens below", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Mobile toolbar layout");
  const now = Date.UTC(2026, 11, 10, 17, 30);
  await page.clock.setFixedTime(now);
  await page.route("**/api/assembly-time", (route) =>
    route.fulfill({
      json: {
        now,
        schedule: {
          on: Date.UTC(2026, 11, 9, 23),
          start: 18 * 60,
          end: 20 * 60,
          paused: false,
        },
      },
    }),
  );
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  await page.getByRole("button", { name: "Скупштина у 3Д" }).click();
  const nav = page.getByRole("navigation", { name: "Навигација у сали" });
  const search = nav.getByRole("button", { name: "Претрага" });
  await search.click();
  const input = nav.getByRole("combobox");
  await expect(input).toBeVisible();
  const board = nav.getByRole("button", { name: "Моје оцене" });
  const hasBoard = await board.isVisible();
  const buttons = await nav.locator(":scope > button").evaluateAll((items) =>
    items.map((item) => {
      const { width, height, top, bottom } = item.getBoundingClientRect();
      const { x, y } = item.getBoundingClientRect();
      const hitTarget = [-21, 21].every((dx) =>
        [-21, 21].every(
          (dy) =>
            document
              .elementFromPoint(x + width / 2 + dx, y + height / 2 + dy)
              ?.closest("button") === item,
        ),
      );
      const icon = item.querySelector("svg")?.getBoundingClientRect();
      const label = item.querySelector("span")?.getBoundingClientRect();
      return {
        name: item.getAttribute("aria-label"),
        width,
        height,
        top,
        bottom,
        hitTarget,
        stacked: icon && label && icon.bottom < label.top,
      };
    }),
  );
  expect(buttons).toHaveLength(hasBoard ? 6 : 5);
  await expect(nav.getByRole("button", { name: "Табела", exact: true })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Шетња", exact: true })).toBeVisible();
  const middle = (button: (typeof buttons)[number]) => button.top + button.height / 2;
  for (const button of buttons) expect(middle(button)).toBeCloseTo(middle(buttons[0]), 0);
  for (const button of buttons) {
    expect(button.width).toBeGreaterThanOrEqual(44);
    expect(button.height).toBeGreaterThanOrEqual(44);
    expect(button.stacked).toBe(true);
    expect(button.hitTarget, button.name ?? "Unnamed navigation button").toBe(true);
  }
  expect((await input.boundingBox())!.y).toBeGreaterThan(Math.max(...buttons.map(({ bottom }) => bottom)));
  await input.press("Escape");
  await nav.getByRole("button", { name: "Назад на мапу" }).click();
  await expect(nav).toBeHidden();
});
